import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, entriesFor, looksStalled } from '../src/reconcile.js';
import { toCents, toCsv, encrypt, decrypt } from '../src/util.js';

const now = Date.parse('2026-12-19T12:00:00Z');
const order = (n, o = {}) => ({ id: `o${n}`, name: `#${n}`, createdAt: '2026-12-18T12:00:00Z', currency: 'USD', totalCents: 10000, taxCents: 800, discountCents: 0, ...o });
const entry = (id, doc, o = {}) => ({ id, docNumber: doc, privateNote: '', createdAt: '2026-12-18T13:00:00Z', totalCents: 10000, taxCents: 800, ...o });
const types = (f) => f.map((x) => `${x.orderName}:${x.type}`).sort();

test('clean order produces nothing', () => {
  assert.deepEqual(reconcile([order(1)], [entry('e1', '1')], { now }), []);
});

test('missing order is flagged only after the grace period', () => {
  assert.deepEqual(types(reconcile([order(1)], [], { now })), ['#1:missing']);
  const fresh = order(2, { createdAt: '2026-12-19T11:30:00Z' });
  assert.deepEqual(reconcile([fresh], [], { now, graceMinutes: 120 }), []);
});

test('duplicates list every copy, first posted first', () => {
  const f = reconcile([order(1)], [entry('b', '1', { createdAt: '2026-12-18T14:00:00Z' }), entry('a', '1')], { now });
  assert.deepEqual(types(f), ['#1:duplicate']);
  assert.deepEqual(f[0].entryIds, ['a', 'b']);
});

test('tax gap reports tax only, not amount, when tax explains the total', () => {
  const f = reconcile([order(1)], [entry('e', '1', { totalCents: 9200, taxCents: 0 })], { now });
  assert.deepEqual(types(f), ['#1:tax']);
});

test('missing discount is reported as amount mismatch with a hint', () => {
  const f = reconcile([order(1, { discountCents: 1300 })], [entry('e', '1', { totalCents: 11300 })], { now });
  assert.deepEqual(types(f), ['#1:amount']);
  assert.match(f[0].detail, /\$13\.00 discount looks missing/);
});

test('tax and amount can both be wrong', () => {
  const f = reconcile([order(1)], [entry('e', '1', { totalCents: 12000, taxCents: 500 })], { now });
  assert.deepEqual(types(f), ['#1:amount', '#1:tax']);
});

test('cancelled and test orders are skipped', () => {
  assert.deepEqual(reconcile([order(1, { cancelled: true }), order(2, { test: true })], [], { now }), []);
});

test('matching by memo and by doc number; #10 does not match #100', () => {
  const memo = entry('m', '', { privateNote: 'Shopify order #1042 synced' });
  assert.equal(entriesFor(order(1042), [memo], 'both').length, 1);
  assert.equal(entriesFor(order(1042), [memo], 'docnumber').length, 0);
  assert.equal(entriesFor(order(10), [entry('x', '100'), entry('y', '', { privateNote: 'order #100' })]).length, 0);
});

test('stalled connector: many missing and nothing in the books', () => {
  const f = reconcile([order(1), order(2), order(3)], [], { now });
  assert.equal(looksStalled(f, [], 3), true);
  assert.equal(looksStalled(f, [entry('e', '9')], 3), false);
});

test('money and CSV helpers', () => {
  assert.equal(toCents('184.20'), 18420);
  assert.equal(toCents('0.1'), 10);
  assert.equal(toCents('-5.5'), -550);
  assert.equal(toCents('12'), 1200);
  assert.equal(toCsv([['=SUM(A1)', 'a"b', '-12.50', '-x']]), `"'=SUM(A1)","a""b","-12.50","'-x"\r\n`);
});

test('token encryption round-trips and detects tampering', () => {
  const s = 'x'.repeat(40);
  const blob = encrypt(s, 'shpat_secret');
  assert.notEqual(blob, 'shpat_secret');
  assert.equal(decrypt(s, blob), 'shpat_secret');
  assert.throws(() => decrypt('y'.repeat(40), blob));
});
