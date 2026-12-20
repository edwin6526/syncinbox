// QuickBooks Online: OAuth 2.0, reading sales receipts/invoices, posting and voiding.
import { toCents } from './util.js';

export class BooksAuthError extends Error {}

// OAuth endpoints come from Intuit's discovery document (cached for a day); these are the fallback.
const FALLBACK = { authorization_endpoint: 'https://appcenter.intuit.com/connect/oauth2',
  token_endpoint: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer' };
const DISCOVERY = { production: 'https://developer.api.intuit.com/.well-known/openid_configuration',
  sandbox: 'https://developer.api.intuit.com/.well-known/openid_sandbox_configuration' };
const discovered = new Map();
const isIntuitHttps = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && /(^|\.)intuit\.com$/.test(u.hostname); } catch { return false; } };
export async function endpoints(cfg) {
  const key = cfg.qb.environment === 'production' ? 'production' : 'sandbox';
  const hit = discovered.get(key);
  if (hit && Date.now() - hit.at < 86400_000) return hit.value;
  let value = FALLBACK;
  try {
    const res = await fetch(DISCOVERY[key], { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const d = await res.json();
      if (isIntuitHttps(d.authorization_endpoint) && isIntuitHttps(d.token_endpoint)) value = { authorization_endpoint: d.authorization_endpoint, token_endpoint: d.token_endpoint };
    }
  } catch (err) { console.error('[qb discovery]', err.message); }
  discovered.set(key, { at: value === FALLBACK ? Date.now() - 86400_000 + 600_000 : Date.now(), value }); // retry a failed lookup after 10 min
  return value;
}
const apiBase = (cfg) => (cfg.qb.environment === 'production'
  ? 'https://quickbooks.api.intuit.com'
  : 'https://sandbox-quickbooks.api.intuit.com');

export async function buildAuthUrl(cfg, state) {
  const u = new URL((await endpoints(cfg)).authorization_endpoint);
  u.searchParams.set('client_id', cfg.qb.clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'com.intuit.quickbooks.accounting');
  u.searchParams.set('redirect_uri', `${cfg.appUrl}/qb/callback`);
  u.searchParams.set('state', state);
  return u.toString();
}

async function tokenRequest(cfg, form) {
  const res = await fetch((await endpoints(cfg)).token_endpoint, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${cfg.qb.clientId}:${cfg.qb.clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams(form),
  });
  const tid = res.headers.get('intuit_tid');
  if (!res.ok) console.error(`[qb token] ${res.status} intuit_tid=${tid}`);
  if (res.status === 400 || res.status === 401) throw new BooksAuthError('QuickBooks refused the connection — please reconnect.');
  if (!res.ok) throw new Error(`QuickBooks token error (${res.status}${tid ? `, intuit_tid ${tid}` : ''})`);
  const t = await res.json();
  return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000 };
}

export const exchangeCode = (cfg, code) =>
  tokenRequest(cfg, { grant_type: 'authorization_code', code, redirect_uri: `${cfg.appUrl}/qb/callback` });
export const refreshTokens = (cfg, refreshToken) =>
  tokenRequest(cfg, { grant_type: 'refresh_token', refresh_token: refreshToken });

async function api(cfg, realm, token, method, pathAndQuery, body) {
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  const res = await fetch(`${apiBase(cfg)}/v3/company/${encodeURIComponent(realm)}/${pathAndQuery}${sep}minorversion=${cfg.qb.minorVersion}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  // intuit_tid identifies the request for Intuit support: log it with every failure.
  const tid = res.headers.get('intuit_tid');
  if (res.status === 401) { console.error(`[qb ${method}] 401 intuit_tid=${tid}`); throw new BooksAuthError('QuickBooks access expired — please reconnect.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.Fault) {
    const msg = data.Fault?.Error?.map((e) => e.Detail || e.Message).join('; ') || `HTTP ${res.status}`;
    console.error(`[qb ${method}] ${res.status} intuit_tid=${tid}: ${msg}`);
    throw new Error('QuickBooks: ' + msg + (tid ? ` (intuit_tid ${tid})` : ''));
  }
  return data;
}

const KINDS = { SalesReceipt: 'salesreceipt', Invoice: 'invoice' };

function toEntry(kind, r) {
  return {
    id: `${kind}:${r.Id}`,
    docNumber: r.DocNumber || '',
    privateNote: r.PrivateNote || '',
    createdAt: r.MetaData?.CreateTime || r.TxnDate,
    totalCents: toCents(r.TotalAmt),
    taxCents: toCents(r.TxnTaxDetail?.TotalTax ?? 0),
  };
}

export async function listEntries(cfg, realm, token, sinceDate) {
  const out = [];
  for (const kind of Object.keys(KINDS)) {
    for (let start = 1; ; start += 1000) {
      const q = `select * from ${kind} where TxnDate >= '${sinceDate}' startposition ${start} maxresults 1000`;
      const d = await api(cfg, realm, token, 'GET', `query?query=${encodeURIComponent(q)}`);
      const rows = d.QueryResponse?.[kind] || [];
      out.push(...rows.filter((r) => r.PrivateNote !== 'Voided').map((r) => toEntry(kind, r)));
      if (rows.length < 1000) break;
    }
  }
  return out;
}

// The product/service a posted sale goes on. Every company has its own item IDs, so unless QB_ITEM_ID is set
// (single-company setups), use the company's "Services" item, or else its first active service item.
const itemCache = new Map();
export async function salesItemId(cfg, realm, token) {
  if (cfg.qb.itemId) return cfg.qb.itemId;
  if (itemCache.has(realm)) return itemCache.get(realm);
  const find = async (where) => {
    const q = `select Id from Item where ${where} maxresults 1`;
    const d = await api(cfg, realm, token, 'GET', `query?query=${encodeURIComponent(q)}`);
    return d.QueryResponse?.Item?.[0]?.Id || null;
  };
  const id = await find("Name = 'Services'") || await find("Type = 'Service' and Active = true");
  if (!id) throw new Error('Add a product or service in QuickBooks (for example "Services") so SyncInbox can post sales to it.');
  itemCache.set(realm, id);
  return id;
}

export async function createSalesReceipt(cfg, realm, token, order) {
  const itemId = await salesItemId(cfg, realm, token);
  const netCents = order.total_cents - order.tax_cents;
  const body = {
    DocNumber: String(order.name).replace(/^#/, '').slice(0, 21),
    TxnDate: String(order.created_at).slice(0, 10),
    PrivateNote: `Shopify order ${order.name} (posted by SyncInbox)`,
    Line: [{
      DetailType: 'SalesItemLineDetail',
      Amount: netCents / 100,
      Description: `Shopify order ${order.name}`,
      SalesItemLineDetail: { ItemRef: { value: itemId } },
    }],
    // Companies on QuickBooks automated sales tax may recalculate this; verify in a sandbox first.
    TxnTaxDetail: { TotalTax: order.tax_cents / 100 },
  };
  const d = await api(cfg, realm, token, 'POST', 'salesreceipt', body);
  return `SalesReceipt:${d.SalesReceipt.Id}`;
}

// Voids an extra copy. Returns 'voided', or 'deleted' when QuickBooks won't void it (it refuses for some
// receipts in companies with QuickBooks Payments, even ones paid in cash).
export async function voidEntry(cfg, realm, token, entryId) {
  const [kind, id] = entryId.split(':');
  const path = KINDS[kind];
  if (!path) throw new Error(`Can't void entry ${entryId}`);
  const cardMsg = `${entryId} has a QuickBooks Payments card payment, so SyncInbox won't void it. Void or delete it in QuickBooks; the next check marks this item fixed.`;
  const refuse = (why) => Object.assign(new Error(cardMsg), { why });
  // Always work from the entry as it is now (fresh SyncToken), never a cached copy.
  const read = async () => (await api(cfg, realm, token, 'GET', `${path}/${encodeURIComponent(id)}`))[kind];
  const rec = await read();
  // A card actually charged through QuickBooks Payments: voiding or deleting the entry would touch that charge.
  // SyncInbox never does: leave it to the seller.
  const cc = rec.CreditCardPayment;
  const ccState = cc ? `card block: ${Object.keys(cc).join('+') || 'empty'}, charge ${cc.CreditChargeResponse?.Status || 'none'}` : 'no card block';
  if (cc?.CreditChargeResponse?.Status === 'Completed' || cc?.CreditChargeResponse?.CCTransId) throw refuse(`charged through QuickBooks Payments; ${ccState}`);
  try {
    await api(cfg, realm, token, 'POST', `${path}?operation=void`, { Id: id, SyncToken: rec.SyncToken, sparse: true });
    return 'voided';
  } catch (err) {
    if (!/credit card amount/i.test(err.message)) throw err;
    console.error(`[qb void] ${entryId}: QuickBooks won't void (${ccState}); deleting the copy instead`);
    try {
      const now = await read();
      await api(cfg, realm, token, 'POST', `${path}?operation=delete`, { Id: id, SyncToken: now.SyncToken });
      return 'deleted';
    } catch (err2) {
      throw Object.assign(new Error(`QuickBooks won't let SyncInbox void or delete ${entryId}. Void or delete it in QuickBooks; the next check marks this item fixed.`),
        { why: `QuickBooks refused both void and delete; ${ccState}: ${err.message} / ${err2.message}` });
    }
  }
}
