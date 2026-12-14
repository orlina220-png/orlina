import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), stock: vi.fn(), createOrder: vi.fn(), createPayment: vi.fn(), createWhatsAppConfirmation: vi.fn(), updateProof: vi.fn(), proof: vi.fn(), whatsappDispatch: vi.fn(), push: vi.fn(), after: vi.fn((callback: () => void) => { callback(); }), existing: vi.fn(), offers: vi.fn(), variants: vi.fn() }));
vi.mock('next/server', async importOriginal => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction, customer: { findUnique: vi.fn(async () => null) }, customerRestriction: { findMany: vi.fn(async () => []) }, shippingGovernorate: { findUnique: vi.fn(async () => ({ code: 'cairo', nameEn: 'Cairo', nameAr: '', shippingFee: 65, isActive: true })) }, order: { findUnique: mocks.existing } } }));
vi.mock('@/lib/inventory', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/inventory')>()), decrementStockForOrder: mocks.stock }));
vi.mock('@/lib/proof', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/proof')>(), validateAndConsumeProofToken: mocks.proof }));
vi.mock('@/lib/whatsapp-delivery', () => ({ dispatchWhatsAppOrderConfirmation: mocks.whatsappDispatch }));
vi.mock('@/lib/admin-push', () => ({ sendAdminOrderPush: mocks.push }));
vi.mock('@/lib/order-number', () => ({ createNextOrderNumber: vi.fn(async () => 'ORL-TEST') }));
import { POST } from '../app/api/orders/create/route';
import { PaymentProofTokenError } from '@/lib/proof';

const promo = { nameEn: 'Buy one get two', nameAr: '', kind: 'BUY_GET', status: 'ACTIVE', scope: 'ALL', productIds: [], quantity: 4, bundlePrice: 1000, buyQuantity: 1, freeQuantity: 2, repeat: true, startDate: '', endDate: '' };
const body = { fullName: 'Test Customer', primaryPhone: '01012345678', governorateCode: 'cairo', city: 'Maadi', streetAddress: 'Test street 123', buildingDetails: 'Building 2, Floor 1, Apartment 3', transferFromName: 'Test Account Holder', transferFromAccount: '01098765432', paymentMethod: 'INSTAPAY', proofUploadToken: 'valid-proof-token', items: [{ colorVariantId: 'red', quantity: 3 }], expectedSubtotal: 500 };
const request = (changes = {}) => new NextRequest('http://localhost/api/orders/create', { method: 'POST', body: JSON.stringify({ ...body, ...changes }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.whatsappDispatch.mockResolvedValue(undefined);
  mocks.push.mockResolvedValue(undefined);
  mocks.existing.mockResolvedValue(null);
  mocks.createOrder.mockImplementation(async ({ data }) => ({ ...data, id: 'order-1' }));
  mocks.createPayment.mockResolvedValue({ id: 'payment-1' });
  mocks.proof.mockResolvedValue({ proofId: 'proof-1', filePath: 'proof.jpg' });
  mocks.updateProof.mockResolvedValue({ count: 1 });
  mocks.offers.mockResolvedValue([{ key: 'promotion:v1:gift', value: JSON.stringify(promo), updatedAt: new Date() }]);
  mocks.variants.mockResolvedValue([{ id: 'red', productId: 'bag', isAvailable: true, stock: 10, priceOverride: null, colorNameEn: 'Red', colorNameAr: '', colorHex: '#f00', sku: 'RED', product: { basePrice: 500, discountPrice: null, offerQuantity: null, offerPrice: null, nameEn: 'Bag', nameAr: '', isPublished: true, isArchived: false, images: [] } }]);
  mocks.transaction.mockImplementation(callback => callback({
    $executeRaw: async () => 0,
    customerRestriction: { findMany: async () => [] },
    productColorVariant: { findMany: mocks.variants },
    siteSetting: { findMany: mocks.offers },
    customer: { findUnique: async () => null, create: async () => ({ id: 'customer-1' }) },
    order: { create: mocks.createOrder },
    whatsAppOrderConfirmation: { create: mocks.createWhatsAppConfirmation },
    payment: { create: mocks.createPayment },
    paymentProof: { updateMany: mocks.updateProof },
    notification: { create: async () => ({}) },
  }));
});

describe('offer checkout integration', () => {
  it.each([{ city: '' }, { buildingDetails: ' ' }])('rejects orders without complete delivery details: %o', async changes => {
    const response = await POST(request(changes));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each([{ transferFromName: '' }, { transferFromAccount: '123' }])('rejects an order without transfer sender details: %o', async changes => {
    const response = await POST(request(changes));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('applies buy-three get-ten-percent-off-the-fourth to authoritative order totals', async () => {
    mocks.offers.mockResolvedValue([{ key: 'promotion:v1:fourth', value: JSON.stringify({ ...promo, nameEn: 'Fourth piece discount', buyQuantity: 3, freeQuantity: 1, rewardType: 'PERCENT_OFF', rewardValue: 10 }), updatedAt: new Date() }]);
    const response = await POST(request({ items: [{ colorVariantId: 'red', quantity: 4 }], expectedSubtotal: 1950 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ finalTotal: 2015 });
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({ subtotal: 2000, discountTotal: 50, shippingFee: 65, finalTotal: 2015 }) });
    expect(mocks.stock).toHaveBeenCalledWith([{ productId: 'bag', colorVariantId: 'red', quantity: 4 }], expect.anything(), 'validated-quote');
  });
  it('schedules a push notification for the admin after a successful order', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.after).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledWith({
      orderId: 'order-1',
      orderNumber: 'ORL-TEST',
      customerName: 'Test Customer',
      finalTotal: 565,
      paymentMethod: 'INSTAPAY',
    });
  });
  it('enforces an order discount threshold and cap without discounting shipping', async () => {
    mocks.offers.mockResolvedValue([{ key: 'promotion:v1:order', value: JSON.stringify({ ...promo, kind: 'ORDER_DISCOUNT', nameEn: 'Spend and save', rewardType: 'PERCENT_OFF', rewardValue: 20, minSubtotal: 2000, maxDiscount: 250 }), updatedAt: new Date() }]);
    const response = await POST(request({ items: [{ colorVariantId: 'red', quantity: 4 }], expectedSubtotal: 1750 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ finalTotal: 1815 });
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({ subtotal: 2000, discountTotal: 250, shippingFee: 65, finalTotal: 1815 }) });
    const belowThreshold = await POST(request({ expectedSubtotal: 1500 }));
    expect(belowThreshold.status).toBe(200);
    expect(await belowThreshold.json()).toMatchObject({ finalTotal: 1565 });
  });
  it('saves the discount and takes inventory for both paid and free pieces', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ finalTotal: 565, remainingDue: 565, expectedRemainingDue: 0 });
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({
      email: '',
      subtotal: 1500, discountTotal: 1000, shippingFee: 65, finalTotal: 565,
      internalNotes: expect.stringContaining('Buy one get two'),
      items: { create: [expect.objectContaining({ quantity: 3, subtotal: 1500, unitPrice: 500 })] },
    }) });
    expect(mocks.stock).toHaveBeenCalledWith([{ productId: 'bag', colorVariantId: 'red', quantity: 3 }], expect.anything(), 'validated-quote');
    expect(mocks.createWhatsAppConfirmation).not.toHaveBeenCalled();
    expect(mocks.whatsappDispatch).not.toHaveBeenCalled();
  });
  it('rejects an outdated displayed price before creating an order or consuming stock', async () => {
    const response = await POST(request({ expectedSubtotal: 1 }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'PRICE_CHANGED' });
    expect(mocks.stock).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });
  it('answers 409 OUT_OF_STOCK when another checkout took the last unit first', async () => {
    const { InventoryUnavailableError } = await import('@/lib/inventory');
    mocks.stock.mockRejectedValueOnce(new InventoryUnavailableError('Insufficient inventory. Available stock has changed.'));
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'OUT_OF_STOCK' });
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });
  it('never trusts a submitted discount, including clients without expectedSubtotal', async () => {
    const response = await POST(request({ expectedSubtotal: undefined, discountTotal: 999999 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ finalTotal: 565 });
  });
  it.each(['INSTAPAY', 'WALLET'])('requires a screenshot before creating a %s order', async paymentMethod => {
    const requiredDeposit = 565;
    const response = await POST(request({ paymentMethod, proofUploadToken: 'valid-proof-token' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      orderStatus: 'PENDING',
      paymentStatus: 'PENDING',
      requiredDeposit,
      remainingDue: 565,
      expectedRemainingDue: 0,
      paymentProofId: 'proof-1',
    });
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({
      orderStatus: 'PENDING',
      paymentStatus: 'PENDING',
      requiredDeposit,
      verifiedDeposit: 0,
      remainingDue: 565,
    }) });
    expect(mocks.createPayment).toHaveBeenCalledWith({ data: expect.objectContaining({
      amountClaimed: requiredDeposit,
      amountVerified: 0,
      transferFromName: 'Test Account Holder',
      transferFromAccount: '01098765432',
      status: 'PENDING',
    }) });
    expect(mocks.proof).toHaveBeenCalledWith('valid-proof-token', expect.anything());
    expect(mocks.updateProof).toHaveBeenCalledWith({
      where: { id: 'proof-1', paymentId: null, isUsed: false, expiresAt: { gt: expect.any(Date) } },
      data: { paymentId: 'payment-1', isUsed: true },
    });
  });
  it.each(['INSTAPAY', 'WALLET'])('rejects a %s order without a screenshot before reserving stock', async paymentMethod => {
    const response = await POST(request({ paymentMethod, proofUploadToken: undefined }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('screenshot is required') });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.stock).not.toHaveBeenCalled();
  });
  it.each(['', '   ', 42, {}])('rejects an invalid prepaid proof token before starting a transaction: %j', async proofUploadToken => {
    const response = await POST(request({ paymentMethod: 'INSTAPAY', proofUploadToken }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('does not trust a client-supplied COD deposit amount', async () => {
    const response = await POST(request({ paymentMethod: 'COD', requiredDeposit: 1000, shippingFee: 1 }));
    expect(await response.json()).toMatchObject({ requiredDeposit: 0, finalTotal: 565, remainingDue: 565 });
  });
  it('creates COD orders without transfer details or proof and charges the total on delivery', async () => {
    const response = await POST(request({
      paymentMethod: 'COD',
      transferFromName: undefined,
      transferFromAccount: undefined,
      proofUploadToken: undefined,
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      paymentStatus: 'NOT_REQUIRED',
      requiredDeposit: 0,
      remainingDue: 565,
      expectedRemainingDue: 565,
    });
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({
      paymentStatus: 'NOT_REQUIRED',
      requiredDeposit: 0,
      remainingDue: 565,
    }) });
    expect(mocks.createPayment).toHaveBeenCalledWith({ data: expect.objectContaining({
      amountClaimed: 0,
      amountVerified: 0,
      transferFromName: null,
      transferFromAccount: null,
      status: 'NOT_REQUIRED',
    }) });
    expect(mocks.proof).not.toHaveBeenCalled();
    expect(mocks.updateProof).not.toHaveBeenCalled();
    expect(mocks.stock).toHaveBeenCalledOnce();
  });
  it('rejects an invalid InstaPay screenshot reference before reserving stock', async () => {
    mocks.proof.mockRejectedValueOnce(new PaymentProofTokenError('Payment screenshot reference has expired.'));
    const response = await POST(request({ paymentMethod: 'INSTAPAY' }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('expired') });
    expect(mocks.stock).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });
  it('does not duplicate an already processed order', async () => {
    mocks.existing.mockResolvedValue({ primaryPhone: body.primaryPhone, orderNumber: 'ORL-OLD', trackingToken: 'test' });
    const response = await POST(request({ idempotencyKey: 'same-checkout' }));
    expect(response.status).toBe(200);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });
  it('returns no private order information for an idempotency key owned by another customer', async () => {
    mocks.existing.mockResolvedValue({ primaryPhone: '01123456789', orderNumber: 'ORL-OLD', trackingToken: 'private-token' });
    const response = await POST(request({ idempotencyKey: 'same-checkout' }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'This checkout reference is already in use.' });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('fails the order transaction when another checkout already claimed the screenshot', async () => {
    mocks.updateProof.mockResolvedValueOnce({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(mocks.after).not.toHaveBeenCalled();
  });
});
