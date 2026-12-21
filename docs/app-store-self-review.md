# Shopify App Store AI self-review (pre-submission)

Method: Shopify's official `app-store-review` instructions (Shopify-AI-Toolkit, `skills/shopify/references/app-store-review.md`)
and the live requirements page, fetched with `shopify doc fetch` (Shopify CLI 5.2.8). 32 requirements in sections 1-3 were checked
against this repo. Section 5 groups did not apply (no `shopify.extension.toml`; no payment, purchase-option or checkout scopes).

Result after the fixes below: 31 likely passing, 0 likely failing, 1 needs review (3.1.3 IP allowlist, set in the Dev Dashboard).

## Needs review
- 3.1.3 IP allowlist. It lives in Dev Dashboard > Settings > IP allowlist, so code can't prove it. The app calls the Admin API from
  the Render server (`app/src/shopify.js:107`). Confirm Enforce IP allowlist is on and the Render outbound ranges are listed.

## Fixed in this review
- Email alerts skipped silently without `RESEND_API_KEY`. Now logged at start-up (`configWarnings`, `app/src/config.js`) and on every
  send (`app/src/email.js`); Resend error reasons are kept; swallowed `.catch(() => {})` calls now log (`sync.js`, `server.js`).
- Uninstalled stores relied only on Shopify's `shop/redact`. Added a 30-day safety net (`uninstalled_at`, `purgeUninstalled`).
- CSV test now checks the attachment header and UTF-8 BOM.

## Evidence for the specific checks
| Check | Status | Evidence |
|---|---|---|
| Privacy webhooks declared | pass | `shopify.app.toml` compliance_topics: customers/data_request, customers/redact, shop/redact |
| Webhook HMAC | pass | `server.js:609` -> `shopify.js:33` (timing-safe); bad signature returns 401 on the live app; test in `app.test.js` |
| Customer data | pass | order query reads no customer fields (`shopify.js:125-135`); orders table has none (`db.js:56-67`); policy says so |
| Scopes | pass | `read_orders` only; orders from the last 30 days; no read_all_orders |
| Billing | pass | `appSubscriptionCreate` with `trialDays` (default 30, `config.js:50`); test charges only on dev stores or when BILLING_TEST is on |
| Embedded + session token | pass | App Bridge script first in `<head>` (`views.js:103`); ID token verified (`shopify.js:65`); token exchange |
| Uninstall data | pass | tokens cleared at once; data erased on `shop/redact` (`server.js:615`); 30-day backstop in `sync.js` |
| Email alerts | pass after fix | settings are read in `config.js`; missing values are logged |
| CSV export | pass | `server.js:333`; attachment header, BOM and formula escaping tested |
