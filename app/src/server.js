// SyncInbox web server: Shopify install, inbox, actions, QuickBooks connect, billing, webhooks.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config as defaultConfig, configProblems } from './config.js';
import { openRepo } from './db.js';
import { makeAdapters } from './adapters.js';
import { runCheck, tick } from './sync.js';
import * as shopify from './shopify.js';
import * as qb from './quickbooks.js';
import { TYPES } from './reconcile.js';
import { toCsv, fmtMoney } from './util.js';
import { esc, parseCookies, cookie, sign, unsign, readBody, send, redirect } from './web.js';
import * as V from './views.js';
import { t, tx, normLang, fromAcceptLanguage } from './i18n.js';

const LANG_MENU_JS = readFileSync(new URL('../public/lang-menu.js', import.meta.url));

const DEMO_SHOP = 'demo-store.myshopify.com';

export function createApp(cfg = defaultConfig) {
  const repo = openRepo(cfg.dataDir, cfg.sessionSecret);
  const adapters = makeAdapters(cfg, repo);
  const ctx = { cfg, repo, adapters };
  const secure = cfg.appUrl.startsWith('https://');

  const session = (req) => unsign(cfg.sessionSecret, parseCookies(req).si_session);
  const setSession = (shop) => cookie('si_session', sign(cfg.sessionSecret, shop), { maxAge: 60 * 60 * 24 * 30, secure });
  // A flash message is an English key + vars; it is translated when the next page is shown.
  const flashCookie = (kind, msg) => cookie('si_flash', JSON.stringify({ kind, ...(typeof msg === 'string' ? { key: msg } : msg) }), { maxAge: 60, secure });
  const readFlash = (req) => { try { return JSON.parse(parseCookies(req).si_flash || 'null'); } catch { return null; } };
  const page = (req, res, title, body, opts = {}, status = 200) => {
    const flash = readFlash(req);
    send(res, status, V.layout(title, body, { mock: cfg.mock, flash, lang: req.lang, url: req.url, ...opts }), flash ? { 'Set-Cookie': cookie('si_flash', '', { maxAge: 0 }) } : {});
  };
  // msg: an English key, { key, vars }, or { text } for text that came from elsewhere.
  const back = (res, kind, msg, to = '/app') => redirect(res, to, { 'Set-Cookie': flashCookie(kind, msg) });
  const errPage = (req, res, title, text, status, opts = {}) => page(req, res, title === 'Not found' ? 'Not found' : 'Error', V.errorPage(title, text, req.lang), opts, status);

  // Language: ?lang=… (also zh-TW / zh-CN) → cookie → the browser's Accept-Language → English.
  function pickLang(req, url) {
    const q = normLang(url.searchParams.get('lang'));
    if (q) { req.langChosen = true; return q; }
    return normLang(parseCookies(req).si_lang) || fromAcceptLanguage(req.headers['accept-language']) || 'en';
  }

  async function ensureDemoShop() {
    if (!repo.getShop(DEMO_SHOP)) {
      repo.upsertShop(DEMO_SHOP, { access_token: 'demo', status: 'active', alert_email: 'you@example.com', billing_status: 'active' });
      await runCheck(ctx, DEMO_SHOP);
    }
  }

  // Returns the signed-in, installed, paid-up shop — or handles the redirect and returns null.
  const shopFromQuery = (req) => {
    const v = (new URL(req.url, cfg.appUrl).searchParams.get('shop') || '').trim().toLowerCase();
    return shopify.isValidShop(v) ? v : null;
  };

  async function requireShop(req, res) {
    let shop;
    if (cfg.mock) { await ensureDemoShop(); shop = repo.getShop(DEMO_SHOP); } else {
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
  on('GET', '/', async (req, res) => {
    if (cfg.mock) return redirect(res, '/app');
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
    const info = await shopify.shopInfo(cfg, shop, tok.access_token).catch(() => ({}));
    const existing = repo.getShop(shop);
    repo.upsertShop(shop, {
      access_token: tok.access_token, scope: tok.scope, status: 'active', lang: req.lang,
      alert_email: existing?.alert_email || info.email || null,
    });
    repo.log(shop, '-', 'installed', 'App installed');
    redirect(res, cfg.billing.required && existing?.billing_status !== 'active' ? '/billing/start' : '/app', { 'Set-Cookie': [setSession(shop), cookie('si_state', '', { maxAge: 0 })] });
  });

  // ---- billing (Shopify collects the subscription) ----
  on('GET', '/billing/start', async (req, res) => {
    const name = session(req);
    const shop = name && repo.getShop(name);
    if (!shop) return redirect(res, '/');
    const founding = cfg.billing.foundingList.includes(String(shop.alert_email).toLowerCase()) || cfg.billing.foundingList.includes(shop.shop);
    const price = founding ? cfg.billing.foundingPrice : cfg.billing.price;
    const r = await shopify.createSubscription(cfg, shop.shop, shop.access_token, { price, founding });
    repo.updateShop(shop.shop, { subscription_id: r.appSubscription?.id || null, plan_price: price, billing_status: 'pending' });
    redirect(res, r.confirmationUrl);
  });

  on('GET', '/billing/callback', async (req, res) => {
    const name = session(req);
    const shop = name && repo.getShop(name);
    if (!shop) return redirect(res, '/');
    const sub = await shopify.activeSubscription(cfg, shop.shop, shop.access_token);
    if (!sub) return page(req, res, 'Billing', V.errorPage('Subscription not active', 'The subscription was not approved. You can try again any time.', req.lang));
    repo.updateShop(shop.shop, { billing_status: 'active', subscription_id: sub.id });
    back(res, 'ok', 'Subscription active. Next: connect QuickBooks.', '/app');
  });

  // ---- QuickBooks connect ----
  on('GET', '/qb/connect', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    if (cfg.mock) return back(res, 'info', 'Demo mode uses sample QuickBooks data.');
    const state = randomBytes(16).toString('hex');
    redirect(res, qb.buildAuthUrl(cfg, state), { 'Set-Cookie': cookie('si_qbstate', state, { maxAge: 600, secure }) });
  });

  on('GET', '/qb/callback', async (req, res, url) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const p = url.searchParams;
    if (!p.get('code') || p.get('state') !== parseCookies(req).si_qbstate) return back(res, 'err', 'QuickBooks connection could not be verified. Please try again.', '/app/settings');
    const t = await qb.exchangeCode(cfg, p.get('code'));
    repo.updateShop(shop.shop, { qb_realm_id: p.get('realmId'), qb_access_token: t.accessToken, qb_refresh_token: t.refreshToken, qb_expires_at: t.expiresAt, connection_error: null, connection_alerted: 0 });
    repo.log(shop.shop, '-', 'quickbooks-connected', `Company ${p.get('realmId')}`);
    const r = await runCheck(ctx, shop.shop).catch((e) => ({ error: e.message }));
    back(res, r.error ? 'err' : 'ok', r.error ? { text: r.error } : { key: r.opened === 1 ? 'QuickBooks connected. First check done: {n} problem found.' : 'QuickBooks connected. First check done: {n} problems found.', vars: { n: r.opened } });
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
    for (const id of entries.slice(1)) {
      try {
        await adapters.books.voidEntry(shop, id);
        repo.log(shop.shop, x.order_id, 'void', `Voided duplicate ${id}`);
      } catch (err) {
        repo.log(shop.shop, x.order_id, 'void-failed', `${id}: ${err.message}`);
        return back(res, 'err', { key: "Couldn't void {id}: {error}", vars: { id, error: err.message } });
      }
    }
    await runCheck(ctx, shop.shop);
    back(res, 'ok', { key: entries.length - 1 === 1 ? 'Voided {n} duplicate of order {name}.' : 'Voided {n} duplicates of order {name}.', vars: { n: entries.length - 1, name: x.order_name } });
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
    page(req, res, 'Settings', V.settingsPage(shop, { mock: cfg.mock, price: cfg.billing.price, lang: req.lang }), { shop: shop.shop, active: 'settings' });
  });
  on('POST', '/app/settings', async (req, res) => {
    const shop = await requireShop(req, res); if (!shop) return;
    const form = new URLSearchParams((await readBody(req)).toString());
    const email = (form.get('alert_email') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back(res, 'err', 'Please enter a valid email.', '/app/settings');
    repo.updateShop(shop.shop, { alert_email: email, alert_mode: form.get('alert_mode') === 'instant' ? 'instant' : 'daily' });
    back(res, 'ok', 'Settings saved.', '/app/settings');
  });

  // ---- Shopify webhooks (app/uninstalled + mandatory privacy webhooks) ----
  on('POST', '/webhooks', async (req, res) => {
    const raw = await readBody(req);
    if (!shopify.verifyWebhook(raw, req.headers['x-shopify-hmac-sha256'], cfg.shopify.apiSecret)) { res.writeHead(401); return res.end(); }
    const topic = req.headers['x-shopify-topic'];
    const shop = req.headers['x-shopify-shop-domain'];
    if (shopify.isValidShop(shop)) {
      if (topic === 'app/uninstalled') {
        repo.updateShop(shop, { status: 'uninstalled', access_token: null, billing_status: 'cancelled' });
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

  on('GET', '/healthz', async (req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); });

  async function handle(req, res) {
    const url = new URL(req.url, cfg.appUrl);
    req.lang = pickLang(req, url);
    if (req.langChosen) res.setHeader('Set-Cookie', cookie('si_lang', req.lang, { maxAge: 60 * 60 * 24 * 365, secure }));
    if (req.method === 'POST' && url.pathname !== '/webhooks' && !sameOrigin(req)) { res.writeHead(403); return res.end('Forbidden'); }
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
  const app = createApp();
  app.server.listen(defaultConfig.port, () => {
    console.log(`SyncInbox ${defaultConfig.mock ? '(demo data) ' : ''}running at ${defaultConfig.appUrl}`);
  });
  const timer = setInterval(() => tick(app.ctx).catch((e) => console.error('[tick]', e)), 60_000);
  timer.unref();
}
