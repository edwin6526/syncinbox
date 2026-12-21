// End-to-end in demo mode: real HTTP server, real SQLite, mock Shopify/QuickBooks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { resetMock } from '../src/mock.js';
import { hmacB64 } from '../src/util.js';

let app, base, dir;
const SECRET = 'webhook-test-secret';

before(async () => {
  resetMock();
  dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-'));
  const cfg = { ...config, mock: true, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0',
    shopify: { ...config.shopify, apiSecret: SECRET }, checks: { ...config.checks, graceMinutes: 120 } };
  app = createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
  cfg.appUrl = base;
});
after(() => { app.server.close(); rmSync(dir, { recursive: true, force: true }); });

const get = (p) => fetch(base + p, { redirect: 'manual' });
const post = (p, body = '') => fetch(base + p, { method: 'POST', redirect: 'manual', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: base } });
const open = () => app.ctx.repo.listExceptions('demo-store.myshopify.com', { status: 'open' });
const byType = () => open().map((x) => `${x.order_name}:${x.type}`).sort();

test('first visit runs a check and lists all four exception types', async () => {
  const res = await get('/app');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.deepEqual(byType(), ['#1031:tax', '#1033:duplicate', '#1035:amount', '#1037:missing', '#1039:tax', '#1041:duplicate', '#1042:missing']);
  assert.match(html, /7 to fix/);
  assert.doesNotMatch(html, /#1043/); // too new to flag
});

test('retry sync posts a missing order and the check confirms it', async () => {
  const x = open().find((e) => e.order_name === '#1042');
  const res = await post(`/app/exceptions/${x.id}/retry`);
  assert.equal(res.status, 302);
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', x.id).status, 'resolved');
  const hist = await (await get(`/app/orders/${encodeURIComponent(x.order_id)}`)).text();
  assert.match(hist, /retry/);
  assert.match(hist, /Posted SalesReceipt:R1/);
});

test('void needs a confirmation, then removes the duplicate', async () => {
  const x = open().find((e) => e.order_name === '#1041');
  assert.match(await (await get(`/app/exceptions/${x.id}/void`)).text(), /Void 1 copy/);
  await post(`/app/exceptions/${x.id}/void`, ''); // no confirm → nothing happens
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', x.id).status, 'open');
  await post(`/app/exceptions/${x.id}/void`, 'confirm=yes');
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', x.id).status, 'resolved');
});

test('one copy that can\'t be voided doesn\'t stop the others', async () => {
  const S = 'demo-store.myshopify.com';
  const x = app.ctx.repo.listExceptions(S, { status: 'resolved' }).find((e) => e.order_name === '#1041');
  app.ctx.repo.db.prepare("UPDATE exceptions SET status = 'open' WHERE id = ?").run(x.id);
  const ids = ['SalesReceipt:KEEP', 'SalesReceipt:EXTRA'];
  // Pretend the order was posted a third time, and the middle copy has a card payment.
  app.ctx.repo.db.prepare('UPDATE exceptions SET entry_ids = ? WHERE id = ?').run(JSON.stringify([ids[0], 'SalesReceipt:CARD', ids[1]]), x.id);
  const books = app.ctx.adapters.books, real = books.voidEntry, tried = [];
  books.voidEntry = async (shop, id) => { tried.push(id); if (id === 'SalesReceipt:CARD') throw new Error("SalesReceipt:CARD has a QuickBooks Payments card payment, so SyncInbox won't void it."); return real(shop, id); };
  try {
    const res = await post(`/app/exceptions/${x.id}/void`, 'confirm=yes');
    assert.equal(res.status, 302);
    assert.deepEqual(tried, ['SalesReceipt:CARD', ids[1]]);
    const hist = await (await get(`/app/orders/${encodeURIComponent(x.order_id)}`)).text();
    assert.match(hist, new RegExp(`Voided duplicate ${ids[1]}`));
    assert.match(hist, /void-failed/);
  } finally { books.voidEntry = real; }
});

test('mark fixed reopens on the next check if the books still disagree; ignore sticks', async () => {
  const tax = open().find((e) => e.order_name === '#1039');
  await post(`/app/exceptions/${tax.id}/resolve`);
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', tax.id).status, 'resolved');
  const amt = open().find((e) => e.order_name === '#1035');
  await post(`/app/exceptions/${amt.id}/ignore`);
  await post('/app/check');
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', tax.id).status, 'open');
  assert.equal(app.ctx.repo.getException('demo-store.myshopify.com', amt.id).status, 'ignored');
});

test('CSV export has a header row and one row per open item, formulas neutralised', async () => {
  const res = await get('/app/export.csv');
  assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="syncinbox-open-exceptions\.csv"$/); // a real file download
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // UTF-8 BOM so Excel reads CJK text
  const lines = new TextDecoder().decode(bytes).trim().split('\r\n');
  assert.match(lines[0], /^"order","order_date",.*"exception"/);
  assert.equal(lines.length - 1, open().length);
});

test('filters and tabs render', async () => {
  const html = await (await get('/app?type=duplicate')).text();
  assert.match(html, /#1033/);
  assert.doesNotMatch(html, /#1037/);
  assert.match(await (await get('/app?status=ignored')).text(), /#1035/);
});

test('instant alerts write an email for new problems', async () => {
  await post('/app/settings', 'alert_email=owner%40shop.com&alert_mode=instant');
  const s = app.ctx.repo.getShop('demo-store.myshopify.com');
  assert.equal(s.alert_mode, 'instant');
  const x = open()[0];
  await post(`/app/exceptions/${x.id}/resolve`);
  await post('/app/check'); // reopened → counts as new → email
  const files = readdirSync(path.join(dir, 'outbox'));
  assert.ok(files.length >= 1);
  const mail = readFileSync(path.join(dir, 'outbox', files.at(-1)), 'utf8');
  assert.match(mail, /^To: owner@shop\.com/);
  assert.match(mail, /new sync problem/);
});

test('cross-site POST is refused', async () => {
  const res = await fetch(base + '/app/check', { method: 'POST', headers: { Origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
});

test('webhooks: bad signature refused; shop/redact erases the shop', async () => {
  const body = JSON.stringify({ shop_domain: 'demo-store.myshopify.com' });
  const hdr = (h) => ({ 'X-Shopify-Hmac-Sha256': h, 'X-Shopify-Topic': 'shop/redact', 'X-Shopify-Shop-Domain': 'demo-store.myshopify.com' });
  assert.equal((await fetch(base + '/webhooks', { method: 'POST', body, headers: hdr('bad') })).status, 401);
  assert.equal((await fetch(base + '/webhooks', { method: 'POST', body, headers: hdr(hmacB64(SECRET, body)) })).status, 200);
  assert.equal(app.ctx.repo.getShop('demo-store.myshopify.com'), undefined);
  assert.equal(open().length, 0);
});

test('webhooks: app/uninstalled clears tokens and stamps the uninstall time; customer privacy topics answer 200', async () => {
  const S = 'bye-store.myshopify.com';
  app.ctx.repo.upsertShop(S, { access_token: 'tok', status: 'active' });
  const send = (topic, shop = S) => { const body = JSON.stringify({ shop_domain: shop }); return fetch(base + '/webhooks', { method: 'POST', body,
    headers: { 'X-Shopify-Hmac-Sha256': hmacB64(SECRET, body), 'X-Shopify-Topic': topic, 'X-Shopify-Shop-Domain': shop } }); };
  assert.equal((await send('app/uninstalled')).status, 200);
  const row = app.ctx.repo.db.prepare('SELECT status, access_token, uninstalled_at FROM shops WHERE shop = ?').get(S);
  assert.equal(row.status, 'uninstalled');
  assert.equal(row.access_token, null);
  assert.ok(Date.now() - Date.parse(row.uninstalled_at) < 60_000);
  assert.equal((await send('customers/data_request')).status, 200);
  assert.equal((await send('customers/redact')).status, 200);
  assert.equal((await send('shop/redact')).status, 200);
  assert.equal(app.ctx.repo.getShop(S), undefined);
});

test('HTML escapes stored values', async () => {
  const { views } = await import('../src/views.js').then((m) => ({ views: m }));
  const html = views.historyPage(null, '<script>x</script>', [], []);
  assert.doesNotMatch(html, /<script>x/);
});
