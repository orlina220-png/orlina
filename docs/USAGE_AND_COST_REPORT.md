# ORLINA usage and cost

Cloudflare Workers Free currently provides 100,000 Worker requests/day, 10 ms CPU/request, 128 MB memory, 50 subrequests/request and six simultaneous outbound connections/request. Static assets served without invoking the Worker are excluded from that Worker request limit. No paid plan or usage product was activated for this migration.

The following table is a quota calculation only. The last column is the maximum average number of dynamic Worker requests per visitor if this Worker consumed the whole daily account allowance and other resources did not bind sooner.

| Visitors/day | Worker requests/day ceiling | Dynamic requests/visitor ceiling |
|---:|---:|---:|
| 1,000 | 100,000 | 100 |
| 5,000 | 100,000 | 20 |
| 10,000 | 100,000 | 10 |
| 25,000 | 100,000 | 4 |
| 50,000 | 100,000 | 2 |

Use dashboard thresholds at 50,000, 70,000, 85,000 and 95,000 daily Worker requests, and apply equivalent percentage thresholds to Supabase and integration limits. Dynamic requests, CPU, cache hit rates, database operations and spend per complete shopper journey remain unmeasured. Since Cloudflare and Supabase have distinct quotas, a completed load-test run is required to identify the first bottleneck.

[Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
