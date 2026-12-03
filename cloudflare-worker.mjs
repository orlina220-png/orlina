import next from './.open-next/worker.js';

const publicPost = '/api/cart/quote';
const guardedWrites = new Set(['/api/orders/create', '/api/proof/upload']);
const previewPages = new Set(['/', '/shop', '/wishlist', '/track', '/checkout', '/contact', '/privacy-policy', '/returns', '/shipping-policy', '/terms', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest']);
const previewApi = new Set(['/api/offers', '/api/search', '/api/settings', '/api/shop/products']);

const worker = {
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
    const limiter = pathname === '/api/admin/auth/login' || pathname === '/api/admin/auth/credentials'
      ? env.AUTH_LIMIT
      : guardedWrites.has(pathname) ? env.WRITE_LIMIT : null;
    if (!read && limiter && !(await limiter.limit({ key: address })).success) {
      return Response.json({ error: 'Too many requests. Try again in a minute.' }, {
        status: 429,
        headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '60' },
      });
    }

    const response = await next.fetch(request, env, context);
    if (env.ORLINA_READ_ONLY !== '1') return response;

    const previewResponse = new Response(response.body, response);
    previewResponse.headers.set('X-Robots-Tag', 'noindex');
    return previewResponse;
  },
};

export default worker;
