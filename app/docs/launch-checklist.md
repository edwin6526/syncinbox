# 上架前檢查清單（製作筆記階段 5）

Shopify 的規定常常更新，送審前請對照 Shopify 官方的 App Store requirements 頁面，以官方最新內容為準。

## 帳號與收款
- [ ] Shopify Partner 帳號資料完整，設定好收款方式（Partner 後台的 Payouts）。
- [ ] 確認 Shopify 的分潤比例，以及台灣帳戶能不能收款、用什麼方式收（製作筆記的風險提醒）。
- [ ] Intuit：app 要上 production 需要通過 Intuit 的審核問卷（安全性、隱私權），也要預留時間。

## 程式設定
- [ ] `.env` 改成 `QB_ENVIRONMENT=production`，並在核准後把 `BILLING_TEST` 改成 0。
- [ ] `SESSION_SECRET` 是新產生的長隨機字串，不能跟測試用的一樣。
- [ ] 主機有 https、會自動重啟，`data/` 資料夾有備份。
- [ ] 在 Partner 後台設定好 `app/uninstalled` 和三個隱私 webhook（`customers/data_request`、`customers/redact`、`shop/redact`），都指到 `/webhooks`。
- [ ] 設好 `RESEND_API_KEY`，並在 Resend 驗證寄件網域，email 才寄得出去、不會進垃圾信。

## 送審資料
- [ ] App 名稱、圖示、說明、截圖（可以用示範模式截圖）。
- [ ] 隱私權政策網址：寫清楚只讀取訂單編號和金額、不存顧客資料、移除 app 後會刪除資料。
- [ ] 客服聯絡方式：製作筆記提到英文客服是負評第二大原因，回覆速度可以當作賣點。
- [ ] 給審核人員的測試說明：開發商店網址，以及 QuickBooks sandbox 怎麼連。

## 送審前自己測一遍
- [ ] 從零安裝 → 同意訂閱 → 連接 QuickBooks → 收件匣出現異常。
- [ ] 重試、作廢、標記已修正、忽略、匯出 CSV、歷史紀錄都正常。
- [ ] 移除 app 後，`app/uninstalled` 有收到，再安裝一次也正常。
- [ ] QuickBooks 斷線時有寄出提醒信。
