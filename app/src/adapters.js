// Picks real or mock connections and keeps QuickBooks tokens fresh.
import * as shopify from './shopify.js';
import * as qb from './quickbooks.js';
import { mockShopify, mockBooks } from './mock.js';

export function makeAdapters(cfg, repo) {
  if (cfg.mock) return { shopify: mockShopify, books: mockBooks };

  async function qbToken(shop) {
    if (!shop.qb_refresh_token) throw new qb.BooksAuthError('QuickBooks is not connected yet.');
    if (shop.qb_access_token && shop.qb_expires_at > Date.now() + 60_000) return shop.qb_access_token;
    const t = await qb.refreshTokens(cfg, shop.qb_refresh_token);
    repo.updateShop(shop.shop, { qb_access_token: t.accessToken, qb_refresh_token: t.refreshToken, qb_expires_at: t.expiresAt });
    shop.qb_access_token = t.accessToken; shop.qb_refresh_token = t.refreshToken; shop.qb_expires_at = t.expiresAt;
    return t.accessToken;
  }

  return {
    shopify: {
      fetchOrders: (shop, sinceIso) => shopify.fetchOrders(cfg, shop.shop, shop.access_token, sinceIso),
    },
    books: {
      connected: (shop) => !!shop.qb_refresh_token,
      listEntries: async (shop, sinceDate) => qb.listEntries(cfg, shop.qb_realm_id, await qbToken(shop), sinceDate),
      createReceipt: async (shop, order) => qb.createSalesReceipt(cfg, shop.qb_realm_id, await qbToken(shop), order),
      voidEntry: async (shop, entryId) => qb.voidEntry(cfg, shop.qb_realm_id, await qbToken(shop), entryId),
    },
  };
}
