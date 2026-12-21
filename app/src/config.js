// Reads settings from environment variables (and from .env when present).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (!process.env.SYNCINBOX_SKIP_DOTENV && existsSync(envFile)) process.loadEnvFile(envFile);

const e = process.env;
const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const list = (v) => (v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const port = num(e.PORT, 3000);
const mock = e.MOCK === '1';

export const config = {
  root,
  port,
  mock,
  appUrl: (e.APP_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  // Signs session cookies and encrypts stored tokens. Mock mode may use a throwaway one.
  // Demo mode uses a fixed secret so a second `npm run demo` can still read its saved (fake) data.
  sessionSecret: e.SESSION_SECRET || (mock ? 'demo-mode-only-secret-not-for-real-stores-0001' : ''),
  dataDir: e.DATA_DIR || path.join(root, 'data'),
  shopify: {
    apiKey: e.SHOPIFY_API_KEY || '',
    apiSecret: e.SHOPIFY_API_SECRET || '',
    scopes: e.SHOPIFY_SCOPES || 'read_orders',
    apiVersion: e.SHOPIFY_API_VERSION || '2026-10',
    // The app opens inside the Shopify admin (App Bridge, ID tokens). SHOPIFY_EMBEDDED=false runs it standalone.
    embedded: e.SHOPIFY_EMBEDDED !== 'false',
  },
  qb: {
    clientId: e.QB_CLIENT_ID || '',
    clientSecret: e.QB_CLIENT_SECRET || '',
    environment: e.QB_ENVIRONMENT === 'production' ? 'production' : 'sandbox',
    itemId: e.QB_ITEM_ID || '',           // QuickBooks product/service used on posted sales receipts
    match: e.QB_MATCH || 'both',          // docnumber | privatenote | both
    minorVersion: e.QB_MINOR_VERSION || '75',
  },
  billing: {
    required: e.BILLING_REQUIRED !== '0',
    test: e.BILLING_TEST !== '0',         // test charges until you set BILLING_TEST=0
    price: num(e.PRICE_USD, 29),
    foundingPrice: num(e.FOUNDING_PRICE_USD, 16),
    foundingList: list(e.FOUNDING_EMAILS), // extra founding members by hand: emails or myshopify domains
    foundingLimit: num(e.FOUNDING_LIMIT, 20), // the first N people on the waitlist get the founding price
    referralPrice: num(e.REFERRAL_PRICE_USD, 25), // price for a store that used another seller's referral code
    referrerPrice: num(e.REFERRER_PRICE_USD, 26), // price for a store whose code a subscribed store used
    trialDays: num(e.TRIAL_DAYS, 30),
  },
  // The landing page (for referral share links and for accepting waitlist signups from it).
  siteUrl: (e.SITE_URL || '').replace(/\/$/, ''),
  // Password for the owner's stats page at /admin. Demo mode needs none.
  adminToken: e.ADMIN_TOKEN || '',
  checks: {
    windowDays: num(e.CHECK_WINDOW_DAYS, 30),
    graceMinutes: num(e.GRACE_MINUTES, 120),
    devGraceMinutes: num(e.DEV_GRACE_MINUTES, 5), // development stores (app reviewers, testing): show results soon   // connectors post late; don't flag brand-new orders
    intervalMinutes: num(e.CHECK_INTERVAL_MINUTES, 60),
    digestHourUtc: num(e.DIGEST_HOUR_UTC, 13), // 13:00 UTC ≈ 8am US Eastern
    stalledMinMissing: num(e.STALLED_MIN_MISSING, 3),
  },
  email: {
    resendKey: e.RESEND_API_KEY || '',
    from: e.EMAIL_FROM || 'SyncInbox <alerts@example.com>',
  },
};

// Not fatal, but the app can't do its job properly. Logged once at start-up.
export function configWarnings(c = config) {
  const w = [];
  if (c.mock) return w;
  if (!c.email.resendKey) w.push('RESEND_API_KEY is not set: alert emails are only saved on the server, never sent');
  else if (/@example\.com>?$/i.test(c.email.from)) w.push('EMAIL_FROM is still the example address: set it to an address on your Resend-verified domain');
  if (c.billing.test) w.push('BILLING_TEST is on: every subscription is a test charge. Set BILLING_TEST=0 for the live app');
  return w;
}

export function configProblems(c = config) {
  const p = [];
  if (c.sessionSecret.length < 32) p.push('SESSION_SECRET must be at least 32 characters');
  if (c.mock) return p;
  if (!c.shopify.apiKey) p.push('SHOPIFY_API_KEY is missing');
  if (!c.shopify.apiSecret) p.push('SHOPIFY_API_SECRET is missing');
  if (!c.qb.clientId) p.push('QB_CLIENT_ID is missing');
  if (!c.qb.clientSecret) p.push('QB_CLIENT_SECRET is missing');
  if (!c.appUrl.startsWith('https://')) p.push('APP_URL must be your public https:// address');
  if (c.adminToken && c.adminToken.length < 16) p.push('ADMIN_TOKEN must be at least 16 characters');
  return p;
}
