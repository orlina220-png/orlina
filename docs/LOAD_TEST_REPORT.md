# ORLINA load-test report

The Cloudflare preview is designed for bounded smoke tests and uses the existing catalog database for reads. Concurrency, failure-injection, checkout, stress, spike and endurance tests require a disposable copy of the database and disabled or sandbox integrations. Continuous traffic against this preview would consume live Supabase capacity.

## Isolated static asset sample

One local workerd test fetched the same public WebP asset with no database or external-service requests. Each stage sent one request per concurrent client. The run stopped at 500 clients when failures exceeded the 2% threshold. The table shows client wall-clock durations in milliseconds, including failed requests. These measurements describe this machine and one file. They do not establish live Worker capacity.

| Concurrency | Failures | p50 | p95 | p99 |
|---:|---:|---:|---:|---:|
| 10 | 0 | 124 | 131 | 131 |
| 50 | 0 | 339 | 357 | 359 |
| 100 | 0 | 550 | 623 | 625 |
| 250 | 0 | 1,259 | 1,544 | 1,546 |
| 500 | 111 | 1,145 | 2,083 | 2,106 |

Repeat dynamic-route, checkout, failure, and endurance tests against an isolated database with synthetic orders and sandbox callbacks. Collect route p50/p95/p99 wall time, Worker CPU time, requests in each service, database operations, errors, cache status, memory and recovery times.
