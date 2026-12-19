// Store address, referral codes (US$25 for the one who uses a code, US$26 for the one whose code was used),
// founding places (US$16), the waitlist API and the owner stats page.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { openRepo } from '../src/db.js';
import { resetMock } from '../src/mock.js';
import { sign } from '../src/web.js';
import { planFor, normalizeCode, normalizeStore, newCode, CODE_RE } from '../src/pricing.js';
import { decidePlan, codeProblem } from '../src/plans.js';

const billing = { ...config.billing, price: 29, foundingPrice: 16, referralPrice: 25, referrerPrice: 26, foundingLimit: 2, foundingList: [], trialDays: 30, required: true, test: true };
const tmp = () => mkdtempSync(path.join(tmpdir(), 'syncinbox-ref-'));

// ---------- pure functions ----------
test('plan prices: founding 16 < referral 25 < referrer 26 < standard 29; the lowest wins', () => {
  assert.deepEqual(planFor({ founding: true, referred: true, referrer: true }, billing), { plan: 'founding', price: 16 });
  assert.deepEqual(planFor({ referred: true, referrer: true }, billing), { plan: 'referral', price: 25 });
  assert.deepEqual(planFor({ referrer: true }, billing), { plan: 'referrer', price: 26 });
  assert.deepEqual(planFor({}, billing), { plan: 'standard', price: 29 });
  // if the prices are changed later, the lowest still wins
  assert.equal(planFor({ referred: true, referrer: true }, { ...billing, referrerPrice: 20 }).plan, 'referrer');
});

test('defaults: founding US$16, referral US$25, referrer US$26, standard US$29', () => {
  const b = config.billing;
  if (!process.env.FOUNDING_PRICE_USD) assert.equal(b.foundingPrice, 16);
  if (!process.env.REFERRER_PRICE_USD) assert.equal(b.referrerPrice, 26);
  if (!process.env.REFERRAL_PRICE_USD) assert.equal(b.referralPrice, 25);
});

test('referral codes are 4 characters with no look-alikes', () => {
  assert.equal(normalizeCode(' k7mq '), 'K7MQ');
  for (const bad of ['K7M', 'K7MQX', 'K0MQ', 'KIMQ', 'K1MQ', 'KLMQ', 'K7M-', '']) assert.equal(normalizeCode(bad), null, bad);
  const seen = new Set();
  for (let i = 0; i < 300; i++) { const c = newCode((x) => seen.has(x)); assert.match(c, CODE_RE); assert.ok(!seen.has(c)); seen.add(c); }
});

test('store address: name, myshopify.com, links and admin links all work; custom domains do not', () => {
  for (const v of ['candle-co', 'Candle-Co.myshopify.com', 'https://candle-co.myshopify.com/admin/orders', 'admin.shopify.com/store/candle-co', 'https://admin.shopify.com/store/candle-co/orders'])
    assert.equal(normalizeStore(v), 'candle-co.myshopify.com', v);
  for (const v of ['candleco.com', 'www.candleco.com', 'shop me', '']) assert.equal(normalizeStore(v), null, v);
});

// ---------- plan decisions against a real database ----------
describe('decidePlan', () => {
  let dir, repo;
  const cfg = { billing };
  before(() => {
    dir = tmp(); repo = openRepo(dir, 's'.repeat(40));
    const day = (n) => new Date(Date.UTC(2026, 11, n)).toISOString();
    repo.addWaitlist({ email: 'first@a.com', store: 'first.myshopify.com', created_at: day(1) });
    repo.addWaitlist({ email: 'second@a.com', created_at: day(2) });
    repo.addWaitlist({ email: 'third@a.com', store: 'third.myshopify.com', created_at: day(3) });
  });
  after(() => { repo.db.close(); rmSync(dir, { recursive: true, force: true }); });
  const codeOf = (email) => repo.waitlistAll().find((w) => w.email === email).code;

  test('the first N on the waitlist are founding, matched by store or email', () => {
    assert.equal(decidePlan(repo, cfg, { shop: 'first.myshopify.com' }).plan, 'founding');
    assert.equal(decidePlan(repo, cfg, { shop: 'other.myshopify.com', alert_email: 'Second@A.com' }).plan, 'founding');
    const third = decidePlan(repo, cfg, { shop: 'third.myshopify.com' });
    assert.equal(third.plan, 'standard'); assert.equal(third.price, 29); assert.equal(third.position, 3);
  });

  test("B's code gives A US$25; founding keeps US$16 even with a code", () => {
    const b = codeOf('first@a.com');
    const a = decidePlan(repo, cfg, { shop: 'third.myshopify.com' }, { code: b.toLowerCase() });
    assert.deepEqual([a.plan, a.price, a.referredBy], ['referral', 25, b]);
    assert.equal(decidePlan(repo, cfg, { shop: 'first.myshopify.com' }, { code: codeOf('third@a.com') }).price, 16);
  });

  test('a code used before keeps applying every month', () => {
    const p = decidePlan(repo, cfg, { shop: 'stranger.myshopify.com', referred_by: codeOf('first@a.com') });
    assert.equal(p.price, 25);
  });

  test('wrong, unknown and own codes are refused', () => {
    assert.match(codeProblem(repo, 'AB'), /4 letters/);
    assert.match(codeProblem(repo, 'ZZZZ'), /doesn't exist/);
    assert.match(codeProblem(repo, codeOf('third@a.com'), { shop: 'third.myshopify.com' }), /own referral code/);
    assert.match(codeProblem(repo, codeOf('second@a.com'), { email: 'SECOND@a.com' }), /own referral code/);
    assert.equal(decidePlan(repo, cfg, { shop: 'third.myshopify.com' }, { code: codeOf('third@a.com') }).plan, 'standard');
  });

  test("B pays US$26 once a store that used B's code is installed and subscribed", () => {
    const b = codeOf('third@a.com');
    const shopB = { shop: 'third.myshopify.com' };
    // only on the waitlist with B's code: not yet
    repo.addWaitlist({ email: 'friend@a.com', referred_by: b });
    assert.equal(decidePlan(repo, cfg, shopB).price, 29);
    // installed but not subscribed: not yet
    repo.upsertShop('friend.myshopify.com', { access_token: 't', status: 'active', referred_by: b, billing_status: 'pending' });
    assert.equal(decidePlan(repo, cfg, shopB).price, 29);
    // subscribed (trial counts): yes
    repo.updateShop('friend.myshopify.com', { billing_status: 'active' });
    const p = decidePlan(repo, cfg, shopB);
    assert.deepEqual([p.plan, p.price, p.referrals], ['referrer', 26, 1]);
    // a code B used themselves still wins at US$25
    assert.equal(decidePlan(repo, cfg, shopB, { code: codeOf('first@a.com') }).price, 25);
    // uninstalled: no longer counts for a new decision
    repo.updateShop('friend.myshopify.com', { status: 'uninstalled' });
    assert.equal(decidePlan(repo, cfg, shopB).price, 29);
  });

  test('manual FOUNDING_EMAILS list still works', () => {
    const p = decidePlan(repo, { billing: { ...billing, foundingList: ['vip.myshopify.com'] } }, { shop: 'vip.myshopify.com' });
    assert.equal(p.plan, 'founding');
  });
});

test('an older database gets the new columns without losing stores', () => {
  const dir = tmp();
  const old = new DatabaseSync(path.join(dir, 'syncinbox.db'));
  old.exec("CREATE TABLE shops (shop TEXT PRIMARY KEY, access_token TEXT, status TEXT, alert_email TEXT, billing_status TEXT); INSERT INTO shops (shop, status) VALUES ('old.myshopify.com', 'active');");
  old.close();
  const repo = openRepo(dir, 's'.repeat(40));
  const cols = repo.db.prepare('PRAGMA table_info(shops)').all().map((c) => c.name);
  for (const c of ['referral_code', 'referred_by', 'plan', 'pending_plan', 'billing_started_at']) assert.ok(cols.includes(c), c);
  assert.equal(repo.getShop('old.myshopify.com').status, 'active');
  const code = repo.ensureShopCode('old.myshopify.com');
  assert.match(code, CODE_RE);
  assert.equal(repo.ensureShopCode('old.myshopify.com'), code);
  repo.db.close(); rmSync(dir, { recursive: true, force: true });
});

// ---------- HTTP: the waitlist API and the owner page (demo mode) ----------
describe('waitlist API and owner stats (demo mode)', () => {
  let app, base, dir;
  before(async () => {
    resetMock(); dir = tmp();
    const cfg = { ...config, mock: true, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0', siteUrl: 'https://site.example',
      billing: { ...billing, required: false, foundingLimit: 20 } };
    app = createApp(cfg);
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${app.server.address().port}`; cfg.appUrl = base;
    await fetch(base + '/app'); // creates the demo store and the sample waitlist (maya = K7MQ)
  });
  after(() => { app.server.close(); rmSync(dir, { recursive: true, force: true }); });
  const signup = (fields, ip = '10.0.0.1') => fetch(base + '/api/waitlist', { method: 'POST', body: new URLSearchParams(fields),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://site.example', 'X-Forwarded-For': ip } });

  test('a signup gets a code, a place in line and the founding price', async () => {
    const res = await signup({ email: 'New@Seller.com', store: 'https://new-seller.myshopify.com/admin', source: 'reddit', page_language: 'zh-Hant' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://site.example');
    const j = await res.json();
    assert.match(j.code, CODE_RE);
    assert.equal(j.position, 4); assert.equal(j.founding, true); assert.equal(j.price, 16);
    assert.equal(j.shareUrl, `https://site.example/?code=${j.code}`);
    const w = app.ctx.repo.waitlistAll().find((x) => x.email === 'new@seller.com');
    assert.equal(w.store, 'new-seller.myshopify.com'); assert.equal(w.page_language, 'zh-Hant');
  });

  test('signing up again keeps the same code and place', async () => {
    const a = await (await signup({ email: 'again@x.com' })).json();
    const b = await (await signup({ email: 'AGAIN@x.com', referral_code: 'k7mq' })).json();
    assert.equal(b.code, a.code); assert.equal(b.position, a.position); assert.equal(b.existed, true);
  });

  test('bad email, store address and codes are explained', async () => {
    const err = async (f) => { const r = await signup(f); assert.equal(r.status, 400); return (await r.json()).error; };
    assert.match(await err({ email: 'nope' }), /valid email/);
    assert.match(await err({ email: 'a@b.com', store: 'mystore.com' }), /myshopify\.com/);
    assert.match(await err({ email: 'a@b.com', referral_code: 'QQQQ' }), /doesn't exist/);
    assert.match(await err({ email: 'maya@candleco.com', referral_code: 'K7MQ' }), /own referral code/);
  });

  test('past the founding places, a referral code gives US$25', async () => {
    const r = app.ctx.repo;
    for (let i = 0; i < 20; i++) r.addWaitlist({ email: `fill${i}@x.com` });
    const j = await (await signup({ email: 'late@x.com', referral_code: 'K7MQ' })).json();
    assert.equal(j.founding, false); assert.equal(j.price, 25); assert.equal(j.referredBy, 'K7MQ');
    const k = await (await signup({ email: 'late2@x.com' })).json();
    assert.equal(k.price, 29);
  });

  test('the hidden bot field and too many signups are stopped', async () => {
    const before = app.ctx.repo.waitlistAll().length;
    assert.equal((await signup({ email: 'bot@x.com', _gotcha: 'x' })).status, 200);
    assert.equal(app.ctx.repo.waitlistAll().length, before);
    let last;
    for (let i = 0; i < 21; i++) last = await signup({ email: `flood${i}@x.com` }, '10.9.9.9');
    assert.equal(last.status, 429);
  });

  test('CORS preflight is answered', async () => {
    const r = await fetch(base + '/api/waitlist', { method: 'OPTIONS' });
    assert.equal(r.status, 204); assert.match(r.headers.get('access-control-allow-methods'), /POST/);
  });

  test('Settings shows my own code; entering another seller\'s code lowers my price to US$25', async () => {
    const post = (p, body) => fetch(base + p, { method: 'POST', redirect: 'manual', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: base } });
    const shop = app.ctx.repo.getShop('demo-store.myshopify.com');
    app.ctx.repo.updateShop(shop.shop, { plan: 'standard', plan_price: 29 });
    const html = await (await fetch(base + '/app/settings')).text();
    assert.match(html, /https:\/\/site\.example\/\?code=[A-Z2-9]{4}/);
    assert.equal((await post('/app/referral', 'code=QQQQ')).status, 302);
    assert.equal(app.ctx.repo.getShop(shop.shop).plan, 'standard');
    await post('/app/referral', 'code=k7mq');
    const after = app.ctx.repo.getShop(shop.shop);
    assert.deepEqual([after.plan, after.plan_price, after.referred_by], ['referral', 25, 'K7MQ']);
    assert.match(await (await fetch(base + '/app/settings')).text(), /US\$25/);
  });

  test('owner stats count signups, founding places and codes; import and export work', async () => {
    const html = await (await fetch(base + '/admin')).text();
    assert.match(html, /Owner stats/); assert.match(html, /K7MQ/);
    for (const [lang, word] of [['zh-Hant', '經營統計'], ['ja', 'オーナー統計'], ['ko', '운영 통계'], ['zh-Hans', '经营统计']]) {
      const page = await (await fetch(base + '/admin?lang=' + lang)).text();
      assert.match(page, new RegExp(word), lang);
      assert.doesNotMatch(page, /Founding places used|Signups by source|Import from Formspree/, lang);
    }
    const st = await (await fetch(base + '/app/settings?lang=ja')).text();
    assert.match(st, /紹介コード/); assert.doesNotMatch(st, /Referral code|Share link/);
    const csv = 'email,store,_date\nold1@x.com,old-one,2026-11-01T10:00:00Z\nmaya@candleco.com,,2026-11-02\nbad-row,,\n';
    const r = await fetch(base + '/admin/import', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ csv }), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: base } });
    assert.equal(r.status, 302);
    const all = app.ctx.repo.waitlistAll();
    assert.equal(all[0].email, 'old1@x.com'); // its earlier date puts it first in line
    assert.equal(all[0].store, 'old-one.myshopify.com');
    const out = await (await fetch(base + '/admin/waitlist.csv')).text();
    assert.match(out, /"position","email","store","referral_code"/);
    assert.match(out, /\n"1","old1@x\.com","old-one\.myshopify\.com","[A-Z2-9]{4}","","yes"/);
  });
});

// ---------- HTTP: a real (non-demo) store paying through Shopify ----------
describe('billing with a referral code (Shopify mocked)', () => {
  let app, base, dir, cfg, sent = [];
  const realFetch = globalThis.fetch;
  const SHOP = 'buyer.myshopify.com', B = 'seller-b.myshopify.com';
  before(async () => {
    dir = tmp();
    cfg = { ...config, mock: false, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0', adminToken: 'owner-password-123456',
      billing: { ...billing, foundingLimit: 1 } };
    app = createApp(cfg);
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${app.server.address().port}`; cfg.appUrl = base;
    const repo = app.ctx.repo;
    repo.addWaitlist({ email: 'early@x.com', created_at: '2026-11-01T00:00:00Z' }); // takes the only founding place
    repo.upsertShop(SHOP, { access_token: 't', status: 'active', alert_email: 'buyer@x.com' });
    // Seller B: installed, paying US$29, code BBBB
    repo.upsertShop(B, { access_token: 't', status: 'active', alert_email: 'b@x.com', billing_status: 'active', plan: 'standard', plan_price: 29, referral_code: 'BBBB', billing_started_at: '2026-10-01T00:00:00Z', lang: 'zh-Hant' });
    globalThis.fetch = async (url, opts) => {
      if (!String(url).includes('myshopify.com')) return realFetch(url, opts);
      const body = JSON.parse(opts.body); sent.push(body);
      const data = body.query.includes('appSubscriptionCreate')
        ? { appSubscriptionCreate: { confirmationUrl: 'https://buyer.myshopify.com/confirm', appSubscription: { id: 'gid://shopify/AppSubscription/9' }, userErrors: [] } }
        : { currentAppInstallation: { activeSubscriptions: [{ id: 'gid://shopify/AppSubscription/9', name: 'x', status: 'ACTIVE' }] } };
      return new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  });
  after(() => { globalThis.fetch = realFetch; app.server.close(); rmSync(dir, { recursive: true, force: true }); });
  const cookie = (shop = SHOP) => `si_session=${encodeURIComponent(sign(cfg.sessionSecret, shop))}`;
  const req = (p, body, shop = SHOP) => realFetch(base + p, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', body,
    headers: { Cookie: cookie(shop), Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' } });

  test('the plan page offers a code box at US$29', async () => {
    const html = await (await req('/billing/start')).text();
    assert.match(html, /US\$29/); assert.match(html, /name="code"/);
  });

  test('a bad code is refused before anything goes to Shopify', async () => {
    const r = await req('/billing/start', 'code=QQQQ');
    assert.equal(r.headers.get('location'), '/billing/start');
    assert.equal(sent.length, 0);
  });

  test('a good code subscribes at US$25 with the 30-day trial, and the price sticks after approval', async () => {
    const code = app.ctx.repo.waitlistAll()[0].code;
    const r = await req('/billing/start', `code=${code}`);
    assert.equal(r.headers.get('location'), 'https://buyer.myshopify.com/confirm');
    const v = sent.at(-1).variables;
    assert.equal(v.name, 'SyncInbox — referred'); assert.equal(v.trialDays, 30);
    assert.match(JSON.stringify(v.lineItems), /"amount":25\b/);
    await req('/billing/callback');
    const s = app.ctx.repo.getShop(SHOP);
    assert.deepEqual([s.billing_status, s.plan, s.plan_price, s.referred_by], ['active', 'referral', 25, code]);
    assert.match(s.referral_code, CODE_RE); // and now the buyer has a code to share too
  });

  test("A uses B's code: A pays US$25, B is emailed and can lower to US$26 in Settings", async () => {
    const before = sent.length;
    app.ctx.repo.updateShop(SHOP, { billing_status: 'none', billing_started_at: null, plan: null, plan_price: null, referred_by: null });
    await req('/billing/start', 'code=bbbb');
    assert.match(JSON.stringify(sent.at(-1).variables.lineItems), /"amount":25\b/);
    await req('/billing/callback');
    assert.equal(app.ctx.repo.getShop(SHOP).referred_by, 'BBBB');
    // B gets an email in B's language
    const box = path.join(dir, 'outbox');
    const mails = existsSync(box) ? readdirSync(box).map((f) => readFileSync(path.join(box, f), 'utf8')).filter((m) => m.includes('To: b@x.com')) : [];
    assert.equal(mails.length, 1);
    assert.match(mails[0], /US\$29 降到 US\$26/);
    assert.match(mails[0], /\/app\/settings/);
    // B's settings offer the lower price
    const html = await (await req('/app/settings', undefined, B)).text();
    assert.match(html, /US\$26/); assert.match(html, /action="\/app\/plan\/update"/);
    // B approves: Shopify is asked for US$26, and after approval B is on the referrer plan
    const r = await req('/app/plan/update', '', B);
    assert.equal(r.headers.get('location'), 'https://buyer.myshopify.com/confirm');
    const v = sent.at(-1).variables;
    assert.equal(v.name, 'SyncInbox — referrer'); assert.match(JSON.stringify(v.lineItems), /"amount":26\b/);
    assert.ok(v.trialDays === 0, 'B already used the free trial'); // started 2026-10-01
    await req('/billing/callback', undefined, B);
    const b = app.ctx.repo.getShop(B);
    assert.deepEqual([b.plan, b.plan_price], ['referrer', 26]);
    assert.ok(sent.length > before);
    // nothing more to offer now
    assert.doesNotMatch(await (await req('/app/settings', undefined, B)).text(), /action="\/app\/plan\/update"/);
  });

  test('owner page needs the password', async () => {
    assert.doesNotMatch(await (await realFetch(base + '/admin')).text(), /early@x\.com/);
    const bad = await realFetch(base + '/admin/login', { method: 'POST', redirect: 'manual', body: 'token=nope', headers: { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.match(bad.headers.get('set-cookie'), /si_flash/);
    const ok = await realFetch(base + '/admin/login', { method: 'POST', redirect: 'manual', body: 'token=owner-password-123456', headers: { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' } });
    const c = ok.headers.get('set-cookie').match(/si_admin=[^;]+/)[0];
    const html = await (await realFetch(base + '/admin', { headers: { Cookie: c } })).text();
    assert.match(html, /early@x\.com/); assert.match(html, /buyer\.myshopify\.com|Referral/);
    assert.equal((await realFetch(base + '/admin/waitlist.csv', { redirect: 'manual' })).status, 302);
  });
});
