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
  const category = await db.category.create({ data: { slug: `staging-${runId}`, nameEn: `Test Category ${runId}`, nameAr: `Test Category ${runId}` } });
  const product = await db.product.create({
    data: {
      slug: `staging-${runId}`, nameEn: 'Synthetic Bag', nameAr: 'Synthetic Bag',
      descriptionEn: '', descriptionAr: '', basePrice: 350, categoryId: category.id,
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
  assert.equal(fixturePage.headers.getSetCookie().some(value => value.startsWith('orlina_access=')), false);

  const locked = await request('/admin', 307);
  assert.match(locked.headers.get('location') ?? '', /\/admin\/login$/);
  await request('/api/admin/auth/login', 401, json({ username: email, password: `${password}wrong` }));
  const loggedIn = await request('/api/admin/auth/login', 200, json({ username: email, password }));
  const cookie = loggedIn.headers.getSetCookie().find((value) => value.startsWith('orlina_admin_session='));
  assert.match(cookie ?? '', /HttpOnly/i);
  assert.match(cookie ?? '', /Secure/i);
  const dashboard = await request('/admin', 200, { headers: { Cookie: cookie.split(';')[0] } });
  assert.match(dashboard.headers.get('cache-control') ?? '', /private.*no-store/i);
  assert.doesNotMatch(await dashboard.text(), /Payment proofs to review|Average delivered order value/);
  console.log('Admin authentication, browser cookie, and private dashboard passed.');
  const adminHeaders = { Cookie: cookie.split(';')[0] };

  // January 15 in Cairo starts at 22:00 UTC on January 14.
  const firstReportInstant = new Date('2099-01-14T22:00:00.000Z');
  const reportOrders = [
    { orderStatus: 'DELIVERED', subtotal: 150, discountTotal: 49.75, shippingFee: 35 },
    { orderStatus: 'DELIVERED', subtotal: 100, discountTotal: 14.75, shippingFee: 60 },
    { orderStatus: 'CANCELLED', subtotal: 100, discountTotal: 29.55, shippingFee: 50 },
    { orderStatus: 'RETURNED', subtotal: 42.55, discountTotal: 0, shippingFee: 80 },
    { orderStatus: 'PENDING', subtotal: 200, discountTotal: 20, shippingFee: 75 },
    { orderStatus: 'SHIPPED', subtotal: 240, discountTotal: 25, shippingFee: 45 },
    { orderStatus: 'CONFIRMED', subtotal: 900, discountTotal: 0, shippingFee: 50 },
    { orderStatus: 'REFUNDED', subtotal: 800, discountTotal: 0, shippingFee: 50 },
    { orderStatus: 'DELIVERED', subtotal: 700, discountTotal: 0, shippingFee: 50, createdAt: new Date(firstReportInstant.getTime() - 1) },
    { orderStatus: 'RETURNED', subtotal: 600, discountTotal: 0, shippingFee: 50, createdAt: new Date('2099-01-15T22:00:00.000Z') },
  ];
  await db.order.createMany({ data: reportOrders.map(({ createdAt = firstReportInstant, ...order }, index) => {
    const finalTotal = order.subtotal - order.discountTotal + order.shippingFee;
    return {
      ...order, createdAt, finalTotal, remainingDue: finalTotal, customerName: name,
      orderNumber: `report-${runId}-${index}`, trackingToken: randomUUID(), paymentMethod: 'COD',
      primaryPhone: '01000000000', email: 'reports@example.test', governorateCode: area.code,
      governorateNameEn: area.nameEn, governorateNameAr: area.nameAr, city: 'Test City', streetAddress: 'Example test address',
    };
  }) });
  const reportUrl = '/admin?from=2099-01-15&to=2099-01-15';
  async function checkStatusTotals(url, expectedRows) {
    const response = await request(url, 200, { headers: adminHeaders });
    const html = await response.text();
    for (const [status, count, total] of expectedRows) {
      assert.ok(html.includes(`<th scope="row">${status}</th><td>${count}</td><td>${total} EGP</td>`), `${status}: expected ${count} orders and ${total} EGP`);
    }
  }
  const expectedRows = [['Pending', 1, '180'], ['Shipped', 1, '215'], ['Delivered', 2, '185.5'], ['Cancelled', 1, '70.45'], ['Returned', 1, '42.55']];
  await checkStatusTotals(reportUrl, expectedRows);
  await db.order.update({ where: { orderNumber: `report-${runId}-0` }, data: { orderStatus: 'RETURNED' } });
  await checkStatusTotals(reportUrl, [['Delivered', 1, '85.25'], ['Returned', 2, '142.8']]);
  await checkStatusTotals('/admin?from=2099-01-17&to=2099-01-17', expectedRows.map(([status]) => [status, 0, '0']));
  console.log('Dashboard status totals excluded shipping and respected the Cairo reporting period.');

  await request('/api/admin/products/list', 401);
  const listing = await (await request(`/api/admin/products/list?q=${product.slug}`, 200, { headers: adminHeaders })).json();
  assert.equal(listing.products[0]?.id, product.id);
  const picker = await (await request(`/api/admin/orders/catalog?q=${variant.sku}`, 200, { headers: adminHeaders })).json();
  assert.equal(picker.products[0]?.id, product.id);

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
  const wrongTracking = await (await request(`/track?order=${ordered.orderNumber}&token=invalid`, 200)).text();
  assert.equal(wrongTracking.includes(name), false);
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
  const proof = await db.paymentProof.findUniqueOrThrow({ where: { uploadToken }, select: { id: true, filePath: true, fileData: true } });
  assert.match(proof.filePath, /^proofs\//);
  assert.equal(proof.fileData, null);
  await request(`/api/proof/view/${proof.id}`, 401);
  const proofView = await request(`/api/proof/view/${proof.id}`, 200, { headers: adminHeaders });
  assert.match(proofView.headers.get('Cache-Control') ?? '', /private.*no-store/);
  assert.deepEqual(Buffer.from(await proofView.arrayBuffer()), image);
  console.log('Synthetic prepaid order and single-use payment proof passed.');

  const shopSlice = `/api/shop/products?category=${category.slug}`;
  const beforeRace = await (await request(shopSlice, 200)).json();
  assert.equal(beforeRace.products[0]?.colorVariants.find(item => item.id === scarce.id)?.stock, 1);
  const races = await Promise.all(['a', 'b'].map((key) => request('/api/orders/create', undefined, json({
    ...orderInput, items: [{ colorVariantId: scarce.id, quantity: 1 }], idempotencyKey: `stock-${runId}-${key}`,
  }))));
  assert.deepEqual(races.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await db.productColorVariant.findUniqueOrThrow({ where: { id: scarce.id } })).stock, 0);
  const afterRace = await (await request(shopSlice, 200)).json();
  assert.equal(afterRace.products[0]?.colorVariants.find(item => item.id === scarce.id)?.stock, 0);
  console.log('Concurrent checkout reserved the final unit once.');

  await request('/api/admin/products/bulk', 200, json({ ids: [product.id], action: 'apply-offer', percentage: 10 }, adminHeaders));
  const discounted = await (await request(`/product/${product.slug}`, 200)).text();
  assert.match(discounted, /"price":315/);
  await request(`/api/admin/categories/${category.id}`, 200, {
    ...json({ nameEn: `Updated Category ${runId}`, nameAr: `Updated Category ${runId}` }, adminHeaders), method: 'PATCH',
  });
  assert.match(await (await request(`/product/${product.slug}`, 200)).text(), new RegExp(`Updated Category ${runId}`));
  console.log('Product price and category mutations invalidated cached product data.');
} finally {
  await db.$disconnect();
}
