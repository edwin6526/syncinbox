// Shopify Admin API: OAuth (authorization code grant), orders, billing, webhook checks.
import { createHmac } from 'node:crypto';
import { hmacHex, hmacB64, safeEqual, toCents } from './util.js';
import { PLAN_NAMES } from './pricing.js';

export class ShopifyAuthError extends Error {}

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
export const isValidShop = (shop) => typeof shop === 'string' && SHOP_RE.test(shop);

export function buildAuthUrl(cfg, shop, state) {
  const u = new URL(`https://${shop}/admin/oauth/authorize`);
  u.searchParams.set('client_id', cfg.shopify.apiKey);
  u.searchParams.set('scope', cfg.shopify.scopes);
  u.searchParams.set('redirect_uri', `${cfg.appUrl}/auth/callback`);
  u.searchParams.set('state', state);
  return u.toString();
}

// Shopify signs the OAuth callback query: sorted "key=value" pairs joined by "&", minus hmac.
export function verifyOAuthQuery(params, secret) {
  const hmac = params.get('hmac');
  if (!hmac) return false;
  const msg = [...params.entries()]
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  return safeEqual(hmacHex(secret, msg), hmac);
}

// Webhooks carry a base64 HMAC of the raw body.
export const verifyWebhook = (rawBody, header, secret) => !!header && safeEqual(hmacB64(secret, rawBody), header);

// Shopify only accepts expiring offline tokens: the access token lasts about an hour and
// comes with a refresh token that is swapped for a new pair (the old refresh token stops working).
const tokenFields = (t) => ({
  access_token: t.access_token,
  scope: t.scope,
  refresh_token: t.refresh_token || null,
  expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : null,
  refresh_expires_at: t.refresh_token_expires_in ? Date.now() + t.refresh_token_expires_in * 1000 : null,
});

async function tokenRequest(shop, body, what) {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const why = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    const msg = `Shopify ${what} failed (${res.status})${why ? ': ' + why : ''}`;
    throw res.status === 400 || res.status === 401 || res.status === 403 ? new ShopifyAuthError(msg) : new Error(msg);
  }
  return tokenFields(await res.json());
}

export const exchangeCode = (cfg, shop, code) =>
  tokenRequest(shop, { client_id: cfg.shopify.apiKey, client_secret: cfg.shopify.apiSecret, code, expiring: 1 }, 'token exchange');

// Embedded apps: App Bridge gives the page a short-lived ID token (a JWT signed with the app secret).
// Returns the store it was issued for, or null if the token is not valid for this app.
const JWS_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export function verifyIdToken(cfg, token, now = Date.now()) {
  if (typeof token !== 'string' || !JWS_RE.test(token) || !cfg.shopify.apiSecret) return null;
  const [h, p, sig] = token.split('.');
  let header, claims;
  try { header = JSON.parse(Buffer.from(h, 'base64url')); claims = JSON.parse(Buffer.from(p, 'base64url')); } catch { return null; }
  if (header.alg !== 'HS256') return null;
  const want = createHmac('sha256', cfg.shopify.apiSecret).update(`${h}.${p}`).digest('base64url');
  if (!safeEqual(want, sig)) return null;
  const t = Math.floor(now / 1000), leeway = 10;
  if (!(claims.exp > t - leeway) || !(claims.nbf <= t + leeway)) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(cfg.shopify.apiKey)) return null;
  let dest;
  try { dest = new URL(claims.dest); } catch { return null; }
  if (dest.protocol !== 'https:' || claims.dest !== dest.origin || claims.iss !== `${dest.origin}/admin`) return null;
  return isValidShop(dest.hostname) ? dest.hostname : null;
}

// Token exchange: swap the ID token for an expiring offline access token (no redirect needed).
// A 400 means the ID token went stale; the caller fetches a fresh one and tries again.
export const exchangeIdToken = (cfg, shop, idToken) =>
  tokenRequest(shop, { client_id: cfg.shopify.apiKey, client_secret: cfg.shopify.apiSecret, grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
    subject_token: idToken, subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
    requested_token_type: 'urn:shopify:params:oauth:token-type:offline-access-token', expiring: 1 }, 'token exchange');

// The app's page inside the Shopify admin, e.g. after the seller approves a charge.
export function adminAppUrl(cfg, shop, host) {
  try {
    const h = Buffer.from(String(host || ''), 'base64').toString('utf8');
    if (/^admin\.shopify\.com\/store\/[a-z0-9][a-z0-9-]*$/.test(h)) return `https://${h}/apps/${cfg.shopify.apiKey}`;
  } catch { /* fall through */ }
  return `https://admin.shopify.com/store/${shop.replace(/\.myshopify\.com$/, '')}/apps/${cfg.shopify.apiKey}`;
}

export async function isDevStore(cfg, shop, token) {
  const d = await graphql(cfg, shop, token, '{ shop { plan { partnerDevelopment } } }');
  return !!d.shop?.plan?.partnerDevelopment;
}

export const refreshAccessToken = (cfg, shop, refreshToken) =>
  tokenRequest(shop, { client_id: cfg.shopify.apiKey, client_secret: cfg.shopify.apiSecret, grant_type: 'refresh_token', refresh_token: refreshToken }, 'token refresh');

export async function graphql(cfg, shop, token, query, variables = {}) {
  const res = await fetch(`https://${shop}/admin/api/${cfg.shopify.apiVersion}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    // Keep Shopify's own reason (it never contains the access token) so the server log says why.
    const why = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    const msg = `(${res.status})${why ? ': ' + why : ''}`;
    if (res.status === 401 || res.status === 403) throw new ShopifyAuthError(`Shopify refused access ${msg}`);
    throw new Error(`Shopify API error ${msg}`);
  }
  const body = await res.json();
  if (body.errors?.length) throw new Error('Shopify API: ' + body.errors.map((e) => e.message).join('; '));
  return body.data;
}

const ORDERS_Q = `query Orders($cursor: String, $q: String) {
  orders(first: 100, after: $cursor, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt cancelledAt test displayFinancialStatus currencyCode
      totalPriceSet { shopMoney { amount } }
      totalTaxSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
    }
  }
}`;

export async function fetchOrders(cfg, shop, token, sinceIso) {
  const out = [];
  let cursor = null;
  for (let page = 0; page < 100; page++) {
    const data = await graphql(cfg, shop, token, ORDERS_Q, { cursor, q: `created_at:>='${sinceIso}'` });
    for (const n of data.orders.nodes) {
      out.push({
        id: n.id,
        name: n.name,
        createdAt: n.createdAt,
        cancelled: !!n.cancelledAt,
        test: !!n.test,
        currency: n.currencyCode,
        financialStatus: n.displayFinancialStatus,
        totalCents: toCents(n.totalPriceSet?.shopMoney?.amount),
        taxCents: toCents(n.totalTaxSet?.shopMoney?.amount),
        discountCents: toCents(n.totalDiscountsSet?.shopMoney?.amount),
      });
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    cursor = data.orders.pageInfo.endCursor;
  }
  return out;
}

export async function shopInfo(cfg, shop, token) {
  const d = await graphql(cfg, shop, token, '{ shop { name email ianaTimezone } }');
  return d.shop;
}

// plan: founding | referral | standard. trialDays: the free days left (a new store gets the full trial;
// a store switching plans gets only what is left of its trial).
export async function createSubscription(cfg, shop, token, { price, plan = 'standard', founding, trialDays = cfg.billing.trialDays, returnUrl = `${cfg.appUrl}/billing/callback`, test = cfg.billing.test }) {
  if (founding && plan === 'standard') plan = 'founding';
  const d = await graphql(cfg, shop, token, `mutation Sub($name: String!, $returnUrl: URL!, $test: Boolean, $trialDays: Int, $lineItems: [AppSubscriptionLineItemInput!]!) {
    appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, trialDays: $trialDays, lineItems: $lineItems) {
      confirmationUrl
      appSubscription { id status }
      userErrors { field message }
    }
  }`, {
    name: PLAN_NAMES[plan] || PLAN_NAMES.standard,
    returnUrl,
    test,
    trialDays: Math.max(0, Math.round(trialDays)),
    lineItems: [{ plan: { appRecurringPricingDetails: { price: { amount: price, currencyCode: 'USD' }, interval: 'EVERY_30_DAYS' } } }],
  });
  const r = d.appSubscriptionCreate;
  if (r.userErrors?.length) throw new Error('Billing: ' + r.userErrors.map((e) => e.message).join('; '));
  return r;
}

export async function activeSubscription(cfg, shop, token) {
  const d = await graphql(cfg, shop, token, '{ currentAppInstallation { activeSubscriptions { id name status } } }');
  return d.currentAppInstallation.activeSubscriptions.find((s) => s.status === 'ACTIVE') || null;
}
