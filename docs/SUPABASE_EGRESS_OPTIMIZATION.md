# ORLINA Supabase egress and performance audit

Audit date is December 14, 2026 in Cairo. The branch is `perf/supabase-egress-optimization`, based on the deployed source at `dea67e8`. Production reads were limited to aggregate diagnostics, a small public HTTP probe, and read-only query comparisons. Write tests used PostgreSQL on loopback and synthetic records.

## Quota and the December 9–14 increase

Supabase Usage displayed **4.17 GB of 5 GB used** and a billing reset on **December 27**. About **830 MB** remains. Across 13 Cairo calendar days the remaining allowance averages **63.8 MB/day**. Supabase reports zero Storage, Realtime messages, Realtime connections, Edge Function invocations, monthly active Auth users, and cached egress for the cycle. The organization’s detailed daily chart showed approximately 175 MB on December 9, 375 MB on December 10, 504 MB at the December 11 peak, 350 MB on December 12, and 255 MB on December 13. December 14 was incomplete. Except for the labeled peak, daily figures are readings from the chart scale. [Supabase Usage](https://supabase.com/dashboard/org/cgflyounxddfldxcmuvl/usage#egress) · [Supabase egress definitions](https://supabase.com/docs/guides/platform/manage-your-usage/egress)

| Date | Cloudflare production backend invocations |
| --- | ---: |
| Dec 9 | 8,409 |
| Dec 10 | 16,547 |
| Dec 11 | 23,179 |
| Dec 12 | 15,500 |
| Dec 13 | 13,040 |
| Dec 14, partial | 4,617 |

Cloudflare’s daily bins are reported as returned by account analytics. December 9 introduced the production WhatsApp release, December 11 introduced the private proof-upload release, and December 13 introduced checkout confirmation, resend, and chat changes. The traffic peak coincides with the highest egress bar. Timing alone does not attribute the increase to any release, bot, or endpoint. Supabase’s available Cairo-day logs contained 75,433 Supavisor events on December 13 and 64,382 in the December 14 partial window. The same slices had 120 and 53 PostgreSQL log events. December 9–12 returned no retained rows. Log events are neither requests nor bytes. The exact pooler byte split and historical bot or endpoint traffic remain unverified. [Cloudflare Worker analytics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) · [Supabase log retention](https://supabase.com/pricing)

## Confirmed drivers

1. **Anonymous Pages cache bypass.** Two live requests each to `/`, `/shop`, `/api/settings`, and `/api/offers` all returned `X-Orlina-Edge-Cache: BYPASS`. The only cookie written was deletion of `orlina_access`, even on a request with no cookie. Pages excludes responses with `Set-Cookie`. The proxy now emits no cookie when the request has no marker and still clears forged or expired markers. Production OpenNext disables its incremental and tag caches, so each old bypass could reach PostgreSQL.
2. **Wide and repeated catalog reads.** Product pages fetched the current product and two recommendation branches with full categories, variants, and images. The shared layout and homepage repeated category-image resolution. Prisma’s separate relation reads retrieved many candidate product and image rows before per-parent limits were applied. Shop and wishlist also selected media across the visible catalog to render a subset.
3. **Avoidable admin and browser work.** Admin order detail loaded the catalog and `PaymentProof.fileData` before the operator used either. The admin header refreshed notifications on a minute timer and on tab visibility changes. The hero refreshed offers periodically. Interest-based Next link prefetching was already in place. Search was already debounced and cancellable, and reviews already load when their tab is opened.

### PostgreSQL evidence

`pg_stat_statements` had been accumulating since October 27. The results identify high-volume query shapes across the collection interval. They cannot establish daily byte totals or exact endpoint request counts. [Supabase query statistics](https://supabase.com/docs/guides/database/extensions/pg_stat_statements)

| Query shape | Calls | Rows returned | Mean execution |
| --- | ---: | ---: | ---: |
| Category-image relation, ordered by primary image | 44,543 | 9,350,620 | 0.52 ms |
| Published products for six category parents | 44,779 | 5,101,372 | 0.13 ms |
| Four-product image relation | 148,007 | 2,627,602 | 0.07 ms |
| Four-product variant relation | 147,967 | 2,064,431 | 0.06 ms |
| Product lookup by slug | 120,602 | 120,519 | 0.06 ms |
| Full published product list ordered by creation | 6,913 | 786,833 | 0.34 ms |

The slug lookup plan used `Product_slug_key` and completed in 0.103 ms, including its fixture lookup. Fast PostgreSQL execution and large result counts support reducing call volume and projections first. No new index or schema migration was applied. The security advisor reported 29 RLS-enabled tables without policies. The actual public tables had RLS enabled and the application uses server-side Prisma. The performance advisor reported five unindexed foreign keys and nine unused indexes. Those findings alone do not justify changing access policies or removing or adding indexes. [Security advisor remediation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) · [Foreign-key advisor remediation](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys) · [Unused index advisor remediation](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)

## Implementation

| Surface | Change |
| --- | --- |
| Cloudflare Pages | An explicit public allowlist, build-specific keys, tracked query parameters, independent HTML and navigation variants, conditional requests, and concurrent miss coalescing. Session cookies, restriction markers, Authorization, range requests, private routes, duplicate query parameters, and responses that set cookies bypass shared caching. The origin’s browser caching and `Vary` headers are preserved. |
| Existing backend Durable Objects | Bounded, single-flight caching for public projections on each stable routing shard. Product writes invalidate affected product details and shared recommendations, categories and listings. Stock writes invalidate product details, home and listings. Policy, settings, and offer mutations have their own invalidation tags. Committed invalidations fan out to the existing storefront shards. Failed invalidations fall back to the applicable TTL. |
| Storefront PostgreSQL | One bounded category/image query shared by the layout and homepage. Product detail uses a precise projection and recommendations use one SQL query with at most four rows and one photo per item. Shop caches a small set of filtering and sorting fields and retrieves card details for the requested slice. Wishlist posts only saved IDs in capped batches with a private response. Sitemap and Meta catalog share backend public projections. |
| Orders and inventory | The admin product workspace paginates search, price, stock, category, and status filters in PostgreSQL. Bulk selection still covers the filtered set within its existing cap. Orders retain server pagination with a narrower list projection. The detail editor fetches existing line products and loads an authenticated, paginated catalog only when the picker opens. Payment review has paginated views and a pending filter. Customer and inventory aliases still lead to orders and products. Existing blacklist and contact limits, dashboard aggregates, reporting caps and WhatsApp activity caps were reviewed. |
| Browser and APIs | Removed automatic offer and notification network polling and WhatsApp focus refresh. Admin notifications refresh on open and on existing service-worker push. Cart focus refresh runs only when pricing is visible. Public search has input bounds and best-effort per-address throttling. The notification and commerce paths remain private, and token-authenticated Meta feeds use private response headers. |
| Checkout and restrictions | Checkout still reads authoritative stock, promotions, prices, shipping and restrictions. It reuses the product slugs from pricing for invalidation after commit. An identified device’s cart quote checks the restriction database without the former five-second presence shortcut. The final order transaction still checks restrictions and guards stock concurrently. |
| Media | Live aggregate queries found all 529 catalog image records and all 329 order image snapshots using the R2 media host. All four new-style proof paths refer to private R2 keys. The 21 legacy database proofs remain available through the authorized viewer. Admin order detail and edit responses now retrieve proof metadata alone. The existing R2 responsive WebP loader and media worker keep content-addressed assets immutable. |

### Cache policy

| Data | Backend TTL | Pages shared TTL |
| --- | --- | --- |
| Homepage and product detail | 5 minutes | 2 minutes |
| Shop index and selected card slices | 10 and 5 minutes | Shop HTML 2 minutes. Versioned grid API up to 5 minutes. Unversioned grid API 15 seconds. |
| Categories, store settings, and policy text | 30 minutes | Settings API up to 5 minutes. Policy HTML 1 minute. |
| Offers | 5 minutes for definitions, with active dates applied to each origin response | 1 minute |
| Sitemap and Meta catalog projections | 15 minutes | Sitemap up to 5 minutes. Pages bypasses the Meta feed. |
| Auth, orders, payment proofs, checkout, cart quotes, restrictions, and wishlist ID lookups | Request-scoped or live | Private or excluded |

The Pages Cache API stores copies per data center and shares them across isolates in that data center. A trusted mutation rotates the matching cache key in the Pages isolate handling it. Other isolates and data centers can serve their existing copies until their short TTLs expire. No global purge API, KV namespace, or Hyperdrive instance was provisioned. The current PostgreSQL pooler and request-scoped Prisma setup stay in service. Hyperdrive can connect to Supabase directly with `pg`, which Prisma already uses. It would primarily reduce connection setup. Query caching would need to be disabled to preserve authoritative commerce reads. [Cloudflare Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) · [Hyperdrive for Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/) · [Hyperdrive connection pooling](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/)

## Measurements and budget

| Equivalent read workload | Before | After |
| --- | ---: | ---: |
| Related product branches on one published product with a category, SQL statement shape | 6–8 | 1 |
| Related product and nested media/variant result rows | 82 | 4 |
| Related result rows serialized as JSON on the database | 32,032 B | 1,126 B |
| First shop grid page, image result rows | 529 | 135 |
| First shop grid page, image rows serialized as JSON on the database | 108,371 B | 27,660 B |
| Legacy proof bytes in a typical affected detail response | 526,512 B mean across 21 retained records | 0 B in the detail/edit response |
| Offer hero network timer during a visible 30-minute visit | Up to 6 refreshes after the initial fetch | 0 timer requests |
| Admin bell network timer during a visible 30-minute visit | Up to 30 refreshes after the initial fetch | 0 timer requests |

The byte comparisons are read-only projections from the same live data. They describe result size before protocol overhead and cannot be used as metered Supabase bandwidth. The recommendation baseline models both previous branches and their projections and the shop comparison isolates image rows. The production two-request probe observed `0/8` edge hits. It returned 140,725 B for home and 237,005 B for shop as decoded HTTP payloads. Production savings and a sustained hit ratio require a deployment and a complete reporting window.

The 70%, 80%, 90%, and 95% warnings are implemented by `scripts/check-egress-budget.mjs` using dashboard totals, with no database call. Current usage is in the high warning band. For the remaining 13 days, 35 MB/day projects to **4.63 GB** at reset, and 50 MB/day projects to **4.82 GB**. Those rates are **1.05–1.50 GB per 30 days**. They are budget scenarios. The remaining-quota ceiling is about 64 MB/day. Use completed daily metered values when reporting actual egress, with the dashboard as the billing source.

```powershell
node scripts/check-egress-budget.mjs 4.17 5 2026-12-27
```

The Worker samples 1% of origin requests by default. The log event `orlina_request_performance` contains sanitized route families, durations, response body bytes, SQL calls and rows, estimated database value bytes, slow calls, repeated SQL shapes, and public cache outcomes. Repeated shapes can be legitimate parameterized queries. Estimated database value bytes exclude PostgreSQL protocol, TLS, and pooler overhead. Edge responses expose `X-Orlina-Edge-Cache` and an ETag on eligible responses. Combine client request traces with these headers for browser API counts and use dashboard totals for actual daily and monthly egress. Logs omit request paths containing identifiers, query values, result contents and customer data. Preview follow-up can use the same routes and cold/warm conditions with a bounded sample.

## Verification and preview status

The paired build passed lint, TypeScript, Next/OpenNext production compilation, the deployment artifact secret scan and the Cloudflare backend dry run. Vitest passed **593 tests** with **16 skipped** in the suite that requires an explicitly configured WhatsApp database fixture. The existing `pg` test warning about concurrent `client.query()` calls remains. OpenNext emitted its existing Windows and Node middleware compatibility warnings and dependency bundle warnings.

The local Cloudflare runtime passed the commerce smoke test against a disposable PostgreSQL database and local R2. It checked invalid and valid admin logins, unauthenticated admin list rejection, catalog and order-editor filtering, fresh quote and order prices, idempotent retry, tracking isolation with a mismatched token, synthetic proof upload and authorized private viewing, proof token reuse rejection, a final-unit checkout race, and cache invalidation after stock, price and category changes. Regression tests covered access markers, API and page cache isolation, duplicate cache keys, concurrent misses, and in-flight invalidation. A live catalog R2 image returned HTTP 200, WebP, and `public, max-age=31536000, immutable`.

| Route in local Workerd preview | Cold SQL calls | Cold estimated DB value bytes | Warm edge results | Decoded response bytes |
| --- | ---: | ---: | --- | ---: |
| Homepage | 13 | 34,661 | 9 HITs | 139,995 |
| Shop | 7 | 52,001 | 9 HITs | 167,073 |
| Product detail | 7 | 2,738 | 9 HITs | 70,452 |
| Settings API | 1 | 0 on empty fixture | 9 HITs | 277 |
| Offers API | 1 | 0 on empty fixture | 9 HITs | 13 |

The controlled local read-only run used one cold request and nine identical repeat requests per route against a 116-product fixture. It produced **45 edge HITs out of 50 requests (90%)**, five origin executions and 29 SQL calls. The 45 HITs never reached the backend or PostgreSQL. A subsequent conditional settings request returned `304 HIT` and zero response bytes. Separate direct-origin repeats also recorded zero SQL calls on warm public data hits. Local warm home requests took 43–98 ms and shop requests took 25–110 ms. The production and local HTTP payload figures come from different environments and catalog fixtures and do not support an end-to-end latency or payload percentage comparison.

**Hosted preview did not pass.** Cloudflare Pages returned authentication error `10000` for the connected account and lacks Pages access. The standalone read-only Worker accepted version `92395eae-0003-4917-b784-36d2c3994304`. Its runtime logs reported that the PostgreSQL destination could not be reached. The candidate returned 500 for storefront pages and 503 for offers. I restored the previous `orlina-preview` version `f9b39674-5fec-4dc4-a500-5f5d32fd3fdd`. After rollback, that version also returned 503 for offers and fallback settings. The database connectivity issue therefore exists on the prior preview too. Hosted preview needs a reachable staging database and Pages credentials to validate the production-shaped pair. Deployment actions targeted only `orlina-preview`.

### Remaining limits

- Time-series production egress savings, bot attribution, and geographically distributed cache hit rates still need metered observations. The confirmed anonymous cookie bypass and query sizes explain the avoidable traffic mechanisms.
- Admin bulk selection and exports retain their existing caps. The legacy authenticated `/api/admin/products` list contract remains available. The admin UI uses its new paginated route. Full Meta catalog export and the small shop filter index still require catalog-wide projections by design.
- Direct query statistics count SQL statements and app value bytes in the local test. Supavisor handshakes, TLS, protocol overhead, and other Supabase services are additional billing components. The architecture keeps the existing pooling configuration and avoids applying schema changes.
- Web push clients without a subscription refresh the notification list when it is opened. A tab left on home learns about newly enabled promotions on a later visit, while local date checks continue to hide expired promotions. The WhatsApp delivery job schedule remains necessary for retries, reminders and expiration.
- The order editor keeps proof metadata in its response. Authorized retrieval of legacy proof contents continues to consume real database egress when an administrator opens a legacy file.

## Deployment and rollback

Use the current Pages-first release and rollback instructions. The command records production versions, retains the previous hashed assets on Pages, and verifies the public assets before switching the Worker. After cutover, a rollback restores the Worker while keeping both sets of assets on Pages. No production database migration is involved. Review the first complete daily egress bar before attributing a reduction to the release. [ORLINA deployment guide](./DEPLOYMENT_GUIDE.md)

## Modified files

The paths below cover this optimization. Separate local checkout presentation edits and their existing regression test remain in the working copy. The preview artifact was built from that working copy.

- `__tests__/admin-auth.test.ts`, `__tests__/catalog-cache.test.ts`, `__tests__/cloudflare-pages-cache.test.ts`, `__tests__/restrictions-enforcement.test.ts`, `__tests__/shop-listing.test.ts`, `__tests__/store-variant-visibility.test.ts`, `__tests__/wishlist-page.test.tsx`
- `app/admin/orders/[id]/page.tsx`, `app/admin/orders/page.tsx`, `app/admin/payments/page.tsx`, `app/admin/products/page.tsx`, `app/api/admin/categories/[id]/route.ts`, `app/api/admin/categories/route.ts`, `app/api/admin/content/route.ts`, `app/api/admin/offers/route.ts`, `app/api/admin/orders/[id]/edit/route.ts`, `app/api/admin/orders/catalog/route.ts`, `app/api/admin/products/[id]/route.ts`, `app/api/admin/products/bulk/route.ts`, `app/api/admin/products/list/route.ts`, `app/api/admin/products/route.ts`, `app/api/admin/restrictions/[id]/route.ts`, `app/api/admin/restrictions/bulk/route.ts`, `app/api/admin/restrictions/route.ts`, `app/api/admin/returns-policy/route.ts`, `app/api/admin/shipping-policy/route.ts`, `app/api/cart/quote/route.ts`, `app/api/offers/route.ts`, `app/api/orders/create/route.ts`, `app/api/search/route.ts`, `app/api/settings/route.ts`, `app/api/wishlist/products/route.ts`, `app/feeds/meta-catalog.csv/route.ts`, `app/layout.tsx`, `app/page.tsx`, `app/product/[slug]/page.tsx`, `app/sitemap.xml/route.ts`, `app/wishlist/page.tsx`
- `cloudflare-pages.mjs`, `cloudflare-worker.mjs`, `cloudflare/database-context.mjs`, `cloudflare/performance.mjs`, `cloudflare/public-cache.mjs`
- `components/admin/AdminCatalog.tsx`, `components/admin/AdminHeader.tsx`, `components/admin/OrderReviewClient.tsx`, `components/admin/WhatsAppRefresh.tsx`, `components/home/HeroSlider.tsx`, `components/product/ProductViewClient.tsx`, `components/wishlist/WishlistPageClient.tsx`
- `lib/admin-catalog.ts`, `lib/auth.ts`, `lib/cart-context.tsx`, `lib/cart-quote.ts`, `lib/catalog-cache.ts`, `lib/order-editor.ts`, `lib/prisma.ts`, `lib/public-cache.ts`, `lib/restrictions/enforcement.ts`, `lib/returns-policy-server.ts`, `lib/shipping-policy-server.ts`, `lib/shop-listing.ts`, `lib/store-catalog.ts`
- `docs/SUPABASE_EGRESS_OPTIMIZATION.md`
- `public/service-worker.js`
- `scripts/check-egress-budget.mjs`, `scripts/smoke-pages-commerce.mjs`
- `proxy.ts`

## Follow-up: pooler connection reuse (December 14, evening)

After the release, Supavisor logs still showed one new client connection for almost every SQL statement. The backend pool used `maxUses: 1`, so a render with 7–13 statements opened 7–13 connections. A measured connection to the Supabase pooler receives **4,236 bytes** (TLS and authentication) before any query, while `SELECT 1` receives 88 bytes. In the 24 hours before the release, the pooler accepted **1,400–2,100 external connections per busy hour**, about 30,000 per day, which is roughly **130–150 MB/day** of handshake egress alone.

Each `StorefrontRuntime` Durable Object now keeps one Prisma client whose pool (`max: 4`) reuses connections across that object's requests and closes them after 5 seconds idle and 300 seconds of lifetime. A local workerd test confirmed one PostgreSQL backend served separate Durable Object requests, eight concurrent requests used two connections, and the pool closed after its idle timeout. Plain Worker requests (the read-only preview path) keep a client per request with `maxUses: 1`. Check the effect with external `ClientHandler: Connection authenticated` events per hour in Supavisor logs.
