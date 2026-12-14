import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { InventoryUnavailableError } from '@/lib/inventory';
import { calculateFinancials } from '@/lib/money';
import { requiresShippingPrepayment } from '@/lib/shipping-prepayment';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), stock: vi.fn(), createOrder: vi.fn(), createPayment: vi.fn(), updateProof: vi.fn(),
  proof: vi.fn(), governorate: vi.fn(), existing: vi.fn(), variants: vi.fn(), notification: vi.fn(),
  after: vi.fn((callback: () => void) => { callback(); }),
}));
vi.mock('next/server', async importOriginal => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});
vi.mock('@/lib/prisma', () => ({ prisma: {
  $transaction: mocks.transaction,
  customer: { findUnique: vi.fn(async () => null) },
  customerRestriction: { findMany: vi.fn(async () => []) },
  shippingGovernorate: { findUnique: mocks.governorate },
  order: { findUnique: mocks.existing },
} }));
vi.mock('@/lib/inventory', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/inventory')>()), decrementStockForOrder: mocks.stock }));
vi.mock('@/lib/proof', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/proof')>(), validateAndConsumeProofToken: mocks.proof }));
vi.mock('@/lib/whatsapp-delivery', () => ({ dispatchWhatsAppOrderConfirmation: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-push', () => ({ sendAdminOrderPush: vi.fn(async () => undefined) }));
vi.mock('@/lib/order-number', () => ({ createNextOrderNumber: vi.fn(async () => 'ORL-TEST') }));
vi.mock('@/lib/catalog-cache', () => ({ revalidateStorefrontStock: vi.fn(async () => undefined) }));
import { POST } from '../app/api/orders/create/route';

const alexandria = { code: 'alex', nameEn: 'Alexandria', nameAr: 'الإسكندرية', shippingFee: 85, isActive: true, requiresShippingPrepayment: true };
const codBody = {
  fullName: 'Test Customer', primaryPhone: '01012345678', governorateCode: 'alex', city: 'Smouha',
  streetAddress: 'Test street 123', buildingDetails: 'Building 2, Floor 1, Apartment 3',
  paymentMethod: 'COD', items: [{ colorVariantId: 'red', quantity: 1 }], expectedSubtotal: 500,
};
const proofFields = { transferFromName: 'Test Account Holder', transferFromAccount: '01098765432', proofUploadToken: 'shipping-proof' };
const request = (changes: Record<string, unknown> = {}) => new NextRequest('http://localhost/api/orders/create', {
  method: 'POST', body: JSON.stringify({ ...codBody, ...changes }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.governorate.mockResolvedValue(alexandria);
  mocks.existing.mockResolvedValue(null);
  mocks.createOrder.mockImplementation(async ({ data }) => ({ ...data, id: 'order-1' }));
  mocks.createPayment.mockResolvedValue({ id: 'payment-1' });
  mocks.proof.mockResolvedValue({ proofId: 'proof-1', filePath: 'proof.jpg' });
  mocks.updateProof.mockResolvedValue({ count: 1 });
  mocks.variants.mockResolvedValue([{ id: 'red', productId: 'bag', isAvailable: true, stock: 10, priceOverride: null, colorNameEn: 'Red', colorNameAr: '', colorHex: '#f00', sku: 'RED', product: { basePrice: 500, discountPrice: null, offerQuantity: null, offerPrice: null, nameEn: 'Bag', nameAr: '', isPublished: true, isArchived: false, images: [] } }]);
  mocks.transaction.mockImplementation(callback => callback({
    $executeRaw: async () => 0,
    customerRestriction: { findMany: async () => [] },
    productColorVariant: { findMany: mocks.variants },
    siteSetting: { findMany: async () => [] },
    customer: { findUnique: async () => null, create: async () => ({ id: 'customer-1' }) },
    order: { create: mocks.createOrder },
    whatsAppOrderConfirmation: { create: async () => ({}) },
    payment: { create: mocks.createPayment },
    paymentProof: { updateMany: mocks.updateProof },
    notification: { create: mocks.notification },
  }));
});

describe('delivery fee paid in advance per governorate', () => {
  it('only applies to COD orders in a flagged governorate with a fee to collect', () => {
    expect(requiresShippingPrepayment(alexandria, 'COD')).toBe(true);
    expect(requiresShippingPrepayment(alexandria, 'INSTAPAY')).toBe(false);
    expect(requiresShippingPrepayment({ ...alexandria, requiresShippingPrepayment: false }, 'COD')).toBe(false);
    expect(requiresShippingPrepayment({ ...alexandria, shippingFee: 0 }, 'COD')).toBe(false);
    expect(requiresShippingPrepayment(undefined, 'COD')).toBe(false);
  });

  it('asks for the delivery fee only, not the full total, on COD', () => {
    const items = [{ unitPrice: 500, quantity: 1 }];
    expect(calculateFinancials({ items, shippingFee: 85, paymentMethod: 'COD', shippingPrepaymentRequired: true }))
      .toMatchObject({ finalTotal: 585, requiredDeposit: 85, claimedDeposit: 85, expectedRemainingDue: 500 });
    expect(calculateFinancials({ items, shippingFee: 85, paymentMethod: 'COD' })).toMatchObject({ requiredDeposit: 0 });
    expect(calculateFinancials({ items, shippingFee: 85, paymentMethod: 'WALLET', shippingPrepaymentRequired: true })).toMatchObject({ requiredDeposit: 585 });
  });

  it.each([
    { proofUploadToken: undefined },
    { transferFromName: '' },
    { transferFromAccount: '12' },
  ])('refuses a COD order without the transfer receipt and sender details: %o', async missing => {
    const response = await POST(request({ ...proofFields, ...missing }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'SHIPPING_PREPAYMENT_REQUIRED', error: expect.stringContaining('Alexandria') });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.proof).not.toHaveBeenCalled();
  });

  it('places the COD order once the delivery fee receipt is uploaded', async () => {
    const response = await POST(request(proofFields));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ paymentMethod: 'COD', paymentStatus: 'PENDING', finalTotal: 585, requiredDeposit: 85, remainingDue: 585, expectedRemainingDue: 500 });
    expect(mocks.proof).toHaveBeenCalledWith('shipping-proof', expect.anything());
    expect(mocks.createOrder).toHaveBeenCalledWith({ data: expect.objectContaining({ paymentMethod: 'COD', paymentStatus: 'PENDING', shippingFee: 85, requiredDeposit: 85 }) });
    expect(mocks.createPayment).toHaveBeenCalledWith({ data: expect.objectContaining({ method: 'COD', amountClaimed: 85, transferFromName: 'Test Account Holder', transferFromAccount: '01098765432' }) });
    expect(mocks.updateProof).toHaveBeenCalledWith({ where: { id: 'proof-1', paymentId: null, isUsed: false, expiresAt: { gt: expect.any(Date) } }, data: { paymentId: 'payment-1', isUsed: true } });
    expect(mocks.notification).toHaveBeenCalledWith({ data: expect.objectContaining({ messageEn: expect.stringContaining('delivery fee 85 EGP transferred in advance') }) });
  });

  it.each([{ expectedShippingFee: 65 }, { expectedShippingPrepayment: false }])('refuses stale shipping terms before consuming a proof: %o', async changes => {
    const response = await POST(request({ ...proofFields, ...changes }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'SHIPPING_CHANGED' });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.proof).not.toHaveBeenCalled();
  });

  it('returns the order when a concurrent identical request already bought the last unit', async () => {
    mocks.existing.mockResolvedValueOnce(null).mockResolvedValueOnce({
      primaryPhone: '01012345678', orderNumber: 'ORL-TEST', trackingToken: 'track',
    });
    mocks.stock.mockRejectedValueOnce(new InventoryUnavailableError('Stock changed'));
    const response = await POST(request({ ...proofFields, idempotencyKey: 'same-checkout' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ orderNumber: 'ORL-TEST', trackingToken: 'track' });
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('keeps ordinary COD governorates receipt-free and ignores a stray upload token', async () => {
    mocks.governorate.mockResolvedValue({ ...alexandria, requiresShippingPrepayment: false });
    const response = await POST(request(proofFields));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ paymentStatus: 'NOT_REQUIRED', requiredDeposit: 0 });
    expect(mocks.proof).not.toHaveBeenCalled();
    expect(mocks.createPayment).toHaveBeenCalledWith({ data: expect.objectContaining({ amountClaimed: 0, transferFromName: null, transferFromAccount: null }) });
  });

  it('does not ask for a receipt when the flagged governorate has free delivery', async () => {
    mocks.governorate.mockResolvedValue({ ...alexandria, shippingFee: 0 });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ paymentStatus: 'NOT_REQUIRED', requiredDeposit: 0, finalTotal: 500 });
  });
});
