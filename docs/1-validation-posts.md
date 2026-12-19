# 第 1 步：驗證（目標：10 位賣家留 email）

網站：https://resilient-pithivier-3f11ff.netlify.app

## 怎麼知道誰從哪裡來

每個地方用不同的連結。賣家留 email 時，Formspree 的 `source` 欄會記下他是從哪個連結來的，`page_language` 欄會記下他用的語言。

| 發在哪裡 | 用這個連結 |
|---|---|
| Reddit r/shopify | https://resilient-pithivier-3f11ff.netlify.app/?ref=reddit-shopify |
| Reddit r/QuickBooks | https://resilient-pithivier-3f11ff.netlify.app/?ref=reddit-quickbooks |
| Reddit r/ecommerce | https://resilient-pithivier-3f11ff.netlify.app/?ref=reddit-ecommerce |
| Shopify Community 論壇 | https://resilient-pithivier-3f11ff.netlify.app/?ref=shopify-community |
| Facebook 賣家社團 | https://resilient-pithivier-3f11ff.netlify.app/?ref=facebook |
| 私訊個別賣家 | https://resilient-pithivier-3f11ff.netlify.app/?ref=dm |

自己的連結沒寫 `?ref` 時，會記成對方網站的名稱（例如 `reddit.com`），直接打網址則記成 `direct`。

## 發文前一定要先做

1. **看每個社群的版規。** 很多版禁止打廣告（self-promotion），有的只能在固定的討論串發。違規會被刪文，甚至封帳號。以下草稿都寫成「請大家給意見」，而不是推銷，但還是以版規為準。
2. **用有發過文、留過言的帳號。** 新帳號直接貼連結，很容易被系統當成廣告。
3. **一天只發一個地方。** 先看反應，回覆每一則留言，再發下一個。
4. **不要誇大。** 產品還沒做出來，貼文裡要說清楚「還在驗證、還沒上線」。

---

## A. Reddit r/shopify（英文）

**標題：**
How do you catch Shopify orders that never make it into QuickBooks?

**內文：**

I've been reading Shopify App Store reviews of sync and accounting apps, and the same complaints keep coming up: orders that silently never reach QuickBooks, sales posted twice after a reconnect, and tax that doesn't match. Most people only notice at month-end, or when their accountant asks.

I'm thinking about building a small tool that does one thing: compares your Shopify orders with what actually landed in your books every hour, and puts anything that doesn't match into one inbox (missing, duplicate, tax mismatch, amount off), with a one-click retry or a CSV export. No dashboard, no inventory features. If nothing is broken, the inbox is empty.

It isn't built yet. I made a page with a clickable demo to check whether this is a real problem before I write any code:
https://resilient-pithivier-3f11ff.netlify.app/?ref=reddit-shopify

Questions for anyone selling on Shopify and using QuickBooks (or a spreadsheet):
1. Have you had orders go missing or get doubled in your books? How did you find out?
2. How do you check today: by hand, your accountant, or not at all?
3. Would a same-day email about a broken sync be worth paying for, or is it a minor annoyance?

Honest "I don't need this" answers are just as useful.

---

## B. Reddit r/QuickBooks（英文，角度放在會計）

**標題：**
Bookkeepers: how often do Shopify → QuickBooks syncs drop or double-post orders for your clients?

**內文：**

Question for bookkeepers and accountants with Shopify clients. When the Shopify → QuickBooks connector breaks, how do you usually find out? I keep seeing reviews about missing orders, duplicate sales receipts after reconnecting, and wrong tax rates, and they usually get noticed at month-end reconciliation.

I'm exploring a tool that checks every Shopify order against QuickBooks each hour and lists only the mismatches, each with the reason, a suggested fix, and a per-order sync history you could audit. It's not built yet; here's a demo page:
https://resilient-pithivier-3f11ff.netlify.app/?ref=reddit-quickbooks

Would something like this save you time at month-end, or do your existing reconciliation steps already catch these?

---

## C. Shopify Community 論壇（英文，短版）

**標題：**
Anyone else finding Shopify orders missing from QuickBooks only at month-end?

**內文：**

My question is how other sellers catch sync failures between Shopify and QuickBooks (missing orders, duplicates, tax mismatches) before month-end. I'm exploring a simple "exception inbox" that emails you the day an order fails to sync. It's not built yet, and I'm collecting feedback first: https://resilient-pithivier-3f11ff.netlify.app/?ref=shopify-community

How do you check this today?

---

## D. Facebook 賣家社團（英文或中文，看社團語言）

**英文版：**
Quick question for Shopify sellers using QuickBooks: have you ever found orders missing or doubled in your books weeks later? I'm testing an idea for a tool that flags those the same day. It's not built yet, so I'm checking whether it's worth building. Demo + 1-minute form: https://resilient-pithivier-3f11ff.netlify.app/?ref=facebook

**中文版：**
想請教有用 Shopify + QuickBooks（或 Excel 記帳）的賣家：有沒有遇過訂單沒進帳、或同一筆被記兩次，月底對帳才發現？我在評估做一個小工具，當天就通知你哪幾筆同步出錯、一鍵補記。還沒做出來，想先確認大家是不是真的有這個困擾。網站有示範可以點，右上角可以切換中文：https://resilient-pithivier-3f11ff.netlify.app/?ref=facebook&lang=zh-Hant

---

## E. 私訊個別賣家（英文）

Hi [name], I saw your [review / post] about [Shopify orders not syncing to QuickBooks]. I'm checking whether a small tool that flags those failures the same day is worth building. It's not built yet. If you have 1 minute, this page has a demo and a short form: https://resilient-pithivier-3f11ff.netlify.app/?ref=dm
Totally fine to ignore. Thanks either way!

只私訊自己公開抱怨過同步問題的人，每天不要超過幾則，不要對同一個人重複私訊。

---

## 記錄表

| 日期 | 發在哪裡 | 貼文網址 | 留言數 | 留 email 數（看 Formspree 的 source） | 學到什麼 |
|---|---|---|---|---|---|
| | | | | | |

**收到 10 位賣家後：** 把 Formspree 的資料 Export 成 CSV 給我，我幫你整理大家用哪套軟體、每月訂單量、願不願意付 US$29、最常抱怨什麼，再決定要不要進入第 3 步。
