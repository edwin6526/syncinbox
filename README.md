# SyncInbox

Shopify → QuickBooks 同步異常收件匣。

| 資料夾 | 內容 | 上線方式 |
|---|---|---|
| `site/` | 對外的 landing page（等候名單、5 種語言） | Netlify 從這個 repo 自動部署（設定在 `netlify.toml`） |
| `app/` | MVP 程式（收件匣、重試、作廢、通知、Shopify 計費） | 還沒上線；需要能跑 Node.js 的主機，步驟見 `app/README.md` |

## 改網站
- 網站內容：`site/index.html`
- 翻譯：`site/i18n.js`（新增或修改英文文字時，要在這裡補上翻譯）
- 推到 `main` 後，Netlify 會在 1 分鐘左右自動更新網站。

## 跑 MVP 示範
需要 Node.js 22.13 以上：

```bash
cd app && npm run demo
```

打開 http://localhost:3000 。測試：`cd app && npm test`

## 接下來的步驟（`docs/`）

| 文件 | 內容 |
|---|---|
| `docs/1-validation-posts.md` | 第 1 步驗證：Reddit／Shopify 論壇／Facebook／私訊的貼文草稿，每個地方用不同的 `?ref=` 連結，Formspree 的 `source` 欄會記下賣家從哪裡來 |
| `docs/3-4-setup-and-launch.md` | 第 3、4 步：部署到 Render → Shopify Partner → QuickBooks → 完整流程測試 → 送審，照順序寫好要填的值 |
| `docs/app-store-listing.md` | Shopify App Store 商店頁文案和給審核人員的測試說明（英文草稿） |
| `docs/privacy-policy-draft.md` | 隱私權政策草稿（英文，要先填聯絡資料才能公開） |
| `render.yaml` | Render 部署設定（Blueprint） |
