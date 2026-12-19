// Real (non-demo) Shopify and QuickBooks code paths, against a fake fetch that
// answers like the real APIs. Checks request shapes, parsing, token refresh and errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { verifyOAuthQuery } from '../src/shopify.js';
import { hmacHex } from '../src/util.js';
import { runCheck } from '../src/sync.js';

const SHOP = 'cool-store.myshopify.com';
let app, dir, calls, realFetch, qbFail = false;

const shopifyOrders = {
  data: { orders: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [
    { id: 'gid://shopify/Order/1', name: '#2001', createdAt: '2026-12-10T10:00:00Z', cancelledAt: null, test: false, displayFinancialStatus: 'PAID', currencyCode: 'USD',
      totalPriceSet: { shopMoney: { amount: '108.00' } }, totalTaxSet: { shopMoney: { amount: '8.00' } }, totalDiscountsSet: { shopMoney: { amount: '0.0' } } },
    { id: 'gid://shopify/Order/2', name: '#2002', createdAt: '2026-12-11T10:00:00Z', cancelledAt: null, test: false, displayFinancialStatus: 'PAID', currencyCode: 'USD',
      totalPriceSet: { shopMoney: { amount: '54.00' } }, totalTaxSet: { shopMoney: { amount: '4.00' } }, totalDiscountsSet: { shopMoney: { amount: '0.0' } } },
  ] } },
};

function fakeFetch(url, opts = {}) {
  const u = new URL(url);
  calls.push({ url: u, opts });
  const json = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  if (u.host === SHOP && u.pathname === '/admin/api/2026-10/graphql.json') {
    assert.equal(opts.headers['X-Shopify-Access-Token'], 'shpat_abc');
    return json(200, shopifyOrders);
  }
  if (u.host === 'oauth.platform.intuit.com') {
    if (qbFail) return json(400, { error: 'invalid_grant' });
    assert.match(opts.headers.Authorization, /^Basic /);
    assert.equal(new URLSearchParams(opts.body).get('grant_type'), 'refresh_token');
    return json(200, { access_token: 'qb_new', refresh_token: 'qb_refresh_2', expires_in: 3600 });
  }
  if (u.host === 'sandbox-quickbooks.api.intuit.com') {
    assert.equal(opts.headers.Authorization, 'Bearer qb_new');
    const q = u.searchParams.get('query') || '';
    if (q.includes('from SalesReceipt')) return json(200, { QueryResponse: { SalesReceipt: [
      { Id: '55', DocNumber: '2001', TotalAmt: 108, TxnTaxDetail: { TotalTax: 8 }, MetaData: { CreateTime: '2026-12-10T11:00:00Z' } },
    ] } });
    if (q.includes('from Invoice')) return json(200, { QueryResponse: {} });
    if (u.pathname.endsWith('/salesreceipt') && opts.method === 'POST') {
      const b = JSON.parse(opts.body);
      assert.equal(b.DocNumber, '2002');
      assert.equal(b.Line[0].Amount, 50);
      assert.equal(b.TxnTaxDetail.TotalTax, 4);
      return json(200, { SalesReceipt: { Id: '77' } });
    }
  }
  throw new Error('Unexpected fetch ' + url);
}

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-live-'));
  realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  calls = [];
  const cfg = { ...config, mock: false, sessionSecret: 'k'.repeat(40), dataDir: dir, appUrl: 'https://app.example.com',
    shopify: { ...config.shopify, apiKey: 'key', apiSecret: 'secret', apiVersion: '2026-10' },
    qb: { ...config.qb, clientId: 'qbid', clientSecret: 'qbsecret', environment: 'sandbox', itemId: '1' } };
  app = createApp(cfg);
  app.ctx.repo.upsertShop(SHOP, { access_token: 'shpat_abc', status: 'active', billing_status: 'active', alert_email: 'o@s.com',
    qb_realm_id: '123', qb_access_token: 'qb_old', qb_refresh_token: 'qb_refresh_1', qb_expires_at: Date.now() - 1 });
});
after(() => { globalThis.fetch = realFetch; rmSync(dir, { recursive: true, force: true }); });

test('OAuth callback HMAC check matches Shopify\'s scheme', () => {
  const p = new URLSearchParams({ code: 'abc', shop: SHOP, state: 's1', timestamp: '1700000000' });
  p.set('hmac', hmacHex('secret', 'code=abc&shop=' + SHOP + '&state=s1&timestamp=1700000000'));
  assert.equal(verifyOAuthQuery(p, 'secret'), true);
  p.set('state', 's2');
  assert.equal(verifyOAuthQuery(p, 'secret'), false);
});

test('a real check refreshes the QuickBooks token, parses both APIs and finds the missing order', async () => {
  const r = await runCheck(app.ctx, SHOP);
  assert.equal(r.orders, 2);
  assert.equal(r.entries, 1);
  const open = app.ctx.repo.listExceptions(SHOP, { status: 'open' });
  assert.deepEqual(open.map((x) => `${x.order_name}:${x.type}`), ['#2002:missing']);
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.qb_access_token, 'qb_new');
  assert.equal(s.qb_refresh_token, 'qb_refresh_2');
  const raw = app.ctx.repo.db.prepare('SELECT access_token, qb_refresh_token FROM shops WHERE shop = ?').get(SHOP);
  assert.doesNotMatch(raw.access_token, /shpat/);   // stored encrypted
  assert.doesNotMatch(raw.qb_refresh_token, /qb_refresh/);
});

test('retry posts a correctly shaped sales receipt', async () => {
  const shop = app.ctx.repo.getShop(SHOP);
  const order = app.ctx.repo.getOrder(SHOP, 'gid://shopify/Order/2');
  assert.equal(await app.ctx.adapters.books.createReceipt(shop, order), 'SalesReceipt:77');
});

test('a broken QuickBooks connection is reported once by email, not thrown', async () => {
  qbFail = true;
  app.ctx.repo.updateShop(SHOP, { qb_expires_at: Date.now() - 1 });
  const r = await runCheck(app.ctx, SHOP);
  assert.match(r.error, /QuickBooks connection is broken/);
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.connection_alerted, 1);
  qbFail = false;
});

test('Shopify opening the app with ?shop= starts the install for that store', async () => {
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const go = (p, headers = {}) => realFetch(base + p, { redirect: 'manual', headers });
    for (const p of ['/?shop=new-store.myshopify.com', '/app?shop=new-store.myshopify.com&hmac=x&host=y']) {
      const r = await go(p);
      assert.equal(r.status, 302, p);
      assert.equal(r.headers.get('location'), '/auth?shop=new-store.myshopify.com', p);
    }
    // a bad shop value is ignored, not passed on
    assert.equal((await go('/app?shop=evil.example.com')).headers.get('location'), '/');
    // the store already signed in goes straight to its inbox
    const cookie = `si_session=${encodeURIComponent((await import('../src/web.js')).sign('k'.repeat(40), SHOP))}`;
    assert.equal((await go(`/?shop=${SHOP}`, { Cookie: cookie })).headers.get('location'), '/app');
    assert.equal((await go(`/app?shop=${SHOP}`, { Cookie: cookie })).status, 200);
  } finally {
    await new Promise((r) => app.server.close(r));
  }
});
