# 第 3、4 步：申請帳號 → 部署 → 完整測試 → 送審上架

照順序做。每一步都寫了「要填什麼」和「做完會看到什麼」。卡住時把畫面截圖給我。

> **建議時機：** 製作筆記的計畫是先收到 10 位賣家的 email（第 1 步）再開始。A～D 不花錢也可以先做（Render 除外），但 E 送審要等驗證通過。

會用到的網址，下面用 `你的APP網址` 代表，例如 `https://syncinbox.onrender.com`（A 步驟做完才知道）。

---

## A. 部署到 Render（約 15 分鐘，要付費）

SyncInbox 是要一直開著的伺服器，而且要存資料庫，所以不能放 Netlify。Render 的免費方案沒有硬碟，資料會不見，**要選付費方案**（以 Render 官網的價格為準，一般是每月幾美元，加上一點硬碟費）。

1. 到 https://render.com 用 GitHub 登入。
2. **New → Blueprint**，選 `edwin6526/syncinbox`。Render 會讀 repo 根目錄的 `render.yaml`，自動設定好服務、硬碟和大部分設定。
3. 它會要你填幾個欄位（`sync: false` 的那些）。**第一次先全部留空**，按 Apply 部署。
4. 部署完會拿到一個網址，例如 `https://syncinbox.onrender.com`，這就是 `你的APP網址`。
5. 到 Render 的 **Environment**，把 `APP_URL` 填成這個網址（結尾不要加 `/`），存檔後會自動重新部署。
6. 打開 `你的APP網址/healthz`，看到 `ok` 就成功了。打開 `你的APP網址/` 會看到安裝頁和一行紅字「Server setup is incomplete」，列出還缺哪些設定，這是正常的，B、C 做完就會消失。

之後每次推到 GitHub 的 `main`，Render 都會自動重新部署。

### A-2. 接上等候名單、推薦碼和經營統計（約 10 分鐘）

1. Render 的 **Environment** 填 `ADMIN_TOKEN`：自己想一組 16 個字以上的密碼（這是你看統計頁用的，不要給別人）。`SITE_URL` 已經預先填成 Netlify 網址，換網域時要一起改。
2. 打開 `你的APP網址/admin`，輸入 `ADMIN_TOKEN` 登入，會看到**經營統計**頁。
3. **把 Formspree 已收到的登記搬進來**：到 Formspree 打開表單 → Export 下載 CSV → 用記事本打開、全選複製 → 貼到統計頁最下面的「從 Formspree 匯入」→ 匯入。系統會照原本的登記時間排隊，所以最早登記的人還是排在前面，前 20 位自動成為創始會員。重複的 email 會自動略過，匯入幾次都沒關係。
4. **讓 landing page 接上 app**：打開 `site/index.html`，找到 `var APP_API_URL="";`，填成 `你的APP網址`（例如 `"https://syncinbox.onrender.com"`），推到 GitHub。Netlify 更新後：
   - 表單會出現「其他賣家的推薦碼」欄位，價格卡片會多一行 US$25 推薦價。
   - 每位賣家登記後會看到自己的 4 碼推薦碼、分享連結和排第幾位。
   - Formspree 照樣會收到一份、寄通知信給你，當作備份。
5. 用自己的另一個 email 在網站登記一次，確認統計頁的「等候名單」數字有加 1。

**價格怎麼自動決定（賣家安裝時）：** 系統用商店網址或 email 對照等候名單，取最低價：
| 條件 | 月費 |
|---|---|
| 等候名單前 20 位（`FOUNDING_LIMIT`），或在 `FOUNDING_EMAILS` 裡 | US$16 |
| A：用了其他賣家的 4 碼推薦碼（登記時、安裝時或之後在設定頁輸入都可以） | US$25 |
| B：自己的推薦碼被用了，而且用的人已安裝並訂閱（試用中也算） | US$26 |
| 其他 | US$29 |

全部都有前 30 天免費，符合好幾種時取最低價。推薦碼一旦用了，之後每個月都是 US$25。
B 如果已經在付 US$29，系統會寄 email 通知他，他在設定頁按「把月費降到 US$26」，到 Shopify 確認後就生效（Shopify 規定改價格要賣家本人同意）。

---

## B. Shopify Partner（免費，約 20 分鐘）

1. 到 https://partners.shopify.com 註冊 Partner 帳號。
2. 建一個 **Development store**（開發用商店），用來測試，不用付費。
3. 建一個 app（Apps → Create app → 手動建立）。Shopify 的後台介面常改，名稱可能略有不同，以下是要填的值：

| 設定 | 填這個 |
|---|---|
| App URL | `你的APP網址/app` |
| Allowed redirection URL | `你的APP網址/auth/callback` |
| Scopes（權限） | `read_orders`（只讀訂單） |
| Embedded in Shopify admin | 關閉（SyncInbox 開在自己的分頁） |
| Webhook：`app/uninstalled` | `你的APP網址/webhooks` |
| 隱私 webhook：customers/data_request、customers/redact、shop/redact | 三個都填 `你的APP網址/webhooks` |
| Distribution（發布方式） | Public（Shopify App Store） |

   如果你用 Shopify CLI，`app/shopify.app.toml` 已經寫好這些值，在 `app/` 執行 `shopify app deploy` 即可。
4. 拿到 **Client ID** 和 **Client secret**，填到 Render 的 `SHOPIFY_API_KEY`、`SHOPIFY_API_SECRET`。
5. **Protected customer data（顧客資料存取）**：如果後台要你填，說明「SyncInbox 只讀取訂單編號、金額、稅額和折扣，不讀取也不儲存顧客姓名、地址、email」。

---

## C. Intuit Developer／QuickBooks（免費，約 20 分鐘）

1. 到 https://developer.intuit.com 註冊，建一個 app，選 **QuickBooks Online Accounting**。
2. Intuit 會自動送你一個 **sandbox 測試公司**，裡面有假資料，可以放心測試。
3. 在 app 的 **Development** 設定（Keys & credentials）：
   - Redirect URI 填 `你的APP網址/qb/callback`
   - 拿到 **Client ID**、**Client Secret**，填到 Render 的 `QB_CLIENT_ID`、`QB_CLIENT_SECRET`。
4. **`QB_ITEM_ID`**：這是「重新同步」補記訂單時用的商品／服務項目。
   - 在 sandbox 公司的 QuickBooks 裡（Sales → Products and services）建一個服務項目，例如「Shopify sales」。
   - 查它的 ID：在 Intuit 開發者網站的 **API Explorer** 用 sandbox 公司執行 `select Id, Name from Item`，找到剛建的那筆，把 Id 填到 Render 的 `QB_ITEM_ID`。
5. Render 存檔重新部署後，打開 `你的APP網址/`，紅字應該消失，只剩「Install SyncInbox」的輸入框。

---

## D. 完整流程測試（約 1 小時）

### D-1. 安裝
1. 打開 `你的APP網址/?shop=你的開發商店.myshopify.com`（也可以在 Partner 後台按「在開發商店測試」）。
2. Shopify 會問你要不要給 SyncInbox 讀取訂單的權限 → 同意。
3. 會跳到訂閱畫面（US$29，測試模式不會真的扣款）→ 同意。
4. 回到 SyncInbox，按「Connect QuickBooks」，選 sandbox 公司 → 同意。

### D-2. 做出四種異常

沙盒裡通常沒有同步工具（connector），所以要**自己扮演同步工具**：在 Shopify 建訂單，再到 QuickBooks sandbox 手動建對應的 Sales Receipt，**Sales Receipt 的單號（No.）填 Shopify 訂單號碼**（不含 #，例如訂單 #1001 就填 1001）。

| 要測的異常 | 在 Shopify 做 | 在 QuickBooks sandbox 做 |
|---|---|---|
| 漏記（missing） | 建訂單 #1001 | 什麼都不做 |
| 重複（duplicate） | 建訂單 #1002 | 建兩張單號都是 1002 的 Sales Receipt |
| 稅額不符（tax） | 建一張有稅的訂單 #1003 | 建單號 1003 的 Sales Receipt，**商品金額相同、稅額不同**（總額會跟著稅額變；如果總額維持不變，會同時多出一筆「金額不符」） |
| 金額不符（amount） | 建訂單 #1004 | 建單號 1004 的 Sales Receipt，**稅額正確、商品金額故意打錯** |
| 正常（不該出現） | 建訂單 #1005 | 建單號 1005、金額和稅額都正確的 Sales Receipt |

- 在 Shopify 建測試訂單：Orders → Create order → 加商品 → Collect payment → **Mark as paid**。
- **等 2 小時，或先把 Render 的 `GRACE_MINUTES` 改成 `5`**：SyncInbox 預設不會檢查 2 小時內的新訂單，因為同步工具可能還沒處理完。測完記得改回來或刪掉。
- 然後在 SyncInbox 按「Check now」。

### D-3. 預期結果（每一項都打勾才算通過）
- [ ] 收件匣出現 #1001 漏記、#1002 重複、#1003 稅額不符、#1004 金額不符，#1005 **不會**出現。
- [ ] #1001 按「重新同步」→ QuickBooks 多一張 1001 的 Sales Receipt，這筆變成已解決。
- [ ] #1002 按「作廢多出的記錄」→ 確認 → QuickBooks 裡第二張變成 Voided，這筆變成已解決。
- [ ] #1003 到 QuickBooks 改對稅額 → 按「標記已修正」→ 按「Check now」後維持已解決。
- [ ] #1004 不修就按「標記已修正」→ 按「Check now」後**自動重新打開**。
- [ ] 匯出 CSV，用 Excel 打開，中文不亂碼。
- [ ] 設定頁改成「一出現新問題就寄」，再做一筆漏記訂單 → 收到通知信（要先設好 `RESEND_API_KEY`，否則信只會存在伺服器上）。
- [ ] 到 Intuit 後台撤銷 app 的連線 → 下次檢查時收到「QuickBooks 連線中斷」的信。
- [ ] 在 Shopify 移除 app → 再安裝一次，一切正常。

**最重要的一件事（第 2 步）：** 上面是我們自己扮演同步工具。真正的賣家用的同步工具，可能把訂單號碼放在 QuickBooks 不同的欄位。正式上架前，一定要用一位真實賣家的資料確認一次（調整 `QB_MATCH`），否則比對會全部變成「漏記」。

---

## E. 送審上架

### E-1. 送審前要準備
- [ ] **商店頁文案**：`docs/app-store-listing.md` 有英文草稿。
- [ ] **隱私權政策網址**：`docs/privacy-policy-draft.md` 有草稿，填好聯絡方式後，我可以把它做成網站上的一頁（例如 `…netlify.app/privacy`）。
- [ ] **客服 email**：送審和商店頁都需要。建議另外開一個專用信箱，不要用私人信箱。
- [ ] **App 圖示**（1200×1200）和**截圖**：可以用示範模式（`npm run demo`）的畫面截圖，我可以幫你產生。
- [ ] **示範影片**：Shopify 可能會要求一段操作影片，錄 D-1 到 D-3 的流程就可以。
- [ ] **給審核人員的測試說明**：`docs/app-store-listing.md` 最後一段有草稿。
- [ ] 設好 `RESEND_API_KEY`，並在 Resend 驗證寄件網域，`EMAIL_FROM` 用那個網域。

### E-2. 我無法在這裡確認、送審前要查清楚的事
Shopify 的上架規定常常更新，以下幾點請在送審前對照 Shopify 官方的 **App Store requirements** 頁面：
1. **是否一定要做成內嵌（embedded）在 Shopify 後台的 app。** 目前 SyncInbox 開在自己的分頁。如果規定要求內嵌，要改用 Shopify App Bridge 和 session token 登入，大約要再改幾天程式，告訴我就好。
2. **計費**：商店頁寫的價格、試用天數，要和程式裡設定的一致（US$29／月、前 30 天免費試用、創始會員 US$16、推薦價 US$25、推薦人價 US$26）。
3. **收款**：Partner 後台的 Payouts 要設好，確認台灣的帳戶能不能收款、用什麼方式收。

### E-3. 通過審核後
- [ ] Render 的 `BILLING_TEST` 改成 `0`（開始真的收費）。
- [ ] `QB_ENVIRONMENT` 改成 `production`，Intuit 的 app 也要通過 Intuit 自己的上線審核，並換成 Production 的 Client ID／Secret。
- [ ] 創始價不用手動設定：等候名單前 20 位安裝時會自動是 US$16。想額外送創始價給某位賣家，再把他的 email 或商店網址填進 `FOUNDING_EMAILS`。
- [ ] 寄信通知等候名單的賣家。
