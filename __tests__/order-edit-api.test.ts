import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { POST as bulkStatusPost } from '../app/api/admin/orders/bulk-status/route';
import { POST as restockProductPost } from '../app/api/admin/products/[id]/restock/route';

// CRITICAL PRODUCTION SAFETY RULE:
// This integration test suite executes destructive data operations (deleteMany).
// It MUST NEVER run against the live store database (DATABASE_URL).
// It requires an isolated PostgreSQL test database configured via TEST_DATABASE_URL.
const testDbUrl = process.env.TEST_DATABASE_URL;

function databaseTarget(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) return null;
    const project = url.hostname.match(/^db\.([a-z\d]+)\.supabase\.co$/i)?.[1]
      ?? (url.hostname.endsWith('.pooler.supabase.com') ? url.username.split('.').at(1) : undefined);
    return project ? `supabase:${project}` : `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return null;
  }
}

function canRunDatabaseTests(testUrl: string | undefined, ...liveUrls: Array<string | undefined>): boolean {
  const target = databaseTarget(testUrl);
  const live = liveUrls.map(databaseTarget);
  return Boolean(target && live.some(Boolean) && !live.includes(target));
}

const isConfiguredIsolatedPostgres = canRunDatabaseTests(testDbUrl, process.env.DATABASE_URL, process.env.DIRECT_URL);

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, authorized: true }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return state.db!; } }));
vi.mock('@/lib/auth', () => ({
  requireAdminSession: async () => {
    if (!state.authorized) throw new Error('UNAUTHORIZED: Admin session required');
    return { email: 'order-editor-test@example.test', name: 'Test admin' };
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { POST } from '../app/api/admin/orders/[id]/edit/route';

let orderId: string;
let productId: string;
let roseId: string;
let blueId: string;
let otherProductId: string;

const load = () => state.db!.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, payment: true } });

async function edit(body: unknown, id = orderId) {
  const response = await POST(
    new NextRequest(`http://localhost/api/admin/orders/${id}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
  return { status: response.status, data: await response.json() };
}

async function bulkStatus(body: unknown) {
  const response = await bulkStatusPost(
    new NextRequest('http://localhost/api/admin/orders/bulk-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
  return { status: response.status, data: await response.json() };
}

async function restockProduct(id: string) {
  const response = await restockProductPost(
    new NextRequest(`http://localhost/api/admin/products/${id}/restock`, { method: 'POST' }),
    { params: Promise.resolve({ id }) }
  );
  return { status: response.status, data: await response.json() };
}

const stock = async (id: string) => (await state.db!.productColorVariant.findUniqueOrThrow({ where: { id } })).stock;

describe('Order Edit API — Database Safety Guard', () => {
  it('blocks destructive tests for missing credentials and different connections to the same project', () => {
    const live = 'postgresql://postgres.synthetic@region.pooler.supabase.com:6543/postgres';
    const direct = 'postgresql://postgres@db.synthetic.supabase.co/postgres';
    const isolated = 'postgresql://postgres@localhost:5432/test';
    expect(canRunDatabaseTests(undefined, live)).toBe(false);
    expect(canRunDatabaseTests(isolated, undefined)).toBe(false);
    expect(canRunDatabaseTests(live, live)).toBe(false);
    expect(canRunDatabaseTests(direct, live)).toBe(false);
    expect(canRunDatabaseTests(isolated, live, direct)).toBe(true);
  });
});

// Runs only when an isolated PostgreSQL test database is explicitly provided
describe.runIf(isConfiguredIsolatedPostgres)('Order Edit API with isolated PostgreSQL database', () => {
  beforeAll(async () => {
    if (!testDbUrl || !isConfiguredIsolatedPostgres) throw new Error('Refusing to run destructive tests without a verified isolated database');
    execFileSync(
      process.execPath,
      [path.resolve('node_modules/prisma/build/index.js'), 'db', 'push', '--schema', path.resolve('prisma/schema.prisma'), '--skip-generate'],
      { env: { ...process.env, DATABASE_URL: testDbUrl, DIRECT_URL: testDbUrl }, stdio: 'pipe' }
    );
    state.db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDbUrl }) });
  }, 30000);

  afterAll(async () => {
    await state.db?.$disconnect();
  });

  beforeEach(async () => {
    state.authorized = true;
    const db = state.db!;
    await db.order.deleteMany();
    await db.product.deleteMany();
    await db.shippingGovernorate.deleteMany();
    await db.adminAuditLog.deleteMany();

    const product = await db.product.create({
      data: {
        slug: 'order-test',
        nameEn: 'Test dress',
        nameAr: 'Test dress',
        descriptionEn: '',
        descriptionAr: '',
        basePrice: 200,
        colorVariants: {
          create: [
            { colorNameEn: 'Rose', colorNameAr: 'Rose', colorHex: '#cc8899', sku: 'EDIT-ROSE', stock: 8 },
            { colorNameEn: 'Blue', colorNameAr: 'Blue', colorHex: '#5588aa', sku: 'EDIT-BLUE', stock: 5, priceOverride: 250 },
          ],
        },
      },
      include: { colorVariants: true },
    });
    productId = product.id;
    roseId = product.colorVariants.find((v) => v.sku === 'EDIT-ROSE')!.id;
    blueId = product.colorVariants.find((v) => v.sku === 'EDIT-BLUE')!.id;
    otherProductId = (
      await db.product.create({
        data: { slug: 'another-test', nameEn: 'Other', nameAr: 'Other', descriptionEn: '', descriptionAr: '', basePrice: 300 },
      })
    ).id;

    await db.shippingGovernorate.create({
      data: { code: 'TEST', nameEn: 'Test area', nameAr: 'Test area', shippingFee: 90, estimatedDaysEn: '3–5 days' },
    });

    const order = await db.order.create({
      data: {
        orderNumber: 'TEST-ORDER',
        customerName: 'Test customer',
        primaryPhone: '01012345678',
        secondaryPhone: '01112345678',
        email: 'test@example.test',
        governorateCode: 'OLD',
        governorateNameEn: 'Old area',
        governorateNameAr: 'Old area',
        city: 'City',
        streetAddress: 'Street',
        buildingDetails: 'Floor 1',
        paymentMethod: 'INSTAPAY',
        subtotal: 400,
        shippingFee: 80,
        finalTotal: 480,
        requiredDeposit: 80,
        verifiedDeposit: 80,
        remainingDue: 400,
        trackingToken: 'test-tracking',
        payment: { create: { method: 'INSTAPAY', amountClaimed: 80, amountVerified: 80 } },
        items: {
          create: {
            productId,
            colorVariantId: roseId,
            productNameEn: 'Original dress name',
            productNameAr: 'Original',
            colorNameEn: 'Rose',
            colorNameAr: 'Rose',
            colorHex: '#cc8899',
            sku: 'EDIT-ROSE',
            unitPrice: 200,
            quantity: 2,
            subtotal: 400,
          },
        },
      },
    });
    orderId = order.id;
  });

  it('requires an admin session and validates financial input', async () => {
    state.authorized = false;
    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(401);
    state.authorized = true;
    expect((await edit({ shippingFee: -10 })).status).toBe(400);
    expect((await edit({ items: [] })).status).toBe(400);
    expect((await load()).finalTotal).toBe(480);
  });

  it('updates multiple selected orders together and maintains cancelled-order stock', async () => {
    const anotherOrder = await state.db!.order.create({
      data: {
        orderNumber: 'TEST-ORDER-2',
        customerName: 'Second customer',
        primaryPhone: '01098765432',
        email: 'second@example.test',
        governorateCode: 'OLD',
        governorateNameEn: 'Old area',
        governorateNameAr: 'Old area',
        city: 'City',
        streetAddress: 'Street',
        paymentMethod: 'COD',
        subtotal: 50,
        shippingFee: 80,
        finalTotal: 130,
        requiredDeposit: 0,
        remainingDue: 130,
        trackingToken: 'second-tracking',
      },
    });

    const result = await bulkStatus({ orderIds: [orderId, anotherOrder.id], orderStatus: 'CANCELLED' });
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({ updatedCount: 2, orderStatus: 'CANCELLED' });
    expect((await load()).orderStatus).toBe('CANCELLED');
    expect((await state.db!.order.findUniqueOrThrow({ where: { id: anotherOrder.id } })).orderStatus).toBe('CANCELLED');
    expect(await stock(roseId)).toBe(10);
    expect(await state.db!.adminAuditLog.count({ where: { action: 'ORDER_STATUS_BULK_UPDATED' } })).toBe(2);

    expect((await bulkStatus({ orderIds: [orderId], orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect((await load()).orderStatus).toBe('CONFIRMED');
    expect(await stock(roseId)).toBe(8);
  });

  it('confirms the claimed deposit when a pending order is bulk-confirmed', async () => {
    await state.db!.order.update({
      where: { id: orderId },
      data: { paymentStatus: 'PENDING', requiredDeposit: 80, verifiedDeposit: 0, remainingDue: 480 },
    });
    await state.db!.payment.update({
      where: { orderId },
      data: { status: 'PENDING', amountClaimed: 80, amountVerified: 0 },
    });

    const result = await bulkStatus({ orderIds: [orderId], orderStatus: 'CONFIRMED' });
    expect(result.status).toBe(200);
    expect(await load()).toMatchObject({
      orderStatus: 'CONFIRMED',
      paymentStatus: 'VERIFIED',
      verifiedDeposit: 80,
      remainingDue: 400,
    });
    expect(await state.db!.payment.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      status: 'VERIFIED',
      amountVerified: 80,
    });
    expect(await state.db!.paymentVerificationEvent.count({ where: { paymentId: (await load()).payment!.id } })).toBe(1);
  });

  it('requires admin access and rolls back a bulk update if any selected order is invalid', async () => {
    state.authorized = false;
    expect((await bulkStatus({ orderIds: [orderId], orderStatus: 'CONFIRMED' })).status).toBe(401);
    state.authorized = true;

    const result = await bulkStatus({ orderIds: [orderId, 'missing-order'], orderStatus: 'CANCELLED' });
    expect(result.status).toBe(404);
    expect((await load()).orderStatus).toBe('PENDING');
    expect(await stock(roseId)).toBe(8);
    expect(await state.db!.adminAuditLog.count({ where: { action: 'ORDER_STATUS_BULK_UPDATED' } })).toBe(0);
  });

  it('supports bulk cancellation without returning reserved items to stock', async () => {
    const result = await bulkStatus({ orderIds: [orderId], orderStatus: 'CANCELLED', restockCancelledItems: false });
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({ orderStatus: 'CANCELLED', restockCancelledItems: false });
    expect(await stock(roseId)).toBe(8);
    expect((await load()).items[0]).toMatchObject({ stockRestocked: false, stockReserved: true });

    expect((await bulkStatus({ orderIds: [orderId], orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(8);
  });

  it('saves added products, line prices, customer, area and payment balances together', async () => {
    const original = await load();
    const result = await edit({
      expectedUpdatedAt: original.updatedAt.toISOString(),
      customerName: 'Updated customer',
      secondaryPhone: '',
      email: '',
      governorateCode: 'TEST',
      city: 'New city',
      streetAddress: 'New street',
      buildingDetails: '',
      deliveryNotes: 'Call first',
      internalNotes: 'Packed',
      shippingFee: 90,
      discountTotal: 50,
      verifiedDeposit: 200,
      items: [
        { id: original.items[0].id, productId, colorVariantId: roseId, quantity: 3, unitPrice: 180 },
        { productId, colorVariantId: blueId, quantity: 2, unitPrice: 250 },
      ],
    });
    expect(result.status).toBe(200);
    const saved = await load();
    expect(saved).toMatchObject({
      customerName: 'Updated customer',
      governorateCode: 'TEST',
      governorateNameEn: 'Test area',
      city: 'New city',
      email: '',
      secondaryPhone: '',
      subtotal: 1040,
      discountTotal: 50,
      shippingFee: 90,
      finalTotal: 1080,
      verifiedDeposit: 200,
      paymentStatus: 'VERIFIED',
      remainingDue: 880,
      requiredDeposit: 90,
    });
    expect(saved.payment?.amountVerified).toBe(200);
    expect(saved.payment?.status).toBe('VERIFIED');
    expect(saved.items.find((item) => item.colorVariantId === roseId)?.productNameEn).toBe('Original dress name');
    expect(saved.items.find((item) => item.colorVariantId === blueId)?.productNameEn).toBe('Test dress');
    expect(await stock(roseId)).toBe(7);
    expect(await stock(blueId)).toBe(3);
    expect(await state.db!.adminAuditLog.count({ where: { entityId: orderId, action: 'ORDER_EDITED' } })).toBe(1);
  });

  it('replaces a line and returns the original colour to inventory', async () => {
    const original = await load();
    expect((await edit({ items: [{ id: original.items[0].id, productId, colorVariantId: blueId, quantity: 1, unitPrice: 250 }] })).status).toBe(200);
    const saved = await load();
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0].colorNameEn).toBe('Blue');
    expect(saved.subtotal).toBe(250);
    expect(await stock(roseId)).toBe(10);
    expect(await stock(blueId)).toBe(4);
  });

  it('deletes removed lines and releases only their reserved quantities', async () => {
    const original = await load();
    expect(
      (await edit({
        items: [
          { id: original.items[0].id, productId, colorVariantId: roseId, quantity: 2, unitPrice: 200 },
          { productId, colorVariantId: blueId, quantity: 2, unitPrice: 250 },
        ],
      })).status
    ).toBe(200);
    const saved = await load();
    expect(
      (await edit({
        items: [{ id: saved.items.find((item) => item.colorVariantId === blueId)!.id, productId, colorVariantId: blueId, quantity: 1, unitPrice: 250 }],
      })).status
    ).toBe(200);
    expect((await load()).items).toHaveLength(1);
    expect(await stock(roseId)).toBe(10);
    expect(await stock(blueId)).toBe(4);
  });

  it('rolls back all changes when repeated rows together exceed stock', async () => {
    const original = await load();
    const result = await edit({
      customerName: 'Must not save',
      items: [
        { id: original.items[0].id, productId, colorVariantId: roseId, quantity: 3, unitPrice: 200 },
        { productId, colorVariantId: blueId, quantity: 3, unitPrice: 250 },
        { productId, colorVariantId: blueId, quantity: 3, unitPrice: 250 },
      ],
    });
    expect(result.status).toBe(409);
    expect(await stock(roseId)).toBe(8);
    expect(await stock(blueId)).toBe(5);
    expect(await load()).toEqual(original);
    expect(await state.db!.adminAuditLog.count()).toBe(0);
  });

  it('rejects stale updates, foreign item IDs, and mismatched product colours', async () => {
    const original = await load();
    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect((await edit({ customerName: 'Stale', expectedUpdatedAt: original.updatedAt.toISOString() })).status).toBe(409);
    expect((await edit({ items: [{ id: 'foreign-item', productId, colorVariantId: roseId, quantity: 1, unitPrice: 200 }] })).status).toBe(400);
    expect((await edit({ items: [{ id: original.items[0].id, productId: otherProductId, colorVariantId: roseId, quantity: 1, unitPrice: 200 }] })).status).toBe(400);
    expect((await load()).customerName).toBe('Test customer');
    expect(await stock(roseId)).toBe(8);
  });

  it('cancels once, permits editing cancelled items and reserves them again on reactivation', async () => {
    expect((await edit({ orderStatus: 'CANCELLED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(10);
    expect((await edit({ orderStatus: 'CANCELLED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(10);
    const original = await load();
    expect((await edit({ items: [{ id: original.items[0].id, productId, colorVariantId: blueId, quantity: 3, unitPrice: 250 }] })).status).toBe(200);
    expect(await stock(blueId)).toBe(5);
    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect(await stock(blueId)).toBe(2);
    expect((await load()).cancelledAt).toBeNull();
  });

  it('allows cancellation without restocking and offers a one-time product restock action', async () => {
    expect((await edit({ orderStatus: 'CANCELLED', restockCancelledItems: false })).status).toBe(200);
    expect(await stock(roseId)).toBe(8);
    expect((await load()).items[0]).toMatchObject({ stockRestocked: false, stockReserved: true });

    const restored = await restockProduct(productId);
    expect(restored).toMatchObject({ status: 200, data: { success: true, unitCount: 2 } });
    expect(await stock(roseId)).toBe(10);
    expect((await load()).items[0]).toMatchObject({ stockRestocked: true, stockReserved: false });
    expect((await restockProduct(productId)).status).toBe(409);
    expect(await stock(roseId)).toBe(10);
    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(8);
  });

  it('keeps already-reserved stock out of the available count when a cancelled order is reactivated', async () => {
    expect((await edit({ orderStatus: 'CANCELLED', restockCancelledItems: false })).status).toBe(200);
    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(8);
    expect((await load()).items[0]).toMatchObject({ stockRestocked: false, stockReserved: true });
  });

  it('restores the original reservation when cancelling edited order lines, then reserves the replacement on reactivation', async () => {
    const original = await load();
    const cancelled = await edit({
      orderStatus: 'CANCELLED',
      restockCancelledItems: true,
      items: [{ productId, colorVariantId: blueId, quantity: 3, unitPrice: 250 }],
    });
    expect(cancelled.status).toBe(200);
    expect(await stock(roseId)).toBe(10);
    expect(await stock(blueId)).toBe(5);
    expect((await load()).items[0]).toMatchObject({ stockRestocked: true, stockReserved: false });

    expect((await edit({ orderStatus: 'CONFIRMED' })).status).toBe(200);
    expect(await stock(roseId)).toBe(10);
    expect(await stock(blueId)).toBe(2);
    expect(original.items[0].quantity).toBe(2);
  });

  it('allows unchanged historical unavailable items, but blocks increasing or adding them', async () => {
    await state.db!.product.update({ where: { id: productId }, data: { isPublished: false } });
    expect((await edit({ customerName: 'Historical order' })).status).toBe(200);
    const original = await load();
    expect((await edit({ items: [{ id: original.items[0].id, productId, colorVariantId: roseId, quantity: 3, unitPrice: 200 }] })).status).toBe(400);
    expect(await stock(roseId)).toBe(8);
  });
});
