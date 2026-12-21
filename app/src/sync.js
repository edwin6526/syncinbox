// Runs one check for a shop: fetch → reconcile → update the inbox → alert.
import { reconcile, looksStalled } from './reconcile.js';
import { ShopifyAuthError } from './shopify.js';
import { BooksAuthError } from './quickbooks.js';
import { sendEmail, exceptionsEmail, connectionEmail } from './email.js';
import { nowIso } from './util.js';

const key = (orderId, type) => `${orderId}|${type}`;

export function applyFindings(repo, shop, findings, checkedOrderIds) {
  const opened = [];
  const resolved = [];
  const seen = new Set(findings.map((f) => key(f.orderId, f.type)));

  for (const f of findings) {
    const existing = repo.db.prepare('SELECT * FROM exceptions WHERE shop = ? AND order_id = ? AND type = ?').get(shop, f.orderId, f.type);
    if (!existing) {
      const r = repo.insertException(shop, f);
      repo.log(shop, f.orderId, 'detected', `${f.type}: ${f.detail}`);
      opened.push(Number(r.lastInsertRowid));
    } else if (existing.status === 'open') {
      repo.refreshException(existing.id, f);
    } else if (existing.status === 'resolved') {
      repo.refreshException(existing.id, f);
      repo.setExceptionStatus(existing.id, 'open');
      repo.log(shop, f.orderId, 'reopened', `${f.type} is back: ${f.detail}`);
      opened.push(existing.id);
    } // 'ignored' stays ignored
  }

  // Anything open that the latest check no longer finds has been fixed in the books.
  for (const ex of repo.listExceptions(shop, { status: 'open' })) {
    if (!seen.has(key(ex.order_id, ex.type)) && checkedOrderIds.has(ex.order_id)) {
      repo.setExceptionStatus(ex.id, 'resolved', 'Fixed in your books (confirmed by check)');
      repo.log(shop, ex.order_id, 'resolved', `${ex.type}: no longer found`);
      resolved.push(ex.id);
    }
  }
  return { opened, resolved };
}

async function connectionProblem(ctx, shop, problem) {
  const { repo, cfg } = ctx;
  repo.updateShop(shop.shop, { connection_error: problem, last_check_at: nowIso() });
  if (!shop.connection_alerted) {
    await sendEmail(cfg, { to: shop.alert_email, ...connectionEmail(cfg, shop, problem) }).catch((e) => console.error(`[email] connection notice failed for ${shop.shop}:`, e.message));
    repo.updateShop(shop.shop, { connection_alerted: 1 });
  }
  return { error: problem };
}

export async function runCheck(ctx, shopName) {
  const { repo, cfg, adapters } = ctx;
  const shop = repo.getShop(shopName);
  if (!shop || shop.status !== 'active') return { error: 'Shop is not installed' };
  if (!adapters.books.connected(shop)) return { needsBooks: true };

  const since = new Date(Date.now() - cfg.checks.windowDays * 86400_000);
  let orders, entries;
  try {
    orders = await adapters.shopify.fetchOrders(shop, since.toISOString());
  } catch (err) {
    if (err instanceof ShopifyAuthError) return connectionProblem(ctx, shop, 'SyncInbox lost access to your Shopify store. Reinstall the app to reconnect.');
    throw err;
  }
  try {
    entries = await adapters.books.listEntries(shop, since.toISOString().slice(0, 10));
  } catch (err) {
    if (err instanceof BooksAuthError) return connectionProblem(ctx, shop, 'Your QuickBooks connection is broken. Reconnect QuickBooks in Settings.');
    throw err;
  }

  repo.upsertOrders(shop.shop, orders);
  // Development stores (app reviewers, trying the app out) only have test orders: check those too, and sooner.
  // Stores installed before this was recorded are looked up once.
  if (!shop.dev_checked && adapters.shopify.isDevStore) {
    const d = await adapters.shopify.isDevStore(shop).catch(() => null);
    if (d !== null) { shop.dev_store = d ? 1 : 0; repo.updateShop(shop.shop, { dev_store: shop.dev_store, dev_checked: 1 }); }
  }
  const dev = !!shop.dev_store;
  const findings = reconcile(orders, entries, { graceMinutes: dev ? cfg.checks.devGraceMinutes : cfg.checks.graceMinutes, match: cfg.qb.match, includeTest: dev });
  const { opened, resolved } = applyFindings(repo, shop.shop, findings, new Set(orders.map((o) => o.id)));

  const stalled = looksStalled(findings, entries, cfg.checks.stalledMinMissing);
  if (stalled) {
    await connectionProblem(ctx, shop, `No orders from the last ${cfg.checks.windowDays} days reached your books. Your Shopify → QuickBooks connector may have stopped.`);
  } else {
    repo.updateShop(shop.shop, { connection_error: null, connection_alerted: 0, last_check_at: nowIso() });
  }

  if (shop.alert_mode === 'instant' && opened.length) await sendNewExceptions(ctx, shop, { instant: true });
  return { orders: orders.length, entries: entries.length, findings: findings.length, opened: opened.length, resolved: resolved.length, stalled };
}

export async function sendNewExceptions(ctx, shop, { instant = false } = {}) {
  const { repo, cfg } = ctx;
  const items = repo.unnotifiedOpen(shop.shop);
  if (!items.length || !shop.alert_email) return { sent: 0 };
  const totalOpen = repo.countOpen(shop.shop).reduce((a, r) => a + Number(r.n), 0);
  await sendEmail(cfg, { to: shop.alert_email, ...exceptionsEmail(cfg, shop, items, totalOpen, { instant }) });
  repo.markNotified(items.map((x) => x.id));
  return { sent: items.length };
}

// Called every minute: due checks, and the daily digest at DIGEST_HOUR_UTC.
// Order data is kept for RETENTION_DAYS (see the privacy policy), then deleted.
export const RETENTION_DAYS = 90;
export const UNINSTALL_ERASE_DAYS = 30;
let lastPrune = 0;
export function prune(ctx, now = new Date()) {
  const r = ctx.repo.pruneOld(new Date(now - RETENTION_DAYS * 86400_000).toISOString());
  // Safety net: Shopify sends shop/redact 48 hours after an uninstall. If it never arrived, erase the store after 30 days.
  r.uninstalled = ctx.repo.purgeUninstalled(new Date(now - UNINSTALL_ERASE_DAYS * 86400_000).toISOString());
  if (r.orders || r.exceptions || r.history || r.uninstalled) console.log('[prune]', JSON.stringify(r));
  return r;
}

export async function tick(ctx, now = new Date()) {
  const { repo, cfg } = ctx;
  if (now - lastPrune >= 3600_000) { lastPrune = +now; try { prune(ctx, now); } catch (err) { console.error('[prune]', err.message); } }
  for (const shop of repo.activeShops()) {
    if (!cfg.mock && cfg.billing.required && shop.billing_status !== 'active') continue;
    try {
      const last = shop.last_check_at ? Date.parse(shop.last_check_at) : 0;
      if (now - last >= cfg.checks.intervalMinutes * 60_000) await runCheck(ctx, shop.shop);
      const today = now.toISOString().slice(0, 10);
      if (shop.alert_mode === 'daily' && now.getUTCHours() === cfg.checks.digestHourUtc && shop.last_digest_at !== today) {
        await sendNewExceptions(ctx, repo.getShop(shop.shop));
        repo.updateShop(shop.shop, { last_digest_at: today });
      }
    } catch (err) {
      console.error(`[tick] ${shop.shop}:`, err.message);
    }
  }
}
