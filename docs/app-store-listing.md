# Shopify App Store 商店頁文案（英文草稿）

送審前請對照 Shopify 後台的欄位名稱和字數限制，超過就刪短。內容只寫程式**實際做得到**的事；之後功能有變動要一起改。

---

**App name:** SyncInbox

**Tagline / subtitle:**
Catch Shopify orders that didn't sync to QuickBooks, the same day.

**Short description:**
SyncInbox checks your Shopify orders against QuickBooks Online every hour and lists only what doesn't match: missing orders, duplicate sales, tax mismatches and wrong amounts. Fix each one in a click.

**Long description:**

Sync connectors fail quietly. An order never reaches your books, a reconnect posts a sale twice, or the tax comes through wrong, and you find out at month-end or when your accountant asks.

SyncInbox works next to the connector you already use. Every hour it compares your recent Shopify orders with the entries in QuickBooks Online and puts every mismatch in one inbox, with the reason and a suggested fix. If nothing is broken, the inbox is empty.

- **Four kinds of problems:** missing from your books, duplicate sale, tax mismatch, amount doesn't match.
- **Fix in a click:** post a missing order to QuickBooks, void the extra copy of a duplicate (after you confirm), or mark an item fixed. The next check confirms it.
- **Same-day email alerts:** a daily summary or an email as soon as a new problem appears, plus a warning when the QuickBooks connection breaks or your connector looks stopped.
- **History your accountant can audit:** every order keeps a log of what was found and what was done.
- **CSV export** of open, resolved or ignored items, readable in Excel.
- **Five languages:** English, 繁體中文, 日本語, 한국어, 简体中文.
- **Read-only on Shopify:** SyncInbox only reads order numbers and totals. It never edits your orders and does not store customer names, addresses or emails.

**Pricing:** US$29/month, first 30 days free, billed through your Shopify invoice. US$25/month with another seller's referral code; US$26/month once a seller who used your code subscribes.

**Key features (3–5 short bullets, if the form asks):**
- Hourly Shopify ↔ QuickBooks Online order check
- One inbox for missing, duplicate, tax and amount problems
- One-click retry, void and CSV export
- Same-day email alerts

**Category:** Finance → Accounting（以 Shopify 後台的分類選項為準）

---

## 給審核人員的測試說明（Testing instructions）

1. Install SyncInbox on the review store and approve the test subscription (no real charge).
2. Click **Connect QuickBooks** and sign in with this QuickBooks sandbox account: `[填 Intuit sandbox 的審核用登入資訊，或說明如何建立]`.
3. The review store already has test orders #1001–#1005. In the sandbox company, #1001 is missing, #1002 is posted twice, #1003 has the wrong tax, #1004 has the wrong amount, and #1005 is correct.
4. Click **Check now**. The inbox lists #1001–#1004 and not #1005.
5. Try **Retry sync** on #1001 and **Void extra copy** on #1002; both items move to Resolved after the automatic re-check.
6. Settings → alerts can be switched between daily and instant emails.

送出前把 `[…]` 換成真的資料，並照 `docs/3-4-setup-and-launch.md` 的 D-2 先在審核用的商店和 sandbox 建好 #1001～#1005。
