// QuickBooks Online: OAuth 2.0, reading sales receipts/invoices, posting and voiding.
import { toCents } from './util.js';

export class BooksAuthError extends Error {}

const AUTH_URL = 'https://appcenter.intuit.com/connect/oauth2';
const TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
const apiBase = (cfg) => (cfg.qb.environment === 'production'
  ? 'https://quickbooks.api.intuit.com'
  : 'https://sandbox-quickbooks.api.intuit.com');

export function buildAuthUrl(cfg, state) {
  const u = new URL(AUTH_URL);
  u.searchParams.set('client_id', cfg.qb.clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'com.intuit.quickbooks.accounting');
  u.searchParams.set('redirect_uri', `${cfg.appUrl}/qb/callback`);
  u.searchParams.set('state', state);
  return u.toString();
}

async function tokenRequest(cfg, form) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${cfg.qb.clientId}:${cfg.qb.clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams(form),
  });
  if (res.status === 400 || res.status === 401) throw new BooksAuthError('QuickBooks refused the connection — please reconnect.');
  if (!res.ok) throw new Error(`QuickBooks token error (${res.status})`);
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
  if (res.status === 401) throw new BooksAuthError('QuickBooks access expired — please reconnect.');
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.Fault) {
    const msg = data.Fault?.Error?.map((e) => e.Detail || e.Message).join('; ') || `HTTP ${res.status}`;
    throw new Error('QuickBooks: ' + msg);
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

export async function createSalesReceipt(cfg, realm, token, order) {
  if (!cfg.qb.itemId) throw new Error('Set QB_ITEM_ID (the QuickBooks product/service to post Shopify sales to) before using Retry sync.');
  const netCents = order.total_cents - order.tax_cents;
  const body = {
    DocNumber: String(order.name).replace(/^#/, '').slice(0, 21),
    TxnDate: String(order.created_at).slice(0, 10),
    PrivateNote: `Shopify order ${order.name} (posted by SyncInbox)`,
    Line: [{
      DetailType: 'SalesItemLineDetail',
      Amount: netCents / 100,
      Description: `Shopify order ${order.name}`,
      SalesItemLineDetail: { ItemRef: { value: cfg.qb.itemId } },
    }],
    // Companies on QuickBooks automated sales tax may recalculate this; verify in a sandbox first.
    TxnTaxDetail: { TotalTax: order.tax_cents / 100 },
  };
  const d = await api(cfg, realm, token, 'POST', 'salesreceipt', body);
  return `SalesReceipt:${d.SalesReceipt.Id}`;
}

export async function voidEntry(cfg, realm, token, entryId) {
  const [kind, id] = entryId.split(':');
  const path = KINDS[kind];
  if (!path) throw new Error(`Can't void entry ${entryId}`);
  const cur = await api(cfg, realm, token, 'GET', `${path}/${encodeURIComponent(id)}`);
  const syncToken = cur[kind].SyncToken;
  await api(cfg, realm, token, 'POST', `${path}?operation=void`, { Id: id, SyncToken: syncToken, sparse: true });
}
