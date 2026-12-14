function routeFamily(pathname) {
  if (/^\/product\//.test(pathname)) return '/product/:slug';
  if (/^\/api\/products\//.test(pathname)) return '/api/products/:slug/reviews';
  if (['/api/orders/create', '/api/cart/quote', '/api/internal/whatsapp/jobs',
    '/api/admin/products/list', '/api/admin/offers/products', '/admin/orders',
    '/admin/products', '/admin/offers'].includes(pathname)) return pathname;
  if (/^\/api\/admin\//.test(pathname)) return '/api/admin/*';
  if (/^\/admin\//.test(pathname)) return '/admin/*';
  if (/^\/api\/(?:cart|orders|proof|search|settings|shop|offers|wishlist|internal|webhooks|access)(?:\/|$)/.test(pathname)) {
    return pathname.split('/').slice(0, 3).join('/');
  }
  return ['/', '/shop', '/wishlist', '/checkout', '/track', '/receipt', '/order-confirmation', '/admin', '/sitemap.xml'].includes(pathname)
    ? pathname : 'other';
}

export function sampleRequest(request, env) {
  const rate = Number(env.ORLINA_PERF_SAMPLE_RATE ?? 0.01);
  if (!(rate > 0) || Math.random() >= rate) return undefined;
  return {
    requestId: crypto.randomUUID(), route: routeFamily(new URL(request.url).pathname), method: request.method, rate, started: performance.now(),
    queries: 0, errors: 0, slow: 0, repeatedShapes: 0, resultRows: 0, estimatedDatabaseValueBytes: 0,
    shapes: new Set(), cache: {},
  };
}

export function measureResponse(response, metrics) {
  if (!metrics) return response;
  const { route, method, rate, started, status } = { ...metrics, status: response.status };
  let bytes = 0;
  const finish = () => {
    const { queries, errors, slow, repeatedShapes, resultRows, estimatedDatabaseValueBytes, cache } = metrics;
    console.info(JSON.stringify({ event: 'orlina_request_performance', requestId: metrics.requestId, route, method, rate, status,
      durationMs: Math.round(performance.now() - started), queries, errors, slow, repeatedShapes,
      resultRows, estimatedDatabaseValueBytes, responseBodyBytes: bytes, cache, pool: metrics.pool }));
  };
  if (!response.body) { finish(); return response; }
  const measured = new TransformStream({
    transform(chunk, controller) { bytes += chunk.byteLength; controller.enqueue(chunk); },
    flush: finish,
  });
  return new Response(response.body.pipeThrough(measured), response);
}
