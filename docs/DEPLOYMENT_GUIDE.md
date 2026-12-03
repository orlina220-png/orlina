# ORLINA Cloudflare deployment

Use the `orlina220` Cloudflare account and the `orlina-preview` Worker. The checked-in configuration targets that account and uses read-only preview. It has no custom domain, route assignment or production deployment trigger.

## Local validation

1. With Node.js 24, run `npm ci`, `npm run lint`, `npx tsc --noEmit --incremental false`, and `npm test`.
2. Supply approved local build variables and run `npm run build:cloudflare`. OpenNext recommends a Linux CI worker or WSL for dependable packaging.
3. Run `npm run check:cloudflare`, then `npm run preview:cloudflare` and `node scripts/smoke-cloudflare.mjs http://127.0.0.1:8787`.
4. Upload validated variables as Worker secrets. Wrangler `deploy --secrets-file` accepts a protected JSON file and adds its values as secret bindings. Plaintext credentials never belong in Git, the Worker config, terminal arguments or build output.

For Git-based builds, authorize the Cloudflare GitHub App for `orlina220-png/orlina`, select the preview branch for this Worker, use `npm run build:cloudflare` and `npm run deploy:cloudflare`, and configure build environment variables separately from Worker runtime secrets. The build uses `DATABASE_URL` for prerendered public content, plus client-safe `NEXT_PUBLIC_*` configuration. The deployment script refuses an artifact with embedded dotenv fallbacks. Keep private notification and admin bootstrap credentials out of the build environment. Use the staged GitHub validation workflow before deployment.

Update `NEXT_PUBLIC_SITE_URL` to the approved canonical host once a production change is authorized. Verify the deployed Worker first. A preview build must never become a DNS route for customers.

[Workers Builds Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/) · [Workers build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
