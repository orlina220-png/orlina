import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8788');
const database = new URL(process.env.TEST_DATABASE_URL ?? '');
assert.equal(base.hostname, '127.0.0.1', 'Commerce smoke tests require a loopback Worker');
assert.equal(database.hostname, '127.0.0.1', 'Commerce smoke tests require a loopback database');
assert.equal(database.pathname, '/orlina_test', 'Commerce smoke tests require the disposable orlina_test database');

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.toString() }) });
const runId = randomUUID().slice(0, 8);
const email = `admin-${runId}@example.test`;
const password = `ORLINA-${randomUUID()}`;
const name = `Synthetic Buyer ${runId}`;

async function request(route, status, options = {}) {
  const headers = new Headers(options.headers);
  if (options.method && options.method !== 'GET') headers.set('Origin', base.origin);
  const response = await fetch(new URL(route, base), { redirect: 'manual', signal: AbortSignal.timeout(20000), ...options, headers });
  if (status !== undefined) assert.equal(response.status, status, route.split('?')[0]);
  return response;
}

function json(body, headers = {}) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) };
}

try {
  await db.adminUser.create({ data: { email, name: 'Synthetic admin', passwordHash: await bcrypt.hash(password, 12) } });
  const area = await db.shippingGovernorate.create({ data: { code: `test-${runId}`, nameEn: 'Test Area', nameAr: 'Test Area', shippingFee: 50 } });
  const product = await db.product.create({
    data: {
      slug: `staging-${runId}`, nameEn: 'Synthetic Bag', nameAr: 'Synthetic Bag',
      descriptionEn: '', descriptionAr: '', basePrice: 350,
      colorVariants: {
        create: [
          { colorNameEn: 'Rose', colorNameAr: 'Rose', colorHex: '#AA8888', sku: `A-${runId}`, stock: 5 },
          { colorNameEn: 'Black', colorNameAr: 'Black', colorHex: '#000000', sku: `B-${runId}`, stock: 1 },
        ],
      },
    },
    include: { colorVariants: { orderBy: { sku: 'asc' } } },
  });
  const [variant, scarce] = product.colorVariants;
  const fixturePage = await request(`/product/${product.slug}`, 200);
  assert.match(await fixturePage.text(), /Synthetic Bag/);

  const locked = await request('/admin', 307);
  assert.match(locked.headers.get('location') ?? '', /\/admin\/login$/);
  await request('/api/admin/auth/login', 401, json({ username: email, password: `${password}wrong` }));
  const loggedIn = await request('/api/admin/auth/login', 200, json({ username: email, password }));
  const cookie = loggedIn.headers.getSetCookie().find((value) => value.startsWith('orlina_admin_session='));
  assert.match(cookie ?? '', /HttpOnly/i);
  assert.match(cookie ?? '', /Secure/i);
  const dashboard = await request('/admin', 200, { headers: { Cookie: cookie.split(';')[0] } });
  assert.match(dashboard.headers.get('cache-control') ?? '', /private.*no-store/i);
  await dashboard.body.cancel();
  console.log('Admin authentication, browser cookie, and private dashboard passed.');

  const orderInput = {
    fullName: name,
    primaryPhone: '01012345678',
    governorateCode: area.code,
    city: 'Test City',
    streetAddress: 'Example test address',
    buildingDetails: 'Unit 2',
    items: [{ colorVariantId: variant.id, quantity: 1 }],
    expectedSubtotal: 350,
    paymentMethod: 'COD',
    idempotencyKey: `cod-${runId}`,
  };
  const quote = await request('/api/cart/quote', 200, json({ items: orderInput.items }));
  assert.equal((await quote.json()).lines.length, 1);

  const ordered = await (await request('/api/orders/create', 200, json(orderInput))).json();
  assert.equal(ordered.finalTotal, 400);
  const retry = await (await request('/api/orders/create', 200, json(orderInput))).json();
  assert.equal(retry.orderNumber, ordered.orderNumber);
  const tracking = await (await request(`/track?order=${ordered.orderNumber}&token=${ordered.trackingToken}`, 200)).text();
  assert.ok(tracking.includes(name));
  assert.equal((await db.productColorVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock, 4);
  console.log('Quote, cash order, replay, inventory, and tracking passed.');

  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9F0AAAAASUVORK5CYII=', 'base64');
  const form = new FormData();
  form.set('file', new Blob([image], { type: 'image/png' }), 'synthetic-proof.png');
  const { uploadToken } = await (await request('/api/proof/upload', 200, { method: 'POST', body: form })).json();
  const prepaid = {
    ...orderInput, paymentMethod: 'INSTAPAY', proofUploadToken: uploadToken,
    transferFromName: 'Synthetic Sender', transferFromAccount: 'sender@example.test', idempotencyKey: `prepaid-${runId}`,
  };
  await request('/api/orders/create', 200, json(prepaid));
  await request('/api/orders/create', 409, json({ ...prepaid, idempotencyKey: `reuse-${runId}` }));
  console.log('Synthetic prepaid order and single-use payment proof passed.');

  const races = await Promise.all(['a', 'b'].map((key) => request('/api/orders/create', undefined, json({
    ...orderInput, items: [{ colorVariantId: scarce.id, quantity: 1 }], idempotencyKey: `stock-${runId}-${key}`,
  }))));
  assert.deepEqual(races.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await db.productColorVariant.findUniqueOrThrow({ where: { id: scarce.id } })).stock, 0);
  console.log('Concurrent checkout reserved the final unit once.');
} finally {
  await db.$disconnect();
}
