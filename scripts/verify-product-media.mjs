import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

try { process.loadEnvFile('.env'); } catch { /* Use existing environment if supplied. */ }
const base = process.env.VERIFY_BASE_URL || 'http://localhost:3000';
const db = new PrismaClient();
let productId;
let cookie;
const slug = `media-workflow-check-${Date.now()}`;
try {
  const login = await fetch(`${base}/api/admin/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: process.env.ADMIN_BOOTSTRAP_USERNAME || process.env.ADMIN_BOOTSTRAP_EMAIL, password: process.env.ADMIN_BOOTSTRAP_PASSWORD }) });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie')?.split(';')[0];
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' };
  const colors = [
    { id: 'client-black', colorNameEn: 'Black', colorNameAr: 'Black', colorHex: '#171717', stock: 3 },
    { id: 'client-pink', colorNameEn: 'Pink', colorNameAr: 'Pink', colorHex: '#D99AAF', stock: 4 },
  ];
  const urls = ['/brand/campaign-see-yourself.jpeg', '/brand/campaign-crafted-detail.jpeg', '/brand/rose-reverie-v2.webp'];
  const creation = await fetch(`${base}/api/admin/products`, { method: 'POST', headers, body: JSON.stringify({ nameEn: 'Media workflow test (unpublished)', nameAr: 'Media workflow test', slug, basePrice: 1000, isPublished: false, colorVariants: colors, images: [{ url: urls[0], colorVariantId: 'client-black' }, { url: urls[1], colorVariantId: 'client-pink' }] }) });
  const created = await creation.json();
  assert.equal(creation.status, 200, created.error);
  productId = created.product.id;
  const load = () => db.product.findUniqueOrThrow({ where: { id: productId }, include: { colorVariants: { orderBy: { displayOrder: 'asc' } }, images: { orderBy: { displayOrder: 'asc' } } } });
  let product = await load();
  assert.equal(product.images[0].colorVariantId, product.colorVariants[0].id);
  assert.equal(product.images[1].colorVariantId, product.colorVariants[1].id);
  console.log('PASS new product: temporary colour IDs map to the correct saved photos');
  const variants = [...product.colorVariants, { id: 'new-blue-client', colorNameEn: 'Blue', colorNameAr: 'Blue', colorHex: '#4774AB', stock: '2', priceOverride: 0 }];
  const update = await fetch(`${base}/api/admin/products/${productId}`, { method: 'PUT', headers, body: JSON.stringify({ colorVariants: variants, images: [{ url: urls[2], colorVariantId: 'new-blue-client' }, { url: urls[0], colorVariantId: product.colorVariants[0].id }, { url: urls[1], colorVariantId: product.colorVariants[1].id }] }) });
  const updated = await update.json();
  assert.equal(update.status, 200, updated.error);
  product = await load();
  const blue = product.colorVariants.find((variant) => variant.colorNameEn === 'Blue');
  assert(blue);
  assert.equal(blue.priceOverride, 0);
  assert.equal(product.images[0].colorVariantId, blue.id);
  assert.deepEqual(product.images.map((image) => image.displayOrder), [0, 1, 2]);
  assert.deepEqual(product.images.map((image) => image.isMain), [true, false, false]);
  console.log('PASS edit product: adding a new colour preserves photo links, order, and one cover');
  const invalid = await fetch(`${base}/api/admin/products/${productId}`, { method: 'PUT', headers, body: JSON.stringify({ nameEn: 'Must not be saved', images: [{ url: urls[0], colorVariantId: 'missing-colour' }] }) });
  assert.equal(invalid.status, 400);
  const rolledBack = await load();
  assert.equal(rolledBack.nameEn, product.nameEn);
  assert.deepEqual(rolledBack.images.map((image) => image.url), product.images.map((image) => image.url));
  console.log('PASS invalid photo links roll back the entire update');
  const deletion = await fetch(`${base}/api/admin/products/${productId}`, { method: 'PUT', headers, body: JSON.stringify({ images: product.images.slice(1) }) });
  assert.equal(deletion.status, 200);
  product = await load();
  assert.equal(product.images.length, 2);
  assert.equal(product.images[0].isMain, true);
  const empty = await fetch(`${base}/api/admin/products/${productId}`, { method: 'PUT', headers, body: JSON.stringify({ images: [] }) });
  assert.equal(empty.status, 200);
  assert.equal((await load()).images.length, 0);
  console.log('PASS removing a photo and removing the final photo both persist after reloading');
  const editor = await fetch(`${base}/admin/products/new`, { headers });
  assert.equal(editor.status, 200);
  const html = await editor.text();
  assert(html.includes('media-colour-card'));
  assert(html.includes('product-colour-names-en'));
  assert(!html.includes('value="New Color"'));
  assert(html.includes('value=""'));
  console.log('PASS new editor renders empty colour inputs, automatic colour suggestions, and larger photo panels');
} finally {
  if (productId) {
    const owned = await db.product.findUnique({ where: { id: productId }, select: { slug: true } });
    assert.equal(owned?.slug, slug, 'Only clean up the test draft created by this script');
    const cleanup = await fetch(`${base}/api/admin/products/${productId}`, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal(cleanup.status, 200);
    console.log('PASS unpublished verification draft removed; existing products were not modified');
  }
  await db.$disconnect();
}
