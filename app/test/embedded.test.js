// The app inside the Shopify admin: ID-token sign-in, managed install by token exchange, billing and QuickBooks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { verifyIdToken, adminAppUrl } from '../src/shopify.js';

const SHOP = 'embed-test.myshopify.com', OTHER = 'other.myshopify.com';
const KEY = 'client-id', SECRET = 'client-secret';
const HOST = Buffer.from('admin.shopify.com/store/embed-test').toString('base64');
let app, base, cfg, dir, realFetch;
const calls = [];
let exchangeFails = false, activeSub = null;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function idToken({ shop = SHOP, secret = SECRET, aud = KEY, exp = 60, alg = 'HS256' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg, typ: 'JWT' });
  const p = b64({ iss: `https://${shop}/admin`, dest: `https://${shop}`, aud, sub: '1', exp: now + exp, nbf: now - 5, iat: now - 5, jti: 'j', sid: 's' });
  return `${h}.${p}.${createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')}`;
}

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-embed-'));
  cfg = { ...config, mock: false, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0',
    shopify: { ...config.shopify, apiKey: KEY, apiSecret: SECRET, apiVersion: '2026-10', embedded: true },
    qb: { ...config.qb, clientId: 'qbid', clientSecret: 'qbsecret', environment: 'sandbox' },
    billing: { ...config.billing, required: true, test: false } };
  app = createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`; cfg.appUrl = base;
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    if (!u.host.endsWith('myshopify.com')) return realFetch(url, opts);
    const json = (status, b) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
    const body = opts.body ? JSON.parse(opts.body) : {};
    calls.push({ host: u.host, path: u.pathname, body });
    if (u.pathname === '/admin/oauth/access_token') {
      if (exchangeFails) return json(400, { error: 'invalid_subject_token' });
      assert.equal(body.grant_type, 'urn:ietf:params:oauth:grant-type:token-exchange');
      assert.equal(body.requested_token_type, 'urn:shopify:params:oauth:token-type:offline-access-token');
      assert.equal(body.expiring, 1);
      return json(200, { access_token: 'access-1', expires_in: 3600, refresh_token: 'refresh-1', refresh_token_expires_in: 7776000, scope: 'read_orders' });
    }
    if (body.query?.includes('partnerDevelopment')) return json(200, { data: { shop: { plan: { partnerDevelopment: true } } } });
    if (body.query?.includes('appSubscriptionCreate')) return json(200, { data: { appSubscriptionCreate: { confirmationUrl: `https://${u.host}/charges/confirm`, appSubscription: { id: 'gid://shopify/AppSubscription/9' }, userErrors: [] } } });
    if (body.query?.includes('activeSubscriptions')) return json(200, { data: { currentAppInstallation: { activeSubscriptions: activeSub ? [activeSub] : [] } } });
    if (body.query?.includes('shop {')) return json(200, { data: { shop: { name: 'Embed', email: 'owner@embed.test', ianaTimezone: 'UTC' } } });
    throw new Error('Unexpected Shopify call ' + u.pathname + ' ' + body.query);
  };
});
after(() => { globalThis.fetch = realFetch; app.server.close(); rmSync(dir, { recursive: true, force: true }); });

const go = (p, { body, headers = {} } = {}) => realFetch(base + p, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', body,
  headers: { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded', ...headers } });
const q = (extra = {}) => new URLSearchParams({ host: HOST, shop: SHOP, embedded: '1', ...extra }).toString();

test('ID tokens are checked: signature, audience, expiry, issuer', () => {
  const c = { shopify: { apiKey: KEY, apiSecret: SECRET } };
  assert.equal(verifyIdToken(c, idToken()), SHOP);
  assert.equal(verifyIdToken(c, idToken({ secret: 'wrong' })), null);
  assert.equal(verifyIdToken(c, idToken({ aud: 'someone-else' })), null);
  assert.equal(verifyIdToken(c, idToken({ exp: -60 })), null);
  assert.equal(verifyIdToken(c, idToken({ alg: 'none' })), null);
  assert.equal(verifyIdToken(c, 'not-a-token'), null);
  const [h, , s] = idToken().split('.');
  const forged = b64({ iss: 'https://evil.example/admin', dest: 'https://evil.example', aud: KEY, exp: 9e9, nbf: 0 });
  assert.equal(verifyIdToken(c, `${h}.${forged}.${s}`), null);
});

test('admin app URL comes from the host parameter, or from the store name', () => {
  const c = { shopify: { apiKey: KEY } };
  assert.equal(adminAppUrl(c, SHOP, HOST), `https://admin.shopify.com/store/embed-test/apps/${KEY}`);
  assert.equal(adminAppUrl(c, SHOP, Buffer.from('evil.example/x').toString('base64')), `https://admin.shopify.com/store/embed-test/apps/${KEY}`);
});

test('opened in the admin without a token: a page that loads App Bridge and fetches one', async () => {
  const r = await go('/app?' + q());
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<meta name="shopify-api-key" content="client-id">/);
  assert.match(html, /cdn\.shopify\.com\/shopifycloud\/app-bridge\.js/);
  assert.match(html, /data-bounce/);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors https:\/\/embed-test\.myshopify\.com https:\/\/admin\.shopify\.com/);
  // a second try without a token stops instead of looping
  assert.equal((await go('/app?' + q({ bounced: '1' }))).status, 401);
  // a POST without a token asks App Bridge to retry
  const p = await go('/app/check?' + q(), { body: '' });
  assert.equal(p.status, 401);
  assert.equal(p.headers.get('x-shopify-retry-invalid-session-request'), '1');
});

test('a whole-tab load without a token keeps the stand-alone install flow', async () => {
  const r = await go('/app?' + q({ hmac: 'x' }), { headers: { 'Sec-Fetch-Dest': 'document' } });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `/auth?shop=${SHOP}`);
});

test('a stale token during install gets a fresh one instead of failing', async () => {
  exchangeFails = true;
  const r = await go('/app?' + q({ id_token: idToken() }));
  exchangeFails = false;
  assert.equal(r.status, 200);
  assert.match(await r.text(), /data-bounce/);
  assert.equal(app.ctx.repo.getShop(SHOP), undefined);
});

test('first open installs by token exchange, then asks for a subscription', async () => {
  const r = await go('/app?' + q({ id_token: idToken() }));
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'), base);
  assert.equal(loc.pathname, '/billing/start');
  assert.equal(loc.searchParams.get('host'), HOST); // the admin context is kept across the redirect
  assert.ok(loc.searchParams.get('id_token'));
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.access_token, 'access-1');
  assert.equal(s.shop_refresh_token, 'refresh-1');
  assert.equal(s.alert_email, 'owner@embed.test');
  const page = await go(loc.pathname + loc.search);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<form/);
});

test('subscribing from the admin opens the approval page in the whole tab and returns to the admin', async () => {
  calls.length = 0;
  const r = await go('/billing/start?' + q({ id_token: idToken() }), { body: '' });
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /data-top-go/);
  assert.match(html, /https:\/\/embed-test\.myshopify\.com\/charges\/confirm/);
  const create = calls.find((c) => c.body.query?.includes('appSubscriptionCreate'));
  assert.equal(create.body.variables.returnUrl, `https://admin.shopify.com/store/embed-test/apps/${KEY}`);
  assert.equal(create.body.variables.test, true); // development store
  assert.equal(app.ctx.repo.getShop(SHOP).billing_status, 'pending');
});

test('back in the admin after approving: the subscription is recorded and the inbox opens', async () => {
  activeSub = { id: 'gid://shopify/AppSubscription/9', status: 'ACTIVE' };
  const r = await go('/app?' + q({ id_token: idToken() }));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<s-app-nav><s-link href="\/app" rel="home">/);
  const s = app.ctx.repo.getShop(SHOP);
  assert.equal(s.billing_status, 'active');
  assert.equal(s.pending_plan, null);
});

test('a token for another store cannot see this one, and a token in the header works too', async () => {
  const saved = activeSub; activeSub = null;
  const other = await go('/app?' + new URLSearchParams({ host: HOST, shop: SHOP, id_token: idToken({ shop: OTHER }) }));
  activeSub = saved;
  assert.equal(other.status, 302); // installs OTHER and asks it to subscribe; never shows SHOP's inbox
  assert.equal(new URL(other.headers.get('location'), base).searchParams.get('shop'), OTHER);
  assert.equal(app.ctx.repo.getShop(OTHER).access_token, 'access-1');
  const r = await go('/app?embedded=1', { headers: { Authorization: `Bearer ${idToken()}` } });
  assert.equal(r.status, 200);
});

test('form posts keep the admin context and carry the message in the address', async () => {
  const r = await go('/app/settings?' + q({ id_token: idToken() }), { body: 'alert_email=new%40embed.test&alert_mode=daily' });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'), base);
  assert.equal(loc.pathname, '/app/settings');
  assert.ok(loc.searchParams.get('flash'));
  assert.equal(r.headers.get('set-cookie'), null);
  const page = await (await go(loc.pathname + loc.search)).text();
  assert.match(page, /Settings saved/);
  // a tampered message is ignored
  loc.searchParams.set('flash', loc.searchParams.get('flash').replace(/.$/, 'x'));
  assert.doesNotMatch(await (await go(loc.pathname + loc.search)).text(), /Settings saved/);
});

test('QuickBooks connect leaves the frame and comes back to the admin', async () => {
  const r = await go('/qb/connect?' + q({ id_token: idToken() }));
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /^https:\/\/appcenter\.intuit\.com\//);
  const cookies = r.headers.getSetCookie();
  const jar = cookies.map((c) => c.split(';')[0]).join('; ');
  const state = /si_qbstate=([^;]+)/.exec(jar)[1];
  // QuickBooks returns to the top-level page, with no ID token
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => (String(url).includes('intuit.com')
    ? new Response(JSON.stringify({ access_token: 'qa', refresh_token: 'qr', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    : orig(url, opts));
  try {
    const cb = await go(`/qb/callback?code=c&state=${state}&realmId=42`, { headers: { Cookie: jar } });
    assert.equal(cb.status, 302);
    assert.equal(cb.headers.get('location'), `https://admin.shopify.com/store/embed-test/apps/${KEY}`);
    assert.equal(app.ctx.repo.getShop(SHOP).qb_realm_id, '42');
    // a wrong state is refused
    const bad = await go('/qb/callback?code=c&state=nope&realmId=43', { headers: { Cookie: jar } });
    assert.equal(bad.status, 302);
    assert.equal(app.ctx.repo.getShop(SHOP).qb_realm_id, '42');
  } finally { globalThis.fetch = orig; }
});

test('pages outside the admin still refuse to be framed', async () => {
  const r = await go('/healthz');
  assert.equal(r.status, 200);
  const home = await go('/');
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('embed.js is served', async () => {
  const r = await go('/static/embed.js');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /idToken/);
});

test('the privacy policy is served', async () => {
  const r = await go('/privacy');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Privacy Policy[\s\S]*90 days/);
});

test('the terms of service are served', async () => {
  const r = await go('/terms');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Terms of Service[\s\S]*Governing law/);
});
