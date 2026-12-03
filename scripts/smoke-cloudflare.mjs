import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
const session = async (path, expected = 200, init = {}) => {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15000), ...init });
  assert.equal(response.status, expected, path);
  if (response.headers.has('set-cookie')) assert.match(response.headers.get('cache-control') ?? '', /private|no-store/i);
  console.log(`${response.status} ${path}`);
  return response;
};

const home = await session('/');
assert.equal(home.headers.get('x-robots-tag'), 'noindex');
const html = await home.text();
assert.match(html, /ORLINA/i);
const asset = html.match(/(?:href|src)="(\/_next\/static\/[^"?]+\.(?:css|js))/)?.[1];
assert.ok(asset, 'Homepage includes a versioned CSS or JavaScript asset');
const staticResponse = await session(asset);
assert.match(staticResponse.headers.get('cache-control') ?? '', /immutable/);
await staticResponse.body.cancel();

for (const path of ['/shop', '/track', '/checkout', '/api/offers', '/api/settings']) {
  const response = await session(path);
  await response.body.cancel();
}
await (await session('/api/admin/auth/login', 403, { method: 'POST' })).body.cancel();
await (await session('/api/orders/create', 403, { method: 'POST' })).body.cancel();
