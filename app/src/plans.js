// Which plan a store gets. Lowest price wins: founding US$19, referral US$25, standard US$29.
import { planFor, normalizeCode } from './pricing.js';

/** Is this code usable by this store? Returns null if fine, else an English error key. */
export function codeProblem(repo, code, { shop, email } = {}) {
  const c = normalizeCode(code);
  if (!c) return 'A referral code is 4 letters or numbers.';
  const owner = repo.codeOwner(c);
  if (!owner) return "That referral code doesn't exist.";
  const mine = (shop && owner.shop === shop) || (email && owner.email && owner.email === String(email).toLowerCase());
  if (mine) return "You can't use your own referral code.";
  return null;
}

/**
 * @returns {{ plan, price, founding: boolean, referredBy: string|null, position: number|null }}
 *   position: the store's place on the waitlist, if it is on it.
 */
export function decidePlan(repo, cfg, shopRow, { code } = {}) {
  const b = cfg.billing;
  const shop = shopRow.shop;
  const email = shopRow.alert_email ? String(shopRow.alert_email).toLowerCase() : null;
  const w = repo.waitlistFor(shop, email);
  const position = w ? repo.waitlistPosition(w.id) : null;
  const founding = b.foundingList.includes(shop) || (!!email && b.foundingList.includes(email))
    || (!!w && repo.foundingIds(b.foundingLimit).has(w.id));

  // The code entered now, else one used before, else one given on the waitlist.
  let referredBy = null;
  for (const c of [code, shopRow.referred_by, w?.referred_by]) {
    if (c && !codeProblem(repo, c, { shop, email })) { referredBy = normalizeCode(c); break; }
  }
  return { ...planFor({ founding, referred: !!referredBy }, b), founding, referredBy, position };
}
