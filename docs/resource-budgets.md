# Resource budgets and capacity

Use decimal bytes for traffic and seconds for compute. The [machine-readable operation table](../scripts/performance-baseline.json) owns query, response, database, connection and latency references. [Gate rules](performance-standards.md) explain noise allowances. The 40-request regression run includes overlapping probes and a concurrency burst. Never extrapolate it as one customer.

## Local model

Three paired trials in December 2026 on PostgreSQL 18 and workerd, 1,160 products. On the 36 common requests the median changed from 731,815 to 470,413 server bytes, 112 to 113 adapter queries, 21 to 19 sessions and 2,604,368 to 2,595,522 HTTP bytes. Six repeated public reads had zero database bytes. Expanded CI added three filter shapes and the out-of-band edit check. It measured 125 adapter queries and about 608 kB per 40 requests. Treat any new warm database activity or repeated hidden UI read as a regression.

| Defined journey | Reference and review budget |
|---|---|
| Cold home, shop, detail and offers | 68,727 B from operation medians, 68.73 MB per 1,000 synthetic visits. All four warm at the edge yield zero PostgreSQL bytes. |
| Product detail | 6,519 B cold, 6.52 MB per 1,000 cold views. Multiply by observed miss fraction for a blend and account separately for warm origin cache. |
| COD checkout | 2,331 B page + 2,006 B quote + 6,727 B order = 11,064 B. One quote on visible checkout, no hidden quote or extra calls on shipping change. One submit per attempt. Proof upload and tracking are separate. |
| Admin fixture session | Login, overview, orders, products, list, offers, picker and bell summary about 325 kB. Picker alone 269,633 B. Zero picker reads until opened. |
| Empty queues | One statement, 621 B locally per tick, 288 ticks per day or 0.179 MB. A separate 4,236 B TLS/auth hypothesis per tick adds 1.22 MB/day before correcting for local login frames. |

These are scenario estimates using local server frames. They exclude managed TLS, unrelated clients, provider accounting, client navigation mix and real session variation. A real visit cannot be inferred from backend invocation count. Record billed deltas separately and normalize with existing aggregate visit, product-view and completed-order counts for the same window. Avoid allocating the full bill to each operation.

## Production reference and growth

Cloudflare GraphQL and Supavisor logs, 13 Dec 18:00 to 14 Dec 18:00 UTC 2026. Mixed releases and probes. Historical backend CPU p50 0.641 ms, p99 2.568 ms. Zero backend exceptions. Seven object errors in 13,302 invocations (0.053%), zero CPU overruns. Review any new errors, especially checkout or invalidation. Compare matched traffic periods against 787 ms Worker CPU, 996 object calls and 54.57 GB-s per 1,000 backend invocations. A latency rise is a review trigger, never an automatic release failure by itself. Checkout lab LCP was 964/988 ms, INP 40/48 ms, CLS 0.0014/0 for desktop/mobile on the preceding build. Compare identical viewports before release. Use field p75 when available.

| Daily linear sensitivity | Backend calls | CPU seconds | DO calls | DO GB-s | Pooler external authentications | R2 reads and heads / puts |
|---|---:|---:|---:|---:|---:|---:|
| 1× observed | 13,358 | 10.51 | 13,302 | 729 | 24,982 | 490 / 11 |
| 2× | 26,716 | 21.02 | 26,604 | 1,458 | 49,964 | 980 / 22 |
| 5× | 66,790 | 52.54 | 66,510 | 3,645 | 124,910 | 2,450 / 55 |
| 10× | 133,580 | 105.08 | 133,020 | 7,290 | 249,820 | 4,900 / 110 |

Pooler counts include all database clients. At the historical handshake estimate the 1× volume alone represents about 106 MB/day. Multiply by growth only as a stress scenario. Reuse, cache hits and cron costs scale differently. The ten-minute window from 19:06 UTC after a68c509 saw 259 backend calls, 256 object requests, 44.53 GB-s and 55 SQLite rows read / 68 written. Too short to predict a day.

Free reference points on the [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [DO](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/) pricing pages are 100,000 Workers requests/day, 100,000 DO requests and 13,000 GB-s/day, and 1M class A / 10M class B operations per month. Check the actual account and service binding attribution. Invocation series cannot be added together as billable requests. At 10×, DO calls alone exceed that free reference. At smaller scales inspect database traffic and churn first, then object hotspots, palette scans and selector size. At 5 GB over 30 days, a steady 166.7 MB/day consumes the entire allowance. Recalculate from the actual cycle. Avoid a plan change based on this extrapolation alone.
