import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pages, { BACKEND_BUILD_HEADER, RELEASE_STATE_PATH } from '../cloudflare-pages.mjs';
import { createPublicCache } from '../cloudflare/public-cache.mjs';

type Handler = (request: Request) => Promise<Response> | Response;

function setup(handler: Handler) {
  const buildId = 'test-build';
  const state = { buildId, revision: 'initial', renderBuild: buildId };
  const store = new Map<string, Response>();
  const pending: Promise<unknown>[] = [];
  vi.stubGlobal('caches', {
    default: {
      match: async (request: Request) => store.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => { store.set(request.url, response.clone()); },
    },
  });
  const backend = vi.fn(async (request: Request) => {
    const original = await handler(request);
    const response = new Response(original.body, original);
    response.headers.set(BACKEND_BUILD_HEADER, state.renderBuild);
    return response;
  });
  const env = {
    ORLINA_PREVIEW_BUILD_ID: buildId,
    ORLINA_BACKEND: { fetch: (request: Request) => new URL(request.url).pathname === RELEASE_STATE_PATH
      ? Response.json({ buildId: state.buildId, revision: state.revision })
      : backend(request) },
  };
  const context = { waitUntil: (promise: Promise<unknown>) => pending.push(promise) };
  const call = async (path: string, init: RequestInit = {}) => {
    const response: Response = await pages.fetch(new Request(`https://orlina-store.pages.dev${path}`, init), env, context);
    await Promise.all(pending.splice(0));
    return response;
  };
  return { backend, call, store, state };
}

const page = (body = 'page', headers: Record<string, string> = {}) => new Response(body, {
  headers: { 'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate', 'Content-Type': 'text/html', ...headers },
});

describe('Pages edge cache', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('serves anonymous storefront pages from the edge copy with the original browser headers', async () => {
    const { backend, call } = setup(() => page('home'));
    const first = await call('/');
    const second = await call('/');
    expect(first.headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    expect(second.headers.get('X-Orlina-Edge-Cache')).toBe('HIT');
    expect(await second.text()).toBe('home');
    expect(second.headers.get('Cache-Control')).toMatch(/private.*no-store/);
    expect(second.headers.has('X-Orlina-Origin-Cache-Control')).toBe(false);
    expect(backend).toHaveBeenCalledTimes(1);
  });

  it('never caches private routes, admin sessions or responses that set cookies', async () => {
    const { backend, call, store } = setup((request) => new URL(request.url).pathname === '/shop'
      ? page('shop', { 'Set-Cookie': 'a=b' })
      : page('private'));
    for (const path of ['/checkout', '/track?order=1&token=x', '/receipt', '/order-confirmation', '/admin', '/api/admin/orders', '/api/cart/quote']) {
      await call(path);
      await call(path);
    }
    await call('/', { headers: { Cookie: 'orlina_admin_session=token' } });
    const shop = await call('/shop');
    expect(shop.headers.get('X-Orlina-Edge-Cache')).toBe('BYPASS');
    expect(store.size).toBe(0);
    expect(backend).toHaveBeenCalledTimes(16);
  });

  it('caches public APIs only as long as their own s-maxage allows', async () => {
    const { call, store } = setup((request) => {
      const path = new URL(request.url).pathname;
      if (path === '/api/settings') return Response.json({}, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
      return Response.json({}, { headers: { 'Cache-Control': 'private, no-store' } });
    });
    await call('/api/settings');
    await call('/api/search?q=bag');
    const keys = [...store.keys()].map((key) => new URL(key).pathname);
    expect(keys).toEqual(['/api/settings']);
    expect([...store.values()][0].headers.get('Cache-Control')).toBe('public, s-maxage=60');
  });

  it('keeps client-navigation payloads apart from full documents', async () => {
    const { backend, call } = setup((request) => page(request.headers.get('RSC') ? 'rsc' : 'html'));
    await call('/shop');
    const rsc = await call('/shop', { headers: { RSC: '1' } });
    const otherTree = await call('/shop', { headers: { RSC: '1', 'Next-Router-State-Tree': 'other' } });
    expect(await rsc.text()).toBe('rsc');
    expect(rsc.headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    expect(otherTree.headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    expect(backend).toHaveBeenCalledTimes(3);
  });

  it('collapses concurrent misses into one backend render and never caches errors', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { backend, call, store } = setup(async (request) => {
      await gate;
      return new URL(request.url).pathname === '/terms' ? page('terms') : new Response('down', { status: 503 });
    });
    const burst = Promise.all([call('/terms'), call('/terms'), call('/terms')]);
    release();
    const responses = await burst;
    expect(backend).toHaveBeenCalledTimes(1);
    expect(await Promise.all(responses.map((r) => r.text()))).toEqual(['terms', 'terms', 'terms']);
    await call('/contact');
    expect([...store.keys()].some((key) => new URL(key).pathname === '/contact')).toBe(false);
  });

  it('answers HEAD without a body and keeps preview deployments out of search engines', async () => {
    const { call } = setup(() => page('home'));
    const head = await call('/', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const robots = await pages.fetch(new Request('https://abc.orlina-store.pages.dev/robots.txt'), { ORLINA_PAGES_PREVIEW: '1' }, {});
    expect(await robots.text()).toContain('Disallow: /');
  });

  it('answers matching ETags from cache and keeps Vary on navigation responses', async () => {
    const { backend, call } = setup(() => page('home', { Vary: 'RSC, Next-Router-State-Tree' }));
    const result = await call('/');
    const tag = result.headers.get('ETag');
    expect(tag).toBeTruthy();
    const conditional = await call('/', { headers: { 'If-None-Match': tag! } });
    expect(conditional.status).toBe(304);
    expect(conditional.headers.get('Vary')).toBe('RSC, Next-Router-State-Tree');
    expect(await conditional.text()).toBe('');
    expect(backend).toHaveBeenCalledTimes(1);
  });

  it('keeps ambiguous queries and authenticated or restricted requests out of shared cache', async () => {
    const { backend, call, store } = setup(() => page());
    await call('/shop?category=a&category=b');
    await call('/shop', { headers: { Authorization: 'Bearer test' } });
    await call('/shop', { headers: { Cookie: 'orlina_access=marker' } });
    await call('/api/not-a-public-endpoint');
    expect(backend).toHaveBeenCalledTimes(4);
    expect(store.size).toBe(0);
  });

  it('rotates the edge key after a mutation even on a different Pages isolate', async () => {
    let body = 'old';
    const { backend, call, state } = setup(request => request.method === 'PUT'
      ? new Response('{}', { headers: { 'X-Orlina-Public-Invalidation': '["product:updated"]' } })
      : page(body));
    await call('/product/updated');
    await call('/product/other');
    body = 'new';
    const mutation = await call('/api/admin/products/1', { method: 'PUT' });
    state.revision = 'after-mutation';
    expect(mutation.headers.has('X-Orlina-Public-Invalidation')).toBe(false);
    expect(await (await call('/product/updated')).text()).toBe('new');
    expect(await (await call('/product/other')).text()).toBe('new');
    expect(backend).toHaveBeenCalledTimes(5);
  });

  it('does not serve or populate cached HTML when Pages and the backend switch versions', async () => {
    let body = 'new';
    const { call, state, store, backend } = setup(() => page(body));
    expect((await call('/')).headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    state.buildId = 'prior-build';
    state.renderBuild = 'prior-build';
    body = 'prior';
    expect(await (await call('/')).text()).toBe('prior');
    expect(backend).toHaveBeenCalledTimes(2);
    state.buildId = 'test-build';
    expect((await call('/shop')).headers.get('X-Orlina-Edge-Cache')).toBe('BYPASS');
    expect(store.size).toBe(1);
  });

  it('keeps personalized Vary responses and old Next router requests out of cache', async () => {
    const { call, store } = setup(() => page('personal', { Vary: 'Cookie' }));
    expect((await call('/')).headers.get('X-Orlina-Edge-Cache')).toBe('BYPASS');
    expect((await call('/', { headers: { 'x-deployment-id': 'prior-build', RSC: '1' } }))
      .headers.get('X-Orlina-Edge-Cache')).toBe(null);
    expect(store.size).toBe(0);
  });

  it('shares one copy across ad-click and junk query strings but keeps real filters apart', async () => {
    const { backend, call } = setup(() => page('shop'));
    await call('/shop?category=bags&sort=new');
    const ad = await call('/shop?sort=new&fbclid=abc123&utm_source=ig&category=bags');
    const junk = await call('/product/clara?x=random1');
    const junkAgain = await call('/product/clara?x=random2');
    const otherFilter = await call('/shop?category=wallets');
    expect(ad.headers.get('X-Orlina-Edge-Cache')).toBe('HIT');
    expect(junk.headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    expect(junkAgain.headers.get('X-Orlina-Edge-Cache')).toBe('HIT');
    expect(otherFilter.headers.get('X-Orlina-Edge-Cache')).toBe('MISS');
    expect(backend).toHaveBeenCalledTimes(3);
  });

  it('ignores a client-supplied variant marker so documents never land under a navigation key', async () => {
    const { call } = setup((request) => page(request.headers.get('RSC') ? 'rsc' : 'html'));
    await call('/terms?__orlina_variant=forged');
    const navigation = await call('/terms', { headers: { RSC: '1' } });
    expect(await navigation.text()).toBe('rsc');
  });

  it('lets waiting requests reach the backend themselves when the shared render fails', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { call } = setup(async () => {
      calls += 1;
      if (calls === 1) { await gate; throw new Error('backend reset'); }
      return page('recovered');
    });
    const leader = call('/returns');
    const follower = call('/returns');
    release();
    await expect(leader).rejects.toThrow('backend reset');
    expect(await (await follower).text()).toBe('recovered');
  });
});

describe('Runtime public data cache', () => {
  it('coalesces a cold read and cannot put an invalidated pending result back in the cache', async () => {
    const cache = createPublicCache();
    let release!: (value: string) => void;
    const pending = new Promise<string>(resolve => { release = resolve; });
    const load = vi.fn(() => pending);
    const first = cache.read('detail:a', ['product:a'], 300_000, load);
    const follower = cache.read('detail:a', ['product:a'], 300_000, load);
    await cache.read('detail:b', ['product:b'], 300_000, async () => 'other');
    cache.invalidate(['product:a']);
    expect(await cache.read('detail:a', ['product:a'], 300_000, async () => 'new')).toBe('new');
    release('old');
    expect(await Promise.all([first, follower])).toEqual(['old', 'old']);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.read('detail:a', ['product:a'], 300_000, async () => 'unexpected')).toBe('new');
    expect(await cache.read('detail:b', ['product:b'], 300_000, async () => 'unexpected')).toBe('other');
  });
});
