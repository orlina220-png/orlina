import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as bulkStatusPost } from '@/app/api/admin/orders/bulk-status/route';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findOrder: vi.fn(),
  updateOrder: vi.fn(),
  updatePayment: vi.fn(),
  createVerificationEvent: vi.fn(),
  cancelWhatsAppConfirmation: vi.fn(),
  updateVariant: vi.fn(),
  updateVariantMany: vi.fn(),
  updateItems: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('@/lib/auth', () => ({ requireAdminSession: async () => ({ email: 'admin@example.test', name: 'Admin' }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
import { POST } from '@/app/api/admin/orders/[id]/edit/route';

function order(requiredDeposit = 65, paymentStatus = 'PENDING') {
  return {
    id: 'order-1', orderNumber: 'ORL-1', paymentMethod: 'COD', paymentStatus, requiredDeposit,
    updatedAt: new Date(), orderStatus: 'PENDING', shippingFee: 65, discountTotal: 0, verifiedDeposit: 0,
    finalTotal: 565, remainingDue: 565,
    payment: { id: 'payment-1', amountClaimed: requiredDeposit, amountVerified: 0, status: paymentStatus },
    items: [{ id: 'line-1', productId: 'bag', colorVariantId: 'red', unitPrice: 500, quantity: 1 }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findOrder.mockResolvedValue(order());
  mocks.transaction.mockImplementation(callback => callback({
    order: {
      findUnique: mocks.findOrder, updateMany: async () => ({ count: 1 }),
      findMany: async () => [order()],
      update: mocks.updateOrder, findUniqueOrThrow: async () => order(),
    },
    productColorVariant: {
      findMany: async () => [{ id: 'red', productId: 'bag', isAvailable: true, colorNameEn: 'Red', product: { nameEn: 'Bag', isPublished: true, isArchived: false, images: [] } }],
      update: mocks.updateVariant,
      updateMany: mocks.updateVariantMany,
    },
    orderItem: { updateMany: mocks.updateItems },     payment: { update: mocks.updatePayment },
    paymentVerificationEvent: { create: mocks.createVerificationEvent },
    whatsAppOrderConfirmation: { updateMany: mocks.cancelWhatsAppConfirmation },
    adminAuditLog: { create: vi.fn() },
  }));
  mocks.cancelWhatsAppConfirmation.mockResolvedValue({ count: 1 });
  mocks.updateVariant.mockResolvedValue({});
  mocks.updateVariantMany.mockResolvedValue({ count: 1 });
  mocks.updateItems.mockResolvedValue({ count: 1 });
});

const edit = (body: unknown) => POST(
  new NextRequest('http://localhost/api/admin/orders/order-1/edit', { method: 'POST', body: JSON.stringify(body) }),
  { params: Promise.resolve({ id: 'order-1' }) },
);

const bulkStatus = async (body: unknown) => {
  const response = await bulkStatusPost(
    new NextRequest('http://localhost/api/admin/orders/bulk-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, data: await response.json() };
};

describe('COD shipping deposit after admin edits', () => {
  it('preserves the shipping deposit when editing a new COD order', async () => {
    const response = await edit({ shippingFee: 85 });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({
      requiredDeposit: 85, paymentStatus: 'PENDING', finalTotal: 585, remainingDue: 585,
    }) });
  });

  it('records the COD shipping payment and leaves only the product balance due', async () => {
    const response = await edit({ verifiedDeposit: 65 });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({
      requiredDeposit: 65, verifiedDeposit: 65, paymentStatus: 'VERIFIED', remainingDue: 500,
    }) });
    expect(mocks.updatePayment).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: expect.objectContaining({
      amountVerified: 65, status: 'VERIFIED',
    }) });
  });

  it('auto-confirms the submitted deposit when the order is confirmed', async () => {
    const response = await edit({ orderStatus: 'CONFIRMED' });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        orderStatus: 'CONFIRMED',
        requiredDeposit: 65,
        verifiedDeposit: 65,
        paymentStatus: 'VERIFIED',
        remainingDue: 500,
      }),
    });

    expect(mocks.updatePayment).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: expect.objectContaining({ amountVerified: 65, status: 'VERIFIED' }),
    });
    expect(mocks.createVerificationEvent).toHaveBeenCalledWith({
      data: expect.objectContaining({
        previousStatus: 'PENDING',
        newStatus: 'VERIFIED',
        reason: 'Automatically confirmed when order status changed to confirmed.',
      }),
    });
  });

  it('auto-confirms the submitted deposit when an order is bulk-confirmed', async () => {
    const response = await bulkStatus({ orderIds: ['order-1'], orderStatus: 'CONFIRMED' });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        orderStatus: 'CONFIRMED',
        paymentStatus: 'VERIFIED',
        verifiedDeposit: 65,
        remainingDue: 500,
      }),
    });
    expect(mocks.updatePayment).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: expect.objectContaining({ status: 'VERIFIED', amountVerified: 65 }),
    });
    expect(mocks.createVerificationEvent).toHaveBeenCalledWith({
      data: expect.objectContaining({ newStatus: 'VERIFIED' }),
    });
  });

  it('cancels a pending WhatsApp confirmation when an order is cancelled', async () => {
    const response = await edit({ orderStatus: 'CANCELLED' });

    expect(response.status).toBe(200);
    expect(mocks.cancelWhatsAppConfirmation).toHaveBeenCalledWith({
      where: { orderId: 'order-1', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  });

  it('cancels pending WhatsApp confirmations during bulk order cancellation', async () => {
    const response = await bulkStatus({
      orderIds: ['order-1'],
      orderStatus: 'CANCELLED',
      restockCancelledItems: false,
    });

    expect(response.status).toBe(200);
    expect(mocks.cancelWhatsAppConfirmation).toHaveBeenCalledWith({
      where: { orderId: 'order-1', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
  });

  it('keeps historical COD orders without deposits unchanged', async () => {
    mocks.findOrder.mockResolvedValue(order(0, 'NOT_REQUIRED'));
    const response = await edit({ shippingFee: 85 });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({
      requiredDeposit: 0, paymentStatus: 'NOT_REQUIRED', remainingDue: 585,
    }) });
  });

  it('requires the full order total for new InstaPay orders after an edit', async () => {
    mocks.findOrder.mockResolvedValue({
      ...order(565),
      paymentMethod: 'INSTAPAY',
      shippingFee: 65,
      finalTotal: 565,
      payment: { id: 'payment-1', amountClaimed: 565, amountVerified: 0, status: 'PENDING' },
    });
    const response = await edit({ shippingFee: 85 });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({
      requiredDeposit: 585, paymentStatus: 'PENDING', finalTotal: 585, remainingDue: 585,
    }) });
  });

  it('preserves the shipping-only amount for historical transfer orders after an edit', async () => {
    mocks.findOrder.mockResolvedValue({
      ...order(65),
      paymentMethod: 'WALLET',
      finalTotal: 565,
      payment: { id: 'payment-1', amountClaimed: 65, amountVerified: 0, status: 'PENDING' },
    });
    const response = await edit({ shippingFee: 85 });
    expect(response.status).toBe(200);
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({
      requiredDeposit: 85, paymentStatus: 'PENDING', finalTotal: 585, remainingDue: 585,
    }) });
  });
});

describe('returned orders and stock', () => {
  /** An order already marked returned whose piece went back into stock. */
  const returnedOrder = () => ({
    ...order(),
    orderStatus: 'RETURNED',
    items: [{ id: 'line-1', productId: 'bag', colorVariantId: 'red', unitPrice: 500, quantity: 1, stockRestocked: true, stockReserved: false }],
  });

  it('puts the pieces back in stock when the admin chooses to restock a returned order', async () => {
    const response = await edit({ orderStatus: 'RETURNED', restockCancelledItems: true });
    expect(response.status).toBe(200);
    expect(mocks.updateVariant).toHaveBeenCalledWith({ where: { id: 'red' }, data: expect.objectContaining({ stock: { increment: 1 } }) });
    expect(mocks.updateItems).toHaveBeenCalledWith({ where: { orderId: 'order-1' }, data: { stockRestocked: true, stockReserved: false } });
    expect(mocks.updateOrder).toHaveBeenCalledWith({ where: { id: 'order-1' }, data: expect.objectContaining({ orderStatus: 'RETURNED', cancelledAt: null }) });
    // A return is not a cancellation: the WhatsApp confirmation is left alone.
    expect(mocks.cancelWhatsAppConfirmation).not.toHaveBeenCalled();
  });

  it('keeps the pieces out of stock (to restock later from Products) when the admin says no', async () => {
    const response = await edit({ orderStatus: 'RETURNED', restockCancelledItems: false });
    expect(response.status).toBe(200);
    expect(mocks.updateVariant).not.toHaveBeenCalled();
    expect(mocks.updateVariantMany).not.toHaveBeenCalled();
    expect(mocks.updateItems).toHaveBeenCalledWith({ where: { orderId: 'order-1' }, data: { stockRestocked: false, stockReserved: true } });
  });

  it('moves no stock when a returned order is then marked refunded', async () => {
    mocks.findOrder.mockResolvedValue(returnedOrder());
    const response = await edit({ orderStatus: 'REFUNDED' });
    expect(response.status).toBe(200);
    expect(mocks.updateVariant).not.toHaveBeenCalled();
    expect(mocks.updateVariantMany).not.toHaveBeenCalled();
    expect(mocks.updateItems).not.toHaveBeenCalled();
  });

  it('takes the pieces out of stock again if a restocked return is reactivated', async () => {
    mocks.findOrder.mockResolvedValue(returnedOrder());
    const response = await edit({ orderStatus: 'DELIVERED' });
    expect(response.status).toBe(200);
    expect(mocks.updateVariantMany).toHaveBeenCalledWith({ where: { id: 'red', stock: { gte: 1 } }, data: { stock: { decrement: 1 } } });
    expect(mocks.updateItems).toHaveBeenCalledWith({ where: { orderId: 'order-1' }, data: { stockRestocked: false, stockReserved: true } });
  });

  it('restocks bulk-returned orders when the admin chooses to', async () => {
    const response = await bulkStatus({ orderIds: ['order-1'], orderStatus: 'RETURNED', restockCancelledItems: true });
    expect(response.status).toBe(200);
    expect(response.data).toMatchObject({ orderStatus: 'RETURNED', restockCancelledItems: true });
    expect(mocks.updateVariant).toHaveBeenCalledWith({ where: { id: 'red' }, data: expect.objectContaining({ stock: { increment: 1 } }) });
    expect(mocks.updateItems).toHaveBeenCalledWith({ where: { orderId: 'order-1' }, data: { stockRestocked: true, stockReserved: false } });
    expect(mocks.cancelWhatsAppConfirmation).not.toHaveBeenCalled();
  });

  it('moves no stock when bulk-moving returned orders to refunded', async () => {
    mocks.findOrder.mockResolvedValue(returnedOrder());
    mocks.transaction.mockImplementation(callback => callback({
      order: { findMany: async () => [returnedOrder()], updateMany: async () => ({ count: 1 }), update: mocks.updateOrder },
      productColorVariant: { findMany: async () => [], update: mocks.updateVariant, updateMany: mocks.updateVariantMany },
      orderItem: { updateMany: mocks.updateItems },
      payment: { update: mocks.updatePayment },
      paymentVerificationEvent: { create: mocks.createVerificationEvent },
      whatsAppOrderConfirmation: { updateMany: mocks.cancelWhatsAppConfirmation },
      adminAuditLog: { create: vi.fn() },
    }));
    const response = await bulkStatus({ orderIds: ['order-1'], orderStatus: 'REFUNDED', restockCancelledItems: true });
    expect(response.status).toBe(200);
    expect(mocks.updateVariant).not.toHaveBeenCalled();
    expect(mocks.updateItems).not.toHaveBeenCalled();
  });
});
