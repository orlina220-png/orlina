# ORLINA performance report

## Baseline

The pre-migration local production build attempted 24–25 same-origin requests per homepage navigation, 27–28 per shop navigation and 27 per sampled product navigation. The desktop Chrome and mobile-view Edge samples observed requests through 550 ms after DOMContentLoaded. They excluded third-party traffic. This is a browser sample of three page loads. These counts do not represent sessions, real-user Web Vitals or Worker invocations.

Source comments and architecture identify prior viewport prefetching, a 30-second stale-time override, broad product invalidation and image optimization traffic as request amplifiers addressed before this migration. The reported 70,000–88,000 historical CDN requests/day had no path-level export for attribution. Current product-card links use intent-based prefetch and the custom image loader.

Existing cost-12 bcrypt used 547–610 ms of local Node process CPU in five synthetic verification runs. The Cloudflare path moves that computation to the existing PostgreSQL extension. The amount of Worker CPU needed for the complete authentication flow is unmeasured.

## Deployed preview sample

| Route | Worker CPU | Worker wall time | Client wall time |
|---|---:|---:|---:|
| `/` | 3 ms | 6 ms | 450 ms |
| `/shop` | 97 ms | 947 ms | 1,064 ms |
| `/checkout` | 41 ms | 981 ms | 1,107 ms |
| `/api/offers` | 8 ms | 302 ms | 438 ms |
| `/api/settings` | 9 ms | 334 ms | 406 ms |
| Versioned CSS | No Worker invocation observed | — | 88 ms |

Cloudflare Tail recorded five Worker execution events for six tagged requests. The sixth response was the CSS file with immutable caching. This is one sample per route, with no confirmed cold/warm classification or percentile. Shop and checkout exceeded the published Workers Free CPU budget in this sample. The packaged Worker was approximately 14.3 MiB uncompressed, and deployment reported 275 ms startup time.

## Release budgets

| Metric | Target | Evidence required |
|---|---:|---|
| Worker CPU per critical path | p95 under 7 ms on Free | Deployed CPU samples by route, cold and warm |
| LCP | ≤ 2.5 s | Browser lab data and real-user p75 |
| INP | ≤ 200 ms | Real-user p75 or representative interaction data |
| CLS | ≤ 0.1 | Browser lab data and real-user p75 |
| Lighthouse performance / accessibility | ≥ 95 where feasible | Published test environment and repeatable runs |

Workers Static Assets can serve matched files before Worker execution. Versioned chunks use immutable caching. Build-time catalog content is suitable for read-only preview. Production cache HIT, MISS, BYPASS, revalidation, and stampede behavior require verified runtime caching before release.

[Cloudflare Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
