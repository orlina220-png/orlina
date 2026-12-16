# ORLINA architecture and change checklist

## Request paths

The Pages entry excludes static assets, normalizes anonymous cache keys and calls the backend through a service binding. The Worker owns origin checks, rate limits, private routing and the five-minute schedule. Four storefront Durable Objects host the Next runtime and reusable Prisma pools. A separate object holds the public revision. Read [cache policy](caching-policy.md) before changing any path or rendering inputs.

Server components assemble initial projections. Route handlers authenticate, authorize, validate bounded inputs, call domain code and decide HTTP status and caching. Keep shared calculations in lib, especially offer eligibility, money, inventory and restriction decisions. Data access belongs with the projection or transaction that owns it. See [database rules](database-guidelines.md). Avoid a second generic repository layer.

R2 holds catalog media and private proofs. Only the media Worker's catalog prefix may be public. Admin proof reads require authorization and no-store, including historical database proofs. Keep secrets in runtime bindings. Never add them to NEXT_PUBLIC variables or build artifacts.

## Required for every change

1. Identify the current owner, use existing infrastructure and explain any added dependency.
2. Trace mount, navigation, concurrent, retry and idle requests. Eliminate duplicate reads and state the query and payload cost.
3. Specify the cache key, owner, maximum age, invalidations and failure path or mark the operation private.
4. Preserve role and session checks, origin constraints, rate limits, RLS, order replay protection, reservations and payment authority.
5. Test successful, unauthorized, failure, race and stale cases as appropriate. Use synthetic data.
6. Supply fresh measurements per operation and per journey. Check backend, database, object and media costs together.
7. Pass [performance and CI gates](performance-standards.md). Explain any new [resource allowance](resource-budgets.md) in review.
8. Record important decisions, risks, alternatives and measured results here or in a linked decision note.
9. Define a compatible rollout, verification and [rollback](deployment-and-rollback.md). Assign a signal to watch in the [runbook](monitoring-runbook.md).

## December 2026 decisions

| Problem and action | Expected effect and observed evidence | Failure test and rollback |
|---|---|---|
| Invalid snapshot metadata or storage exceptions could poison a load. Check the envelope, enforce UTF-8 size and bypass degraded storage. | Fresh reads remain usable in the injected read, write and invalidation failures. A failed write can reduce hit rate. | public-snapshots tests. Revert cache change together with its tests, rebuild with new ID. |
| A visible sentinel could loop after a failed or duplicate page. Pause until explicit retry, impose read deadlines and cancel superseded settings. | One failed automatic request, one manual recovery. Hidden checkout no longer needs popup data. | Shop, settings and popup component tests. Revert client commits if recovery or navigation breaks. |
| The default shop transferred every product and variant. Fetch ordered IDs, total and first-seen swatches together. | 304,673 to 41,838 server bytes at 1,160 items. Category cache misses cost one more query. Preserve JS sale rounding on a narrower candidate set. | SQL fixture covers color, ordering, categories, sale, paging and invalidation. Restore previous Worker if results differ. |
| Manual benchmarks provided no continuous enforcement. Build a production pair and meter three fresh trials. | Observed 125 queries in each expanded trial. Extra CI time is the tradeoff. | Exercise budget failures locally. Revert tooling separately only after recording an equivalent check. |
| The admin overview combined order statuses and shipping in one revenue figure. Count and sum orders for Pending, Shipped, Delivered, Cancelled and Returned using the saved order total minus shipping. | The overview is private and uncached. It filters by Cairo order creation date and reads the current status from existing order records. The local three-trial median for `/admin` was four queries, 3,459 PostgreSQL bytes and 66,909 HTTP bytes. The eight-request admin journey used 37 queries and 324,732 PostgreSQL bytes. | Test shipping, discounts, status changes and Cairo date boundaries with the commerce smoke fixture. Watch the `admin.overview` query count and verify the counts and totals on release. Roll back to the previous paired build if the totals regress. |
| Remove the payment proof card from the admin overview and give the three order cards more room. | The private overview skips the Payment table count. The local three-trial median for `/admin` was four queries, 3,422 PostgreSQL bytes and 64,740 HTTP bytes. The eight-request admin journey used 37 queries and 324,695 PostgreSQL bytes. | The commerce smoke fixture checks the overview cards and the date-filtered status totals. Watch the `admin.overview` query count and dashboard render on release. Roll back to the previous paired build if the overview regresses. |

No change to payment flows, database schema, hosting plans, shard count or WhatsApp scheduling. Measure the select-all picker, sale candidate set and deep links again before widening their scope.
