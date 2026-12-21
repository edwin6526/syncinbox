# Shopify App Store 上架資料（照 Partner Dashboard 欄位順序）

到 Partner Dashboard → Apps → SyncInbox → **Distribution → Shopify App Store → Manage listing**，
照下面一格一格貼上。英文是要貼的內容，中文是給你看的說明。字數都已對過 Shopify 的上限。

> 內容只寫程式實際做得到的事。功能、價格有變動時要一起改這份。

---

## 1. 基本資料

| 欄位 | 貼上內容 | 字數 / 上限 |
|---|---|---|
| App name | `SyncInbox` | 9 / 30 |
| App icon | `brand/syncinbox-icon-1200.png`（1200×1200） | — |
| Primary language | English | — |
| App card subtitle | `Catch Shopify orders that didn't sync to QuickBooks Online` | 58 / 62 |

## 2. App introduction（100 字以內）

```
Find store orders that never reached QuickBooks Online. Fix each one before month-end.
```
（86 / 100）。商店頁文案不能出現「Shopify」這個字。

## 3. App details（500 字以內）

```
SyncInbox works next to the sync connector you already use. Every hour it compares your recent store orders with QuickBooks Online and lists only what doesn't match: orders missing from your books, sales posted twice, wrong tax and wrong totals. Each item shows the reason and a fix. Post a missing order, void an extra copy after a preview, or mark it fixed, and the next check confirms it. Email alerts tell you the same day, and a CSV export and order history keep your accountant in the loop.
```
（496 / 500）

## 4. Features（每條 80 字以內，一條一格）

```
Hourly check of your store orders against QuickBooks Online
One inbox for missing, duplicate, tax and amount problems
Post a missing order to QuickBooks in one click
Void duplicate entries safely, with a preview first
Same-day email alerts and a CSV export for your accountant
Read-only access to orders: never changes them
```

## 5. 截圖（Screenshots，1600×900，依序上傳）

檔案在 `brand/listing/`。每張的 **Alt text** 貼右欄。

| 檔案 | Alt text |
|---|---|
| `01-inbox.png` | `SyncInbox exception inbox listing Shopify orders missing from QuickBooks, duplicated, or with the wrong tax` |
| `02-retry-sync.png` | `Retry sync button posting a missing Shopify order to QuickBooks Online` |
| `03-void-duplicates.png` | `Preview before voiding the extra copy of a duplicated sales receipt in QuickBooks` |
| `04-order-history.png` | `Order history showing when a sync problem was found and how it was fixed` |
| `05-resolved.png` | `Resolved tab showing problems confirmed fixed by the next automatic check` |

截圖用的是示範資料（demo-store），沒有真實客戶資料，也沒放價格，符合 Shopify 規定。

**Feature media（選填）**：可以直接用 `01-inbox.png` 當主圖；之後有影片再換。

## 6. Pricing（價格）

選 **Recurring charge**（月費），每個方案都填：

| 欄位 | 內容 |
|---|---|
| Plan name | `Standard` |
| Price | US$29 / month |
| Free trial | 30 days |
| Plan features | `Hourly order check` · `Unlimited exceptions` · `Retry sync and void duplicates` · `Email alerts and CSV export` |

**Additional pricing details**（如果有這格）：
```
Billed through your Shopify invoice. US$25/month when you sign up with another seller's referral code.
```
早鳥價 US$16（前 20 名）和推薦人 US$26 是系統自動算的特別價，不用寫在商店頁上。

## 7. Search terms（最多 5 個）

```
quickbooks
accounting sync
reconciliation
bookkeeping
sync errors
```

## 8. Categories & integrations

- **Category**：Finance → Accounting（以後台選項為準，選最接近的）
- **Works with / Integrations**：QuickBooks Online

## 9. Support & 法律頁面

| 欄位 | 內容 |
|---|---|
| Support email | `cyanfeather930329@gmail.com` |
| Privacy policy URL | `https://syncinbox.onrender.com/privacy` |
| Terms of service URL（如果有這格） | `https://syncinbox.onrender.com/terms` |
| Website / FAQ URL | `https://resilient-pithivier-3f11ff.netlify.app`（Netlify 額度恢復前內容是舊版，可以先留空） |
| Demo store URL | 留空（SyncInbox 沒有前台畫面，這格選填） |

---

## 10. 給審核員的說明（App submission → Testing instructions）

送審時 Shopify 會要你填測試說明。**登入資訊不要寫在這份檔案裡**，直接貼在 Partner Dashboard 的欄位。

```
SyncInbox compares Shopify orders with QuickBooks Online and lists the ones that don't match: missing, duplicate, wrong tax or wrong total.

For review, the app is connected to a QuickBooks Online sandbox company (production keys are switched on after approval). Please use the sandbox login in the fields above.

Steps:
1. Install SyncInbox. It opens inside the Shopify admin. Approve the subscription; development stores get a test charge only.
2. Open Settings and click "Connect QuickBooks". Sign in with the sandbox login and choose the sandbox company.
3. Create a test order in your store (any product, mark it paid). On development stores, orders are checked after 5 minutes (120 minutes on live stores, so a sync connector has time to post them).
4. After 5 minutes, click "Check now" in the Inbox. The order is listed as "Missing from books" because nothing posted it to QuickBooks.
5. Click "Retry sync". The sale is posted to the sandbox company, and the next check moves it to Resolved. History shows each step; Export CSV downloads the list.
6. In Settings, set "Send alerts to" and choose instant or daily email alerts. Instant alerts arrive when a check finds a new problem.

Duplicate entries (the same order posted twice) are shown in the screencast: SyncInbox previews which copy is kept, then voids the extra one (or deletes it if QuickBooks won't void it).

SyncInbox only reads orders (read_orders scope) and never changes them. Uninstalling removes the store's data.
Support: cyanfeather930329@gmail.com
```

送出前要準備：
1. 建一個審核專用的 Intuit 登入（能進 sandbox 公司），帳密只填在 Shopify 送審頁的「測試帳號」欄位，不要傳給我。
2. 審核員會在自己的開發商店下訂單，開發商店 5 分鐘後就會被檢查，不用事先準備舊訂單。

---

## 11. 示範影片腳本（Screencast，英文，2–3 分鐘）

Shopify 審核**一定要**影片。用 Windows 的 **Win + Alt + R** 錄螢幕，在真的 Shopify 後台操作；可以不講話，用字幕或直接照下面做。上傳到 YouTube（設「不公開」）或 Google Drive（任何人可檢視），把連結貼到送審表單。

| 時間 | 畫面 | 字幕 / 旁白（英文） |
|---|---|---|
| 0:00–0:15 | Shopify 後台 → Apps → SyncInbox | "SyncInbox finds Shopify orders that didn't sync to QuickBooks Online." |
| 0:15–0:35 | 安裝畫面 → 同意權限 → 同意試用訂閱 | "Install from the Shopify admin. It only asks to read orders. Billing goes through Shopify, with a 30-day free trial." |
| 0:35–1:00 | Settings → Connect QuickBooks → 登入 sandbox → 回到 app | "Connect QuickBooks Online with one click." |
| 1:00–1:20 | 按 Check now，收件匣出現問題清單 | "Every hour, or on demand, it compares orders with QuickBooks and lists only the problems." |
| 1:20–1:45 | 漏單按 Retry sync | "A missing order can be posted to QuickBooks in one click." |
| 1:45–2:05 | 重複單按 Void extra copy → 預覽 → 確認 | "Duplicate entries are voided only after a preview." |
| 2:05–2:20 | 點 History、Export CSV | "Every order keeps a history, and everything exports to CSV for your accountant." |
| 2:20–2:35 | Settings 的 email 通知 | "Email alerts tell you the same day." |
| 2:35–2:45 | 收件匣（已解決） | "That's SyncInbox." |

---

## 12. 送審前檢查表

已完成 ✅
- [x] 嵌入式 app（在 Shopify 後台裡打開），用 session token
- [x] 受管安裝（managed install）、會過期的 access token
- [x] IP 允許清單已啟用
- [x] Shopify Billing API 收費，30 天試用
- [x] 強制 webhook：app/uninstalled、customers/data_request、customers/redact、shop/redact
- [x] 隱私權政策、服務條款網址
- [x] App 圖示 1200×1200、5 張 1600×900 截圖
- [x] 商店頁文案（本文件）

送審前你要做 ⬜
- [ ] 把上面 1–9 節貼進 Partner Dashboard
- [ ] 建 sandbox 審核帳號、準備測試訂單（第 10 節）
- [ ] 錄示範影片並上傳（第 11 節）
- [ ] Render 上把 `BILLING_TEST` 設成 `0`（正式收費；開發商店仍然是免費測試）
- [ ] 確認 Render 上的 `EMAIL_FROM` 是 Resend 驗證過的寄件地址（程式預設值是範例地址，email 會寄不出去）
- [ ] 按 **Submit for review**

Intuit 核准後
- [ ] Intuit 加上正式 redirect URI `https://syncinbox.onrender.com/qb/callback`
- [ ] Render 換成正式的 `QB_CLIENT_ID` / `QB_CLIENT_SECRET`，`QB_ENVIRONMENT=production`（Secret 直接貼在 Render，不要傳到聊天）
