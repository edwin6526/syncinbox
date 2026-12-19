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
