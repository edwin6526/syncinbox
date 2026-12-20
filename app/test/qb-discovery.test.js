// QuickBooks OAuth endpoints are read from Intuit's discovery document, with a safe fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endpoints, buildAuthUrl } from '../src/quickbooks.js';

const cfg = (environment) => ({ appUrl: 'https://app.example.com', qb: { environment, clientId: 'id', clientSecret: 's' } });

test('uses the endpoints from the discovery document', async () => {
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (url) => { seen.push(String(url)); return new Response(JSON.stringify({
    authorization_endpoint: 'https://appcenter.intuit.com/connect/oauth2/v2', token_endpoint: 'https://oauth.platform.intuit.com/oauth2/v2/tokens/bearer' }), { status: 200 }); };
  try {
    const e = await endpoints(cfg('production'));
    assert.equal(e.token_endpoint, 'https://oauth.platform.intuit.com/oauth2/v2/tokens/bearer');
    assert.match(await buildAuthUrl(cfg('production'), 'st'), /^https:\/\/appcenter\.intuit\.com\/connect\/oauth2\/v2\?/);
    assert.equal(seen.filter((u) => u.endsWith('/openid_configuration')).length, 1); // cached
  } finally { globalThis.fetch = real; }
});

test('ignores a document that points outside Intuit, and survives a failed lookup', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ authorization_endpoint: 'https://evil.example/auth', token_endpoint: 'https://evil.example/token' }), { status: 200 });
  try {
    assert.equal((await endpoints(cfg('sandbox'))).token_endpoint, 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer');
  } finally { globalThis.fetch = real; }
});

test('QuickBooks errors carry intuit_tid for Intuit support', async () => {
  const { listEntries } = await import('../src/quickbooks.js');
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes('openid')
    ? new Response('{}', { status: 500 })
    : new Response(JSON.stringify({ Fault: { Error: [{ Message: 'Bad request' }] } }), { status: 400, headers: { intuit_tid: '1-abc' } }));
  try {
    await assert.rejects(listEntries({ appUrl: 'x', qb: { environment: 'sandbox', minorVersion: 75 } }, '1', 't', '2026-01-01'), /intuit_tid 1-abc/);
  } finally { globalThis.fetch = real; }
});

test('Retry sync posts to each company\'s own "Services" item, or its first service item', async () => {
  const { createSalesReceipt } = await import('../src/quickbooks.js');
  const real = globalThis.fetch; const posted = [];
  const c = { appUrl: 'x', qb: { environment: 'sandbox', minorVersion: 75, itemId: '' } };
  globalThis.fetch = async (url, opts = {}) => {
    const u = decodeURIComponent(String(url));
    if (u.includes('openid')) return new Response('{}', { status: 500 });
    if (u.includes("Name = 'Services'")) return Response.json({ QueryResponse: u.includes('/company/A/') ? { Item: [{ Id: '7' }] } : {} });
    if (u.includes("Type = 'Service'")) return Response.json({ QueryResponse: { Item: [{ Id: '42' }] } });
    posted.push([u.match(/company\/(\w+)/)[1], JSON.parse(opts.body).Line[0].SalesItemLineDetail.ItemRef.value]);
    return Response.json({ SalesReceipt: { Id: '1' } });
  };
  try {
    const order = { name: '#1', created_at: '2026-12-01T00:00:00Z', total_cents: 1000, tax_cents: 0 };
    await createSalesReceipt(c, 'A', 't', order);
    await createSalesReceipt(c, 'B', 't', order);
    assert.deepEqual(posted, [['A', '7'], ['B', '42']]);
  } finally { globalThis.fetch = real; }
});

test('voiding: a charged card is left alone; a leftover card block is cleared first', async () => {
  const { voidEntry } = await import('../src/quickbooks.js');
  const real = globalThis.fetch;
  const c = { appUrl: 'x', qb: { environment: 'sandbox', minorVersion: 75 } };
  const ccErr = () => Response.json({ Fault: { Error: [{ Detail: "You can't void this credit card amount because this transaction doesn't have an outstanding credit card amount." }] } }, { status: 400 });
  const run = (receipt, replies) => {
    const posts = [];
    globalThis.fetch = async (url, opts = {}) => {
      if (String(url).includes('openid')) return new Response('{}', { status: 500 });
      if ((opts.method || 'GET') === 'GET') return Response.json({ SalesReceipt: receipt });
      posts.push({ url: String(url), body: JSON.parse(opts.body) });
      return replies[posts.length - 1]();
    };
    return voidEntry(c, '1', 't', 'SalesReceipt:147').then(() => posts, (e) => { e.posts = posts; throw e; });
  };
  try {
    // Charged through QuickBooks Payments: refused, nothing sent.
    const charged = { Id: '147', SyncToken: '0', CreditCardPayment: { CreditChargeResponse: { Status: 'Completed', CCTransId: 'x' } } };
    await assert.rejects(run(charged, []), (e) => /won't void it/.test(e.message) && e.posts.length === 0);
    // Leftover card block (copied receipt, paid in cash): void refused → saved without the block → voided.
    const leftover = { Id: '147', SyncToken: '0', CreditCardPayment: { CreditChargeInfo: { Type: 'Visa' } }, Line: [] };
    const posts = await run(leftover, [ccErr, () => Response.json({ SalesReceipt: { Id: '147', SyncToken: '1' } }), () => Response.json({})]);
    assert.equal(posts.length, 3);
    assert.equal(posts[1].body.CreditCardPayment, undefined);
    assert.equal(posts[1].body.sparse, false);
    assert.match(posts[2].url, /operation=void/);
    assert.equal(posts[2].body.SyncToken, '1');
    // Plain receipt: one void call.
    assert.equal((await run({ Id: '147', SyncToken: '0' }, [() => Response.json({})])).length, 1);
    // Card error with no card block: guide the seller.
    await assert.rejects(run({ Id: '147', SyncToken: '0' }, [ccErr]), /won't void it/);
  } finally { globalThis.fetch = real; }
});
