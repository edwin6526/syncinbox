// Pure reconciliation: Shopify orders vs. entries in the books → exceptions.
// No I/O here, so it is easy to test.
import { fmtMoney } from './util.js';

export const TYPES = {
  missing:   { label: 'Missing from books', color: 'red' },
  duplicate: { label: 'Duplicate sale',     color: 'amber' },
  tax:       { label: 'Tax mismatch',       color: 'amber' },
  amount:    { label: "Amount doesn't match", color: 'blue' },
};

export const normalizeName = (n) => String(n ?? '').trim().replace(/^#/, '').toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Which book entries belong to this order? Connectors put the Shopify order
// number either in DocNumber or in the memo (PrivateNote); QB_MATCH picks which.
export function entriesFor(order, entries, match = 'both') {
  const key = normalizeName(order.name);
  if (!key) return [];
  const re = new RegExp(`(^|[^0-9a-z])#?${escapeRe(key)}([^0-9a-z]|$)`);
  return entries
    .filter((e) => {
      const byDoc = match !== 'privatenote' && normalizeName(e.docNumber) === key;
      const byNote = match !== 'docnumber' && re.test(String(e.privateNote ?? '').toLowerCase());
      return byDoc || byNote;
    })
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * @param orders  [{id, name, createdAt, cancelled, test, currency, totalCents, taxCents, discountCents}]
 * @param entries [{id, docNumber, privateNote, createdAt, totalCents, taxCents}]
 * @returns findings [{orderId, orderName, type, amountCents, currency, detail, fix, entryIds}]
 */
export function reconcile(orders, entries, { now = Date.now(), graceMinutes = 120, match = 'both', includeTest = false } = {}) {
  const findings = [];
  for (const o of orders) {
    if (o.cancelled || (o.test && !includeTest)) continue;
    const cur = o.currency || 'USD';
    const m = (c) => fmtMoney(c, cur);
    const base = { orderId: o.id, orderName: o.name, amountCents: o.totalCents, currency: cur };
    const matched = entriesFor(o, entries, match);

    if (matched.length === 0) {
      if (now - Date.parse(o.createdAt) < graceMinutes * 60_000) continue; // still within the connector's normal delay
      findings.push({
        ...base, type: 'missing', entryIds: [],
        detail: `Created ${o.createdAt.slice(0, 10)} · never reached your books`,
        fix: 'Retry sync to post it now, or export CSV and post it by hand.',
      });
      continue;
    }

    if (matched.length > 1) {
      findings.push({
        ...base, type: 'duplicate', entryIds: matched.map((e) => e.id),
        detail: `Posted ${matched.length} times (${matched.map((e) => e.id).join(', ')})`,
        fix: 'Void the extra copies and keep the first one.',
      });
    }

    const first = matched[0];
    const taxDiff = first.taxCents - o.taxCents;
    const unexplained = (first.totalCents - o.totalCents) - taxDiff; // part of the gap that tax doesn't explain
    if (taxDiff !== 0) {
      findings.push({
        ...base, type: 'tax', entryIds: [first.id],
        detail: `Shopify tax ${m(o.taxCents)} vs books ${m(first.taxCents)}`,
        fix: 'Check the tax mapping in your connector, then correct this entry in your books.',
      });
    }
    if (unexplained !== 0) {
      let detail = `Shopify total ${m(o.totalCents)} vs books ${m(first.totalCents)}`;
      if (o.discountCents && Math.abs(unexplained) === o.discountCents) detail += ` · the ${m(o.discountCents)} discount looks missing`;
      findings.push({
        ...base, type: 'amount', entryIds: [first.id], detail,
        fix: 'Correct the entry in your books (often a discount or shipping line), then mark it resolved.',
      });
    }
  }
  return findings;
}

// Many orders missing and nothing at all in the books usually means the connector stopped.
export function looksStalled(findings, entries, minMissing = 3) {
  return entries.length === 0 && findings.filter((f) => f.type === 'missing').length >= minMissing;
}
