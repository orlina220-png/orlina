import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), createOrder: vi.fn(), existing: vi.fn(), variants: vi.fn(), fetch: vi.fn(),
  after: vi.fn(async (callback: () => unknown) => { await callback(); }),
}));
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});
vi.mock('@/lib/prisma', () => ({ prisma: {
  $transaction: mocks.transaction,
  customer: { findUnique: vi.fn(async () => null) },
  customerRestriction: { findMany: vi.fn(async () => []) },
  shippingGovernorate: { findUnique: vi.fn(async () => ({ code: 'cairo', nameEn: 'Cairo', nameAr: '', shippingFee: 65, isActive: true })) },
  order: { findUnique: mocks.existing },
} }));
vi.mock('@/lib/inventory', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/inventory')>()), decrementStockForOrder: vi.fn() }));
vi.mock('@/lib/proof', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/proof')>(), validateAndConsumeProofToken: vi.fn() }));
vi.mock('@/lib/whatsapp-delivery', () => ({ dispatchWhatsAppOrderConfirmation: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-push', () => ({ sendAdminOrderPush: vi.fn(async () => undefined) }));
vi.mock('@/lib/order-number', () => ({ createNextOrderNumber: vi.fn(async () => 'ORL-2001') }));
vi.mock('@/lib/catalog-cache', () => ({ revalidateStorefrontStock: vi.fn(async () => undefined) }));

import { POST } from '../app/api/orders/create/route';

const body = {
  fullName: 'Mona Adel', primaryPhone: '01012345678', governorateCode: 'cairo', city: 'Maadi',
  streetAddress: 'Test street 123', buildingDetails: 'Building 2, Floor 1', paymentMethod: 'COD',
  items: [{ colorVariantId: 'var_red', quantity: 2 }], expectedSubtotal: 1000, idempotencyKey: 'checkout-abc',
};
const order = (consent: string | null = 'granted', overrides: Record<string, unknown> = {}) => new NextRequest('https://orlina.example/api/orders/create', {
  method: 'POST',
  body: JSON.stringify({ ...body, ...overrides }),
  headers: {
    'content-type': 'application/json',
    'user-agent': 'Mozilla/5.0 Chrome/131',
    'x-forwarded-for': '41.33.10.2',
    referer: 'https://orlina.example/checkout?utm_source=facebook',
    ...(consent ? { cookie: `orlina_ad_consent=${consent}; _fbp=fb.1.1764150000000.1234567890` } : {}),
  },
});
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const capiPayloads = () => mocks.fetch.mock.calls
  .filter(([url]) => String(url).startsWith('https://graph.facebook.com/'))
  .map(([, init]) => JSON.parse((init as RequestInit).body as string));
const purchasesSent = () => capiPayloads().flatMap((payload) => payload.data).filter((event: { event_name: string }) => event.event_name === 'Purchase');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_META_PIXEL_ID', '1832623447982579');
  vi.stubEnv('META_ACCESS_TOKEN', 'EAAB-test-token-value-1234567890');
  vi.stubEnv('META_TEST_EVENT_CODE', 'TEST4242');
  vi.stubGlobal('fetch', mocks.fetch);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
  mocks.existing.mockResolvedValue(null);
  mocks.createOrder.mockImplementation(async ({ data }) => ({ ...data, id: 'ord_42', createdAt: new Date() }));
  mocks.variants.mockResolvedValue([{ id: 'var_red', productId: 'prod_tote', isAvailable: true, stock: 10, priceOverride: null, colorNameEn: 'Red', colorNameAr: '', colorHex: '#f00', sku: 'RED', product: { basePrice: 500, discountPrice: null, offerQuantity: null, offerPrice: null, nameEn: 'Tote', nameAr: '', isPublished: true, isArchived: false, images: [] } }]);
  mocks.transaction.mockImplementation((callback) => callback({
    $executeRaw: async () => 0,
    customerRestriction: { findMany: async () => [] },
    productColorVariant: { findMany: mocks.variants },
    siteSetting: { findMany: async () => [] },
    customer: { findUnique: async () => null, create: async () => ({ id: 'cus_7' }) },
    order: { create: mocks.createOrder },
    whatsAppOrderConfirmation: { create: async () => ({}) },
    payment: { create: async () => ({ id: 'pay_1' }) },
    paymentProof: { update: async () => ({}) },
    notification: { create: async () => ({}) },
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Meta Purchase policy: one Purchase per order successfully placed', () => {
  it.each([
    ['COD', {}],
    ['INSTAPAY', { paymentMethod: 'INSTAPAY', proofUploadToken: 'proof-token', transferFromName: 'Mona Adel', transferFromAccount: 'mona@instapay' }],
    ['WALLET', { paymentMethod: 'WALLET', proofUploadToken: 'proof-token', transferFromName: 'Mona Adel', transferFromAccount: '01098765432' }],
  ])('%s order -> exactly one Purchase, keyed to the database order ID, without touching payment status', async (method, overrides) => {
    const response = await POST(order('granted', overrides));
    expect(response.status).toBe(200);
    const json = await response.json();

    const sent = purchasesSent();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ event_id: 'purchase.ord_42', custom_data: { value: 1000, currency: 'EGP', order_id: 'ORL-2001', payment_method: method } });
    // Browser copy and server copy share one event ID, derived from the database order ID.
    expect(json.metaPurchase.eventId).toBe(sent[0].event_id);
    expect(json.metaPurchase.customData).toEqual(sent[0].custom_data);
    // Purchase means "order placed": the order keeps its normal unpaid status.
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({
      orderStatus: 'PENDING',
      paymentStatus: method === 'COD' ? 'NOT_REQUIRED' : 'PENDING',
      verifiedDeposit: 0,
    }) });
  });

  it('duplicate API requests for the same checkout send no second Purchase', async () => {
    await POST(order());
    // The browser retries with the same idempotency key; the order now exists.
    mocks.existing.mockResolvedValue({ orderNumber: 'ORL-2001', trackingToken: 'tok', items: [], payment: null });
    const retry = await (await POST(order())).json();
    const again = await (await POST(order())).json();
    expect(retry.metaPurchase).toBeUndefined();
    expect(again.metaPurchase).toBeUndefined();
    expect(mocks.createOrder).toHaveBeenCalledOnce();
    expect(purchasesSent()).toHaveLength(1);
  });

  it('a delivery retry after a Meta outage resends the same event_id, so Meta keeps one Purchase', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mocks.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 2, is_transient: true } }), { status: 503 }));
    await POST(order());
    await vi.waitFor(() => expect(purchasesSent()).toHaveLength(2), { timeout: 3000 });
    const ids = purchasesSent().map((event: { event_id: string }) => event.event_id);
    expect(ids).toEqual(['purchase.ord_42', 'purchase.ord_42']);
  });

  it.each([
    ['missing name', { fullName: '' }],
    ['invalid phone', { primaryPhone: '123' }],
    ['unknown payment method', { paymentMethod: 'CARD' }],
    ['transfer without receipt', { paymentMethod: 'INSTAPAY', transferFromName: 'Mona', transferFromAccount: '01098765432' }],
    ['empty cart', { items: [] }],
  ])('invalid checkout (%s) -> zero Purchases', async (_label, overrides) => {
    const response = await POST(order('granted', overrides));
    expect(response.status).toBe(400);
    expect(mocks.createOrder).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('order creation failing inside the database transaction -> zero Purchases', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.createOrder.mockRejectedValue(new Error('connection reset'));
    const response = await POST(order());
    expect(response.status).toBe(500);
    expect(mocks.after).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('Meta Purchase for new orders', () => {
  it('sends one server Purchase and returns the same event for the browser copy', async () => {
    const response = await POST(order());
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.metaPurchase).toEqual({
      eventName: 'Purchase',
      eventId: 'purchase.ord_42',
      customData: {
        value: 1000, currency: 'EGP', content_type: 'product', content_ids: ['var_red'],
        contents: [{ id: 'var_red', quantity: 2, item_price: 500 }], num_items: 2, order_id: 'ORL-2001', payment_method: 'COD',
      },
    });

    expect(mocks.after).toHaveBeenCalledOnce();
    const capiCalls = mocks.fetch.mock.calls.filter(([url]) => String(url).startsWith('https://graph.facebook.com/'));
    expect(capiCalls).toHaveLength(1);
    const payload = JSON.parse((capiCalls[0][1] as RequestInit).body as string);
    expect(payload.test_event_code).toBe('TEST4242');
    expect(payload.data).toHaveLength(1);
    expect(payload.data[0]).toMatchObject({
      event_name: 'Purchase',
      event_id: 'purchase.ord_42',
      action_source: 'website',
      event_source_url: 'https://orlina.example/checkout?utm_source=facebook',
      custom_data: json.metaPurchase.customData,
      user_data: {
        ph: [sha('201012345678')], fn: [sha('mona')], ln: [sha('adel')], ct: [sha('maadi')], st: [sha('cairo')],
        country: [sha('eg')], external_id: [sha('cus_7')], client_ip_address: '41.33.10.2', fbp: 'fb.1.1764150000000.1234567890',
      },
    });
    // Street address, phone in clear and the tracking token never leave the server.
    const raw = JSON.stringify(payload);
    expect(raw).not.toContain('Test street');
    expect(raw).not.toContain('01012345678');
    expect(raw).not.toContain(json.trackingToken);
  });

  it('does not count an idempotent replay of an existing order again', async () => {
    mocks.existing.mockResolvedValue({ orderNumber: 'ORL-2001', trackingToken: 'tok', items: [], payment: null });
    const json = await (await POST(order())).json();
    expect(json.metaPurchase).toBeUndefined();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('sends nothing to Meta for a visitor who declined advertising cookies, and the order still succeeds', async () => {
    const response = await POST(order('denied'));
    expect(response.status).toBe(200);
    expect((await response.json()).metaPurchase).toBeNull();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('never fires Purchase for an order that fails', async () => {
    mocks.variants.mockResolvedValue([]);
    const response = await POST(order());
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
