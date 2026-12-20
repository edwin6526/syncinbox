// Mock Shopify + QuickBooks for local demos and tests. Produces every exception type.
const store = new Map();

function seed() {
  const now = Date.now();
  const ago = (h) => new Date(now - h * 3600_000).toISOString();
  const orders = [];
  const entries = [];
  const add = (num, hours, total, tax, discount, books) => {
    const o = { id: `gid://shopify/Order/${num}`, name: `#${num}`, createdAt: ago(hours), cancelled: false, test: false,
      currency: 'USD', financialStatus: 'PAID', totalCents: total, taxCents: tax, discountCents: discount };
    orders.push(o);
    books.forEach((b, i) => entries.push({ id: `SalesReceipt:${num}${i ? '-' + i : ''}`, docNumber: String(num),
      privateNote: `Shopify order #${num}`, createdAt: ago(hours - 0.5 - i), totalCents: b.total, taxCents: b.tax }));
  };
  const same = (t, x) => [{ total: t, tax: x }];
  add(1030, 120, 4500, 360, 0, same(4500, 360));
  add(1031, 110, 20310, 1625, 0, [{ total: 19497, tax: 812 }]);       // wrong tax %
  add(1032, 100, 8800, 704, 0, same(8800, 704));
  add(1033, 90, 7450, 596, 0, [{ total: 7450, tax: 596 }, { total: 7450, tax: 596 }]); // duplicate
  add(1034, 80, 15000, 1200, 0, same(15000, 1200));
  add(1035, 70, 12999, 1040, 1300, [{ total: 14299, tax: 1040 }]);   // discount not carried over
  add(1036, 60, 3999, 320, 0, same(3999, 320));
  add(1037, 50, 31280, 2502, 0, []);                                 // missing
  add(1038, 40, 6200, 496, 0, same(6200, 496));
  add(1039, 30, 5735, 459, 0, [{ total: 5276, tax: 0 }]);            // tax dropped
  add(1040, 20, 11000, 880, 0, same(11000, 880));
  add(1041, 10, 9600, 768, 0, [{ total: 9600, tax: 768 }, { total: 9600, tax: 768 }]); // duplicate
  add(1042, 5, 18420, 1474, 0, []);                                  // missing
  add(1043, 0.5, 2500, 200, 0, []);                                  // too new to flag
  return { orders, entries, voided: new Set(), seq: 0 };
}

const get = (shop) => {
  if (!store.has(shop)) store.set(shop, seed());
  return store.get(shop);
};

export const mockShopify = {
  fetchOrders: async (shop) => structuredClone(get(shop.shop).orders),
  isDevStore: async () => false,
};

export const mockBooks = {
  connected: () => true,
  listEntries: async (shop) => get(shop.shop).entries.filter((e) => !get(shop.shop).voided.has(e.id)).map((e) => ({ ...e })),
  createReceipt: async (shop, order) => {
    const s = get(shop.shop);
    const id = `SalesReceipt:R${++s.seq}`;
    s.entries.push({ id, docNumber: order.name.replace(/^#/, ''), privateNote: `Shopify order ${order.name} (posted by SyncInbox)`,
      createdAt: new Date().toISOString(), totalCents: order.total_cents, taxCents: order.tax_cents });
    return id;
  },
  voidEntry: async (shop, entryId) => { get(shop.shop).voided.add(entryId); return 'voided'; },
};

export const resetMock = () => store.clear();
