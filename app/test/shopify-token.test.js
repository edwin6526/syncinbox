// Shopify sign-in with expiring offline tokens: install, automatic refresh, and stores with an old token.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { hmacHex } from '../src/util.js';
import { sign } from '../src/web.js';

const SHOP = 'token-test.myshopify.com', OLD = 'old-token.myshopify.com';
let app, base, cfg, dir, realFetch;
const calls = [];
let refreshCount = 0;

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-token-'));
  cfg = { ...config, mock: false, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0',
    shopify: { ...config.shopify, apiKey: 'client-id', apiSecret: 'client-secret', apiVersion: '2026-10' },
    billing: { ...config.billing, required: true } };
  app = createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`; cfg.appUrl = base;
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    if (!u.host.endsWith('myshopify.com')) return realFetch(url, opts);
    const json = (status, b) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
    const body = opts.body ? JSON.parse(opts.body) : {};
    calls.push({ host: u.host, path: u.pathname, body, token: opts.headers?.['X-Shopify-Access-Token'] });
    if (u.pathname === '/admin/oauth/access_token') {
      if (body.grant_type === 'refresh_token') {
        refreshCount++;
        assert.equal(body.refresh_token, 'refresh-1');
        return json(200, { access_token: 'access-2', expires_in: 3600, refresh_token: 'refresh-2', refresh_token_expires_in: 7776000, scope: 'read_orders' });
      }
      assert.equal(body.expiring, 1);
      return json(200, { access_token: 'access-1', expires_in: 3600, refresh_token: 'refresh-1', refresh_token_expires_in: 7776000, scope: 'read_orders' });
    }
    // Shopify refuses old, non-expiring tokens
    if (opts.headers?.['X-Shopify-Access-Token'] === 'shpat_old') return json(403, { errors: '[API] Non-expiring access tokens are no longer accepted for the Admin API.' });
    if (body.query?.includes('appSubscriptionCreate')) return json(200, { data: { appSubscriptionCreate: { confirmationUrl: `https://${u.host}/confirm`, appSubscription: { id: 'gid://shopify/AppSubscription/1' }, userErrors: [] } } });
    if (body.query?.includes('shop {')) return json(200, { data: { shop: { name: 'Token Test', email: 'owner@token.test', ianaTimezone: 'UTC' } } });
    throw new Error('Unexpected Shopify call ' + u.pathname);
  };
});
after(() => { globalThis.fetch = realFetch; app.server.close(); rmSync(dir, { recursive: true, force: true }); });

const req = (p, { shop = SHOP, body, cookie = '' } = {}) => realFetch(base + p, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', body,
  headers: { Cookie: `si_session=${encodeURIComponent(sign(cfg.sessionSecret, shop))}; ${cookie}`, Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' } });

test('install asks Shopify for an expiring token and stores the refresh token encrypted', async () => {
  const q = new URLSearchParams({ code: 'abc', shop: SHOP, state: 'st8', timestamp: '1' });
  const msg = [...q.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
  q.set('hmac', hmacHex('client-secret', msg));
  const r = await req('/auth/callback?' + q, { cookie: 'si_state=st8' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/billing/start');
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.access_token, 'access-1');
  assert.equal(s.shop_refresh_token, 'refresh-1');
  assert.ok(s.shop_expires_at > Date.now() + 3000_000);
  assert.equal(s.alert_email, 'owner@token.test'); // shop info read with the new token
  const raw = app.ctx.repo.db.prepare('SELECT shop_refresh_token FROM shops WHERE shop = ?').get(SHOP);
  assert.notEqual(raw.shop_refresh_token, 'refresh-1');
});

test('an expired token is refreshed once, even with two requests at the same time', async () => {
  app.ctx.repo.updateShop(SHOP, { shop_expires_at: Date.now() - 1000 });
  const [a, b] = await Promise.all([app.ctx.adapters.shopToken(app.ctx.repo.getShop(SHOP)), app.ctx.adapters.shopToken(app.ctx.repo.getShop(SHOP))]);
  assert.equal(a, 'access-2'); assert.equal(b, 'access-2');
  assert.equal(refreshCount, 1);
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.shop_refresh_token, 'refresh-2');
  assert.equal(await app.ctx.adapters.shopToken(s), 'access-2'); // still fresh: no new refresh
  assert.equal(refreshCount, 1);
});

test('subscribing uses the current token', async () => {
  const r = await req('/billing/start', { body: '' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `https://${SHOP}/confirm`);
  assert.equal(calls.at(-1).token, 'access-2');
});

test('a store with an old non-expiring token is sent to authorize again', async () => {
  app.ctx.repo.upsertShop(OLD, { access_token: 'shpat_old', status: 'active', alert_email: 'o@x.com' });
  const r = await req('/billing/start', { shop: OLD, body: '' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `/auth?shop=${OLD}`);
});
