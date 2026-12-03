import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  update: vi.fn(),
  findMany: vi.fn(),
  send: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    whatsAppOrderConfirmation: {
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
      update: mocks.update,
    },
    whatsAppWebhookEvent: { findMany: mocks.findMany },
  },
}));
vi.mock('@/lib/whatsapp', () => ({ sendMetaWhatsAppOrderConfirmation: mocks.send }));

import { dispatchWhatsAppOrderConfirmation } from '@/lib/whatsapp-delivery';

const confirmation = (orderStatus = 'PENDING') => ({
  id: 'delivery-1',
  orderId: 'order-1',
  status: 'PENDING',
  order: {
    id: 'order-1',
    orderNumber: 'ORL-1',
    customerName: 'Test Customer',
    primaryPhone: '201012345678',
    governorateNameEn: 'Cairo',
    governorateNameAr: 'القاهرة',
    streetAddress: 'Main Street',
    buildingDetails: 'Building 1',
    city: 'Maadi',
    paymentMethod: 'COD',
    subtotal: 100,
    shippingFee: 10,
    finalTotal: 110,
    requiredDeposit: 0,
    remainingDue: 110,
    trackingToken: 'tracking-token',
    orderStatus,
    items: [],
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findUnique.mockResolvedValue(confirmation());
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.update.mockResolvedValue({});
  mocks.findMany.mockResolvedValue([]);
  mocks.send.mockResolvedValue({ success: true, messageId: 'wamid.order' });
});

describe('WhatsApp order dispatch', () => {
  it('claims and sends a confirmation once, then stores the message ID', async () => {
    await dispatchWhatsAppOrderConfirmation('order-1');

    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'delivery-1', status: 'PENDING' },
      data: expect.objectContaining({ status: 'SENDING', attempts: { increment: 1 } }),
    }));
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      orderNumber: 'ORL-1',
      finalTotal: 110,
      primaryPhone: '201012345678',
    }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'delivery-1' },
      data: expect.objectContaining({ status: 'SENT', messageId: 'wamid.order' }),
    }));
  });

  it('does not send for an order cancelled before dispatch', async () => {
    mocks.findUnique.mockResolvedValue(confirmation('CANCELLED'));

    await dispatchWhatsAppOrderConfirmation('order-1');

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'delivery-1', status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('does not send when another invocation already claimed the order', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });

    await dispatchWhatsAppOrderConfirmation('order-1');

    expect(mocks.send).not.toHaveBeenCalled();
  });
});
