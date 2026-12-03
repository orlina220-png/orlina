import { prisma } from '@/lib/prisma';
import { sendMetaWhatsAppOrderConfirmation } from '@/lib/whatsapp';

const finalDeliveryStatuses = new Set(['DELIVERED', 'READ', 'FAILED']);

export async function dispatchWhatsAppOrderConfirmation(orderId: string): Promise<void> {
  const confirmation = await prisma.whatsAppOrderConfirmation.findUnique({
    where: { orderId },
    include: { order: { include: { items: true } } },
  });

  if (!confirmation || confirmation.status !== 'PENDING') return;

  if (confirmation.order.orderStatus === 'CANCELLED') {
    await prisma.whatsAppOrderConfirmation.updateMany({
      where: { id: confirmation.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    return;
  }

  const claim = await prisma.whatsAppOrderConfirmation.updateMany({
    where: { id: confirmation.id, status: 'PENDING' },
    data: {
      status: 'SENDING',
      attempts: { increment: 1 },
      lastAttemptAt: new Date(),
      lastError: null,
    },
  });
  if (claim.count !== 1) return;

  const order = confirmation.order;
  const result = await sendMetaWhatsAppOrderConfirmation({
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    primaryPhone: order.primaryPhone,
    governorateNameEn: order.governorateNameEn,
    governorateNameAr: order.governorateNameAr,
    streetAddress: order.streetAddress,
    buildingDetails: order.buildingDetails,
    city: order.city,
    paymentMethod: order.paymentMethod,
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    remainingDue: order.remainingDue,
    trackingToken: order.trackingToken,
    items: order.items.map((item) => ({
      productNameEn: item.productNameEn,
      productNameAr: item.productNameAr,
      colorNameEn: item.colorNameEn,
      colorNameAr: item.colorNameAr,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
    })),
  });

  if (result.success && result.messageId) {
    const earlyStatuses = await prisma.whatsAppWebhookEvent.findMany({
      where: {
        messageId: result.messageId,
        status: { in: ['sent', 'delivered', 'read', 'failed'] },
      },
      select: { status: true },
    });
    const webhookStatuses = new Set(earlyStatuses.map((event) => event.status));
    const status = webhookStatuses.has('read')
      ? 'READ'
      : webhookStatuses.has('delivered')
      ? 'DELIVERED'
      : webhookStatuses.has('failed')
      ? 'FAILED'
      : 'SENT';
    const sentAt = new Date();

    await prisma.whatsAppOrderConfirmation.update({
      where: { id: confirmation.id },
      data: {
        status,
        messageId: result.messageId,
        sentAt,
        ...(status === 'DELIVERED' || status === 'READ' ? { deliveredAt: sentAt } : {}),
        ...(status === 'READ' ? { readAt: sentAt } : {}),
        lastError: status === 'FAILED' ? 'Meta reported a WhatsApp delivery failure.' : null,
      },
    });
    return;
  }

  const status = result.outcome === 'UNKNOWN' ? 'UNKNOWN' : 'FAILED';
  await prisma.whatsAppOrderConfirmation.update({
    where: { id: confirmation.id },
    data: {
      status,
      lastError: result.errorCode
        ? `WhatsApp API error code ${result.errorCode}`
        : result.error ?? 'WhatsApp message could not be sent.',
    },
  });
  console.error('[WhatsApp Cloud API] Order confirmation dispatch failed', {
    orderId,
    status,
    errorCode: result.errorCode,
  });
}

export function getWhatsAppDeliveryStatusRank(status: string): number {
  switch (status) {
    case 'SENT':
      return 1;
    case 'DELIVERED':
      return 2;
    case 'READ':
      return 3;
    default:
      return 0;
  }
}

export function isFinalWhatsAppDeliveryStatus(status: string): boolean {
  return finalDeliveryStatuses.has(status);
}
