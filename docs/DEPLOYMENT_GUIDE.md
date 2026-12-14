# ORLINA Cloudflare deployment

## Cloudflare Pages

ORLINA uses Pages for static assets and an advanced-mode Pages Function for dynamic requests. The function calls a private OpenNext Worker through the `ORLINA_BACKEND` service binding. Publish both artifacts from one build so the Worker-rendered HTML references the same versioned JavaScript and CSS that Pages serves.

### Pages dashboard settings

| Setting | Value |
| --- | --- |
| Cloudflare account / project | ORLINA / `orlina-store` |
| Cloudflare hostname | `https://orlina-store.pages.dev` |
| Git repository | `orlina220-png/orlina` |
| Production branch | `cloudflare-production` |
| Framework preset | None |
| Root directory | Leave blank (repository root) |
| Build command | `npm run build:pages` |
| Build output directory | `.pages-dist` |
| Build system | V3 |
| Node.js | `24.16.0` from `.node-version`. Set `NODE_VERSION=24.16.0` in both environments if using a dashboard override. |
| Build cache | Settings → Build → Build cache → Enable |
| Automatic Git deployments | Off for production and previews when releasing paired artifacts with Wrangler |

Use the approved production Meta Pixel ID and preserve the current consent setting. The build script sets `NEXT_PUBLIC_SITE_URL=https://orlina-store.pages.dev`. The Pages build can run without database or authentication credentials. The read-only Pages preview suppresses browser tracking. Next.js 16.4.6 writes its Turbopack cache to `.next/cache`.

The root `wrangler.jsonc` owns the Pages runtime settings. The compatibility date is `2026-12-03`. Production binds `ORLINA_BACKEND` to `orlina-backend`. Preview binds it to `orlina-backend-preview` and sets `ORLINA_PAGES_PREVIEW=1`. Wrangler deploys the latter Worker from the `preview` environment in `wrangler.backend.jsonc`. The preview backend is read-only and should point to an isolated database. The separate Worker preview configuration is `wrangler.preview.jsonc`.

[Cloudflare Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/) · [Build caching](https://developers.cloudflare.com/pages/configuration/build-caching/) · [Pages Functions configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/) · [Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/)

### Backend runtime bindings

Set runtime values and credentials on the corresponding private Worker.

| Purpose | Names |
| --- | --- |
| Database and admin sessions | `DATABASE_URL`, `AUTH_SECRET` (or existing `NEXTAUTH_SECRET`) |
| Admin catalog media upload | `CATALOG_MEDIA` (native binding to `orlina-media`), `CATALOG_IMAGES` (image transforms), `MEDIA_UPLOAD_PROVIDER=r2`, `MEDIA_PUBLIC_BASE_URL` |
| Cloudinary upload rollback | Existing `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` |
| Optional published catalog limit | `MAX_ACTIVE_PRODUCTS` |
| Meta Conversions API, when used | `META_PIXEL_ID` (optional override), `META_ACCESS_TOKEN`, `META_GRAPH_API_VERSION`, `META_TEST_EVENT_CODE` (testing only) |
| Meta domain verification and catalog feed, when used | `META_DOMAIN_VERIFICATION_CODE`, `META_CATALOG_FEED_TOKEN`, `META_CATALOG_BRAND` |
| WhatsApp, when enabled | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_API_VERSION`, `CRON_SECRET` and optional `WHATSAPP_TEST_RECIPIENT`. Existing aliases and setup are documented in the [WhatsApp runbook](./whatsapp-cloud-api.md). |
| Admin Web Push, when enabled | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| Private Worker configuration | `ASSETS`, `STOREFRONT_RUNTIME`, `AUTH_LIMIT`, `WRITE_LIMIT`, `TRACK_LIMIT`, `WHATSAPP_WEBHOOK_LIMIT` |
| Private Worker mode variables | `ORLINA_CLOUDFLARE=1`, `ORLINA_PAGES_PRODUCTION=1`, and `ORLINA_READ_ONLY=1` in preview only |

The runtime uses the Prisma PostgreSQL driver adapter and the existing pooler connection. The database must expose `extensions.crypt` and `extensions.gen_salt` from `pgcrypto` for admin authentication. `DIRECT_URL` is for migrations. Verify the existing database role and extensions with a read-only check after authorization. Coordinate any change to the current webhook destination separately from the release. WhatsApp's five-minute Cron Trigger runs on the production backend. The read-only backend preview has no schedule.

Payment screenshots uploaded through Cloudflare store their bytes under `proofs/` in the private `CATALOG_MEDIA` bucket. PostgreSQL retains the proof token and file reference, and the authenticated admin viewer supports existing database and filesystem proofs. Keep the bucket's public domains disabled. The public media Worker serves only `catalog/` keys. Recovery needs the R2 objects and their database references. Any application rollback after accepting these proofs needs a backend version that can read the private R2 objects.

### Build and validate locally

```sh
npm ci --engine-strict
npm run build:pages
npx wrangler deploy --config wrangler.backend.jsonc --env="" --dry-run
npx wrangler deploy --config wrangler.backend.jsonc --env preview --dry-run
npx wrangler pages dev --config wrangler.jsonc --config wrangler.backend.jsonc --ip 127.0.0.1 --port 8788
```

For local runtime verification, provide a disposable PostgreSQL database in the Wrangler development bindings, add `pgcrypto` under `extensions`, and use synthetic admin credentials and products. Run `node scripts/smoke-pages-commerce.mjs http://127.0.0.1:8788` with the same loopback `TEST_DATABASE_URL`. The test writes orders and inventory to the disposable database. The bundle can be compiled locally with `npx wrangler pages functions build --project-directory . --build-output-directory .pages-dist --outfile <temp-bundle-path>`.

### Pages-first production releases

1. Push the release to a GitHub branch and wait for its validation workflow to pass. Build once from that clean commit with `npm run build:pages`. Preserve `.open-next` and `.pages-dist` together. The build gives Next, Pages, and the private Worker one deployment ID.
2. Run `npm run deploy:pages -- <validated-release-branch>` with the existing Pages Write and Workers Scripts Write credentials. For saved Wrangler OAuth profiles, set `ORLINA_PAGES_PROFILE`, `ORLINA_WORKER_PROFILE`, and `ORLINA_PAGES_AUTH_FILE` to the existing Pages profile's credential file path. A scoped `CLOUDFLARE_API_TOKEN` with both permissions also works. For a preceding release without an inventory, pass its archived `.pages-dist` as a second argument. The script verifies its files against the immutable deployment URL returned by Cloudflare.
3. The command acquires the GitHub production release lock, records the current versions in `outputs/production-<build-id>.json`, and retains the assets for the active build and up to one additional preceding build. Pages goes live with the asset union while the previous backend continues serving. The command verifies every asset on the production hostname by SHA-256 and runs storefront checks before switching the backend.
4. The Worker cutover updates the existing Durable Objects immediately. Cloudflare otherwise lets active objects continue using prior code while they drain. The command checks the public build IDs and administration routes before checking the live HTML's script and stylesheet URLs, pricing, access controls, and cache MISS/HIT behavior. Only then does it fast-forward `cloudflare-production`. Cloudflare's production Git integration must remain set to manual deployments to avoid a duplicate release. GitHub Actions validates branches and pull requests. It does not deploy.

The Next client reloads on a navigation build mismatch. Pages checks the active render build and catalog revision through the existing Worker and Durable Object namespace before reading the edge cache. The check makes no PostgreSQL queries. A failed state check or a Pages/Worker mismatch bypasses shared cache. Committed catalog, pricing, stock and policy changes advance the edge cache revision after clearing the backend projections. Cache hits reuse saved responses without running a Next render.

If a release fails before Worker cutover, restore the recorded Pages deployment. After Worker cutover, restore the recorded Worker version and keep the asset-preserving Pages deployment. Pages skips the new build's cache while it serves the restored Worker, and open tabs can still fetch either build's hashed assets. Verify the active Worker version, the public release state at `/api/_orlina/cache-state`, and the public storefront. The release command handles these cases automatically. If the process is interrupted, use its release record to reconcile the live versions before clearing the GitHub lock tag `orlina-production-release-lock`. Clear the lock only after confirming no release is running.

Record uncached Supabase egress from the organization Usage dashboard immediately after release and after each completed daily reporting window. Pass completed daily totals in order to `scripts/check-egress-budget.mjs`. The target is 35 MB/day and the warning threshold is 50 MB/day. Worker query and response counters describe application activity. The billing dashboard supplies the metered totals.

### Audit results · 2026-12-04

- A clean Node.js 24.16.0 install with `--engine-strict` and a Pages production build succeeded. The first uncached run emitted the Next.js cache warning. A subsequent build reused `.next/cache`. Enable Pages Build cache for the same reuse on Cloudflare.
- Wrangler accepted the Pages config in both environments, compiled the advanced-mode Pages Function and packaged both backend environments in dry runs. The backend was about 14.3 MiB uncompressed, within Cloudflare's documented 64 MiB limit. The local startup profile measured 611 ms active time. Cloudflare's startup and per-request CPU limits still need confirmation after an approved upload. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- All 496 Vitest tests passed across 81 files with a disposable PostgreSQL database for the integration suite. The local Pages commerce smoke test covered COD, InstaPay with a single-use proof, idempotency, tracking and checkout concurrency. The end-to-end workflow passed all 25 checks, including authenticated order editing, invoice rendering and Excel export. Chromium verified storefront navigation, image decoding, checkout through order confirmation, admin login and consent-gated Pixel loading with Meta requests intercepted.
- The local Pages runtime returned 20 expected storefront and public API responses. All 100 staged public files matched their served bytes. The Pages preview rendered the product and checkout pages, denied sign-ins and customer writes, and disallowed indexing.
- A local shop cache miss produced 16 PostgreSQL transactions and ten subsequent cache hits produced zero. A read-only check of the configured database found both required `pgcrypto` functions and 515 distinct media URLs for published products, all on Cloudinary. One 640-pixel sample returned a JPEG with 66,993 bytes compared with 142,278 bytes for the original.
- npm reported zero production advisories and 11 moderate development advisories. The install still warns about older ExcelJS transitive dependencies, `node-domexception` in Cloudflare tooling and ESLint 9. OpenNext warns about the Windows host and intentionally disabled ISR and tag caching. Generated bundle diagnostics remain visible. ESLint finished with zero errors and 24 source warnings.
- Older standalone verification scripts still report failures. These cover homepage and checkout HTML in `verify_system.mjs`, contact wording and immediate public settings updates in `verify_user_new_features.mjs`, WhatsApp button wording in `verify_contact_page_screenshot_match.mjs`, the former homepage logo selector in `verify-admin-refresh.mjs`, the former multi-sheet workbook in `verify-commerce-reports.mjs`, the former colour input identifier in `verify-product-media.mjs`, and the exact inline product-policy markup in `verify-returns-policy.mjs`. The Pages public settings cache has a 60-second edge TTL. Live Cloudinary uploads, external Meta event delivery, WhatsApp and Web Push require integration testing.
- No deployment or dashboard changes were made in this audit. The public Pages hostname returned HTTP 404 and the connected credentials lacked Pages write access. Apply the dashboard settings and validate the hosted preview before approving the production release.

## Existing read-only Worker

The separate `orlina-preview` Worker uses `wrangler.preview.jsonc` through the existing npm scripts. It has no custom domain, route assignment or production deployment trigger.

The independent preview build, Wrangler dry run and local read-only smoke test passed. OpenNext logged cache-write attempts against its existing read-only static cache on cache misses.

## Local validation

1. With Node.js 24, run `npm ci`, `npm run lint`, `npx tsc --noEmit --incremental false`, and `npm test`.
2. Supply approved local build variables and run `npm run build:cloudflare`. OpenNext recommends a Linux CI worker or WSL for dependable packaging.
3. Run `npm run check:cloudflare`, then `npm run preview:cloudflare` and `node scripts/smoke-cloudflare.mjs http://127.0.0.1:8787`.
4. Upload validated variables as Worker secrets. Wrangler `deploy --secrets-file` accepts a protected JSON file and adds its values as secret bindings. Plaintext credentials never belong in Git, the Worker config, terminal arguments or build output.

For Git-based builds, authorize the Cloudflare GitHub App for `orlina220-png/orlina`, select the preview branch for this Worker, use `npm run build:cloudflare` and `npm run deploy:cloudflare`, and configure build environment variables separately from Worker runtime secrets. The build uses `DATABASE_URL` for prerendered public content, plus client-safe `NEXT_PUBLIC_*` configuration. The deployment script refuses an artifact with embedded dotenv fallbacks. Keep private notification and admin bootstrap credentials out of the build environment. Use the staged GitHub validation workflow before deployment.

Update `NEXT_PUBLIC_SITE_URL` to the approved canonical host once a production change is authorized. Verify the deployed Worker first. A preview build must never become a DNS route for customers.

[Workers Builds Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/) · [Workers build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
