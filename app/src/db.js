// SQLite storage (Node's built-in node:sqlite). Stores order totals only — no customer data.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { encrypt, decrypt, nowIso } from './util.js';
import { newCode } from './pricing.js';

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS shops (
  shop TEXT PRIMARY KEY,
  access_token TEXT,
  scope TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  installed_at TEXT,
  alert_email TEXT,
  alert_mode TEXT NOT NULL DEFAULT 'daily',
  billing_status TEXT NOT NULL DEFAULT 'none',
  subscription_id TEXT,
  plan_price INTEGER,
  qb_realm_id TEXT,
  qb_access_token TEXT,
  qb_refresh_token TEXT,
  qb_expires_at INTEGER,
  connection_error TEXT,
  connection_alerted INTEGER NOT NULL DEFAULT 0,
  last_check_at TEXT,
  last_digest_at TEXT,
  lang TEXT NOT NULL DEFAULT 'en',
  referral_code TEXT UNIQUE,       -- this store's own 4-character code
  referred_by TEXT,                -- the code this store used (US$25 plan)
  plan TEXT,                       -- founding | referral | standard (what Shopify bills)
  pending_plan TEXT,               -- plan waiting for the seller's approval in Shopify
  pending_referred_by TEXT,
  billing_started_at TEXT,
  shop_refresh_token TEXT,         -- Shopify refresh token (encrypted)
  shop_expires_at INTEGER,         -- when access_token expires (ms)
  shop_refresh_expires_at INTEGER
);
-- Waitlist signups sent from the landing page (or imported from a Formspree CSV export).
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  store TEXT,                      -- name.myshopify.com
  code TEXT NOT NULL UNIQUE,       -- their own referral code
  referred_by TEXT,                -- a code they entered when signing up
  source TEXT,
  page_language TEXT,
  accounting_tool TEXT,
  orders_per_month TEXT,
  would_pay TEXT,
  pain TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS waitlist_order ON waitlist (created_at, id);
CREATE TABLE IF NOT EXISTS orders (
  shop TEXT NOT NULL,
  order_id TEXT NOT NULL,
  name TEXT,
  created_at TEXT,
  currency TEXT,
  total_cents INTEGER,
  tax_cents INTEGER,
  discount_cents INTEGER,
  financial_status TEXT,
  PRIMARY KEY (shop, order_id)
);
CREATE TABLE IF NOT EXISTS exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_name TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  amount_cents INTEGER,
  currency TEXT,
  detail TEXT,
  fix TEXT,
  entry_ids TEXT,
  first_seen_at TEXT,
  updated_at TEXT,
  resolved_at TEXT,
  resolution TEXT,
  notified INTEGER NOT NULL DEFAULT 0,
  UNIQUE (shop, order_id, type)
);
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop TEXT NOT NULL,
  order_id TEXT NOT NULL,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS history_order ON history (shop, order_id, at);
`;

export function openRepo(dataDir, secret) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'syncinbox.db'));
  db.exec(SCHEMA);
  // Databases made by older versions: add the columns that came later.
  const have = new Set(db.prepare('PRAGMA table_info(shops)').all().map((c) => c.name));
  for (const [col, def] of [['lang', "TEXT NOT NULL DEFAULT 'en'"], ['referral_code', 'TEXT'], ['referred_by', 'TEXT'], ['plan', 'TEXT'],
    ['pending_plan', 'TEXT'], ['pending_referred_by', 'TEXT'], ['billing_started_at', 'TEXT'],
    ['shop_refresh_token', 'TEXT'], ['shop_expires_at', 'INTEGER'], ['shop_refresh_expires_at', 'INTEGER'], ['dev_store', 'INTEGER NOT NULL DEFAULT 0'], ['dev_checked', 'INTEGER NOT NULL DEFAULT 0'], ['uninstalled_at', 'TEXT']]) {
    if (!have.has(col)) db.exec(`ALTER TABLE shops ADD COLUMN ${col} ${def}`);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS shops_referral_code ON shops (referral_code)');
  const q = (sql) => db.prepare(sql);
  const TOKEN_COLS = ['access_token', 'shop_refresh_token', 'qb_access_token', 'qb_refresh_token'];

  const decode = (row) => {
    if (!row) return row;
    const r = { ...row };
    for (const c of TOKEN_COLS) r[c] = decrypt(secret, r[c]);
    return r;
  };

  return {
    db,
    getShop: (shop) => decode(q('SELECT * FROM shops WHERE shop = ?').get(shop)),
    activeShops: () => q("SELECT * FROM shops WHERE status = 'active'").all().map(decode),
    upsertShop(shop, fields) {
      const existing = q('SELECT shop FROM shops WHERE shop = ?').get(shop);
      if (!existing) q('INSERT INTO shops (shop, installed_at) VALUES (?, ?)').run(shop, nowIso());
      this.updateShop(shop, fields);
    },
    updateShop(shop, fields) {
      const keys = Object.keys(fields);
      if (!keys.length) return;
      const vals = keys.map((k) => (TOKEN_COLS.includes(k) ? encrypt(secret, fields[k]) : fields[k]));
      q(`UPDATE shops SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE shop = ?`).run(...vals, shop);
    },
    // Retention: drop orders, finished items and history older than the cutoff, except what an open item still needs.
    pruneOld(cutoffIso) {
      const open = `SELECT shop, order_id FROM exceptions WHERE status = 'open'`;
      const r = {
        exceptions: q(`DELETE FROM exceptions WHERE status != 'open' AND COALESCE(resolved_at, updated_at, first_seen_at) < ?`).run(cutoffIso).changes,
        history: q(`DELETE FROM history WHERE at < ? AND (shop, order_id) NOT IN (${open})`).run(cutoffIso).changes,
        orders: q(`DELETE FROM orders WHERE created_at < ? AND (shop, order_id) NOT IN (${open})`).run(cutoffIso).changes,
      };
      return r;
    },
    // Stores uninstalled before the cutoff whose shop/redact never came: erase them (returns how many).
    purgeUninstalled(cutoffIso) {
      const gone = q("SELECT shop FROM shops WHERE status = 'uninstalled' AND uninstalled_at IS NOT NULL AND uninstalled_at < ?").all(cutoffIso);
      for (const { shop } of gone) this.deleteShopData(shop);
      return gone.length;
    },
    deleteShopData(shop) {
      for (const t of ['history', 'exceptions', 'orders', 'shops']) q(`DELETE FROM ${t} WHERE shop = ?`).run(shop);
    },

    upsertOrders(shop, orders) {
      const st = q(`INSERT INTO orders (shop, order_id, name, created_at, currency, total_cents, tax_cents, discount_cents, financial_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (shop, order_id) DO UPDATE SET name = excluded.name, currency = excluded.currency,
          total_cents = excluded.total_cents, tax_cents = excluded.tax_cents,
          discount_cents = excluded.discount_cents, financial_status = excluded.financial_status`);
      db.exec('BEGIN');
      try {
        for (const o of orders) st.run(shop, o.id, o.name, o.createdAt, o.currency, o.totalCents, o.taxCents, o.discountCents, o.financialStatus ?? null);
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); throw err; }
    },
    getOrder: (shop, orderId) => q('SELECT * FROM orders WHERE shop = ? AND order_id = ?').get(shop, orderId),

    listExceptions(shop, { status = 'open', type } = {}) {
      const where = ['shop = ?', 'status = ?'];
      const args = [shop, status];
      if (type) { where.push('type = ?'); args.push(type); }
      return q(`SELECT * FROM exceptions WHERE ${where.join(' AND ')} ORDER BY first_seen_at DESC, id DESC`).all(...args);
    },
    countOpen: (shop) => q("SELECT type, COUNT(*) AS n FROM exceptions WHERE shop = ? AND status = 'open' GROUP BY type").all(shop),
    getException: (shop, id) => q('SELECT * FROM exceptions WHERE shop = ? AND id = ?').get(shop, id),
    exceptionsForOrder: (shop, orderId) => q('SELECT * FROM exceptions WHERE shop = ? AND order_id = ? ORDER BY id').all(shop, orderId),
    unnotifiedOpen: (shop) => q("SELECT * FROM exceptions WHERE shop = ? AND status = 'open' AND notified = 0 ORDER BY first_seen_at").all(shop),
    markNotified(ids) { const st = q('UPDATE exceptions SET notified = 1 WHERE id = ?'); for (const id of ids) st.run(id); },

    insertException(shop, f) {
      const t = nowIso();
      return q(`INSERT INTO exceptions (shop, order_id, order_name, type, status, amount_cents, currency, detail, fix, entry_ids, first_seen_at, updated_at)
        VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)`)
        .run(shop, f.orderId, f.orderName, f.type, f.amountCents, f.currency, f.detail, f.fix, JSON.stringify(f.entryIds || []), t, t);
    },
    refreshException(id, f) {
      q('UPDATE exceptions SET detail = ?, fix = ?, amount_cents = ?, entry_ids = ?, updated_at = ? WHERE id = ?')
        .run(f.detail, f.fix, f.amountCents, JSON.stringify(f.entryIds || []), nowIso(), id);
    },
    setExceptionStatus(id, status, resolution = null) {
      const resolved = status === 'open' ? null : nowIso();
      q('UPDATE exceptions SET status = ?, resolution = ?, resolved_at = ?, updated_at = ?, notified = CASE WHEN ? = \'open\' THEN 0 ELSE notified END WHERE id = ?')
        .run(status, resolution, resolved, nowIso(), status, id);
    },

    log: (shop, orderId, event, detail = '') => q('INSERT INTO history (shop, order_id, at, event, detail) VALUES (?, ?, ?, ?, ?)').run(shop, orderId, nowIso(), event, detail),
    historyFor: (shop, orderId) => q('SELECT * FROM history WHERE shop = ? AND order_id = ? ORDER BY at, id').all(shop, orderId),

    // ---- referral codes ----
    codeTaken: (code) => !!(q('SELECT 1 FROM shops WHERE referral_code = ?').get(code) || q('SELECT 1 FROM waitlist WHERE code = ?').get(code)),
    /** Who owns a code: { shop } for an installed store, { email, store } for a waitlist signup, or null. */
    codeOwner(code) {
      const s = q('SELECT shop, alert_email FROM shops WHERE referral_code = ?').get(code);
      if (s) return { shop: s.shop, email: s.alert_email };
      const w = q('SELECT email, store FROM waitlist WHERE code = ?').get(code);
      return w ? { email: w.email, shop: w.store } : null;
    },
    /** How many installed, subscribed stores (trial included) used one of these codes. */
    payingReferrals(codes, exceptShop = null) {
      const list = [...new Set(codes.filter(Boolean))];
      if (!list.length) return 0;
      return q(`SELECT COUNT(*) AS n FROM shops WHERE referred_by IN (${list.map(() => '?').join(',')}) AND status = 'active' AND billing_status = 'active' AND shop != ?`)
        .get(...list, exceptShop || '').n;
    },
    /** The installed store that owns a code, if it has installed. */
    shopForCode(code) {
      const s = q('SELECT * FROM shops WHERE referral_code = ?').get(code);
      if (s) return s;
      const w = q('SELECT email, store FROM waitlist WHERE code = ?').get(code);
      if (!w) return null;
      return q('SELECT * FROM shops WHERE shop = ? OR lower(alert_email) = ? LIMIT 1').get(w.store || '', w.email) || null;
    },
    /** A store's own code. A store that was on the waitlist keeps the code it got there. */
    ensureShopCode(shop) {
      const row = q('SELECT referral_code, alert_email FROM shops WHERE shop = ?').get(shop);
      if (!row) return null;
      if (row.referral_code) return row.referral_code;
      const w = this.waitlistFor(shop, row.alert_email);
      const mine = w && !q('SELECT 1 FROM shops WHERE referral_code = ?').get(w.code) ? w.code : newCode((c) => this.codeTaken(c));
      q('UPDATE shops SET referral_code = ? WHERE shop = ?').run(mine, shop);
      return mine;
    },

    // ---- waitlist ----
    /**
     * Adds a signup, or returns the existing one for that email (filling in a store or
     * referral code it didn't have yet). created_at can be given when importing.
     */
    addWaitlist(e) {
      const old = q('SELECT * FROM waitlist WHERE email = ?').get(e.email);
      if (old) {
        if ((!old.store && e.store) || (!old.referred_by && e.referred_by)) {
          q('UPDATE waitlist SET store = COALESCE(store, ?), referred_by = COALESCE(referred_by, ?) WHERE id = ?').run(e.store || null, e.referred_by || null, old.id);
        }
        return { ...q('SELECT * FROM waitlist WHERE id = ?').get(old.id), existed: true };
      }
      const code = newCode((c) => this.codeTaken(c));
      const r = q(`INSERT INTO waitlist (email, store, code, referred_by, source, page_language, accounting_tool, orders_per_month, would_pay, pain, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(e.email, e.store || null, code, e.referred_by || null, e.source || null, e.page_language || null,
        e.accounting_tool || null, e.orders_per_month || null, e.would_pay || null, e.pain || null, e.created_at || nowIso());
      return { ...q('SELECT * FROM waitlist WHERE id = ?').get(Number(r.lastInsertRowid)), existed: false };
    },
    /** 1-based place on the waitlist (earliest signup is 1). */
    waitlistPosition: (id) => {
      const me = q('SELECT created_at, id FROM waitlist WHERE id = ?').get(id);
      return me ? Number(q('SELECT COUNT(*) AS n FROM waitlist WHERE created_at < ? OR (created_at = ? AND id <= ?)').get(me.created_at, me.created_at, me.id).n) : null;
    },
    waitlistAll: () => q('SELECT * FROM waitlist ORDER BY created_at, id').all(),
    /** The waitlist signup that belongs to a store: same store address, else same email. */
    waitlistFor(shop, email) {
      return q('SELECT * FROM waitlist WHERE store = ? ORDER BY created_at, id LIMIT 1').get(shop)
        || (email ? q('SELECT * FROM waitlist WHERE email = ? LIMIT 1').get(String(email).toLowerCase()) : undefined)
        || null;
    },
    foundingIds: (limit) => new Set(q('SELECT id FROM waitlist ORDER BY created_at, id LIMIT ?').all(limit).map((r) => r.id)),
  };
}
