// Plans, referral codes and store addresses. Pure functions, no I/O, so they are easy to test.
import { randomInt } from 'node:crypto';

// Every price a store qualifies for; the lowest wins (ties: the order below).
// Defaults: founding US$16, referral (used a code) US$25, referrer (their code was used) US$26, standard US$29.
export function planFor({ founding, referred, referrer }, billing) {
  const options = [
    founding && { plan: 'founding', price: billing.foundingPrice },
    referred && { plan: 'referral', price: billing.referralPrice },
    referrer && { plan: 'referrer', price: billing.referrerPrice },
    { plan: 'standard', price: billing.price },
  ].filter(Boolean);
  return options.reduce((best, o) => (o.price < best.price ? o : best));
}

export const PLAN_NAMES = {
  founding: 'SyncInbox — founding member',
  referral: 'SyncInbox — referred',
  referrer: 'SyncInbox — referrer',
  standard: 'SyncInbox',
};

// 4 characters, no look-alikes (0/O, 1/I/L) so codes are easy to read out loud and type.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);

/** "k7mq", " K7MQ " → "K7MQ"; anything that isn't a valid 4-character code → null. */
export function normalizeCode(v) {
  const c = String(v ?? '').trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

/** A new code that `taken(code)` says is free. */
export function newCode(taken) {
  for (let i = 0; i < 1000; i++) {
    let c = '';
    for (let j = 0; j < 4; j++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!taken(c)) return c;
  }
  throw new Error('Could not find a free referral code');
}

/**
 * What sellers type for their store → "name.myshopify.com", or null.
 * Accepts "name", "name.myshopify.com", "https://name.myshopify.com/admin",
 * and Shopify admin links like "admin.shopify.com/store/name".
 * A custom domain (mystore.com) can't be turned into the store's address, so it gives null.
 */
export function normalizeStore(v) {
  let s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '');
  const admin = /^admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/.exec(s);
  if (admin) return `${admin[1]}.myshopify.com`;
  s = s.split(/[/?#]/)[0];
  if (/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(s)) return s;
  if (/^[a-z0-9][a-z0-9-]*$/.test(s) && s.length <= 60) return `${s}.myshopify.com`;
  return null;
}

export const normalizeEmail = (v) => {
  const e = String(v ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : null;
};
