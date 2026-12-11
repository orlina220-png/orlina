import next from './.open-next/worker.js';
import { DurableObject } from 'cloudflare:workers';
import { runWithCloudflareDatabase } from './cloudflare/database-context.mjs';

const publicPost = '/api/cart/quote';
const unlimitedWrites = new Set(['/api/cart/quote', '/api/meta/events']);
const previewPages = new Set(['/', '/shop', '/wishlist', '/track', '/checkout', '/contact', '/privacy-policy', '/returns', '/shipping-policy', '/terms', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest']);
const previewApi = new Set(['/api/offers', '/api/search', '/api/settings', '/api/shop/products']);
const privateRoute = /^\/(?:admin(?:\/|$)|api\/admin(?:\/|$)|access-denied$|api\/access(?:\/|$)|api\/proof\/view(?:\/|$)|api\/orders\/export$|track$|receipt$|order-confirmation$|checkout$)/;
const STOREFRONT_SHARDS = 4;
const ownsOrigin = /^\/api\/(?:admin(?:\/|$)|orders\/create$|proof\/upload$)/;

// Keep the workerd entrypoint small. The runtime objects run Next's heavier rendering and writes.
export class StorefrontRuntime extends DurableObject {
  async fetch(request) {
    return runWithCloudflareDatabase(() => next.fetch(request, this.env, this.ctx));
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

    if (env.ORLINA_READ_ONLY === '1') {
      const previewRoute = read && (previewPages.has(pathname) || previewApi.has(pathname) || /^\/product\/[^/]+$/.test(pathname));
      const previewQuote = request.method === 'POST' && pathname === publicPost;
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
    if (limitRequest && limiter && !(await limiter.limit({ key: address })).success) {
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
      : `storefront-${Math.floor(Math.random() * STOREFRONT_SHARDS)}`;
    // The database is in eu-west-1. Every query opens a fresh connection, so rendering next to
    // the database saves several round trips per query. The hint only applies when an object is created.
    const runtime = env.STOREFRONT_RUNTIME;
    let response;
    try {
      response = runtime
        ? await runtime.get(runtime.idFromName(runtimeGroup), { locationHint: 'weur' }).fetch(request)
        : await next.fetch(request, env, context);
    } catch (error) {
      // Never report success we cannot confirm. Checkout retries reuse their idempotency key, so
      // trying again returns the existing order instead of creating a second one.
      console.error('[backend] render failed', error instanceof Error ? error.name : 'UnknownError');
      return Response.json({ error: 'The store could not complete this request right now. Please try again in a moment.' }, {
        status: 503,
        headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '10' },
      });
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

export default worker;
