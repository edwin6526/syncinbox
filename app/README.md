# SyncInbox MVP

找出 Shopify 訂單同步到 QuickBooks 時出的錯（漏單、重複、稅額錯、金額錯），集中在一個收件匣，一鍵處理。

這份程式照著製作筆記的 MVP 階段 2～5 做：

| 製作筆記的階段 | 完成標準 | 程式裡對應的功能 |
|---|---|---|
| 2. 骨架 | 能列出 missing / duplicate / tax / amount 四類異常 | Shopify OAuth 安裝、拉訂單（`src/shopify.js`）、比對引擎（`src/reconcile.js`）、異常收件匣頁 |
| 3. 處理 | 賣家能自己清掉一筆異常 | 一鍵重試（補記到 QuickBooks）、作廢重複的那筆、標記已修正／忽略、CSV 匯出、每筆訂單的同步紀錄頁 |
| 4. 警報 | 異常當天就被通知，不等月底 | 每日彙總或即時 email；QuickBooks 斷線、connector 停擺也會寄信（`src/sync.js`、`src/email.js`） |
| 5. 上架 | 通過審核、能收第一筆 US$29 | Shopify 訂閱計費（US$29，創始會員 US$16、推薦價 US$25、推薦人價 US$26，前 30 天免費試用）、必要的隱私 webhook、上架清單（`docs/launch-checklist.md`） |

需要 Node.js 22.13 以上，不用安裝任何套件（資料庫用 Node 內建的 SQLite）。

## 先用示範資料跑起來（不需要任何帳號）

```bash
npm run demo
```

打開 http://localhost:3000 ，會看到一個示範商店，四種異常都有。重試、作廢、匯出、歷史紀錄、設定都能實際操作。示範模式寄出的 email 會存成檔案，放在 `data/outbox/`。

## 跑測試

```bash
npm test
```

共 39 項測試：比對規則、完整的網頁操作流程、五種語言，以及用模擬回應測試的真實 Shopify／QuickBooks API 程式路徑。

## 接上真的 Shopify 和 QuickBooks

**照順序的完整步驟在 repo 根目錄的 `docs/3-4-setup-and-launch.md`**（部署到 Render → Shopify → QuickBooks → 完整測試 → 送審）。以下是概要。

1. **Shopify Partner 帳號**（免費）：在 partners.shopify.com 建一個 app，拿到 API key 和 secret，並建一個開發用商店（development store）。
2. **Intuit Developer 帳號**（免費）：在 developer.intuit.com 建一個 app，拿到 Client ID 和 Secret，先用 sandbox 公司測試。Redirect URI 填 `https://你的網址/qb/callback`。
3. **部署這個程式到有 https 的主機**：Render、Railway、Fly.io 都可以。Netlify 只能放靜態網頁，跑不了這個伺服器。主機要有可以寫入的硬碟來放 `data/` 資料夾。
4. 把 `.env.example` 複製成 `.env`，填好所有欄位，然後執行 `npm start`。
5. `shopify.app.toml` 已填好正式網址（嵌入 Shopify 後台、Shopify 代管安裝、webhooks）。在 `app/` 資料夾執行 `shopify app deploy` 就會送到 Shopify。
6. 到 `https://你的網址/` 輸入開發商店的網址並安裝，然後在 Settings 連接 QuickBooks sandbox。

## 實際接上前要先確認的事

以下幾點只用模擬資料測過，還沒對過真的帳號：

- **訂單號碼放在 QuickBooks 的哪裡。** 不同的 connector 可能把 Shopify 訂單號放在 DocNumber 或備註（PrivateNote），可以用 `QB_MATCH` 切換。請先用一位真實賣家的資料確認，否則比對結果會全部變成「漏單」。
- **稅額。** 開啟 QuickBooks 自動銷售稅（automated sales tax）的公司，補記時填的稅額可能會被重算，請在 sandbox 驗證。
- **退款、多幣別、部分出貨**這個版本都還不處理。比對只看訂單原始總額、稅額和折扣。
- **Shopify 上架規定會變動**（例如是否要求 embedded app）。送審前請照 `docs/launch-checklist.md` 對一次最新規定。

## 檔案結構

```
src/reconcile.js   比對規則（純函式，沒有網路存取）
src/sync.js        一次檢查：抓資料 → 比對 → 更新收件匣 → 寄通知；排程
src/shopify.js     Shopify OAuth、訂單、計費、webhook 驗證
src/quickbooks.js  QuickBooks OAuth、讀取、補記、作廢
src/mock.js        示範模式的假資料
src/db.js          SQLite（只存訂單編號和金額，不存顧客資料；token 加密）
src/server.js      網頁路由
src/views.js       頁面
test/              測試
```

## 多語言（English／繁體中文／日本語／한국어／简体中文）

- 右上角的「文A」選單可以切換語言；網址加 `?lang=ja`、`?lang=ko`、`?lang=zh-Hant`、`?lang=zh-Hans` 會直接打開該語言（`zh-TW`、`zh-CN` 也可以）。
- 選擇會存在瀏覽器 cookie；第一次來的人會依瀏覽器語言自動選。
- 通知 email 使用「最後一次在 app 裡用的語言」。
- 匯出的 CSV 是 UTF-8 加 BOM，Excel 打開不會亂碼；表頭、異常類型、說明和狀態都會翻譯。
- 所有翻譯都寫在 `src/i18n.js`。**新增或修改英文文字時，要在那裡補上四種翻譯**，否則會顯示英文。`npm test` 會檢查每一句都有四種翻譯、`{變數}` 也一致。
- 同步紀錄裡的錯誤訊息若來自 Shopify／QuickBooks 本身，會保留原文（英文）。
