// SyncInbox web server: Shopify install, inbox, actions, QuickBooks connect, billing, webhooks.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config as defaultConfig, configProblems, configWarnings } from './config.js';
import { openRepo } from './db.js';
import { makeAdapters } from './adapters.js';
import { runCheck, tick } from './sync.js';
import * as shopify from './shopify.js';
import * as qb from './quickbooks.js';
import { TYPES } from './reconcile.js';
import { toCsv, fmtMoney, safeEqual, hmacHex } from './util.js';
import { esc, parseCookies, cookie, sign, unsign, readBody, send, redirect } from './web.js';
import * as V from './views.js';
import { t, tx, normLang, fromAcceptLanguage } from './i18n.js';
import { decidePlan, codeProblem } from './plans.js';
import { normalizeCode, normalizeStore, normalizeEmail } from './pricing.js';
import { parseCsv } from './util.js';
import { sendEmail, referrerEmail } from './email.js';

const LANG_MENU_JS = readFileSync(new URL('../public/lang-menu.js', import.meta.url));
const EMBED_JS = readFileSync(new URL('../public/embed.js', import.meta.url));
const PRIVACY_HTML = readFileSync(new URL('../public/privacy.html', import.meta.url));
const TERMS_HTML = readFileSync(new URL('../public/terms.html', import.meta.url));

const DEMO_SHOP = 'demo-store.myshopify.com';

export function createApp(cfg = defaultConfig) {
  const repo = openRepo(cfg.dataDir, cfg.sessionSecret);
  const adapters = makeAdapters(cfg, repo);
  const ctx = { cfg, repo, adapters };
  const secure = cfg.appUrl.startsWith('https://');

  // Inside the Shopify admin the signed-in store comes from App Bridge's ID token; elsewhere from our cookie.
  const session = (req) => (req.embedded ? req.idShop : unsign(cfg.sessionSecret, parseCookies(req).si_session));
  const setSession = (shop) => cookie('si_session', sign(cfg.sessionSecret, shop), { maxAge: 60 * 60 * 24 * 30, secure });
  // A flash message is an English key + vars; it is translated when the next page is shown.
  const flashCookie = (kind, msg) => cookie('si_flash', JSON.stringify({ kind, ...(typeof msg === 'string' ? { key: msg } : msg) }), { maxAge: 60, secure });
  // In the admin's iframe cookies may be blocked, so the message rides along in the address, signed and short-lived.
  const flashParam = (kind, msg) => sign(cfg.sessionSecret, Buffer.from(JSON.stringify({ kind, at: Date.now(), ...(typeof msg === 'string' ? { key: msg } : msg) })).toString('base64url'));
  const readFlash = (req) => {
    const q = new URL(req.url, cfg.appUrl).searchParams.get('flash');
    if (q) {
      try {
        const f = JSON.parse(Buffer.from(unsign(cfg.sessionSecret, q) || '', 'base64url').toString() || 'null');
        return f && Date.now() - f.at < 120_000 ? f : null;
      } catch { return null; }
    }
    try { return JSON.parse(parseCookies(req).si_flash || 'null'); } catch { return null; }
  };
  const page = (req, res, title, body, opts = {}, status = 200) => {
    const flash = readFlash(req);
    const cookieFlash = flash && !new URL(req.url, cfg.appUrl).searchParams.get('flash');
    send(res, status, V.layout(title, body, { mock: cfg.mock, flash, lang: req.lang, url: req.url, embedKey: req.embedded ? cfg.shopify.apiKey : '', ...opts }),
      cookieFlash ? { 'Set-Cookie': cookie('si_flash', '', { maxAge: 0 }) } : {});
  };
  // msg: an English key, { key, vars }, or { text } for text that came from elsewhere.
  const back = (res, kind, msg, to = '/app') => {
    if (!res.embedQuery) return redirect(res, to, { 'Set-Cookie': flashCookie(kind, msg) });
    const u = new URL(to, 'http://x'); u.searchParams.set('flash', flashParam(kind, msg));
    redirect(res, u.pathname + u.search);
  };
  const errPage = (req, res, title, text, status, opts = {}) => page(req, res, title === 'Not found' ? 'Not found' : 'Error', V.errorPage(title, text, req.lang), opts, status);

  // Language: ?lang=… (also zh-TW / zh-CN) → cookie → the browser's Accept-Language → English.
  function pickLang(req, url) {
    const q = normLang(url.searchParams.get('lang'));
    if (q) { req.langChosen = true; return q; }
    // The Shopify admin passes the seller's admin language as ?locale=…
    const loc = normLang(url.searchParams.get('locale'));
    if (loc) { req.langFromAdmin = true; return loc; }
    return normLang(parseCookies(req).si_lang) || fromAcceptLanguage(req.headers['accept-language']) || 'en';
  }

  async function ensureDemoShop() {
    if (!repo.getShop(DEMO_SHOP)) {
      repo.upsertShop(DEMO_SHOP, { access_token: 'demo', status: 'active', alert_email: 'you@example.com', billing_status: 'active' });
      // Sample waitlist so the owner stats page and referral codes have something to show.
      // Another seller's code to try in Settings: K7MQ.
      const sample = [['maya@candleco.com', 'candle-co', 'reddit-shopify', 'QuickBooks Online', '100–500', 'Yes'],
        ['li@teahouse.tw', 'teahouse-tw', 'facebook', 'Spreadsheet / CSV', 'Under 100', 'Not sure'],
        ['sam@gearbox.com', null, 'reddit-quickbooks', 'QuickBooks Online', '500–2,000', 'Yes']];
      sample.forEach(([email, store, source, tool, orders, pay], i) => repo.addWaitlist({ email, store: store && `${store}.myshopify.com`, source,
        accounting_tool: tool, orders_per_month: orders, would_pay: pay, page_language: 'en', created_at: new Date(Date.now() - (5 - i) * 86400_000).toISOString() }));
      repo.db.prepare("UPDATE waitlist SET code = 'K7MQ' WHERE email = 'maya@candleco.com'").run();
      await runCheck(ctx, DEMO_SHOP);
    }
  }

  // Returns the signed-in, installed, paid-up shop — or handles the redirect and returns null.
  const shopFromQuery = (req) => {
    const v = (new URL(req.url, cfg.appUrl).searchParams.get('shop') || '').trim().toLowerCase();
    return shopify.isValidShop(v) ? v : null;
  };

  // Embedded page opened without a valid ID token: a GET gets a tiny page that asks App Bridge for one and reloads;
  // a POST is answered the way App Bridge expects, so it retries with a fresh token.
  function needToken(req, res) {
    const url = new URL(req.url, cfg.appUrl);
    const shop = res.embedShop;
    if (req.method !== 'GET') { res.writeHead(401, { 'X-Shopify-Retry-Invalid-Session-Request': '1' }); return res.end(); }
    if (!shop || url.searchParams.get('bounced')) return errPage(req, res, 'Sign-in failed', 'Please open SyncInbox again from your Shopify admin.', 401);
    send(res, 200, V.bouncePage(cfg.shopify.apiKey, shopify.adminAppUrl(cfg, shop, url.searchParams.get('host')), req.lang));
  }

  // Save a store's Shopify token (from the install redirect or from an ID-token exchange).
  async function saveInstall(shop, tok, lang) {
    const info = await shopify.shopInfo(cfg, shop, tok.access_token).catch((e) => { console.error('[shopInfo]', e.message); return {}; });
    const existing = repo.getShop(shop);
    repo.upsertShop(shop, {
      access_token: tok.access_token, shop_refresh_token: tok.refresh_token, shop_expires_at: tok.expires_at, shop_refresh_expires_at: tok.refresh_expires_at,
      scope: tok.scope, status: 'active', lang,
      alert_email: existing?.alert_email || info.email || null,
    });
    repo.log(shop, '-', 'installed', 'App installed');
    return existing;
  }

  // Shopify installed the app (managed install) before the first page: trade the ID token for an access token.
  async function installFromIdToken(req, res) {
    let tok;
    try { tok = await shopify.exchangeIdToken(cfg, req.idShop, req.idToken); } catch (err) {
      if (!(err instanceof shopify.ShopifyAuthError)) throw err;
      console.error(`[token exchange ${req.idShop}]`, err.message);
      req.idShop = null; // stale token: get a fresh one
      needToken(req, res); return null;
    }
    await saveInstall(req.idShop, tok, req.lang);
    return repo.getShop(req.idShop);
  }

  async function requireShop(req, res, { billing = true } = {}) {
    let shop;
    if (cfg.mock) { await ensureDemoShop(); shop = repo.getShop(DEMO_SHOP); } else if (req.embedded) {
      if (!req.idShop) { needToken(req, res); return null; }
      shop = repo.getShop(req.idShop);
      if (!shop || shop.status !== 'active' || !shop.shop_refresh_token) { shop = await installFromIdToken(req, res); if (!shop) return null; }
      // The seller approved (or declined) a charge in the admin, which sends them back here rather than to /billing/callback.
      if (billing && cfg.billing.required && (shop.billing_status !== 'active' || shop.pending_plan)) {
        shop = await settleBilling(shop);
        if (shop.billing_status !== 'active') { redirect(res, '/billing/start'); return null; }
      }
      // No ?lang= or ?locale=: keep the language saved for this store.
      if (!req.langChosen && !req.langFromAdmin && shop.lang) req.lang = shop.lang;
    } else {
      const name = session(req);
      shop = name && repo.getShop(name);
      // Shopify opens the app with ?shop=…: (re)install for that store if it isn't the signed-in one.
      const wanted = shopFromQuery(req);
      if (wanted && (!shop || shop.shop !== wanted || shop.status !== 'active')) { redirect(res, `/auth?shop=${encodeURIComponent(wanted)}`); return null; }
      if (!shop || shop.status !== 'active') { redirect(res, '/'); return null; }
      if (cfg.billing.required && shop.billing_status !== 'active') { redirect(res, '/billing/start'); return null; }
    }
    // Alert emails follow the language last used in the app.
    if (shop.lang !== req.lang) { repo.updateShop(shop.shop, { lang: req.lang }); shop = { ...shop, lang: req.lang }; }
    return shop;
  }

  // Cross-site form posts are refused (cookies are also SameSite=Lax).
  const sameOrigin = (req) => !req.headers.origin || req.headers.origin === new URL(cfg.appUrl).origin;

  const routes = [];
  const on = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

  // ---- install & auth ----
  on('GET', '/', async (req, res, url) => {
    if (cfg.mock) return redirect(res, '/app');
    if (req.embedded) return redirect(res, '/app' + url.search);
    const wanted = shopFromQuery(req);
    if (wanted && session(req) !== wanted) return redirect(res, `/auth?shop=${encodeURIComponent(wanted)}`);
    if (session(req) && repo.getShop(session(req))?.status === 'active') return redirect(res, '/app');
    page(req, res, 'Install', V.installPage(configProblems(cfg), req.lang));
  });

  on('GET', '/auth', async (req, res, url) => {
    const shop = (url.searchParams.get('shop') || '').trim().toLowerCase();
    if (!shopify.isValidShop(shop)) return errPage(req, res, 'Invalid store address', 'Use your-store.myshopify.com.', 400);
    const state = randomBytes(16).toString('hex');
    redirect(res, shopify.buildAuthUrl(cfg, shop, state), { 'Set-Cookie': cookie('si_state', state, { maxAge: 600, secure }) });
  });

  on('GET', '/auth/callback', async (req, res, url) => {
    const p = url.searchParams;
    const shop = p.get('shop') || '';
    if (!shopify.isValidShop(shop) || !shopify.verifyOAuthQuery(p, cfg.shopify.apiSecret) || p.get('state') !== parseCookies(req).si_state) {
      return errPage(req, res, 'Install failed', 'The request could not be verified. Please start the install again from Shopify.', 400);
    }
    const tok = await shopify.exchangeCode(cfg, shop, p.get('code'));
    const existing = await saveInstall(shop, tok, req.lang);
    redirect(res, cfg.billing.required && existing?.billing_status !== 'active' ? '/billing/start' : '/app', { 'Set-Cookie': [setSession(shop), cookie('si_state', '', { maxAge: 0 })] });
  });

  // ---- billing (Shopify collects the subscription) ----
  const priceOf = (plan) => ({ founding: cfg.billing.foundingPrice, referral: cfg.billing.referralPrice, referrer: cfg.billing.referrerPrice, standard: cfg.billing.price }[plan] ?? cfg.billing.price);
  // Billing pages: the signed-in store, without the "must be paid up" check. Responds itself and returns null otherwise.
  const billingShop = async (req, res) => {
    if (req.embedded) return requireShop(req, res, { billing: false });
    const name = session(req), shop = name && repo.getShop(name);
    if (!shop) redirect(res, '/');
    return shop || null;
  };
  // Free days left: a new store gets the full trial; a store that switches plans keeps only what is left.
  const trialLeft = (shop) => {
    if (!shop.billing_started_at) return cfg.billing.trialDays;
    const used = (Date.now() - Date.parse(shop.billing_started_at)) / 86400_000;
    return Math.max(0, Math.ceil(cfg.billing.trialDays - used));
  };
  // A store installed before Shopify required expiring tokens: authorize again to get one.
  const reauthorize = (res, shop, err) => {
    if (!(err instanceof shopify.ShopifyAuthError) || shop.shop_refresh_token) throw err;
    console.error(`[reauthorize ${shop.shop}]`, err.message);
    redirect(res, `/auth?shop=${encodeURIComponent(shop.shop)}`);
  };
  async function subscribe(req, res, shop, plan) {
    let r;
    try {
      const token = await adapters.shopToken(shop);
      // Development stores can only approve test charges.
      const dev = await shopify.isDevStore(cfg, shop.shop, token).catch(() => false);
      repo.updateShop(shop.shop, { dev_store: dev ? 1 : 0, dev_checked: 1 });
      const test = cfg.billing.test || dev;
      const returnUrl = req.embedded ? shopify.adminAppUrl(cfg, shop.shop, new URL(req.url, cfg.appUrl).searchParams.get('host')) : undefined;
      r = await shopify.createSubscription(cfg, shop.shop, token, { price: plan.price, plan: plan.plan, trialDays: trialLeft(shop), test, ...(returnUrl ? { returnUrl } : {}) });
    } catch (err) { return reauthorize(res, shop, err); }
    repo.updateShop(shop.shop, { subscription_id: r.appSubscription?.id || shop.subscription_id || null, pending_plan: plan.plan, pending_referred_by: plan.referredBy,
      ...(shop.billing_status === 'active' ? {} : { billing_status: 'pending' }) });
    // The approval page can't open inside the admin's frame: send the whole tab there.
    if (req.embedded) return send(res, 200, V.topGoPage(cfg.shopify.apiKey, r.confirmationUrl, req.lang));
    redirect(res, r.confirmationUrl);
  }

  // Record the subscription Shopify reports. Returns the updated store and, if the price changed, the old plan.
  async function applySubscription(shop, sub) {
    const plan = shop.pending_plan || shop.plan || 'standard';
    const switching = shop.billing_status === 'active' && shop.plan && shop.plan !== plan;
    repo.updateShop(shop.shop, { billing_status: 'active', subscription_id: sub.id, plan, plan_price: priceOf(plan),
      referred_by: shop.pending_referred_by || shop.referred_by || null, pending_plan: null, pending_referred_by: null,
      billing_started_at: shop.billing_started_at || new Date().toISOString() });
    repo.ensureShopCode(shop.shop);
    const usedCode = shop.pending_referred_by || shop.referred_by;
    if (usedCode && !shop.billing_started_at) await notifyReferrer(usedCode, shop.shop);
    if (switching) repo.log(shop.shop, '-', 'plan-changed', `${shop.plan} → ${plan}`);
    return { shop: repo.getShop(shop.shop), switching, plan };
  }

  // Embedded: after the approval page, check what Shopify has. A declined change keeps the current plan.
  async function settleBilling(shop) {
    const sub = await shopify.activeSubscription(cfg, shop.shop, await adapters.shopToken(shop));
    if (sub && (shop.billing_status !== 'active' || sub.id === shop.subscription_id)) return (await applySubscription(shop, sub)).shop;
    if (shop.pending_plan) repo.updateShop(shop.shop, { pending_plan: null, pending_referred_by: null, ...(sub ? { subscription_id: sub.id } : {}) });
    return repo.getShop(shop.shop);
  }

  on('GET', '/billing/start', async (req, res) => {
    const shop = await billingShop(req, res); if (!shop) return;
    const plan = decidePlan(repo, cfg, shop);
    page(req, res, 'Billing', V.billingPage(plan, { lang: req.lang, trialDays: trialLeft(shop), referralPrice: cfg.billing.referralPrice,
      standardPrice: cfg.billing.price, codeAllowed: plan.plan === 'standard' || plan.plan === 'referrer' }));
  });

  on('POST', '/billing/start', async (req, res) => {
    const shop = await billingShop(req, res); if (!shop) return;
    const code = (new URLSearchParams((await readBody(req)).toString()).get('code') || '').trim();
    if (code) {
      const problem = codeProblem(repo, code, { shop: shop.shop, email: shop.alert_email });
      if (problem) return back(res, 'err', problem, '/billing/start');
    }
    await subscribe(req, res, shop, decidePlan(repo, cfg, shop, { code }));
  });

  on('GET', '/billing/callback', async (req, res) => {
    const shop = await billingShop(req, res); if (!shop) return;
    let sub;
    try { sub = await shopify.activeSubscription(cfg, shop.shop, await adapters.shopToken(shop)); } catch (err) { return reauthorize(res, shop, err); }
    if (!sub) return page(req, res, 'Billing', V.errorPage('Subscription not active', 'The subscription was not approved. You can try again any time.', req.lang));
    const { switching, plan } = await applySubscription(shop, sub);
    if (switching) return back(res, 'ok', { key: 'Your price is now US${price}/month.', vars: { price: priceOf(plan) } }, '/app/settings');
    back(res, 'ok', 'Subscription active. Next: connect QuickBooks.', '/app');
  });

  // ---- QuickBooks connect ----
  on('GET', '/qb/connect', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    if (cfg.mock) return back(res, 'info', 'Demo mode uses sample QuickBooks data.');
    const state = randomBytes(16).toString('hex');
    // Opened as the whole tab (QuickBooks can't be framed). The callback finds the store from these cookies,
    // since it arrives without an ID token, and returns to the admin if the seller started there.
    const host = req.embedded ? new URL(req.url, cfg.appUrl).searchParams.get('host') || '-' : '';
    redirect(res, await qb.buildAuthUrl(cfg, state), { 'Set-Cookie': [cookie('si_qbstate', state, { maxAge: 600, secure }),
      cookie('si_qbshop', sign(cfg.sessionSecret, shop.shop), { maxAge: 600, secure }), cookie('si_qbhost', host, { maxAge: host ? 600 : 0, secure })] });
  });

  on('GET', '/qb/callback', async (req, res, url) => {
    const ck = parseCookies(req);
    const fromCookie = !cfg.mock && unsign(cfg.sessionSecret, ck.si_qbshop);
    const shop = fromCookie ? repo.getShop(fromCookie) : await requireShop(req, res);
    if (!shop) return fromCookie ? redirect(res, '/') : undefined;
    const clear = [cookie('si_qbstate', '', { maxAge: 0 }), cookie('si_qbshop', '', { maxAge: 0 }), cookie('si_qbhost', '', { maxAge: 0 })];
    // Started in the Shopify admin: go back there (the inbox shows the first check's results).
    const done = (kind, msg, to = '/app') => (ck.si_qbhost
      ? redirect(res, shopify.adminAppUrl(cfg, shop.shop, ck.si_qbhost === '-' ? '' : ck.si_qbhost), { 'Set-Cookie': clear })
      : redirect(res, to, { 'Set-Cookie': [...clear, flashCookie(kind, msg)] }));
    const p = url.searchParams;
    if (!p.get('code') || p.get('state') !== ck.si_qbstate) return done('err', 'QuickBooks connection could not be verified. Please try again.', '/app/settings');
    const t = await qb.exchangeCode(cfg, p.get('code'));
    repo.updateShop(shop.shop, { qb_realm_id: p.get('realmId'), qb_access_token: t.accessToken, qb_refresh_token: t.refreshToken, qb_expires_at: t.expiresAt, connection_error: null, connection_alerted: 0 });
    repo.log(shop.shop, '-', 'quickbooks-connected', `Company ${p.get('realmId')}`);
    const r = await runCheck(ctx, shop.shop).catch((e) => ({ error: e.message }));
    done(r.error ? 'err' : 'ok', r.error ? { text: r.error } : { key: r.opened === 1 ? 'QuickBooks connected. First check done: {n} problem found.' : 'QuickBooks connected. First check done: {n} problems found.', vars: { n: r.opened } });
  });

  // ---- inbox ----
  on('GET', '/app', async (req, res, url) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const status = ['open', 'resolved', 'ignored'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'open';
    const type = TYPES[url.searchParams.get('type')] ? url.searchParams.get('type') : '';
    const body = (shop.connection_error ? `<p class="notice err" role="alert">${esc(tx(req.lang, shop.connection_error))} <a href="/app/settings">${esc(t(req.lang, 'Fix it'))}</a></p>` : '') + V.inboxPage({ lang: req.lang,
      shop: shop.shop, status, type, items: repo.listExceptions(shop.shop, { status, type: type || undefined }),
      counts: repo.countOpen(shop.shop), booksConnected: adapters.books.connected(shop), lastCheck: shop.last_check_at,
    });
    page(req, res, 'Inbox', body, { shop: shop.shop, active: 'inbox' });
  });

  on('POST', '/app/check', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const r = await runCheck(ctx, shop.shop);
    if (r.needsBooks) return back(res, 'info', 'Connect QuickBooks first.');
    if (r.error) return back(res, 'err', { text: r.error });
    back(res, 'ok', { key: 'Checked {orders} orders: {opened} new, {resolved} fixed.', vars: r });
  });

  on('GET', '/app/export.csv', async (req, res, url) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const status = ['open', 'resolved', 'ignored'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'open';
    const type = TYPES[url.searchParams.get('type')] ? url.searchParams.get('type') : undefined;
    const L = req.lang;
    const label = (code) => TYPES[code]?.label || code;
    const STATUS = { open: 'Open', resolved: 'Resolved', ignored: 'Ignored' };
    const rows = repo.listExceptions(shop.shop, { status, type }).map((x) => {
      const o = repo.getOrder(shop.shop, x.order_id) || {};
      return [x.order_name, String(o.created_at || '').slice(0, 10), fmtMoney(o.total_cents ?? x.amount_cents, x.currency),
        fmtMoney(o.tax_cents ?? 0, x.currency), fmtMoney(o.discount_cents ?? 0, x.currency), t(L, label(x.type)),
        tx(L, x.detail, label), tx(L, x.fix), t(L, STATUS[x.status] || x.status), String(x.first_seen_at).slice(0, 19)];
    });
    const head = ['order', 'order_date', 'shopify_total', 'shopify_tax', 'discount', 'exception', 'detail', 'suggested_fix', 'status', 'first_seen_utc'].map((h) => t(L, h));
    const csv = toCsv([head, ...rows]);
    // The UTF-8 BOM below makes Excel open Chinese, Japanese and Korean text correctly.
    // File name stays ASCII (some browsers rename non-ASCII names to "download"); the language code is added.
    const name = `syncinbox-${status}-exceptions${L === 'en' ? '' : '-' + L}.csv`;
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` });
    res.end('\ufeff' + csv);
  });

  // ---- exception actions ----
  const withException = (fn) => async (req, res, url, params) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const x = repo.getException(shop.shop, Number(params.id));
    if (!x) return errPage(req, res, 'Not found', 'That exception no longer exists.', 404, { shop: shop.shop });
    return fn(req, res, shop, x);
  };

  on('POST', '/app/exceptions/:id/retry', withException(async (req, res, shop, x) => {
    if (x.type !== 'missing' || x.status !== 'open') return back(res, 'err', 'Retry sync only applies to open missing orders.');
    const order = repo.getOrder(shop.shop, x.order_id);
    try {
      const id = await adapters.books.createReceipt(shop, order);
      repo.log(shop.shop, x.order_id, 'retry', `Posted ${id} for ${fmtMoney(order.total_cents, order.currency)}`);
    } catch (err) {
      repo.log(shop.shop, x.order_id, 'retry-failed', err.message);
      return back(res, 'err', { key: "Couldn't post order {name}: {error}", vars: { name: x.order_name, error: err.message } });
    }
    await runCheck(ctx, shop.shop);
    const now = repo.getException(shop.shop, x.id);
    back(res, now.status === 'resolved' ? 'ok' : 'info', { key: now.status === 'resolved'
      ? 'Order {name} is now in your books.' : 'Order {name} was posted, but the check still sees a problem. See its history.', vars: { name: x.order_name } });
  }));

  on('GET', '/app/exceptions/:id/void', withException(async (req, res, shop, x) => {
    const entries = JSON.parse(x.entry_ids || '[]');
    if (x.type !== 'duplicate' || x.status !== 'open' || entries.length < 2) return back(res, 'err', 'Nothing to void for this item.');
    page(req, res, 'Void duplicate', V.voidPage(x, entries, req.lang), { shop: shop.shop });
  }));

  on('POST', '/app/exceptions/:id/void', withException(async (req, res, shop, x) => {
    const form = new URLSearchParams((await readBody(req)).toString());
    const entries = JSON.parse(x.entry_ids || '[]');
    if (form.get('confirm') !== 'yes' || x.type !== 'duplicate' || entries.length < 2) return back(res, 'err', 'Nothing was voided.');
    // Try every extra copy: one that can't be voided doesn't stop the others.
    let done = 0; const failed = [];
    for (const id of entries.slice(1)) {
      try {
        const how = await adapters.books.voidEntry(shop, id);
        repo.log(shop.shop, x.order_id, 'void', how === 'deleted' ? `Deleted duplicate ${id} (QuickBooks wouldn't void it)` : `Voided duplicate ${id}`);
        done++;
      } catch (err) {
        repo.log(shop.shop, x.order_id, 'void-failed', `${id}: ${err.message}${err.why ? ` [${err.why}]` : ''}`);
        failed.push({ id, error: err.message });
      }
    }
    if (done) await runCheck(ctx, shop.shop);
    if (failed.length) return back(res, 'err', { key: "Couldn't void {id}: {error}", vars: { id: failed.map((f) => f.id).join(', '), error: failed[0].error } });
    back(res, 'ok', { key: done === 1 ? 'Removed {n} duplicate of order {name}.' : 'Removed {n} duplicates of order {name}.', vars: { n: done, name: x.order_name } });
  }));

  const setStatus = (status, label, resolution) => withException(async (req, res, shop, x) => {
    repo.setExceptionStatus(x.id, status, resolution);
    repo.log(shop.shop, x.order_id, label, `${x.type}${resolution ? ': ' + resolution : ''}`);
    back(res, 'ok', { key: `Order {name}: ${label}.`, vars: { name: x.order_name } });
  });
  on('POST', '/app/exceptions/:id/resolve', setStatus('resolved', 'marked fixed', 'Marked fixed by you (the next check will confirm)'));
  on('POST', '/app/exceptions/:id/ignore', setStatus('ignored', 'ignored', 'Ignored by you'));
  on('POST', '/app/exceptions/:id/reopen', setStatus('open', 'reopened', null));

  on('GET', '/app/orders/:orderId', async (req, res, url, params) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const orderId = decodeURIComponent(params.orderId);
    page(req, res, 'Order history', V.historyPage(repo.getOrder(shop.shop, orderId), orderId, repo.exceptionsForOrder(shop.shop, orderId), repo.historyFor(shop.shop, orderId), req.lang), { shop: shop.shop });
  });

  // ---- settings ----
  on('GET', '/app/settings', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    repo.ensureShopCode(shop.shop);
    const fresh = repo.getShop(shop.shop);
    page(req, res, 'Settings', V.settingsPage(fresh, { mock: cfg.mock, price: cfg.billing.price, lang: req.lang, plan: currentPlan(fresh),
      siteUrl: cfg.siteUrl, referralPrice: cfg.billing.referralPrice, referrerPrice: cfg.billing.referrerPrice, better: betterPlan(fresh) }), { shop: shop.shop, active: 'settings' });
  });
  on('POST', '/app/settings', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const form = new URLSearchParams((await readBody(req)).toString());
    const email = (form.get('alert_email') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back(res, 'err', 'Please enter a valid email.', '/app/settings');
    repo.updateShop(shop.shop, { alert_email: email, alert_mode: form.get('alert_mode') === 'instant' ? 'instant' : 'daily' });
    back(res, 'ok', 'Settings saved.', '/app/settings');
  });

  // The plan Shopify is billing; demo mode and stores not yet billed show what they would get.
  function currentPlan(shop) {
    if (shop.plan && shop.billing_status === 'active' && !cfg.mock) return { plan: shop.plan, price: shop.plan_price ?? priceOf(shop.plan), referredBy: shop.referred_by };
    const p = decidePlan(repo, cfg, shop);
    return cfg.mock && shop.plan ? { plan: shop.plan, price: priceOf(shop.plan), referredBy: shop.referred_by } : p;
  }

  // B's code was used by a store that just subscribed: if B is paying more than the referrer price, tell B.
  async function notifyReferrer(code, fromShop) {
    const b = repo.shopForCode(code);
    if (!b || b.shop === fromShop || b.status !== 'active' || b.billing_status !== 'active') return;
    const now = currentPlan(b), next = decidePlan(repo, cfg, b);
    if (next.price >= now.price) return;
    repo.log(b.shop, '-', 'price-drop-offered', `${now.price} → ${next.price}`);
    if (b.alert_email) await sendEmail(cfg, { to: b.alert_email, ...referrerEmail(cfg, b, { code, from: now.price, to: next.price }) }).catch((e) => console.error('[email] referrer notice failed:', e.message));
  }
  // A lower price the store now qualifies for (e.g. someone used its code), or null.
  function betterPlan(shop) {
    const now = currentPlan(shop), next = decidePlan(repo, cfg, shop);
    return next.price < now.price ? next : null;
  }
  on('POST', '/app/plan/update', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const next = betterPlan(shop);
    if (!next) return back(res, 'info', 'You already have the lowest price you qualify for.', '/app/settings');
    if (cfg.mock || !cfg.billing.required) {
      repo.updateShop(shop.shop, { plan: next.plan, plan_price: next.price, referred_by: next.referredBy || shop.referred_by || null });
      repo.log(shop.shop, '-', 'plan-changed', `${currentPlan(shop).plan} → ${next.plan}`);
      return back(res, 'ok', { key: 'Your price is now US${price}/month.', vars: { price: next.price } }, '/app/settings');
    }
    await subscribe(req, res, shop, next); // Shopify asks the seller to approve the lower price
  });

  on('POST', '/app/referral', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const code = (new URLSearchParams((await readBody(req)).toString()).get('code') || '').trim();
    const problem = codeProblem(repo, code, { shop: shop.shop, email: shop.alert_email });
    if (problem) return back(res, 'err', problem, '/app/settings');
    const now = currentPlan(shop);
    const next = decidePlan(repo, cfg, shop, { code });
    if (next.plan !== 'referral' || next.price >= now.price) return back(res, 'info', 'You already have the lowest price, so a referral code would not lower it.', '/app/settings');
    if (cfg.mock || !cfg.billing.required) {
      repo.updateShop(shop.shop, { plan: 'referral', plan_price: next.price, referred_by: next.referredBy });
      repo.log(shop.shop, '-', 'plan-changed', `${now.plan} → referral (${next.referredBy})`);
      await notifyReferrer(next.referredBy, shop.shop);
      return back(res, 'ok', { key: 'Your price is now US${price}/month.', vars: { price: next.price } }, '/app/settings');
    }
    await subscribe(req, res, shop, next); // the seller approves the new price in Shopify
  });

  // ---- waitlist signups from the landing page ----
  const hits = new Map(); // simple rate limit: 20 signups per 10 minutes per address
  const limited = (req) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now(), list = (hits.get(ip) || []).filter((at) => now - at < 600_000);
    list.push(now); hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    return list.length > 20;
  };
  const cors = () => ({ 'Access-Control-Allow-Origin': cfg.siteUrl ? new URL(cfg.siteUrl).origin : '*', Vary: 'Origin' });
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...cors() }); res.end(JSON.stringify(body)); };

  on('OPTIONS', '/api/waitlist', async (req, res) => { res.writeHead(204, { ...cors(), 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }); res.end(); });
  on('POST', '/api/waitlist', async (req, res) => {
    if (limited(req)) return json(res, 429, { ok: false, error: 'Too many signups from your connection. Please try again in a few minutes.' });
    const f = new URLSearchParams((await readBody(req, 20_000)).toString());
    if (f.get('_gotcha')) return json(res, 200, { ok: true }); // a bot filled the hidden field
    const email = normalizeEmail(f.get('email'));
    if (!email) return json(res, 400, { ok: false, error: 'Please enter a valid email so we can reach you.' });
    const storeIn = (f.get('store') || '').trim();
    const store = storeIn ? normalizeStore(storeIn) : null;
    if (storeIn && !store) return json(res, 400, { ok: false, error: "Please enter your store's myshopify.com address, e.g. your-store.myshopify.com." });
    const codeIn = (f.get('referral_code') || '').trim();
    if (codeIn) {
      const problem = codeProblem(repo, codeIn, { shop: store, email });
      if (problem) return json(res, 400, { ok: false, error: problem });
    }
    const cut = (k) => (f.get(k) || '').trim().slice(0, 300) || null;
    const w = repo.addWaitlist({ email, store, referred_by: normalizeCode(codeIn), source: cut('source'), page_language: cut('page_language'),
      accounting_tool: cut('accounting_tool'), orders_per_month: cut('orders_per_month'), would_pay: cut('would_pay_29'), pain: cut('biggest_sync_headache') });
    const position = repo.waitlistPosition(w.id);
    const founding = repo.foundingIds(cfg.billing.foundingLimit).has(w.id);
    const price = founding ? cfg.billing.foundingPrice : w.referred_by ? cfg.billing.referralPrice : cfg.billing.price;
    json(res, 200, { ok: true, code: w.code, position, founding, referredBy: w.referred_by, price, existed: w.existed,
      shareUrl: cfg.siteUrl ? `${cfg.siteUrl}/?code=${w.code}` : null });
  });

  // ---- owner's stats page ----
  const isAdmin = (req) => cfg.mock || (!!cfg.adminToken && unsign(cfg.sessionSecret, parseCookies(req).si_admin) === 'admin');
  on('GET', '/admin', async (req, res) => {
    if (!isAdmin(req)) return page(req, res, 'Owner stats', V.adminLoginPage(req.lang, !!cfg.adminToken));
    if (cfg.mock) await ensureDemoShop();
    page(req, res, 'Owner stats', V.adminPage(ownerStats(), { lang: req.lang, mock: cfg.mock }));
  });
  on('POST', '/admin/login', async (req, res) => {
    const token = new URLSearchParams((await readBody(req)).toString()).get('token') || '';
    if (!cfg.adminToken || !safeEqual(hmacHex(cfg.sessionSecret, 'admin:' + token), hmacHex(cfg.sessionSecret, 'admin:' + cfg.adminToken))) {
      await new Promise((r) => setTimeout(r, 400));
      return back(res, 'err', 'Wrong password.', '/admin');
    }
    redirect(res, '/admin', { 'Set-Cookie': cookie('si_admin', sign(cfg.sessionSecret, 'admin'), { maxAge: 60 * 60 * 12, secure }) });
  });
  on('POST', '/admin/logout', async (req, res) => redirect(res, '/admin', { 'Set-Cookie': cookie('si_admin', '', { maxAge: 0 }) }));
  on('POST', '/admin/import', async (req, res) => {
    if (!isAdmin(req)) return redirect(res, '/admin');
    const rows = parseCsv(new URLSearchParams((await readBody(req, 5_000_000)).toString()).get('csv') || '');
    const r = importWaitlist(rows);
    back(res, 'ok', { key: 'Imported {added} signups; {skipped} were already on the list; {bad} rows had no valid email.', vars: r }, '/admin');
  });
  on('GET', '/admin/waitlist.csv', async (req, res) => {
    if (!isAdmin(req)) return redirect(res, '/admin');
    const founding = repo.foundingIds(cfg.billing.foundingLimit);
    const rows = repo.waitlistAll().map((w, i) => [i + 1, w.email, w.store || '', w.code, w.referred_by || '', founding.has(w.id) ? 'yes' : '', w.source || '', w.page_language || '',
      w.accounting_tool || '', w.orders_per_month || '', w.would_pay || '', w.pain || '', w.created_at]);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="syncinbox-waitlist.csv"' });
    res.end('﻿' + toCsv([['position', 'email', 'store', 'referral_code', 'used_code', 'founding', 'source', 'page_language', 'accounting_tool', 'orders_per_month', 'would_pay_29', 'biggest_sync_headache', 'signed_up_utc'], ...rows]));
  });

  // Formspree CSV → waitlist. Rows keep their own dates, so earlier signups stay ahead in line.
  function importWaitlist(rows) {
    const out = { added: 0, skipped: 0, bad: 0 };
    if (rows.length < 2) return out;
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (...names) => names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
    const c = { email: col('email'), date: col('_date', 'date', 'created_at', 'submitted_at', 'created'), store: col('store', 'shopify_store'),
      code: col('referral_code'), source: col('source'), lang: col('page_language'), tool: col('accounting_tool'), orders: col('orders_per_month'),
      pay: col('would_pay_29'), pain: col('biggest_sync_headache') };
    const get = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const items = rows.slice(1).map((r, n) => {
      const d = Date.parse(get(r, c.date));
      // No readable date: keep the file's order, ahead of signups that came in through the app.
      return { r, at: Number.isNaN(d) ? new Date(Date.UTC(2000, 0, 1) + n).toISOString() : new Date(d).toISOString() };
    }).sort((a, b) => a.at.localeCompare(b.at));
    for (const { r, at } of items) {
      const email = normalizeEmail(get(r, c.email));
      if (!email) { out.bad++; continue; }
      const w = repo.addWaitlist({ email, store: normalizeStore(get(r, c.store)), referred_by: normalizeCode(get(r, c.code)), source: get(r, c.source) || null,
        page_language: get(r, c.lang) || null, accounting_tool: get(r, c.tool) || null, orders_per_month: get(r, c.orders) || null,
        would_pay: get(r, c.pay) || null, pain: get(r, c.pain) || null, created_at: at });
      if (w.existed) out.skipped++; else out.added++;
    }
    return out;
  }

  function ownerStats() {
    const all = repo.waitlistAll();
    const founding = repo.foundingIds(cfg.billing.foundingLimit);
    const shops = repo.db.prepare('SELECT shop, alert_email, status, billing_status, plan, plan_price, referred_by, billing_started_at FROM shops').all();
    const count = (vals) => [...vals.reduce((m, v) => m.set(v || '—', (m.get(v || '—') || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
    const installedAs = (w) => {
      const s = shops.find((x) => x.shop === w.store || (x.alert_email && x.alert_email.toLowerCase() === w.email));
      return s ? (s.status === 'active' ? 'Installed' : 'Uninstalled') : null;
    };
    const active = shops.filter((x) => x.status === 'active' && x.billing_status === 'active');
    const usedCodes = [...all.map((w) => w.referred_by), ...shops.map((x) => x.referred_by)].filter(Boolean);
    const owner = (code) => { const o = repo.codeOwner(code); return `${code} · ${o?.shop || o?.email || '?'}`; };
    return {
      waitlist: all.length, foundingLimit: cfg.billing.foundingLimit, foundingUsed: Math.min(all.length, cfg.billing.foundingLimit), foundingPrice: cfg.billing.foundingPrice,
      referralsUsed: usedCodes.length, installed: shops.filter((x) => x.status === 'active').length, subscribed: active.length,
      mrr: active.reduce((a, x) => a + Number(x.plan_price ?? priceOf(x.plan)), 0),
      founding: all.filter((w) => founding.has(w.id)).map((w, i) => ({ ...w, position: i + 1, installed: installedAs(w) })),
      byPlan: count(active.map((x) => x.plan || 'standard')), prices: { founding: priceOf('founding'), referral: priceOf('referral'), referrer: priceOf('referrer'), standard: priceOf('standard') },
      topReferrers: count(usedCodes).map(([code, n]) => [owner(code), n]).slice(0, 20),
      bySource: count(all.map((w) => w.source)), byTool: count(all.map((w) => w.accounting_tool)), byOrders: count(all.map((w) => w.orders_per_month)),
      byPay: count(all.map((w) => w.would_pay)), byLang: count(all.map((w) => w.page_language)),
    };
  }

  // ---- Shopify webhooks (app/uninstalled + mandatory privacy webhooks) ----
  on('POST', '/webhooks', async (req, res) => {
    const raw = await readBody(req);
    if (!shopify.verifyWebhook(raw, req.headers['x-shopify-hmac-sha256'], cfg.shopify.apiSecret)) { res.writeHead(401); return res.end(); }
    const topic = req.headers['x-shopify-topic'];
    const shop = req.headers['x-shopify-shop-domain'];
    if (shopify.isValidShop(shop)) {
      if (topic === 'app/uninstalled') {
        repo.updateShop(shop, { status: 'uninstalled', access_token: null, shop_refresh_token: null, shop_expires_at: null, billing_status: 'cancelled', uninstalled_at: new Date().toISOString() });
      } else if (topic === 'shop/redact') {
        repo.deleteShopData(shop);
      }
      // customers/data_request and customers/redact: SyncInbox stores no customer data
      // (only order numbers and totals), so there is nothing to return or erase.
    }
    res.writeHead(200); res.end();
  });

  on('GET', '/static/lang-menu.js', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    res.end(LANG_MENU_JS);
  });

  on('GET', '/static/embed.js', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    res.end(EMBED_JS);
  });

  on('GET', '/privacy', async (req, res) => send(res, 200, PRIVACY_HTML, { 'Cache-Control': 'public, max-age=3600' }));
  on('GET', '/terms', async (req, res) => send(res, 200, TERMS_HTML, { 'Cache-Control': 'public, max-age=3600' }));

  on('GET', '/healthz', async (req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(`ok ${(process.env.RENDER_GIT_COMMIT || '').slice(0, 7)}`.trim()); });

  // Is this request from the app inside the Shopify admin? An ID token (in ?id_token= or Authorization: Bearer)
  // proves which store; ?host= / ?embedded=1 / an iframe load say we are in the admin without proving anything yet.
  function embedContext(req, res, url) {
    if (cfg.mock || !cfg.shopify.embedded || url.pathname === '/webhooks' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/static/')) return;
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1];
    const tok = url.searchParams.get('id_token') || bearer;
    req.idShop = tok ? shopify.verifyIdToken(cfg, tok) : null;
    req.idToken = req.idShop ? tok : null;
    const host = url.searchParams.get('host');
    // A whole-tab load with no token is the stand-alone app (e.g. before the app is set to embedded in Shopify).
    const topLevel = req.headers['sec-fetch-dest'] === 'document';
    req.embedded = !!req.idShop || (!topLevel && (!!host || url.searchParams.get('embedded') === '1' || req.headers['sec-fetch-dest'] === 'iframe'));
    if (!req.embedded) return;
    const qShop = shopFromQuery(req);
    res.embedShop = req.idShop || qShop;
    const q = new URLSearchParams();
    if (host) q.set('host', host);
    if (res.embedShop) q.set('shop', res.embedShop);
    q.set('embedded', '1');
    if (req.idToken && !bearer) q.set('id_token', req.idToken); // still valid for about a minute: saves a reload after a redirect
    res.embedQuery = q.toString();
  }

  async function handle(req, res) {
    const url = new URL(req.url, cfg.appUrl);
    embedContext(req, res, url);
    req.lang = pickLang(req, url);
    if (req.langChosen) res.setHeader('Set-Cookie', cookie('si_lang', req.lang, { maxAge: 60 * 60 * 24 * 365, secure }));
    if (req.method === 'POST' && url.pathname !== '/webhooks' && url.pathname !== '/api/waitlist' && !sameOrigin(req)) { res.writeHead(403); return res.end('Forbidden'); }
    for (const r of routes) {
      const m = r.method === req.method && r.re.exec(url.pathname);
      if (m) {
        try { return await r.fn(req, res, url, m.groups || {}); } catch (err) {
          console.error(`[${req.method} ${url.pathname}]`, err);
          if (!res.headersSent) return errPage(req, res, 'Something went wrong', 'Please try again. If it keeps happening, contact support.', 500);
          return;
        }
      }
    }
    errPage(req, res, 'Not found', 'That page does not exist.', 404);
  }

  return { ctx, handle, server: http.createServer(handle) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = configProblems();
  if (problems.length && !defaultConfig.mock) console.warn('Setup incomplete:\n - ' + problems.join('\n - '));
  for (const w of configWarnings()) console.warn('[config] ' + w);
  const app = createApp();
  app.server.listen(defaultConfig.port, () => {
    console.log(`SyncInbox ${defaultConfig.mock ? '(demo data) ' : ''}running at ${defaultConfig.appUrl}`);
  });
  const timer = setInterval(() => tick(app.ctx).catch((e) => console.error('[tick]', e)), 60_000);
  timer.unref();
}
