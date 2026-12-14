// Pages entry for orlina-store.pages.dev. Static files never reach this script (see _routes.json);
// everything else goes to the orlina-backend Worker over a service binding.
//
// Anonymous storefront pages do not depend on cookies or headers, so this script keeps a short
// per-data-centre copy of them. A hit costs one Pages Functions request and no backend, Durable
// Object or database work. Prices and stock are always re-checked by /api/cart/quote and
// /api/orders/create, which are never cached.

export const RELEASE_STATE_PATH = '/api/_orlina/cache-state';
export const BACKEND_BUILD_HEADER = 'X-Orlina-Backend-Build';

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
const ORIGIN_VARY = 'X-Orlina-Origin-Vary';
const PUBLIC_CACHE_INVALIDATION = 'X-Orlina-Public-Invalidation';
const VARIANT_PARAM = '__orlina_variant';
const cacheablePage = /^\/(?:|shop|wishlist|contact|returns|shipping-policy|privacy-policy|terms|product\/[^/]+)$/;
const neverCached = /^\/(?:admin|api\/admin|access-denied|api\/access|api\/cart|api\/orders|api\/proof|api\/meta|api\/contact|api\/webhooks|api\/internal|api\/products\/[^/]+\/reviews\/eligibility|track|receipt|order-confirmation|checkout|feeds)(?:\/|$)/;
// Query parameters each cached page actually reads. Anything else (fbclid, utm_*, junk) is left
// out of the key, so ad clicks share one copy and random strings cannot bypass the cache.
const pageParams = { '/shop': ['category', 'filter', 'sort', 'page'] };
const apiParams = {
  '/api/settings': [], '/api/offers': [], '/api/search': ['q', 'cursor'],
  '/api/shop/products': ['category', 'filter', 'sort', 'color', 'offset', 'limit', 'v'],
  '/sitemap.xml': [],
};
const trackingParam = /^(?:utm_.*|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igshid|mc_eid|_ga)$/i;
// Next.js renders a different payload for client navigations; these headers select it.
const variantHeaders = ['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch', 'next-url'];
const inflight = new Map();
let pendingReleaseState;
let unavailableUntil = 0;

function edgeTtl(pathname, response) {
  if (response.status !== 200 || response.headers.has('Set-Cookie')) return 0;
  const vary = (response.headers.get('Vary') ?? '').toLowerCase().split(',').map(name => name.trim());
  if (vary.some(name => name && name !== 'accept-encoding' && !variantHeaders.includes(name))) return 0;
  const control = response.headers.get('Cache-Control') ?? '';
  if (Object.hasOwn(apiParams, pathname) || pathname.startsWith('/api/')) {
    // API routes say for themselves whether a shared cache may keep them.
    if (!/\bpublic\b/.test(control) || /\b(?:private|no-store)\b/.test(control)) return 0;
    const shared = /\bs-maxage=(\d+)/.exec(control);
    return shared ? Math.min(Number(shared[1]), 300) : 0;
  }
  return cacheablePage.test(pathname) ? (pathname === '/shop' || pathname.startsWith('/product/') || pathname === '/' ? 120 : EDGE_TTL_SECONDS) : 0;
}

async function cacheKey(request, url, pathname, buildId, revision) {
  const key = new URL(url.origin);
  key.pathname = url.pathname;
  const allowed = new Set(apiParams[pathname] ?? (pathname.startsWith('/api/') ? ['page', 'limit'] : (pageParams[pathname] ?? [])));
  const kept = [...url.searchParams]
    .filter(([name]) => name !== VARIANT_PARAM && !trackingParam.test(name) && allowed.has(name))
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1));
  for (const [name, value] of kept) {
    // Origin code uses the first value for some parameters. Never collapse a duplicate into a canonical key.
    if (key.searchParams.has(name) || value.length > 512) return null;
    key.searchParams.append(name, value);
  }
  key.searchParams.set('__orlina_build', buildId);
  key.searchParams.set('__orlina_revision', revision);
  if (variantHeaders.some((name) => request.headers.has(name))) {
    const variant = variantHeaders.map((name) => `${name}:${request.headers.get(name) ?? ''}`).join('\n');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(variant));
    key.searchParams.set(VARIANT_PARAM, [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join(''));
  }
  return new Request(key.toString(), { method: 'GET' });
}

function present(request, response, status, body = response.body) {
  const etag = response.headers.get('ETag');
  const validators = request.headers.get('If-None-Match')?.split(',').map(value => value.trim().replace(/^W\//, ''));
  const conditional = etag && validators?.some(value => value === '*' || value === etag.replace(/^W\//, ''));
  const copy = conditional && response.status === 200
    ? new Response(null, { status: 304, headers: response.headers })
    : new Response(request.method === 'HEAD' ? null : body, response);
  const original = copy.headers.get(ORIGIN_CONTROL);
  if (original !== null) {
    if (original) copy.headers.set('Cache-Control', original);
    else copy.headers.delete('Cache-Control');
    copy.headers.delete(ORIGIN_CONTROL);
  }
  const vary = copy.headers.get(ORIGIN_VARY);
  if (vary) copy.headers.set('Vary', vary);
  copy.headers.delete(ORIGIN_VARY);
  copy.headers.set('X-Orlina-Edge-Cache', status);
  return copy;
}

function removeInternalHeaders(response) {
  if (!response.headers.has(PUBLIC_CACHE_INVALIDATION) && !response.headers.has(BACKEND_BUILD_HEADER)) return response;
  const sanitized = new Response(response.body, response);
  sanitized.headers.delete(PUBLIC_CACHE_INVALIDATION);
  sanitized.headers.delete(BACKEND_BUILD_HEADER);
  return sanitized;
}

async function forward(request, env) {
  return removeInternalHeaders(await env.ORLINA_BACKEND.fetch(request));
}

async function readReleaseState(url, env) {
  const response = await env.ORLINA_BACKEND.fetch(new Request(new URL(RELEASE_STATE_PATH, url), {
    signal: AbortSignal.timeout(3000),
  }));
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  const state = await response.json();
  return typeof state.buildId === 'string' && typeof state.revision === 'string' ? state : null;
}

function releaseState(url, env) {
  // The first Pages-first release can run against an older Worker without the state endpoint.
  if (Date.now() < unavailableUntil) return null;
  pendingReleaseState ??= readReleaseState(url, env).catch(() => null).then(state => {
    if (!state) unavailableUntil = Date.now() + 5000;
    return state;
  }).finally(() => { pendingReleaseState = undefined; });
  return pendingReleaseState;
}

const pages = {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (env.ORLINA_PAGES_PREVIEW === '1' && url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
    }

    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const buildId = env.ORLINA_PREVIEW_BUILD_ID || BUILD_ID;
    if (pathname === RELEASE_STATE_PATH && request.method === 'GET') {
      const state = await readReleaseState(url, env).catch(() => null);
      return Response.json({ pagesBuildId: buildId, backendBuildId: state?.buildId ?? null }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    const clientBuild = request.headers.get('x-deployment-id');
    const eligible = (request.method === 'GET' || request.method === 'HEAD')
      && !neverCached.test(pathname)
      && !(request.headers.get('Cookie') ?? '').includes(SESSION_COOKIE)
      && !(request.headers.get('Cookie') ?? '').includes(ACCESS_MARKER_COOKIE)
      && !request.headers.has('Authorization')
      && !request.headers.has('Range')
      && (!clientBuild || clientBuild === buildId)
      && (cacheablePage.test(pathname) || Object.hasOwn(apiParams, pathname) || /^\/api\/products\/[^/]+\/reviews$/.test(pathname));
    if (!eligible) return forward(request, env);

    const cache = caches.default;
    const state = cache && await releaseState(url, env);
    if (!state || state.buildId !== buildId) return forward(request, env);
    let key;
    try { key = await cacheKey(request, url, pathname, buildId, state.revision); } catch { return forward(request, env); }
    if (!key) return forward(request, env);
    const cached = await cache.match(key).catch(() => undefined);
    if (cached) return present(request, cached, 'HIT');

    // Concurrent misses in this isolate share one backend render instead of stampeding it. The
    // shared work is tied to waitUntil and a timeout, so a leader that disconnects or a backend
    // that hangs can never leave other requests waiting on it.
    const keyText = key.url;
    let pending = inflight.get(keyText);
    const leader = !pending;
    if (leader) {
      pending = (async () => {
        const headers = new Headers(request.headers);
        headers.delete('If-None-Match');
        headers.delete('If-Modified-Since');
        const raw = await env.ORLINA_BACKEND.fetch(new Request(request, { method: 'GET', headers, signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) }));
        const ttl = raw.headers.get(BACKEND_BUILD_HEADER) === buildId ? edgeTtl(pathname, raw) : 0;
        const response = removeInternalHeaders(raw);
        if (!ttl) return { response, ttl };
        const body = await response.arrayBuffer();
        const stored = new Response(body, response);
        if (!stored.headers.has('ETag')) {
          const digest = await crypto.subtle.digest('SHA-256', body);
          stored.headers.set('ETag', `W/"${[...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('')}"`);
        }
        // Browsers keep the backend's own Cache-Control; only the edge copy gets a lifetime.
        stored.headers.set(ORIGIN_CONTROL, response.headers.get('Cache-Control') ?? '');
        stored.headers.set('Cache-Control', `public, s-maxage=${ttl}`);
        if (response.headers.has('Vary')) stored.headers.set(ORIGIN_VARY, response.headers.get('Vary'));
        stored.headers.delete('Vary');
        // A cache service failure must not turn a successful origin render into a 5xx.
        await cache.put(key, stored.clone()).catch(() => {});
        return { response: stored, ttl, body };
      })().finally(() => inflight.delete(keyText));
      inflight.set(keyText, pending);
      context.waitUntil(pending.catch(() => {}));
    }

    let shared;
    try {
      shared = await pending;
    } catch (error) {
      if (leader) throw error;
      return present(request, await forward(request, env), 'BYPASS');
    }
    const { response, ttl, body } = shared;
    if (!ttl) {
      // Uncacheable responses cannot be shared; a follower asks the backend itself.
      return leader ? present(request, response, 'BYPASS') : present(request, await forward(request, env), 'BYPASS');
    }
    return present(request, response, leader ? 'MISS' : 'HIT', body);
  },
};

export default pages;
