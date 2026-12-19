// Translations: the dictionary itself, translating saved English text, and the app end to end.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { createApp } from '../src/server.js';
import { resetMock } from '../src/mock.js';
import { reconcile, TYPES } from '../src/reconcile.js';
import { t, tx, normLang, fromAcceptLanguage, LANGS, _strings } from '../src/i18n.js';

const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const label = (c) => TYPES[c]?.label || c;

test('every string has all four translations with the same {placeholders}', () => {
  for (const [en, row] of Object.entries(_strings)) {
    assert.equal(row.length, 4, en);
    for (const tr of row) {
      assert.ok(tr && tr.trim(), `empty translation for "${en}"`);
      assert.equal(vars(tr), vars(en), `placeholders differ for "${en}" → "${tr}"`);
    }
  }
});

test('language codes: aliases and Accept-Language', () => {
  assert.equal(normLang('zh-TW'), 'zh-Hant');
  assert.equal(normLang('zh-CN'), 'zh-Hans');
  assert.equal(normLang('ZH_hk'), 'zh-Hant');
  assert.equal(normLang('ja-JP'), 'ja');
  assert.equal(normLang('fr'), null);
  assert.equal(fromAcceptLanguage('fr-FR,ko;q=0.8,en;q=0.5'), 'ko');
  assert.equal(fromAcceptLanguage('zh-TW,zh;q=0.9'), 'zh-Hant');
  assert.equal(fromAcceptLanguage(''), null);
});

test('every detail the reconciler writes is translated back in every language', () => {
  const at = '2026-12-01T00:00:00Z';
  const orders = [
    { id: 'a', name: '#1', createdAt: at, currency: 'USD', totalCents: 1000, taxCents: 80, discountCents: 0 },
    { id: 'b', name: '#2', createdAt: at, currency: 'USD', totalCents: 2000, taxCents: 0, discountCents: 0 },
    { id: 'c', name: '#3', createdAt: at, currency: 'USD', totalCents: 3000, taxCents: 240, discountCents: 0 },
    { id: 'd', name: '#4', createdAt: at, currency: 'USD', totalCents: 1200, taxCents: 0, discountCents: 300 },
    { id: 'e', name: '#5', createdAt: at, currency: 'USD', totalCents: 1200, taxCents: 0, discountCents: 0 },
  ];
  const entries = [
    { id: 'X1', docNumber: '2', createdAt: at, totalCents: 2000, taxCents: 0 },
    { id: 'X2', docNumber: '2', createdAt: at, totalCents: 2000, taxCents: 0 },
    { id: 'X3', docNumber: '3', createdAt: at, totalCents: 3000, taxCents: 0 },
    { id: 'X4', docNumber: '4', createdAt: at, totalCents: 1500, taxCents: 0 },
    { id: 'X5', docNumber: '5', createdAt: at, totalCents: 999, taxCents: 0 },
  ];
  const found = reconcile(orders, entries, { now: Date.parse(at) + 864e5 * 3 });
  assert.deepEqual([...new Set(found.map((f) => f.type))].sort(), ['amount', 'duplicate', 'missing', 'tax']);
  for (const lang of ['zh-Hant', 'ja', 'ko', 'zh-Hans']) {
    for (const f of found) {
      const d = tx(lang, f.detail, label);
      const fix = tx(lang, f.fix);
      assert.notEqual(d, f.detail, `${lang}: detail not translated: ${f.detail}`);
      assert.notEqual(fix, f.fix, `${lang}: fix not translated: ${f.fix}`);
      for (const keep of f.detail.match(/\$[\d.,]+|\d{4}-\d\d-\d\d|X\d/g) || []) assert.ok(d.includes(keep), `${lang}: lost "${keep}" in ${d}`);
    }
    assert.equal(tx(lang, 'missing: Created 2026-12-01 · never reached your books', label),
      t(lang, '{type}: {detail}', { type: t(lang, 'Missing from books'), detail: t(lang, 'Created {date} · never reached your books', { date: '2026-12-01' }) }));
    assert.equal(tx(lang, 'Something nobody translated'), 'Something nobody translated');
  }
});

// ---- the app, end to end ----
let app, base, dir;
const SHOP = 'demo-store.myshopify.com';
before(async () => {
  resetMock();
  dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-i18n-'));
  const cfg = { ...config, mock: true, sessionSecret: 's'.repeat(40), dataDir: dir, appUrl: 'http://127.0.0.1:0' };
  app = createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
  cfg.appUrl = base;
});
after(() => { app.server.close(); rmSync(dir, { recursive: true, force: true }); });

const get = (p, headers = {}) => fetch(base + p, { redirect: 'manual', headers });
const post = (p, body = '', headers = {}) => fetch(base + p, { method: 'POST', redirect: 'manual', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: base, ...headers } });
const ck = (lang) => ({ Cookie: `si_lang=${lang}` });

test('?lang shows the inbox in that language, sets a cookie, and marks the menu item', async () => {
  const res = await get('/app?lang=ja');
  const html = await res.text();
  assert.match(res.headers.get('set-cookie'), /si_lang=ja;.*Max-Age=31536000/);
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /例外の受信トレイ/);
  assert.match(html, /要対応 7 件/);
  assert.match(html, /同期を再試行/);
  assert.match(html, /帳簿に一度も計上されていません/); // a saved English detail, translated
  assert.match(html, /data-lang="ja" aria-checked="true"/);
  assert.equal((html.match(/role="menuitemradio"[^>]*aria-checked="true"/g) || []).length, 1);
  assert.match(html, /<script src="\/static\/lang-menu\.js" defer>/);
});

test('the cookie keeps the language on later pages; links keep other query parameters', async () => {
  const html = await (await get('/app?status=ignored', ck('ko'))).text();
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /아직 무시한 항목이 없습니다/);
  assert.match(html, /href="\/app\?status=ignored&amp;lang=zh-Hans"/);
});

test('zh-TW / zh-CN links open Traditional / Simplified Chinese', async () => {
  const tw = await (await get('/app?lang=zh-TW')).text();
  assert.match(tw, /<html lang="zh-Hant">/);
  assert.match(tw, /異常收件匣/);
  assert.match(tw, /data-lang="zh-Hant" aria-checked="true"/);
  const cn = await (await get('/app?lang=zh-CN')).text();
  assert.match(cn, /<html lang="zh-Hans">/);
  assert.match(cn, /异常收件箱/);
  assert.match(cn, /data-lang="zh-Hans" aria-checked="true"/);
});

test('with no choice yet, the browser language is used; unknown ?lang falls back', async () => {
  assert.match(await (await get('/app', { 'Accept-Language': 'ko-KR,ko;q=0.9' })).text(), /<html lang="ko">/);
  assert.match(await (await get('/app?lang=xx', { 'Accept-Language': 'fr' })).text(), /<html lang="en">/);
});

test('flash messages after an action are in the current language', async () => {
  const x = app.ctx.repo.listExceptions(SHOP, { status: 'open' }).find((e) => e.order_name === '#1039');
  const r = await post(`/app/exceptions/${x.id}/resolve`, '', ck('zh-Hans'));
  const flash = r.headers.get('set-cookie').match(/si_flash=([^;]+)/)[1];
  const html = await (await get('/app', { Cookie: `si_lang=zh-Hans; si_flash=${flash}` })).text();
  assert.match(html, /订单 #1039：已标记为修正。/);
  await post(`/app/exceptions/${x.id}/reopen`, '', ck('zh-Hans'));
});

test('void, history and settings pages are translated', async () => {
  const d = app.ctx.repo.listExceptions(SHOP, { status: 'open' }).find((e) => e.type === 'duplicate');
  const v = await (await get(`/app/exceptions/${d.id}/void`, ck('ko'))).text();
  assert.match(v, /무효화할까요/);
  assert.match(v, /<strong>무효화<\/strong>/);
  const h = await (await get(`/app/orders/${encodeURIComponent(d.order_id)}`, ck('ja'))).text();
  assert.match(h, /同期の履歴/);
  assert.match(h, /検出/);
  assert.match(h, /売上の重複：\d+ 回計上されています/);
  const s = await (await get('/app/settings', ck('zh-Hant'))).text();
  assert.match(s, /一出現新問題就寄/);
  assert.match(s, /通知信會使用頁面上方選的語言：繁體中文。/);
});

test('CSV export: UTF-8 with BOM, translated headers, labels and status', async () => {
  for (const [lang, header, type, status] of [
    ['zh-Hant', '"訂單","訂單日期"', 'QuickBooks|帳本漏記', '待處理'],
    ['ja', '"注文","注文日"', '帳簿に未計上', '未対応'],
    ['ko', '"주문","주문일"', '장부에 누락', '미해결'],
    ['zh-Hans', '"订单","订单日期"', '账本漏记', '待处理'],
  ]) {
    const res = await get('/app/export.csv', ck(lang));
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${lang}: BOM`);
    const text = buf.toString('utf8').slice(1);
    assert.ok(!text.includes('\ufffd'), `${lang}: broken characters`);
    assert.ok(text.startsWith(header), `${lang}: header ${text.slice(0, 40)}`);
    assert.match(text, new RegExp(type));
    assert.match(text, new RegExp(`"${status}"`));
    assert.equal(res.headers.get('content-disposition'), `attachment; filename="syncinbox-open-exceptions-${lang}.csv"`);
  }
});

test('alert emails use the language last used in the app', async () => {
  await post('/app/settings', 'alert_email=owner%40shop.com&alert_mode=instant', ck('ja'));
  assert.equal(app.ctx.repo.getShop(SHOP).lang, 'ja');
  const x = app.ctx.repo.listExceptions(SHOP, { status: 'open' })[0];
  await post(`/app/exceptions/${x.id}/resolve`, '', ck('ja'));
  await post('/app/check', '', ck('ja'));
  const files = readdirSync(path.join(dir, 'outbox'));
  const mail = readFileSync(path.join(dir, 'outbox', files.at(-1)), 'utf8');
  assert.match(mail, /^To: owner@shop\.com\nSubject: SyncInbox：.*新しい同期の問題が \d+ 件/);
  assert.match(mail, /受信トレイを開く：/);
  assert.match(mail, /対処：/);
});

test('every language renders the inbox without leftover English labels', async () => {
  for (const l of LANGS.filter((x) => x.code !== 'en')) {
    const html = await (await get('/app', ck(l.code))).text();
    for (const en of ['Exception inbox', 'Retry sync', 'Check now', 'Export CSV', 'Mark fixed', 'never reached your books', 'Orders from the last 30 days'])
      assert.doesNotMatch(html, new RegExp(en), `${l.code}: "${en}" still in English`);
  }
});

test('the menu script is served from the app itself (allowed by the security policy)', async () => {
  const res = await get('/static/lang-menu.js');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/javascript/);
  assert.match(await res.text(), /ArrowDown/);
});
