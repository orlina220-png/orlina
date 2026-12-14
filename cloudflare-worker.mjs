import next from './.open-next/worker.js';
import { buildId } from './.open-next/cloudflare/orlina-build.mjs';
import { DurableObject } from 'cloudflare:workers';
import { runWithCloudflareDatabase } from './cloudflare/database-context.mjs';
import { createPublicCache, PUBLIC_CACHE_INVALIDATION } from './cloudflare/public-cache.mjs';
import { publicSnapshots } from './cloudflare/public-snapshots.mjs';
import { measureResponse, sampleRequest } from './cloudflare/performance.mjs';
import pages, { BACKEND_BUILD_HEADER, RELEASE_STATE_PATH } from './cloudflare-pages.mjs';

const publicPost = '/api/cart/quote';
const wishlistPost = '/api/wishlist/products';
const unlimitedWrites = new Set(['/api/cart/quote', '/api/meta/events']);
const previewPages = new Set(['/', '/shop', '/wishlist', '/track', '/checkout', '/contact', '/privacy-policy', '/returns', '/shipping-policy', '/terms', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest']);
const previewApi = new Set(['/api/offers', '/api/search', '/api/settings', '/api/shop/products']);
const privateRoute = /^\/(?:admin(?:\/|$)|api\/(?:admin|access|proof|orders|cart|wishlist|internal|webhooks)(?:\/|$)|api\/products\/[^/]+\/reviews\/eligibility$|access-denied$|track$|receipt$|order-confirmation$|checkout$)/;
const STOREFRONT_SHARDS = 4;
const runtimeNames = Array.from({ length: STOREFRONT_SHARDS }, (_, index) => `storefront-${index}`);
const ownsOrigin = /^\/api\/(?:admin(?:\/|$)|orders\/create$|proof\/upload$)/;
const readOnlyCache = createPublicCache();

function cacheState(runtime) {
  return runtime.get(runtime.idFromName('storefront-cache-state'), { locationHint: 'weur' });
}

function storefrontRuntime(pathname) {
  if (pathname === '/shop' || pathname === '/api/shop/products') return runtimeNames[0];
  // Keep a product's HTML and navigation variants on the same cache shard.
  let hash = 0;
  for (const char of pathname) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return runtimeNames[(hash >>> 0) % STOREFRONT_SHARDS];
}

// Keep the workerd entrypoint small. The runtime objects run Next's heavier rendering and writes.
export class StorefrontRuntime extends DurableObject {
  catalog = createPublicCache(256, publicSnapshots(this.ctx.storage.kv, buildId));
  // The database client and its pooler connections, reused by this object's later requests.
  database = {};

  invalidateCatalog(tags) {
    this.catalog.invalidate(tags);
  }

  async publicRevision() {
    return await this.ctx.storage.get('publicRevision') ?? 'initial';
  }

  async advancePublicRevision() {
    await this.ctx.storage.put('publicRevision', crypto.randomUUID());
  }

  async fetch(request) {
    const invalidations = new Set();
    const metrics = sampleRequest(request, this.env);
    const response = await runWithCloudflareDatabase(() => next.fetch(request, this.env, this.ctx), this.catalog, invalidations, metrics, this.database);
    const result = measureResponse(new Response(response.body, response), metrics);
    result.headers.set(BACKEND_BUILD_HEADER, buildId);
    result.headers.delete(PUBLIC_CACHE_INVALIDATION);
    if (invalidations.size) result.headers.set(PUBLIC_CACHE_INVALIDATION, JSON.stringify([...invalidations]));
    return result;
  }
}

const worker = {
  async scheduled(_controller, env, context) {
    if (!env.CRON_SECRET || env.ORLINA_READ_ONLY === '1') return;
    const request = new Request(new URL('/api/internal/whatsapp/jobs', env.NEXT_PUBLIC_SITE_URL), {
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });
    // The request stays within the backend and uses the same database context as checkout.
    const response = await worker.fetch(request, env, context);
    if (!response.ok) throw new Error(`WhatsApp job run returned HTTP ${response.status}`);
  },

  async fetch(request, env, context) {
    const url = new URL(request.url);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    const read = request.method === 'GET' || request.method === 'HEAD';
    if (read && pathname === RELEASE_STATE_PATH) {
      const revision = env.STOREFRONT_RUNTIME ? await cacheState(env.STOREFRONT_RUNTIME).publicRevision() : 'initial';
      return Response.json({ buildId, revision }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (env.ORLINA_READ_ONLY === '1') {
      const previewRoute = read && (previewPages.has(pathname) || previewApi.has(pathname) || /^\/product\/[^/]+$/.test(pathname));
      const previewQuote = request.method === 'POST' && (pathname === publicPost || pathname === wishlistPost);
      if ((!previewRoute && !previewQuote) || (pathname === '/track' && url.search)) {
        return Response.json({ error: 'This route is unavailable on the preview.' }, {
          status: 403,
          headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
        });
      }
      if (pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n');
    }

    const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const origin = request.headers.get('Origin');
    if (!read && ownsOrigin.test(pathname) && origin && origin !== url.origin) {
      return Response.json({ error: 'Request origin is not allowed.' }, {
        status: 403,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    // Every public write is limited per address; the cart quote and Meta relay fire on normal
    // browsing and keep their own guards, and signed-in admin actions are limited by the session.
    const publicWrite = !read && !unlimitedWrites.has(pathname) && !pathname.startsWith('/api/admin/') && !pathname.startsWith('/api/webhooks/');
    const lookup = (pathname === '/track' && (url.searchParams.has('phone') || url.searchParams.has('token')))
      || /^\/api\/products\/[^/]+\/reviews\/eligibility$/.test(pathname);
    const limiter = pathname === '/api/admin/auth/login' || pathname === '/api/admin/auth/credentials'
        ? env.AUTH_LIMIT
      : pathname === '/api/webhooks/whatsapp' ? env.WHATSAPP_WEBHOOK_LIMIT
      : publicWrite ? env.WRITE_LIMIT
      : lookup ? env.TRACK_LIMIT : null;
    const limitRequest = !read || lookup;
    if (limitRequest && limiter && !(await limiter.limit({ key: pathname === wishlistPost ? `wishlist:${address}` : address })).success) {
      return Response.json({ error: 'Too many requests. Try again in a minute.' }, {
        status: 429,
        headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '60' },
      });
    }

    // Storefront renders are spread over a few objects so one busy or restarting object never
    // takes the whole shop down. They hold no state: PostgreSQL is the source of truth.
    const runtimeGroup = pathname === '/api/internal/whatsapp/jobs' ? 'whatsapp-jobs'
      : pathname.startsWith('/admin') || pathname.startsWith('/api/admin')
      ? 'administration'
      : storefrontRuntime(pathname);
    // The database is in eu-west-1. Each object keeps its pooler connections open while it is busy,
    // and rendering next to the database keeps new ones cheap. The hint only applies when an object is created.
    const runtime = env.STOREFRONT_RUNTIME;
    let response;
    try {
      response = runtime
        ? await runtime.get(runtime.idFromName(runtimeGroup), { locationHint: 'weur' }).fetch(request)
        : await (async () => {
            const metrics = sampleRequest(request, env);
            const response = await runWithCloudflareDatabase(() => next.fetch(request, env, context),
              env.ORLINA_READ_ONLY === '1' ? readOnlyCache : undefined, new Set(), metrics);
            const result = new Response(response.body, response);
            result.headers.set(BACKEND_BUILD_HEADER, buildId);
            return measureResponse(result, metrics);
          })();
    } catch (error) {
      // Never report success we cannot confirm. Checkout retries reuse their idempotency key, so
      // trying again returns the existing order instead of creating a second one.
      console.error('[backend] render failed', error instanceof Error ? error.name : 'UnknownError');
      return Response.json({ error: 'The store could not complete this request right now. Please try again in a moment.' }, {
        status: 503,
        headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '10' },
      });
    }
    const invalidation = response.headers.get(PUBLIC_CACHE_INVALIDATION);
    if (invalidation && runtime) {
      const tags = JSON.parse(invalidation);
      const updates = await Promise.allSettled(runtimeNames.filter((name) => name !== runtimeGroup).map((name) =>
        runtime.get(runtime.idFromName(name), { locationHint: 'weur' }).invalidateCatalog(tags),
      ));
      if (updates.some((result) => result.status === 'rejected')) console.error('[backend] public cache invalidation incomplete');
      // Publish the new edge key after invalidating the database projections in all shards.
      try {
        await cacheState(runtime).advancePublicRevision();
      } catch {
        console.error('[backend] could not update public cache revision');
      }
    }
    const privateResponse = privateRoute.test(pathname);
    if (!privateResponse && env.ORLINA_READ_ONLY !== '1') return response;

    const previewResponse = new Response(response.body, response);
    if (privateResponse) {
      previewResponse.headers.set('Cache-Control', 'private, no-store');
      previewResponse.headers.set('Referrer-Policy', 'no-referrer');
    }
    previewResponse.headers.set('X-Robots-Tag', 'noindex');
    return previewResponse;
  },
};

const entrypoint = {
  ...worker,
  fetch(request, env, context) {
    // The standalone read-only Worker can exercise the same edge adapter as Pages.
    if (env.ORLINA_READ_ONLY === '1' && env.ORLINA_PREVIEW_BUILD_ID) {
      return pages.fetch(request, {
        ORLINA_PAGES_PREVIEW: '1', ORLINA_PREVIEW_BUILD_ID: buildId,
        ORLINA_BACKEND: { fetch: nextRequest => worker.fetch(nextRequest, env, context) },
      }, context);
    }
    return worker.fetch(request, env, context);
  },
};

export default entrypoint;
