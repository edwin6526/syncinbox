// Order data older than the retention period is deleted, unless an open item still needs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openRepo } from '../src/db.js';
import { prune, RETENTION_DAYS } from '../src/sync.js';

test('old orders, finished items and history are deleted; open items keep theirs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-ret-'));
  try {
    const repo = openRepo(dir, 'r'.repeat(40));
    const S = 'ret.myshopify.com';
    repo.upsertShop(S, { access_token: 't', status: 'active' });
    const day = 86400_000, now = new Date('2027-06-01T00:00:00Z');
    const iso = (daysAgo) => new Date(now - daysAgo * day).toISOString();
    const q = (sql, ...a) => repo.db.prepare(sql).run(...a);
    for (const [id, age] of [['old', RETENTION_DAYS + 5], ['oldOpen', RETENTION_DAYS + 5], ['new', 3]]) {
      q('INSERT INTO orders (shop, order_id, name, created_at, currency, total_cents, tax_cents, discount_cents, financial_status) VALUES (?,?,?,?,?,?,?,?,?)', S, id, '#' + id, iso(age), 'USD', 100, 0, 0, 'PAID');
      q('INSERT INTO history (shop, order_id, at, event, detail) VALUES (?,?,?,?,?)', S, id, iso(age), 'x', 'y');
    }
    q("INSERT INTO exceptions (shop, order_id, order_name, type, status, first_seen_at, updated_at, resolved_at) VALUES (?,?,?,?,?,?,?,?)", S, 'old', '#old', 'missing', 'resolved', iso(200), iso(200), iso(RETENTION_DAYS + 1));
    q("INSERT INTO exceptions (shop, order_id, order_name, type, status, first_seen_at, updated_at) VALUES (?,?,?,?,?,?,?)", S, 'oldOpen', '#oldOpen', 'missing', 'open', iso(200), iso(200));
    const r = prune({ repo }, now);
    assert.deepEqual(r, { exceptions: 1, history: 1, orders: 1, uninstalled: 0 });
    const left = (t) => repo.db.prepare(`SELECT order_id FROM ${t} ORDER BY order_id`).all().map((x) => x.order_id);
    assert.deepEqual(left('orders'), ['new', 'oldOpen']);
    assert.deepEqual(left('history'), ['new', 'oldOpen']);
    assert.deepEqual(left('exceptions'), ['oldOpen']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a store uninstalled for over 30 days whose shop/redact never came is erased; newer ones and active ones stay', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-un-'));
  try {
    const repo = openRepo(dir, 'r'.repeat(40));
    const day = 86400_000, now = new Date('2027-06-01T00:00:00Z');
    const iso = (daysAgo) => new Date(now - daysAgo * day).toISOString();
    for (const [shop, status, at] of [['stale.myshopify.com', 'uninstalled', iso(31)], ['recent.myshopify.com', 'uninstalled', iso(5)],
      ['active.myshopify.com', 'active', iso(90)], ['legacy.myshopify.com', 'uninstalled', null]]) {
      repo.upsertShop(shop, { access_token: 't', status, uninstalled_at: at });
      repo.db.prepare('INSERT INTO orders (shop, order_id, name, created_at, currency, total_cents, tax_cents, discount_cents, financial_status) VALUES (?,?,?,?,?,?,?,?,?)').run(shop, '1', '#1', iso(1), 'USD', 100, 0, 0, 'PAID');
    }
    const r = prune({ repo }, now);
    assert.equal(r.uninstalled, 1);
    const left = (t) => repo.db.prepare(`SELECT DISTINCT shop FROM ${t} ORDER BY shop`).all().map((x) => x.shop);
    assert.deepEqual(left('shops'), ['active.myshopify.com', 'legacy.myshopify.com', 'recent.myshopify.com']);
    assert.deepEqual(left('orders'), ['active.myshopify.com', 'legacy.myshopify.com', 'recent.myshopify.com']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
