# ORLINA Cloudflare migration

The release target is Cloudflare Workers in the `orlina220` account. The `orlina-preview` configuration provides a read-only storefront, versioned static assets, and a real OpenNext/Next.js entry point. Existing Vercel deployments and DNS are outside this release.

## Architecture

- Next.js 16.4.6 still owns routes and rendering. OpenNext 1.20.19 supports that version and packages the app for workerd. Cloudflare's vinext guide describes vinext as beta, so this migration retains the existing Next.js compiler.
- Prisma 6.19.3 uses `@prisma/adapter-pg`. The Cloudflare build sets `PRISMA_CLIENT_ENGINE_TYPE=client` to compile without Prisma's native engine. Standalone Prisma scripts retain standard generation. The app uses `maxUses: 1` on Workers to prevent reuse of request-owned sockets.
- Wrangler static assets handle versioned JavaScript, CSS and public media. The preview uses build-time static caching. Runtime catalog revalidation needs a separately verified writeable incremental and tag store for production. Checkout continues to price carts and reserve inventory in PostgreSQL.
- The existing `extensions.pgcrypto` installation performs bcrypt password verification and hashing for Cloudflare. The work factor is 12 for newly created hashes. An isolated synthetic query confirmed compatibility with existing bcryptjs hashes.
- The Worker preview allows public storefront reads and cart quotes. It blocks account, order, receipt, webhook writes and admin traffic. The preview uses the existing catalog for read-only requests. Use an isolated database and integration sinks to validate writes.

The route inventory includes 13 storefront pages, 22 admin pages, 35 API handlers and three public handlers outside `/api` at discovery. Existing integrations include Supabase PostgreSQL, Cloudinary media, Meta Pixel and CAPI, WhatsApp Cloud API, and VAPID browser push. The current customer flow uses guest checkout and order tracking.

[Cloudflare Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) · [OpenNext database adapters](https://opennext.js.org/cloudflare/howtos/db) · [OpenNext caching](https://opennext.js.org/cloudflare/caching)
