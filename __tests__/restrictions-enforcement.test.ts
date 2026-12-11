import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  restrictionFindMany: vi.fn(),
  restrictionFindFirst: vi.fn(),
  txRestrictionFindMany: vi.fn(),
  executeRaw: vi.fn(),
  createOrder: vi.fn(),
  orderFindMany: vi.fn(),
  after: vi.fn((callback: () => unknown) => { void callback(); }),
  session: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});
vi.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: mocks.transaction,
    customer: { findUnique: vi.fn(async () => ({ id: 'customer-1' })), findFirst: vi.fn(async () => null) },
    customerRestriction: { findMany: mocks.restrictionFindMany, findFirst: mocks.restrictionFindFirst, updateMany: vi.fn(async () => ({ count: 1 })) },
    customerRestrictionEvent: { upsert: vi.fn(async () => ({})) },
    shippingGovernorate: { findUnique: vi.fn(async () => ({ code: 'cairo', nameEn: 'Cairo', nameAr: '', shippingFee: 65, isActive: true })) },
    order: { findUnique: vi.fn(async () => null), findMany: mocks.orderFindMany },
  },
}));
vi.mock('@/lib/inventory', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/inventory')>()), decrementStockForOrder: vi.fn() }));
vi.mock('@/lib/proof', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/proof')>()), validateAndConsumeProofToken: vi.fn(async () => ({ proofId: 'proof-1', filePath: 'p.jpg' })) }));
vi.mock('@/lib/whatsapp-delivery', () => ({ dispatchWhatsAppOrderConfirmation: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-push', () => ({ sendAdminOrderPush: vi.fn(async () => undefined) }));
vi.mock('@/lib/order-number', () => ({ createNextOrderNumber: vi.fn(async () => 'ORL-TEST') }));
vi.mock('@/lib/auth', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/auth')>()), getAdminSession: mocks.session, requireAdminSession: vi.fn(async () => { const s = await mocks.session(); if (!s) throw new Error('UNAUTHORIZED: Admin session required'); return s; }) }));

import { POST as createOrder } from '../app/api/orders/create/route';
import { proxy, config as proxyConfig } from '../proxy';
import { createAccessMarker } from '@/lib/restrictions/access-marker';
import { CUSTOMER_RESTRICTED_MESSAGE } from '@/lib/restrictions/policy';
import { identifierHash, resetIdentifierKeyForTests } from '@/lib/restrictions/identifiers';
import { anyActiveSiteRestriction, applyAccessMarker, forgetSiteRestrictionPresence } from '@/lib/restrictions/enforcement';
import { NextResponse } from 'next/server';
import { POST as createRestrictionRoute, GET as listRestrictionsRoute } from '../app/api/admin/restrictions/route';
import { GET as searchRestrictionOrdersRoute } from '../app/api/admin/restrictions/orders/route';
import { GET as contentGet } from '../app/api/admin/content/route';

const RESTRICTION_ID = 'cmi8x1k2p0000abcd1234efgh';
const body = { fullName: 'Test Customer', primaryPhone: '01012345678', governorateCode: 'cairo', city: 'Maadi', streetAddress: 'Test street 123', buildingDetails: 'Building 2, Floor 1, Apartment 3', paymentMethod: 'COD', items: [{ colorVariantId: 'red', quantity: 1 }], expectedSubtotal: 500 };
const orderRequest = () => new NextRequest('http://localhost/api/orders/create', { method: 'POST', body: JSON.stringify(body) });
const tableMissing = () => new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2021', clientVersion: 'test' });

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  delete process.env.ORLINA_CLOUDFLARE;
  resetIdentifierKeyForTests();
  forgetSiteRestrictionPresence();
  mocks.restrictionFindMany.mockResolvedValue([]);
  mocks.txRestrictionFindMany.mockResolvedValue([]);
  mocks.executeRaw.mockResolvedValue(0);
  mocks.createOrder.mockImplementation(async ({ data }) => ({ ...data, id: 'order-1' }));
  mocks.transaction.mockImplementation((callback) => Array.isArray(callback) ? Promise.all(callback) : callback({
    $executeRaw: mocks.executeRaw,
    customerRestriction: { findMany: mocks.txRestrictionFindMany },
    productColorVariant: { findMany: vi.fn(async () => [{ id: 'red', productId: 'bag', isAvailable: true, stock: 10, priceOverride: null, colorNameEn: 'Red', colorNameAr: '', colorHex: '#f00', sku: 'RED', product: { basePrice: 500, discountPrice: null, offerQuantity: null, offerPrice: null, nameEn: 'Bag', nameAr: '', isPublished: true, isArchived: false, images: [] } }]) },
    siteSetting: { findMany: vi.fn(async () => []) },
    customer: { findUnique: async () => null, create: async () => ({ id: 'customer-1' }) },
    order: { create: mocks.createOrder },
    whatsAppOrderConfirmation: { create: vi.fn(async () => ({})) },
    payment: { create: vi.fn(async () => ({ id: 'payment-1' })) },
    paymentProof: { updateMany: vi.fn(async () => ({ count: 1 })) },
    notification: { create: async () => ({}) },
  }));
});

describe('order creation enforcement', () => {
  it('places orders for unrestricted customers, locks the phone, records the device and sets the device cookie', async () => {
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(200);
    expect(mocks.executeRaw).toHaveBeenCalled(); // advisory lock shared with restriction creation
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({ clientDeviceHash: expect.stringMatching(/^[a-f0-9]{64}$/) }) });
    expect(response.cookies.get('orlina_did')?.value).toMatch(/^[a-f0-9]{32}$/);
    expect(response.cookies.get('orlina_did')?.httpOnly).toBe(true);
  });

  it('stores only a keyed hash of the trusted checkout IP with the order', async () => {
    process.env.ORLINA_CLOUDFLARE = '1';
    const request = new NextRequest('http://localhost/api/orders/create', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'cf-connecting-ip': '203.0.113.42' },
    });

    const response = await createOrder(request);

    expect(response.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledWith({
      data: expect.objectContaining({ clientIpHash: identifierHash('IP', '203.0.113.42') }),
    });
  });

  it('blocks a restricted customer with a neutral 403 before any stock or order work', async () => {
    mocks.restrictionFindMany.mockResolvedValue([{ id: RESTRICTION_ID, scope: 'ORDER', expiresAt: null }]);
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json).toEqual({ error: CUSTOMER_RESTRICTED_MESSAGE, code: 'CHECKOUT_UNAVAILABLE' });
    expect(JSON.stringify(json)).not.toMatch(/blacklist|fraud|restrict/i);
    expect(mocks.executeRaw).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
    // The only write is the blocked-attempt counter, after the response.
    expect(mocks.transaction.mock.calls.every(([arg]) => Array.isArray(arg))).toBe(true);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.cookies.get('orlina_access')).toBeUndefined(); // order block only: the site stays open
  });

  it('gives a full-website restriction the encrypted access marker', async () => {
    mocks.restrictionFindMany.mockResolvedValue([{ id: RESTRICTION_ID, scope: 'SITE', expiresAt: null }]);
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(403);
    expect(response.cookies.get('orlina_access')?.value).toBeTruthy();
    expect(response.cookies.get('orlina_access')?.httpOnly).toBe(true);
  });

  it('wins the race when a block lands between the first check and the order transaction', async () => {
    mocks.txRestrictionFindMany.mockResolvedValue([{ id: RESTRICTION_ID, scope: 'ORDER', expiresAt: null }]);
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(403);
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when the restriction check itself fails', async () => {
    mocks.restrictionFindMany.mockRejectedValue(new Error('connection reset'));
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('10');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('keeps checkout working exactly as before when the upgrade has not been applied', async () => {
    mocks.restrictionFindMany.mockRejectedValue(tableMissing());
    const response = await createOrder(orderRequest());
    expect(response.status).toBe(200);
    expect(mocks.txRestrictionFindMany).not.toHaveBeenCalled();
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.not.objectContaining({ clientDeviceHash: expect.anything() }) });
  });
});

describe('site access proxy', () => {
  it('only runs for requests that carry the access marker and never for admin, appeal or static paths', () => {
    const [matcher] = proxyConfig.matcher;
    expect(matcher.has).toEqual([{ type: 'cookie', key: 'orlina_access' }]);
    const pattern = new RegExp(`^${matcher.source}$`);
    for (const path of ['/', '/shop', '/product/bag', '/api/cart/quote', '/api/orders/create']) expect(pattern.test(path), path).toBe(true);
    for (const path of ['/admin', '/admin/orders', '/api/admin/restrictions', '/access-denied', '/api/access/check', '/contact', '/api/contact', '/_next/static/x.js', '/brand/orlina-logo.jpeg', '/robots.txt', '/sitemap.xml', '/api/webhooks/whatsapp']) {
      expect(pattern.test(path), path).toBe(false);
    }
  });

  it('sends marked page requests to the authoritative check and refuses marked API calls', async () => {
    const marker = await createAccessMarker([RESTRICTION_ID], 3600);
    const page = await proxy(new NextRequest('http://localhost/shop?c=bags', { headers: { cookie: `orlina_access=${marker}` } }));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toBe('http://localhost/api/access/check?next=%2Fshop%3Fc%3Dbags');

    const api = await proxy(new NextRequest('http://localhost/api/cart/quote', { method: 'POST', headers: { cookie: `orlina_access=${marker}` } }));
    expect(api.status).toBe(403);
    expect(await api.json()).toMatchObject({ code: 'ACCESS_RESTRICTED' });
  });

  it('ignores and clears a forged marker', async () => {
    const response = await proxy(new NextRequest('http://localhost/shop', { headers: { cookie: 'orlina_access=forged' } }));
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.cookies.get('orlina_access')?.value).toBe('');
  });
});

describe('access marker issuance', () => {
  it('never hands the site-wide marker to a visitor matched only by a shared IP', async () => {
    const ipOnly = NextResponse.json({});
    await applyAccessMarker(ipOnly, [{ id: 'cmi8x1k2p0000abcd1234efgh', scope: 'SITE', expiresAt: null, markerEligible: false }]);
    expect(ipOnly.cookies.get('orlina_access')).toBeUndefined();

    const byPhone = NextResponse.json({});
    await applyAccessMarker(byPhone, [{ id: 'cmi8x1k2p0000abcd1234efgh', scope: 'SITE', expiresAt: null, markerEligible: true }]);
    expect(byPhone.cookies.get('orlina_access')?.value).toBeTruthy();
  });
});

describe('cart-quote website-block shortcut', () => {
  it('asks the database at most once per 5 seconds while no website block exists', async () => {
    mocks.restrictionFindFirst.mockResolvedValue(null);
    const now = Date.now();
    expect(await anyActiveSiteRestriction(now)).toBe(false);
    expect(await anyActiveSiteRestriction(now + 4_000)).toBe(false);
    expect(mocks.restrictionFindFirst).toHaveBeenCalledTimes(1);
    mocks.restrictionFindFirst.mockResolvedValue({ id: RESTRICTION_ID });
    expect(await anyActiveSiteRestriction(now + 5_001)).toBe(true);
    expect(mocks.restrictionFindFirst).toHaveBeenCalledTimes(2);
  });

  it('assumes a block may exist when the lookup fails, so the full check still runs', async () => {
    mocks.restrictionFindFirst.mockRejectedValue(new Error('timeout'));
    expect(await anyActiveSiteRestriction()).toBe(true);
  });
});

describe('admin API protection', () => {
  const adminSession = { email: 'owner@orlina.test', role: 'ADMIN' };
  const restrictionRequest = (payload: unknown, headers: Record<string, string> = {}) =>
    new NextRequest('http://localhost/api/admin/restrictions', { method: 'POST', body: JSON.stringify(payload), headers: { 'content-type': 'application/json', ...headers } });

  it('refuses every blacklist request without an administrator session', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await listRestrictionsRoute(new NextRequest('http://localhost/api/admin/restrictions'))).status).toBe(401);
    expect((await searchRestrictionOrdersRoute(new NextRequest('http://localhost/api/admin/restrictions/orders?q=ORL'))).status).toBe(401);
    expect((await createRestrictionRoute(restrictionRequest({}))).status).toBe(401);
  });

  it('searches orders for admins without returning stored identifier hashes', async () => {
    mocks.session.mockResolvedValue(adminSession);
    const createdAt = new Date('2026-12-01T10:00:00.000Z');
    mocks.orderFindMany.mockResolvedValue([{
      id: 'order-1',
      orderNumber: 'ORL-2612-1001',
      customerId: 'customer-1',
      customerName: 'Buyer',
      primaryPhone: '01012345678',
      secondaryPhone: null,
      clientDeviceHash: 'd'.repeat(64),
      clientIpHash: 'a'.repeat(64),
      createdAt,
      customer: { ordersCount: 2 },
    }]);

    const response = await searchRestrictionOrdersRoute(new NextRequest('http://localhost/api/admin/restrictions/orders?q=ORL-2612'));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.orderFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { orderNumber: { contains: 'ORL-2612', mode: 'insensitive' } },
      take: 10,
    }));
    expect(data.orders).toEqual([{
      orderId: 'order-1',
      orderNumber: 'ORL-2612-1001',
      customerId: 'customer-1',
      name: 'Buyer',
      primaryPhone: '01012345678',
      secondaryPhone: null,
      ordersCount: 2,
      hasDevice: true,
      hasIp: true,
      createdAt: createdAt.toISOString(),
    }]);
  });

  it('refuses cross-site writes', async () => {
    mocks.session.mockResolvedValue(adminSession);
    const response = await createRestrictionRoute(restrictionRequest({}, { origin: 'https://evil.example' }));
    expect(response.status).toBe(403);
  });

  it('refuses to let an administrator block their own email', async () => {
    mocks.session.mockResolvedValue(adminSession);
    const response = await createRestrictionRoute(restrictionRequest({ scope: 'ORDER', reasonCode: 'SPAM', duration: '7d', phones: ['01099998888'], emails: ['Owner@orlina.test'] }, { origin: 'http://localhost' }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/your own/i);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuses an email-only restriction, because checkout never collects email', async () => {
    mocks.session.mockResolvedValue(adminSession);
    const response = await createRestrictionRoute(restrictionRequest({ scope: 'ORDER', reasonCode: 'SPAM', duration: '7d', emails: ['someone@example.com'] }, { origin: 'http://localhost' }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/email alone would never match/i);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('requires an explicit acknowledgement for a permanent full-website block', async () => {
    mocks.session.mockResolvedValue(adminSession);
    const response = await createRestrictionRoute(restrictionRequest({ scope: 'SITE', reasonCode: 'FRAUD', duration: 'permanent', phones: ['01099998888'] }, { origin: 'http://localhost' }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('no longer serves site content settings to anonymous visitors', async () => {
    mocks.session.mockResolvedValue(null);
    const response = await contentGet();
    expect(response.status).toBe(401);
  });
});
