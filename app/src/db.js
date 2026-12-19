// SQLite storage (Node's built-in node:sqlite). Stores order totals only — no customer data.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { encrypt, decrypt, nowIso } from './util.js';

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
  lang TEXT NOT NULL DEFAULT 'en'
);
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
  // Databases made before translations were added: add the shops.lang column.
  if (!db.prepare('PRAGMA table_info(shops)').all().some((c) => c.name === 'lang')) db.exec("ALTER TABLE shops ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'");
  const q = (sql) => db.prepare(sql);
  const TOKEN_COLS = ['access_token', 'qb_access_token', 'qb_refresh_token'];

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
  };
}
