// Development stores (app reviewers) only have test orders: those are checked, after a short wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openRepo } from '../src/db.js';
import { runCheck } from '../src/sync.js';
import { config } from '../src/config.js';

const minsAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();
const order = (n, mins, extra = {}) => ({ id: `gid://shopify/Order/${n}`, name: `#${n}`, createdAt: minsAgo(mins), cancelled: false, test: false,
  currency: 'USD', totalCents: 1000, taxCents: 0, discountCents: 0, financialStatus: 'PAID', ...extra });

async function check(dev, { lookup = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'syncinbox-dev-'));
  try {
    const repo = openRepo(dir, 'd'.repeat(40));
    const S = 'dev.myshopify.com';
    repo.upsertShop(S, { access_token: 't', status: 'active', ...(lookup ? {} : { dev_store: dev ? 1 : 0, dev_checked: 1 }) });
    const cfg = config;
    // One entry in the books so the "connector stopped" warning doesn't take over.
    const entries = [{ id: 'SalesReceipt:9', docNumber: '9', privateNote: 'Shopify order #9', createdAt: minsAgo(300), totalCents: 1000, taxCents: 0 }];
    const adapters = {
      shopify: { fetchOrders: async () => [order(9, 300), order(1, 10, { test: true }), order(2, 10)], isDevStore: async () => dev },
      books: { connected: () => true, listEntries: async () => entries },
    };
    await runCheck({ repo, cfg, adapters }, S);
    return repo.db.prepare("SELECT order_name FROM exceptions WHERE shop = ? AND status = 'open' ORDER BY order_name").all(S).map((r) => r.order_name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a development store sees test orders after a few minutes', async () => {
  assert.deepEqual(await check(true), ['#1', '#2']);
});

test('a real store skips test orders and waits the full grace period', async () => {
  assert.deepEqual(await check(false), []);
});

test('a store installed before the flag existed is looked up on its next check', async () => {
  assert.deepEqual(await check(true, { lookup: true }), ['#1', '#2']);
  assert.deepEqual(await check(false, { lookup: true }), []);
});
