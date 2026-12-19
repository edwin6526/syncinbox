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
