# 隱私權政策草稿（英文，送審用）

**已公開**：正式版在 `app/public/privacy.html`（網址 https://syncinbox.onrender.com/privacy），以那份為準；這份是最初的草稿。最好還是請懂法律的人看一次。

內容是照 SyncInbox 程式**目前實際存的資料**寫的；程式改了要跟著改。

---

# SyncInbox Privacy Policy

Last updated: [date]

SyncInbox ("we") is operated by [your name or company], [city, country]. Contact: [support email].

## What SyncInbox does
SyncInbox compares a Shopify store's orders with the entries in the store's QuickBooks Online company and lists orders that did not sync correctly.

## Information we collect
When a merchant installs SyncInbox:
- **Store details:** the store's myshopify.com address, and access tokens that Shopify and QuickBooks give us (stored encrypted).
- **Order data:** for each order from the last 30 days, its ID, order number, creation date, currency, total, tax, discount and payment status.
- **Accounting data:** the QuickBooks company ID. To compare, we read recent sales entries (document number, memo, date, total and tax) but keep only the IDs of entries that have a problem.
- **Settings:** the email address that alerts are sent to, the alert schedule, and the language used in the app.
- **Activity log:** what SyncInbox found and the actions the merchant took (for example, "voided duplicate SalesReceipt:123").

We do **not** collect or store customers' names, addresses, email addresses, phone numbers or payment details.

On our website, the waitlist form collects the email address, the Shopify store address (if given), a referral code (if given) and the answers a visitor enters, the page language, and the website or link the visitor came from. Each waitlist member gets their own referral code. We use the store address and email to give the right price when the store installs SyncInbox, and we keep a record of which referral code a store used.

## How we use it
Only to run SyncInbox: to find sync problems, to post or void entries in QuickBooks when the merchant asks us to, to send the alert emails the merchant chose, and to answer support requests. We do not sell or share this information, and we do not use it for advertising.

## Service providers
- [hosting provider, e.g. Render] — runs the app and stores its database.
- [email provider, e.g. Resend] — sends alert emails.
- Formspree — receives a copy of waitlist form submissions from our website.
- Shopify and Intuit (QuickBooks) — the platforms the merchant connects.

## Retention and deletion
- When a merchant uninstalls SyncInbox, we stop accessing the store and delete the Shopify access token right away.
- When Shopify asks us to erase a store's data (the `shop/redact` request, sent after uninstalling), we delete all data for that store.
- Because we store no customer personal data, customer data and deletion requests from Shopify have nothing to return or delete; we still answer them.
- A merchant or waitlist member can ask us to delete their information at any time at [support email].

## Security
Access tokens are encrypted in our database. Connections to SyncInbox use HTTPS.

## Changes
We will update this page if this policy changes, and change the date at the top.

## Contact
[support email]
