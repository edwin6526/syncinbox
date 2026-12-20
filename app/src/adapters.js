// Picks real or mock connections and keeps QuickBooks tokens fresh.
import * as shopify from './shopify.js';
import * as qb from './quickbooks.js';
import { mockShopify, mockBooks } from './mock.js';

// A Shopify access token for the shop, refreshed when it is about to expire.
// Stores installed before expiring tokens have no refresh token: their old token is used as is.
export function makeShopToken(cfg, repo) {
  const inflight = new Map(); // one refresh per shop at a time: a refresh token works only once
  const fresh = (s) => !s.shop_refresh_token || (s.shop_expires_at && s.shop_expires_at > Date.now() + 120_000);
  return async function shopToken(shop) {
    if (cfg.mock || fresh(shop)) return shop.access_token;
    if (!inflight.has(shop.shop)) {
      inflight.set(shop.shop, (async () => {
        const cur = repo.getShop(shop.shop);
        if (fresh(cur)) return cur;
        const t = await shopify.refreshAccessToken(cfg, shop.shop, cur.shop_refresh_token);
        const f = { access_token: t.access_token, shop_refresh_token: t.refresh_token || cur.shop_refresh_token,
          shop_expires_at: t.expires_at, shop_refresh_expires_at: t.refresh_expires_at || cur.shop_refresh_expires_at };
        repo.updateShop(shop.shop, f);
        return { ...cur, ...f };
      })().finally(() => inflight.delete(shop.shop)));
    }
    const s = await inflight.get(shop.shop);
    Object.assign(shop, { access_token: s.access_token, shop_refresh_token: s.shop_refresh_token, shop_expires_at: s.shop_expires_at });
    return s.access_token;
  };
}

export function makeAdapters(cfg, repo) {
  const shopToken = makeShopToken(cfg, repo);
  if (cfg.mock) return { shopify: mockShopify, books: mockBooks, shopToken };

  async function qbToken(shop) {
    if (!shop.qb_refresh_token) throw new qb.BooksAuthError('QuickBooks is not connected yet.');
    if (shop.qb_access_token && shop.qb_expires_at > Date.now() + 60_000) return shop.qb_access_token;
    const t = await qb.refreshTokens(cfg, shop.qb_refresh_token);
    repo.updateShop(shop.shop, { qb_access_token: t.accessToken, qb_refresh_token: t.refreshToken, qb_expires_at: t.expiresAt });
    shop.qb_access_token = t.accessToken; shop.qb_refresh_token = t.refreshToken; shop.qb_expires_at = t.expiresAt;
    return t.accessToken;
  }

  return {
    shopToken,
    shopify: {
      fetchOrders: async (shop, sinceIso) => shopify.fetchOrders(cfg, shop.shop, await shopToken(shop), sinceIso),
      isDevStore: async (shop) => shopify.isDevStore(cfg, shop.shop, await shopToken(shop)),
    },
    books: {
      connected: (shop) => !!shop.qb_refresh_token,
      listEntries: async (shop, sinceDate) => qb.listEntries(cfg, shop.qb_realm_id, await qbToken(shop), sinceDate),
      createReceipt: async (shop, order) => qb.createSalesReceipt(cfg, shop.qb_realm_id, await qbToken(shop), order),
      voidEntry: async (shop, entryId) => qb.voidEntry(cfg, shop.qb_realm_id, await qbToken(shop), entryId),
    },
  };
}
