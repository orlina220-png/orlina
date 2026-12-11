// Pages entry for orlina-store.pages.dev. Static files never reach this script (see _routes.json);
// everything else goes to the orlina-backend Worker over a service binding.
//
// Anonymous storefront pages do not depend on cookies or headers, so this script keeps a short
// per-data-centre copy of them. A hit costs one Pages Functions request and no backend, Durable
// Object or database work. Prices and stock are always re-checked by /api/cart/quote and
// /api/orders/create, which are never cached.

const EDGE_TTL_SECONDS = 60;
const BACKEND_TIMEOUT_MS = 25000;
// Replaced with the Next.js BUILD_ID when the Pages output is staged, so a deploy never serves
// HTML that points at the previous build's chunks.
const BUILD_ID = '__ORLINA_BUILD_ID__';
const SESSION_COOKIE = 'orlina_admin_session=';
// Visitors carrying the full-website restriction marker must reach the backend (proxy.ts) on every
// request, so a shared copy of a storefront page is never served to them.
const ACCESS_MARKER_COOKIE = 'orlina_access=';
const ORIGIN_CONTROL = 'X-Orlina-Origin-Cache-Control';
const VARIANT_PARAM = '__orlina_variant';
const cacheablePage = /^\/(?:|shop|wishlist|contact|returns|shipping-policy|privacy-policy|terms|product\/[^/]+)$/;
const neverCached = /^\/(?:admin|api\/admin|access-denied|api\/access|api\/cart|api\/orders|api\/proof|api\/meta|api\/contact|api\/webhooks|api\/internal|api\/products\/[^/]+\/reviews\/eligibility|track|receipt|order-confirmation|checkout|feeds)(?:\/|$)/;
// Query parameters each cached page actually reads. Anything else (fbclid, utm_*, junk) is left
// out of the key, so ad clicks share one copy and random strings cannot bypass the cache.
const pageParams = { '/shop': ['category', 'filter', 'sort', 'page'] };
const trackingParam = /^(?:utm_.*|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igshid|mc_eid|_ga)$/i;
// Next.js renders a different payload for client navigations; these headers select it.
const variantHeaders = ['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch', 'next-url'];
const inflight = new Map();

function edgeTtl(pathname, response) {
  if (response.status !== 200 || response.headers.has('Set-Cookie')) return 0;
  const control = response.headers.get('Cache-Control') ?? '';
  if (pathname.startsWith('/api/')) {
    // API routes say for themselves whether a shared cache may keep them.
    if (!/\bpublic\b/.test(control) || /\b(?:private|no-store)\b/.test(control)) return 0;
    const shared = /\bs-maxage=(\d+)/.exec(control);
    return shared ? Math.min(Number(shared[1]), 300) : 0;
  }
  return cacheablePage.test(pathname) ? EDGE_TTL_SECONDS : 0;
}

async function cacheKey(request, url, pathname) {
  const key = new URL(url.origin);
  key.pathname = url.pathname;
  const allowed = pathname.startsWith('/api/') ? null : new Set([...(pageParams[pathname] ?? []), '_rsc']);
  const kept = [...url.searchParams]
    .filter(([name]) => name !== VARIANT_PARAM && !trackingParam.test(name) && (!allowed || allowed.has(name)))
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1));
  for (const [name, value] of kept) key.searchParams.append(name, value);
  key.searchParams.set('__orlina_build', BUILD_ID);
  if (variantHeaders.some((name) => request.headers.has(name))) {
    const variant = variantHeaders.map((name) => `${name}:${request.headers.get(name) ?? ''}`).join('\n');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(variant));
    key.searchParams.set(VARIANT_PARAM, [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join(''));
  }
  return new Request(key.toString(), { method: 'GET' });
}

function present(request, response, status, body = response.body) {
  const copy = new Response(request.method === 'HEAD' ? null : body, response);
  const original = copy.headers.get(ORIGIN_CONTROL);
  if (original !== null) {
    if (original) copy.headers.set('Cache-Control', original);
    else copy.headers.delete('Cache-Control');
    copy.headers.delete(ORIGIN_CONTROL);
  }
  copy.headers.set('X-Orlina-Edge-Cache', status);
  return copy;
}

const pages = {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (env.ORLINA_PAGES_PREVIEW === '1' && url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
    }

    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const eligible = (request.method === 'GET' || request.method === 'HEAD')
      && !neverCached.test(pathname)
      && !(request.headers.get('Cookie') ?? '').includes(SESSION_COOKIE)
      && !(request.headers.get('Cookie') ?? '').includes(ACCESS_MARKER_COOKIE)
      && !request.headers.has('Authorization')
      && (cacheablePage.test(pathname) || pathname.startsWith('/api/'));
    if (!eligible) return env.ORLINA_BACKEND.fetch(request);

    const cache = caches.default;
    const key = await cacheKey(request, url, pathname);
    const cached = await cache.match(key);
    if (cached) return present(request, cached, 'HIT');

    // Concurrent misses in this isolate share one backend render instead of stampeding it. The
    // shared work is tied to waitUntil and a timeout, so a leader that disconnects or a backend
    // that hangs can never leave other requests waiting on it.
    const keyText = key.url;
    let pending = inflight.get(keyText);
    const leader = !pending;
    if (leader) {
      pending = (async () => {
        const response = await env.ORLINA_BACKEND.fetch(new Request(request, { method: 'GET', signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) }));
        const ttl = edgeTtl(pathname, response);
        if (!ttl) return { response, ttl };
        const body = await response.arrayBuffer();
        const stored = new Response(body, response);
        // Browsers keep the backend's own Cache-Control; only the edge copy gets a lifetime.
        stored.headers.set(ORIGIN_CONTROL, response.headers.get('Cache-Control') ?? '');
        stored.headers.set('Cache-Control', `public, s-maxage=${ttl}`);
        stored.headers.delete('Vary');
        await cache.put(key, stored);
        return { response, ttl, body };
      })().finally(() => inflight.delete(keyText));
      inflight.set(keyText, pending);
      context.waitUntil(pending.catch(() => {}));
    }

    let shared;
    try {
      shared = await pending;
    } catch (error) {
      if (leader) throw error;
      return present(request, await env.ORLINA_BACKEND.fetch(request), 'BYPASS');
    }
    const { response, ttl, body } = shared;
    if (!ttl) {
      // Uncacheable responses cannot be shared; a follower asks the backend itself.
      return leader ? present(request, response, 'BYPASS') : present(request, await env.ORLINA_BACKEND.fetch(request), 'BYPASS');
    }
    return present(request, response, leader ? 'MISS' : 'HIT', body);
  },
};

export default pages;
