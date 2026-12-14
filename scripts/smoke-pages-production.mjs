import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const origin = 'https://orlina-store.pages.dev';
const edge = response => response.headers.get('X-Orlina-Edge-Cache');
const shared = response => ['HIT', 'MISS'].includes(edge(response));
const noStore = response => /no-store/.test(response.headers.get('Cache-Control') ?? '');

export async function smokeProduction(build) {
  const results = {};
  async function request(route, status = 200, options) {
    const url = new URL(route, origin);
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...options });
    assert.equal(response.status, status, url.pathname + ' HTTP status');
    results[url.pathname] = { status, edge: edge(response) ?? 'EXCLUDED' };
    return response;
  }

  const catalogPath = '/api/shop/products?limit=6&v=release-' + randomUUID();
  const [home, shop, checkout, catalog, settings, offers] = await Promise.all(
    ['/', '/shop', '/checkout', catalogPath, '/api/settings', '/api/offers'].map(route => request(route))
  );
  const [homeHtml, shopHtml, checkoutHtml, listing, shopSettings, shopOffers] = await Promise.all([
    home.text(), shop.text(), checkout.text(), catalog.json(), settings.json(), offers.json(),
  ]);
  assert(homeHtml.includes('facebook.com/tr?id='), 'Storefront Meta Pixel markup');
  assert(shopHtml.includes('/product/'), 'Shop HTML product links');
  assert(noStore(checkout) && !shared(checkout), 'Private checkout');
  assert(listing.products?.length > 0 && listing.total >= listing.products.length, 'Catalog product data');
  assert(shopSettings && shopOffers, 'Public settings and offers data');

  const variantProduct = listing.products.find(product =>
    product.colorVariants?.some(variant => variant.stock > 0 && variant.isAvailable));
  assert(variantProduct, 'In-stock catalog sample');
  const variant = variantProduct.colorVariants.find(color => color.stock > 0 && color.isAvailable);
  const photo = listing.products.flatMap(product => product.images).find(image =>
    image?.url && new URL(image.url, origin).hostname === 'orlina-media.orlina-luxury-store.workers.dev'
    && /\.(webp|jpe?g|png|avif)$/i.test(new URL(image.url).pathname));
  assert(photo, 'Public R2 catalog image');

  const [detail, image, quote, proof, cron, admin, hook, restriction] = await Promise.all([
    request('/product/' + encodeURIComponent(variantProduct.slug)),
    request(photo.url, 200, { method: 'HEAD' }),
    request('/api/cart/quote', 200, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ items: [{ colorVariantId: variant.id, quantity: 1 }] }),
    }),
    request('/api/proof/view/production-smoke', 401),
    request('/api/internal/whatsapp/jobs', 401),
    request(build ? '/api/admin/products/list' : '/api/admin/products', 401),
    request('/api/webhooks/whatsapp', 403),
    request('/api/access/check?next=%2Fshop', 303),
  ]);
  assert(/^image\//.test(image.headers.get('Content-Type') ?? ''), 'R2 image content type');
  assert(/immutable/.test(image.headers.get('Cache-Control') ?? ''), 'R2 image cache policy');
  assert(noStore(quote) && !shared(quote), 'Private live quote');
  const priced = await quote.json();
  assert(priced.lines?.length === 1 && priced.lines[0].id === variant.id && Number.isFinite(priced.lines[0].subtotal), 'Live quote payload');
  assert([proof, cron, admin, hook, restriction].every(response => !shared(response)), 'Private access controls');
  assert(noStore(restriction) && new URL(restriction.headers.get('Location'), origin).pathname === '/shop', 'Restriction access check');
  const documents = [homeHtml, shopHtml, checkoutHtml, await detail.text()];
  const staticAssets = [...new Set(documents.flatMap(document =>
    [...document.matchAll(/\/_next\/static\/[\w.@/+-]+\.(?:js|css)(?:\?dpl=[\w-]+)?/g)].map(match => match[0])))];
  assert(staticAssets.length > 0, 'JavaScript and CSS links rendered in storefront');
  if (build) {
    for (const document of documents) assert(document.includes('data-dpl-id="' + build.buildId + '"'), 'Expected Next deployment identity');
    for (const asset of staticAssets) assert(build.files[asset.split('?')[0]], 'Live HTML references an unexpected asset: ' + asset);
  }
  for (let offset = 0; offset < staticAssets.length; offset += 8) {
    await Promise.all(staticAssets.slice(offset, offset + 8).map(asset => request(asset, 200, { method: 'HEAD' })));
  }

  if (build) {
    assert.equal(edge(catalog), 'MISS', 'Fresh catalog projection');
    assert.equal(edge(await request(catalogPath)), 'HIT', 'Warm catalog projection');
    const cachedSettings = await request('/api/settings');
    assert.equal(edge(cachedSettings), 'HIT', 'Warm settings projection');
    const validator = cachedSettings.headers.get('ETag');
    assert(validator, 'Settings ETag');
    const conditional = await request('/api/settings', 304, { headers: { 'If-None-Match': validator } });
    assert.equal(edge(conditional), 'HIT', 'Conditional settings cache');
    for (const headers of [{ Cookie: 'orlina_access=invalid-release-marker' }, { Authorization: 'Bearer invalid-release-session' }]) {
      const bypass = await request('/shop', 200, { headers });
      assert(!shared(bypass), 'Authenticated or restricted visitor must bypass the edge cache');
      if (headers.Cookie) assert(bypass.headers.get('Set-Cookie')?.includes('orlina_access='), 'Invalid access marker is cleared');
      await bypass.body?.cancel();
    }
    results.cache = { catalog: ['MISS', 'HIT'], settings: ['HIT', '304 HIT'], private: 'bypassed' };
  }
  for (const response of [proof, cron, admin, hook, restriction]) await response.body?.cancel();
  return { staticAssets: staticAssets.length, homeDecodedBytes: Buffer.byteLength(homeHtml), shopDecodedBytes: Buffer.byteLength(shopHtml), results };
}
