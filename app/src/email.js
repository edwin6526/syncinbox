// Alert emails. Uses Resend (https://resend.com) when RESEND_API_KEY is set,
// otherwise writes each email to data/outbox/ so you can read it locally.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TYPES } from './reconcile.js';
import { fmtMoney } from './util.js';
import { t, tn, tx } from './i18n.js';

export async function sendEmail(cfg, { to, subject, text }) {
  if (!to) return { skipped: 'no recipient' };
  if (cfg.email.resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.email.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: cfg.email.from, to: [to], subject, text }),
    });
    if (!res.ok) {
      const why = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200); // Resend's reason; it never holds the key
      throw new Error(`Email send failed (${res.status})${why ? ': ' + why : ''}`);
    }
    return { sent: true };
  }
  // No key: the email is only saved on the server. Say so in the log every time, so it is never missed.
  console.warn(`[email] RESEND_API_KEY is not set, so this email was NOT sent (saved to the outbox folder): "${subject}"`);
  const dir = path.join(cfg.dataDir, 'outbox');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 7)}.txt`);
  writeFileSync(file, `To: ${to}\nSubject: ${subject}\n\n${text}`);
  return { file };
}

const typeLabel = (code) => TYPES[code]?.label || code;

export function exceptionsEmail(cfg, shop, items, totalOpen, { instant = false } = {}) {
  const L = shop.lang || 'en';
  const n = items.length;
  const subject = instant
    ? tn(L, 'SyncInbox: {n} new sync problem in {shop}', 'SyncInbox: {n} new sync problems in {shop}', n, { shop: shop.shop })
    : t(L, 'SyncInbox daily summary: {n} new, {open} open', { n, open: totalOpen });
  const lines = items.map((x) => `• ${t(L, 'Order {name}', { name: x.order_name })} · ${fmtMoney(x.amount_cents, x.currency)} — ${t(L, typeLabel(x.type))}\n  ${tx(L, x.detail, typeLabel)}\n  ${t(L, 'Fix: {fix}', { fix: tx(L, x.fix) })}`);
  const text = [
    tn(L, '{n} new sync problem found in {shop}. {open} open in total.', '{n} new sync problems found in {shop}. {open} open in total.', n, { shop: shop.shop, open: totalOpen }),
    '',
    ...lines,
    '',
    t(L, 'Open your inbox: {url}', { url: `${cfg.appUrl}/app` }),
    '',
    t(L, shop.alert_mode === 'instant' ? 'You get these as soon as a problem appears. Change it in Settings.' : 'You get these once a day. Change it in Settings.'),
  ].join('\n');
  return { subject, text };
}

export function connectionEmail(cfg, shop, problem) {
  const L = shop.lang || 'en';
  const p = tx(L, problem);
  return {
    subject: t(L, 'SyncInbox: action needed — {problem}', { problem: p.slice(0, 60) }),
    text: `${p}\n\n${t(L, "Until this is fixed, new orders may not reach your books and SyncInbox can't check them.")}\n\n${t(L, 'Fix it here: {url}', { url: `${cfg.appUrl}/app/settings` })}\n`,
  };
}

/** To seller B when a store that used B's code has subscribed and B can now pay less. */
export function referrerEmail(cfg, shop, { code, from, to }) {
  const L = shop.lang || 'en';
  return {
    subject: t(L, 'SyncInbox: a seller used your code — your price can drop to US${price}/month', { price: to }),
    text: [
      t(L, 'A seller who used your referral code {code} has subscribed to SyncInbox. Thank you!', { code }),
      t(L, 'Your price can drop from US${from}/month to US${to}/month.', { from, to }),
      '',
      t(L, 'Approve the new price here: {url}', { url: `${cfg.appUrl}/app/settings` }),
    ].join('\n') + '\n',
  };
}
