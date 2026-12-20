// Server-rendered pages. Same look as the landing page's demo inbox.
import { esc } from './web.js';
import { TYPES } from './reconcile.js';
import { fmtMoney } from './util.js';
import { t, tn, tx, LANGS } from './i18n.js';

const CSS = `
:root{--bg:#f4f6f3;--surface:#fff;--surface2:#eef2ec;--ink:#14201a;--muted:#5b6b60;--line:#d9e2d8;--green:#008060;--green-dark:#004c3f;--green-soft:#e3f1ea;
--amber:#b45309;--amber-bg:#fef3c7;--red:#b91c1c;--red-bg:#fee2e2;--blue:#1d4ed8;--blue-bg:#dbeafe;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0d1512;--surface:#16211b;--surface2:#1c2a21;--ink:#e8f0ea;--muted:#a7b8ac;--line:#2a3a2f;--green:#3ecf9b;--green-dark:#a7e8cd;--green-soft:#173328;
--amber:#fbbf24;--amber-bg:#3a2c07;--red:#fca5a5;--red-bg:#3d1515;--blue:#93c5fd;--blue-bg:#16294d}}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
:lang(zh-Hant) body,body:lang(zh-Hant){font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC","Noto Sans TC",sans-serif}
:lang(zh-Hans) body,body:lang(zh-Hans){font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif}
:lang(ja) body,body:lang(ja){font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Meiryo","Noto Sans CJK JP","Noto Sans JP",sans-serif}
:lang(ko) body,body:lang(ko){font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif}
:lang(ko){word-break:keep-all;overflow-wrap:anywhere}
a{color:var(--green)}.wrap{max-width:1040px;margin:0 auto;padding:0 18px 48px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 0;flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;color:var(--ink);text-decoration:none}
.mark{width:32px;height:32px;border-radius:9px;background:var(--green);display:grid;place-items:center;color:#fff}
nav{display:flex;gap:4px;flex-wrap:wrap}nav a{color:var(--muted);text-decoration:none;padding:8px 12px;border-radius:999px;font-weight:600;font-size:15px}
nav a[aria-current]{background:var(--surface2);color:var(--ink)}
.shopname{color:var(--muted);font-size:14px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line);flex-wrap:wrap}
h1{font-size:22px;margin:0;display:flex;gap:10px;align-items:center}h2{font-size:18px;margin:0 0 10px}
.badge{background:var(--red-bg);color:var(--red);font-weight:800;border-radius:999px;padding:2px 11px;font-size:14px}.badge.clear{background:var(--green-soft);color:var(--green-dark)}
.bar{display:flex;gap:8px;padding:12px 20px 4px;flex-wrap:wrap}
.chip{border:1.5px solid var(--line);background:var(--surface);color:var(--muted);border-radius:999px;padding:6px 14px;font-weight:650;font-size:14px;text-decoration:none;min-height:36px;display:inline-flex;align-items:center}
.chip[aria-current]{background:var(--green);border-color:var(--green);color:#fff}
.rows{padding:6px 12px}.row{display:flex;gap:14px;align-items:flex-start;padding:14px 8px}.row+.row{border-top:1px solid var(--line)}
.dot{width:10px;height:10px;border-radius:50%;margin-top:8px;flex:none}.dot.red{background:var(--red)}.dot.amber{background:var(--amber)}.dot.blue{background:var(--blue)}
.main{flex:1}.title{font-weight:700}.meta{color:var(--muted);font-size:14px}
.tag{display:inline-block;font-size:12.5px;font-weight:700;border-radius:6px;padding:1px 8px;margin-left:8px;vertical-align:2px}
.tag.red{background:var(--red-bg);color:var(--red)}.tag.amber{background:var(--amber-bg);color:var(--amber)}.tag.blue{background:var(--blue-bg);color:var(--blue)}
.actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;flex:none}.actions form{margin:0}
.btn{border:1.5px solid var(--line);background:var(--surface);color:var(--ink);border-radius:9px;padding:8px 14px;font:inherit;font-weight:650;font-size:14px;min-height:40px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.btn.primary{background:var(--green);border-color:var(--green);color:#fff}.btn.danger{background:var(--red);border-color:var(--red);color:#fff}
@media(prefers-color-scheme:dark){.btn.primary,.chip[aria-current],.mark{color:#06231a}.btn.danger{color:#2a0707}}
.btn:focus-visible,.chip:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--green);outline-offset:2px}
.sitefoot{margin:28px 0 8px;text-align:center;color:var(--muted);font-size:13px}
.foot{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 20px;border-top:1px solid var(--line);background:var(--surface2);flex-wrap:wrap;color:var(--muted);font-size:14px}
.empty{padding:40px 20px;text-align:center;color:var(--muted)}
.notice{border-radius:12px;padding:12px 16px;margin:0 0 14px;font-weight:600}.notice.err{background:var(--red-bg);color:var(--red)}.notice.ok{background:var(--green-soft);color:var(--green-dark)}.notice.info{background:var(--blue-bg);color:var(--blue)}
.panel{padding:20px}.panel+.panel{border-top:1px solid var(--line)}
label{display:block;font-size:14px;color:var(--muted);margin:12px 0 4px}input,select{width:100%;max-width:420px;padding:10px 12px;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);font:inherit;font-size:16px}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-size:13px}
@media(max-width:700px){.row{flex-wrap:wrap}.actions{width:100%;justify-content:flex-start;padding-left:24px}}
.code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:20px;letter-spacing:.12em;background:var(--surface2);padding:2px 10px;border-radius:8px}
.refrow{display:flex;gap:8px;flex-wrap:wrap}.refrow input{max-width:140px;text-transform:uppercase;letter-spacing:.12em;font-family:ui-monospace,Menlo,Consolas,monospace}
#ref_code{text-transform:uppercase;letter-spacing:.12em;max-width:160px}
.bigprice{font-size:40px;font-weight:800;margin:6px 0}.bigprice small{font-size:16px;color:var(--muted);font-weight:600}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;padding:16px 20px;border-bottom:1px solid var(--line)}
.tile{background:var(--surface2);border-radius:12px;padding:14px}.tile b{display:block;font-size:24px}.tile span{color:var(--muted);font-size:13.5px}
.num{text-align:right;font-variant-numeric:tabular-nums}.scroll{overflow-x:auto}textarea{width:100%;font:13px ui-monospace,Menlo,Consolas,monospace;padding:10px;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink)}
.lang{position:relative;margin-left:auto}.lang summary{list-style:none}.lang summary::-webkit-details-marker{display:none}
.lang-btn{display:inline-flex;align-items:center;gap:6px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:6px 12px;min-height:44px;min-width:44px;justify-content:center;font-weight:650;font-size:14px;cursor:pointer}
.lang-btn:focus-visible{outline:3px solid var(--green);outline-offset:2px}
.lang-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:20;margin:0;padding:6px;list-style:none;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px rgba(0,40,30,.18);min-width:230px}
.lang-menu a{display:grid;grid-template-columns:1fr auto;grid-template-rows:auto auto;column-gap:12px;padding:8px 12px;border-radius:9px;color:var(--ink);text-decoration:none;min-height:44px}
.lang-menu a:hover,.lang-menu a:focus-visible{background:var(--surface2);outline:none}
.lang-menu .ln{font-weight:700}.lang-menu .ls{grid-row:2;color:var(--muted);font-size:12.5px}.lang-menu .ck{grid-row:1/3;grid-column:2;align-self:center;color:var(--green);visibility:hidden}
.lang-menu a[aria-checked="true"] .ck{visibility:visible}
@media(max-width:700px){header .logo{order:0}header .lang{order:1}header nav{order:2;width:100%}header .shopname{order:3;width:100%}.lang-name,.lang-chev{display:none}.lang-btn{padding:6px 10px}.lang-menu{right:0}}
`;

const LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1Z"/></svg>';
const TRANSLATE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12.87 15.07-2.54-2.51.03-.03A17.52 17.52 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7 1.62-4.33L19.12 17h-3.24z"/></svg>';
const CHEV = '<svg class="lang-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const CHECK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const typeLabel = (code) => TYPES[code]?.label || code;
const fmtTime = (iso, n = 16) => String(iso).slice(0, n).replace('T', ' ');

/** Link to the current page in another language (keeps the other query parameters). */
function langHref(url, code) {
  const u = new URL(url || '/app', 'http://x');
  u.searchParams.set('lang', code);
  return u.pathname + u.search;
}

function langMenu(lang, url) {
  const cur = LANGS.find((l) => l.code === lang) || LANGS[0];
  const items = LANGS.map((l) => `<li role="none"><a role="menuitemradio" href="${esc(langHref(url, l.code))}" lang="${l.code}" hreflang="${l.code}" data-lang="${l.code}" aria-checked="${l.code === lang}"><span class="ln">${esc(l.name)}</span><span class="ls" lang="en">${esc(l.sub)}</span><span class="ck">${CHECK}</span></a></li>`).join('');
  return `<details class="lang" id="langSwitch"><summary class="lang-btn" id="langBtn" aria-haspopup="menu" aria-label="${esc(t(lang, 'Language: {name}', { name: cur.name }))}">${TRANSLATE_ICON}<span class="lang-name">${esc(cur.name)}</span>${CHEV}</summary>
<ul class="lang-menu" id="langMenu" role="menu" aria-label="${esc(t(lang, 'Language'))}">${items}</ul></details>`;
}

// Inside the Shopify admin: App Bridge must be the first script on the page (App Store requirement 2.2.3).
const appBridge = (apiKey) => apiKey ? `<meta name="shopify-api-key" content="${esc(apiKey)}"><script src="https://cdn.shopify.com/shopifycloud/app-bridge.js"></script><script src="/static/embed.js" defer></script>` : '';

// Support contact shown on every page (the same address as in the privacy policy).
export const SUPPORT_EMAIL = 'cyanfeather930329@gmail.com';

export function layout(title, body, { shop, active, flash, mock, lang = 'en', url = '/app', embedKey = '' } = {}) {
  const T = (k, v) => t(lang, k, v);
  const nav = shop ? `<nav aria-label="${esc(T('Main'))}">
    <a href="/app"${active === 'inbox' ? ' aria-current="page"' : ''}>${esc(T('Inbox'))}</a>
    <a href="/app/settings"${active === 'settings' ? ' aria-current="page"' : ''}>${esc(T('Settings'))}</a></nav>` : '';
  const flashText = flash ? (flash.key ? T(flash.key, flash.vars) : tx(lang, flash.text, typeLabel)) : '';
  const adminNav = embedKey && shop ? `<s-app-nav><s-link href="/app" rel="home">${esc(T('Inbox'))}</s-link><s-link href="/app/settings">${esc(T('Settings'))}</s-link></s-app-nav>` : '';
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8">${appBridge(embedKey)}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T(title))} · SyncInbox</title><style>${CSS}</style><script src="/static/lang-menu.js" defer></script></head><body>${adminNav}<div class="wrap">
<header><a class="logo" href="/app"><span class="mark">${LOGO}</span>SyncInbox</a>${nav}${shop ? `<span class="shopname">${esc(shop)}${mock ? ' · ' + esc(T('demo data')) : ''}</span>` : ''}${langMenu(lang, url)}</header>
${flash ? `<p class="notice ${esc(flash.kind)}" role="status">${esc(flashText)}</p>` : ''}
${body}
<footer class="sitefoot">${esc(T('Need help?'))} <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> · <a href="/privacy" target="_blank" rel="noopener">${esc(T('Privacy policy'))}</a> · <a href="/terms" target="_blank" rel="noopener">${esc(T('Terms of service'))}</a></footer>
</div></body></html>`;
}

const btn = (action, label, cls = '') => `<form method="post" action="${esc(action)}"><button class="btn ${cls}" type="submit">${esc(label)}</button></form>`;

export function inboxPage({ shop, items, counts, status, type, booksConnected, lastCheck, lang = 'en' }) {
  const T = (k, v) => t(lang, k, v);
  const open = counts.reduce((a, c) => a + Number(c.n), 0);
  const byType = Object.fromEntries(counts.map((c) => [c.type, Number(c.n)]));
  const qs = (o) => '?' + new URLSearchParams(Object.entries({ status, type, ...o }).filter(([, v]) => v)).toString();
  const chips = [['', 'All', open], ...Object.entries(TYPES).map(([k, x]) => [k, x.label, byType[k] || 0])]
    .map(([k, label, n]) => `<a class="chip" href="${esc(qs({ type: k }))}"${(type || '') === k ? ' aria-current="true"' : ''}>${esc(T(label))}${status === 'open' ? ` · ${n}` : ''}</a>`).join('');
  const tabs = [['open', 'Open'], ['resolved', 'Resolved'], ['ignored', 'Ignored']]
    .map(([k, l]) => `<a class="chip" href="${esc(qs({ status: k, type: '' }))}"${status === k ? ' aria-current="true"' : ''}>${esc(T(l))}</a>`).join('');

  const rows = items.map((x) => {
    const ty = TYPES[x.type] || { label: x.type, color: 'blue' };
    const base = `/app/exceptions/${x.id}`;
    let actions = '';
    if (x.status === 'open') {
      if (x.type === 'missing') actions += btn(`${base}/retry`, T('Retry sync'), 'primary');
      if (x.type === 'duplicate') actions += `<a class="btn primary" href="${base}/void">${esc(T('Void extra copy…'))}</a>`;
      if (x.type === 'tax' || x.type === 'amount') actions += btn(`${base}/resolve`, T('Mark fixed'), 'primary');
      actions += btn(`${base}/ignore`, T('Ignore'));
    } else {
      actions += btn(`${base}/reopen`, T('Reopen'));
    }
    actions += `<a class="btn" href="/app/orders/${encodeURIComponent(x.order_id)}">${esc(T('History'))}</a>`;
    const note = x.status !== 'open' && x.resolution ? `<div class="meta">${esc(tx(lang, x.resolution))} · ${esc(T('{time} UTC', { time: fmtTime(x.resolved_at) }))}</div>` : '';
    return `<div class="row"><span class="dot ${ty.color}"></span><div class="main">
      <div class="title">${esc(T('Order {name}', { name: x.order_name }))} · ${esc(fmtMoney(x.amount_cents, x.currency))}<span class="tag ${ty.color}">${esc(T(ty.label))}</span></div>
      <div class="meta">${esc(tx(lang, x.detail, typeLabel))}</div><div class="meta">${esc(T('Fix: {fix}', { fix: tx(lang, x.fix) }))}</div>${note}</div>
      <div class="actions">${actions}</div></div>`;
  }).join('');

  const empty = status === 'open'
    ? (type ? 'Nothing in this category.' : 'Inbox zero. Every order checked made it into your books.')
    : status === 'resolved' ? 'No resolved items yet.' : 'No ignored items yet.';
  const connect = booksConnected ? '' : `<p class="notice info">${esc(T('Connect QuickBooks so SyncInbox can compare your orders with your books.'))} <a href="/qb/connect" data-top>${esc(T('Connect QuickBooks'))}</a></p>`;

  return `${connect}<div class="card">
  <div class="head"><h1>${esc(T('Exception inbox'))} <span class="badge${open ? '' : ' clear'}">${esc(open ? T('{n} to fix', { n: open }) : T('All clear ✓'))}</span></h1>
    <div class="actions">${btn('/app/check', T('Check now'))}<a class="btn" href="/app/export.csv${esc(qs({}))}">${esc(T('Export CSV'))}</a></div></div>
  <div class="bar" role="group" aria-label="${esc(T('Status'))}">${tabs}</div>
  <div class="bar" role="group" aria-label="${esc(T('Exception type'))}">${chips}</div>
  <div class="rows">${rows || `<div class="empty">${esc(T(empty))}</div>`}</div>
  <div class="foot"><span>${esc(lastCheck ? T('Last checked {time} UTC', { time: fmtTime(lastCheck) }) : T('Not checked yet'))}</span><span>${esc(T('Orders from the last 30 days are checked every hour.'))}</span></div>
</div>`;
}

export function voidPage(x, entries, lang = 'en') {
  const T = (k, v) => t(lang, k, v);
  const keep = entries[0];
  const extra = entries.slice(1);
  return `<div class="card"><div class="panel">
  <h1>${esc(T('Void the extra copies of order {name}?', { name: x.order_name }))}</h1>
  <p>${T("This order was posted {n} times. SyncInbox will keep the first entry and <strong>void</strong> the others in QuickBooks. A voided entry stays in QuickBooks with a zero amount, so your accountant can still see it, but it can't be un-voided from SyncInbox.", { n: entries.length })}</p>
  <p class="meta">${esc(T("If QuickBooks won't void a copy (it refuses for some receipts when QuickBooks Payments is on), SyncInbox deletes that copy instead. The kept entry is never changed."))}</p>
  <table><thead><tr><th>${esc(T('Entry'))}</th><th>${esc(T('What happens'))}</th></tr></thead><tbody>
  <tr><td>${esc(keep)}</td><td>${esc(T('Kept'))}</td></tr>
  ${extra.map((e) => `<tr><td>${esc(e)}</td><td>${esc(T('Voided'))}</td></tr>`).join('')}
  </tbody></table>
  <div class="actions" style="justify-content:flex-start;margin-top:18px">
    <form method="post" action="/app/exceptions/${x.id}/void"><input type="hidden" name="confirm" value="yes"><button class="btn danger" type="submit">${esc(tn(lang, 'Void {n} copy', 'Void {n} copies', extra.length))}</button></form>
    <a class="btn" href="/app">${esc(T('Cancel'))}</a></div></div></div>`;
}

const STATUS_LABEL = { open: 'Open', resolved: 'Resolved', ignored: 'Ignored' };

export function historyPage(order, orderId, exceptions, events, lang = 'en') {
  const T = (k, v) => t(lang, k, v);
  const head = order
    ? `${esc(T('Order {name}', { name: order.name }))} · ${esc(fmtMoney(order.total_cents, order.currency))} <span class="meta">${esc(T('(tax {tax}, discount {discount}, created {date})', { tax: fmtMoney(order.tax_cents, order.currency), discount: fmtMoney(order.discount_cents, order.currency), date: String(order.created_at).slice(0, 10) }))}</span>`
    : esc(orderId);
  return `<div class="card"><div class="panel"><h1 style="display:block">${head}</h1></div>
  <div class="panel"><h2>${esc(T('Exceptions'))}</h2>${exceptions.length ? `<table><thead><tr><th>${esc(T('Type'))}</th><th>${esc(T('Status'))}</th><th>${esc(T('Detail'))}</th></tr></thead><tbody>
  ${exceptions.map((x) => `<tr><td>${esc(T(typeLabel(x.type)))}</td><td>${esc(T(STATUS_LABEL[x.status] || x.status))}</td><td>${esc(tx(lang, x.detail, typeLabel))}</td></tr>`).join('')}</tbody></table>` : `<p class="meta">${esc(T('None.'))}</p>`}</div>
  <div class="panel"><h2>${esc(T('Sync history'))}</h2>${events.length ? `<table><thead><tr><th>${esc(T('When (UTC)'))}</th><th>${esc(T('Event'))}</th><th>${esc(T('Detail'))}</th></tr></thead><tbody>
  ${events.map((h) => `<tr><td>${esc(fmtTime(h.at, 19))}</td><td>${esc(T(h.event))}</td><td>${esc(tx(lang, h.detail, typeLabel))}</td></tr>`).join('')}</tbody></table>` : `<p class="meta">${esc(T('No events yet.'))}</p>`}
  <p><a class="btn" href="/app">${esc(T('Back to inbox'))}</a></p></div></div>`;
}

export function settingsPage(shop, { mock, price, lang = 'en', plan = null, siteUrl = '', referralPrice = 25, referrerPrice = 26, better = null }) {
  const T = (k, v) => t(lang, k, v);
  const qbText = mock ? T('Connected (demo data)') : shop.qb_realm_id ? T('Connected · company {id}', { id: shop.qb_realm_id }) : T('Not connected');
  const langName = (LANGS.find((l) => l.code === lang) || LANGS[0]).name;
  return `<div class="card">
  ${shop.connection_error ? `<div class="panel"><p class="notice err">${esc(tx(lang, shop.connection_error))}</p></div>` : ''}
  <form class="panel" method="post" action="/app/settings">
    <h2>${esc(T('Alerts'))}</h2>
    <label for="alert_email">${esc(T('Send alerts to'))}</label>
    <input id="alert_email" name="alert_email" type="email" value="${esc(shop.alert_email)}" autocomplete="email" required>
    <label for="alert_mode">${esc(T('When'))}</label>
    <select id="alert_mode" name="alert_mode">
      <option value="daily"${shop.alert_mode === 'daily' ? ' selected' : ''}>${esc(T("Once a day, if there's anything new"))}</option>
      <option value="instant"${shop.alert_mode === 'instant' ? ' selected' : ''}>${esc(T('As soon as a new problem appears'))}</option>
    </select>
    <p class="meta">${esc(T('Alert emails are written in the language picked at the top of the page: {name}.', { name: langName }))}</p>
    <p><button class="btn primary" type="submit">${esc(T('Save'))}</button></p>
  </form>
  <div class="panel"><h2>QuickBooks</h2><p>${esc(qbText)}</p>${mock ? '' : `<a class="btn" href="/qb/connect" data-top>${esc(T(shop.qb_realm_id ? 'Reconnect QuickBooks' : 'Connect QuickBooks'))}</a>`}</div>
  <div class="panel"><h2>${esc(T('Plan'))}</h2><p>${esc(mock ? T('Demo mode — no billing.') : shop.billing_status === 'active' ? T('Active · US${price}/month, billed by Shopify', { price: shop.plan_price ?? price }) : T('Not subscribed'))}</p>
    ${planLine(shop, plan, lang)}
    ${better ? `<form method="post" action="/app/plan/update"><p class="notice ok">${esc(T(WHY[better.plan] || 'You qualify for a lower price.', { code: better.referredBy || '' }))} ${esc(T('Your price can drop to US${price}/month.', { price: better.price }))}</p>
      <p><button class="btn primary" type="submit">${esc(T('Lower my price to US${price}/month', { price: better.price }))}</button></p>
      ${mock ? '' : `<p class="meta">${esc(T('Shopify will ask you to approve the new price.'))}</p>`}</form>` : ''}</div>
  ${referralPanel(shop, plan, { lang, siteUrl, referralPrice, referrerPrice, standardPrice: price })}
  </div>`;
}

const PLAN_LABEL = { founding: 'Founding member · US${price}/month', referral: 'Referral price · US${price}/month (code {code})',
  referrer: 'Referrer price · US${price}/month (a seller used your code)', standard: 'Standard · US${price}/month' };
const WHY = { founding: "You're one of the first sellers on the waitlist, so you get the founding price.",
  referral: 'Referral code {code} gives you the referral price.',
  referrer: 'A seller who used your referral code has subscribed, so you get the referrer price.' };
function planLine(shop, plan, lang) {
  if (!plan) return '';
  return `<p class="meta">${esc(t(lang, PLAN_LABEL[plan.plan], { price: plan.price, code: plan.referredBy || '' }))}</p>`;
}

function referralPanel(shop, plan, { lang, siteUrl, referralPrice, referrerPrice, standardPrice }) {
  const T = (k, v) => t(lang, k, v);
  if (!shop.referral_code) return '';
  const link = siteUrl ? `${siteUrl}/?code=${shop.referral_code}` : '';
  let use = '';
  if (plan?.plan === 'standard' || plan?.plan === 'referrer') {
    use = `<form method="post" action="/app/referral" class="refform">
      <label for="ref_code">${esc(T('Have a referral code from another seller? Enter it to pay US${price}/month from now on.', { price: referralPrice }))}</label>
      <div class="refrow"><input id="ref_code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" pattern="[A-Za-z0-9]{4}" required placeholder="K7MQ">
      <button class="btn primary" type="submit">${esc(T('Use code'))}</button></div></form>`;
  } else if (plan?.plan === 'referral') {
    use = `<p class="meta">${esc(T("You're using referral code {code}.", { code: plan.referredBy }))}</p>`;
  } else if (plan?.plan === 'founding') {
    use = `<p class="meta">${esc(T('You already have the lowest price, so a referral code would not lower it.'))}</p>`;
  }
  return `<div class="panel"><h2>${esc(T('Referral code'))}</h2>
    <p>${esc(T('Your code:'))} <strong class="code">${esc(shop.referral_code)}</strong></p>
    <p class="meta">${esc(T('Sellers who use your code pay US${price}/month instead of US${standard}.', { price: referralPrice, standard: standardPrice }))}</p>
    ${plan && plan.price > referrerPrice ? `<p class="meta">${esc(T('When a seller who used your code subscribes, your own price drops to US${price}/month.', { price: referrerPrice }))}</p>` : ''}
    ${link ? `<p class="meta">${esc(T('Share link:'))} <a href="${esc(link)}">${esc(link)}</a></p>` : ''}
    ${use}</div>`;
}

/** Shown before the seller approves the subscription in Shopify. */
export function billingPage(plan, { lang = 'en', trialDays, referralPrice, standardPrice, codeAllowed }) {
  const T = (k, v) => t(lang, k, v);
  const why = WHY[plan.plan] ? T(WHY[plan.plan], { code: plan.referredBy || '' }) : '';
  return `<div class="card"><div class="panel">
  <h1>${esc(T('Your plan'))}</h1>
  <p class="bigprice">US$${esc(plan.price)}<small>${esc(T(' / month'))}</small></p>
  <p>${esc(t(lang, PLAN_LABEL[plan.plan], { price: plan.price, code: plan.referredBy || '' }))}</p>
  ${why ? `<p class="notice ok">${esc(why)}</p>` : ''}
  <p>${esc(T('The first {days} days are free. Shopify adds the fee to your Shopify bill after that; cancel before then and you pay nothing.', { days: trialDays }))}</p>
  <form method="post" action="/billing/start">
    ${codeAllowed ? `<label for="ref_code">${esc(T('Referral code from another seller (optional) — pay US${price}/month instead of US${standard}', { price: referralPrice, standard: standardPrice }))}</label>
    <input id="ref_code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" pattern="[A-Za-z0-9]{4}" placeholder="K7MQ">` : ''}
    <p><button class="btn primary" type="submit">${esc(T('Continue to approve in Shopify'))}</button></p>
  </form></div></div>`;
}

// ---- owner's stats page (/admin) ----
const PLAN_SHORT = { founding: 'Founding', referral: 'Referral (used a code)', referrer: 'Referrer (code was used)', standard: 'Standard' };
export function adminLoginPage(lang = 'en', configured = true) {
  const T = (k, v) => t(lang, k, v);
  return `<div class="card"><div class="panel"><h1>${esc(T('Owner stats'))}</h1>
  ${configured ? `<form method="post" action="/admin/login"><label for="token">${esc(T('Admin password (ADMIN_TOKEN)'))}</label>
  <input id="token" name="token" type="password" autocomplete="current-password" required>
  <p><button class="btn primary" type="submit">${esc(T('Sign in'))}</button></p></form>`
    : `<p class="notice info">${esc(T('Set ADMIN_TOKEN on the server to use this page.'))}</p>`}</div></div>`;
}

const countTable = (title, rows, T) => `<div class="panel"><h2>${esc(T(title))}</h2>${rows.length ? `<table><tbody>${rows.map(([k, n]) => `<tr><td>${esc(k)}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table>` : `<p class="meta">${esc(T('None.'))}</p>`}</div>`;

export function adminPage(st, { lang = 'en', mock }) {
  const T = (k, v) => t(lang, k, v);
  const tiles = [
    [T('Waitlist'), st.waitlist],
    [T('Founding places used'), `${st.foundingUsed} / ${st.foundingLimit}`],
    [T('Referral codes used'), st.referralsUsed],
    [T('Installed stores'), st.installed],
    [T('Paying or in trial'), st.subscribed],
    [T('Monthly revenue once trials end (US$)'), st.mrr],
  ].map(([k, v]) => `<div class="tile"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');
  const founding = st.founding.map((w) => `<tr><td class="num">${w.position}</td><td>${esc(w.email)}</td><td>${esc(w.store || '—')}</td><td><code>${esc(w.code)}</code></td><td>${esc(w.installed ? T(w.installed) : T('Not installed yet'))}</td><td>${esc(w.created_at.slice(0, 10))}</td></tr>`).join('');
  return `<div class="card"><div class="head"><h1>${esc(T('Owner stats'))}</h1><div class="actions"><a class="btn" href="/admin/waitlist.csv">${esc(T('Export waitlist (CSV)'))}</a>${mock ? '' : `<form method="post" action="/admin/logout"><button class="btn" type="submit">${esc(T('Sign out'))}</button></form>`}</div></div>
  <div class="tiles">${tiles}</div>
  <div class="panel"><h2>${esc(T('Founding members (first {n} on the waitlist)', { n: st.foundingLimit }))}</h2>
  <p class="meta">${esc(T('They get US${price}/month automatically when they install, matched by store address or email.', { price: st.foundingPrice }))}</p>
  ${founding ? `<div class="scroll"><table><thead><tr><th>#</th><th>Email</th><th>${esc(T('Store'))}</th><th>${esc(T('Code'))}</th><th>${esc(T('Installed'))}</th><th>${esc(T('Signed up'))}</th></tr></thead><tbody>${founding}</tbody></table></div>` : `<p class="meta">${esc(T('None.'))}</p>`}</div>
  ${countTable('Stores by plan', st.byPlan.map(([k, n]) => [`${T(PLAN_SHORT[k] || PLAN_SHORT.standard)} (US$${st.prices[k] ?? st.prices.standard})`, n]), T)}
  ${countTable('Top referrers', st.topReferrers.map(([k, n]) => [k, n]), T)}
  ${countTable('Signups by source', st.bySource, T)}
  ${countTable('Accounting tool', st.byTool, T)}
  ${countTable('Orders per month', st.byOrders, T)}
  ${countTable('Would pay US$29/month', st.byPay, T)}
  ${countTable('Page language', st.byLang, T)}
  <form class="panel" method="post" action="/admin/import">
    <h2>${esc(T('Import from Formspree'))}</h2>
    <p class="meta">${esc(T('Signups collected before the app was online are only in Formspree. In Formspree, open the form and press Export, then paste the CSV here. Emails already on the list are skipped.'))}</p>
    <label for="csv">CSV</label><textarea id="csv" name="csv" rows="6" required></textarea>
    <p><button class="btn primary" type="submit">${esc(T('Import'))}</button></p>
  </form></div>`;
}

export function installPage(problems = [], lang = 'en') {
  const T = (k, v) => t(lang, k, v);
  return `<div class="card"><div class="panel"><h1>${esc(T('Install SyncInbox'))}</h1>
  ${problems.length ? `<p class="notice err">${esc(T('Server setup is incomplete: {problems}', { problems: problems.join('; ') }))}</p>` : ''}
  <p>${esc(T('Install SyncInbox from the Shopify App Store. It then opens inside your Shopify admin, under Apps.'))}</p>
  <p><a class="btn primary" href="https://apps.shopify.com/search?q=syncinbox" target="_top" rel="noopener">${esc(T('Open the Shopify App Store'))}</a></p></div></div>`;
}

export const errorPage = (title, text, lang = 'en') => `<div class="card"><div class="panel"><h1>${esc(t(lang, title))}</h1><p>${esc(t(lang, text))}</p><p><a class="btn" href="/app">${esc(t(lang, 'Back'))}</a></p></div></div>`;

// Loaded inside the Shopify admin without an ID token: fetch one and reload (opened outside the admin: go there).
export const bouncePage = (embedKey, adminUrl, lang = 'en') => `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8">${appBridge(embedKey)}
<meta name="viewport" content="width=device-width, initial-scale=1"><title>SyncInbox</title><style>${CSS}</style></head>
<body><div class="wrap"><p class="empty" data-bounce data-admin="${esc(adminUrl)}" role="status">${esc(t(lang, 'Loading…'))}</p></div></body></html>`;

// Sends the whole browser tab to another site (Shopify's charge approval page, QuickBooks sign-in).
export const topGoPage = (embedKey, href, lang = 'en') => `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8">${appBridge(embedKey)}
<meta name="viewport" content="width=device-width, initial-scale=1"><title>SyncInbox</title><style>${CSS}</style></head>
<body><div class="wrap"><div class="card"><div class="panel"><p>${esc(t(lang, 'Opening Shopify to approve the charge…'))}</p>
<p><a class="btn primary" href="${esc(href)}" data-top-go>${esc(t(lang, 'Continue'))}</a></p></div></div></div></body></html>`;
