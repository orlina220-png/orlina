import type { Order, WhatsAppOrderConfirmation } from '@prisma/client';
import { restoreStockForOrder } from '@/lib/inventory';
import { releasesStock } from '@/lib/order-stock-status';
import { type DbTransaction } from '@/lib/prisma';
import { whatsAppE164 } from '@/lib/whatsapp-meta';
import { getWhatsAppSettings } from '@/lib/whatsapp-settings';

export class WhatsAppOrderError extends Error {}

export async function lockWhatsAppOrder(tx: DbTransaction, orderId: string) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "orderId" FROM "WhatsAppOrderConfirmation" WHERE "orderId" = ${orderId} FOR UPDATE`;
  return tx.order.findUnique({ where: { id: orderId }, include: { whatsAppConfirmation: true } });
}

type ConfirmationOrder = Order & { whatsAppConfirmation: WhatsAppOrderConfirmation | null };
type WhatsAppRecipientOrder = Pick<Order, 'orderStatus' | 'primaryPhone'> & {
  whatsAppConfirmation: Pick<WhatsAppOrderConfirmation, 'consentAt' | 'consentRevokedAt' | 'consentPhone' | 'responseStatus'> | null;
};

export function hasUpfrontPayment(order: Pick<Order, 'paymentMethod' | 'requiredDeposit' | 'verifiedDeposit'>) {
  return order.paymentMethod !== 'COD' || order.requiredDeposit > 0 || order.verifiedDeposit > 0;
}

function paymentReady(order: Order) {
  return !hasUpfrontPayment(order) || (order.paymentStatus === 'VERIFIED' && order.verifiedDeposit >= order.requiredDeposit);
}

export function hasWhatsAppConsent(order: WhatsAppRecipientOrder) {
  const confirmation = order.whatsAppConfirmation;
  return Boolean(confirmation?.consentAt && !confirmation.consentRevokedAt && confirmation.consentPhone
    && confirmation.consentPhone === whatsAppE164(order.primaryPhone));
}

export function acceptsCustomerDecision(order: ConfirmationOrder, now: Date) {
  const confirmation = order.whatsAppConfirmation;
  return confirmation?.responseStatus === 'PENDING' && Boolean(confirmation.expiresAt && confirmation.expiresAt > now)
    && order.orderStatus === 'PENDING' && hasWhatsAppConsent(order);
}

export function canResendWhatsAppConfirmation(order: WhatsAppRecipientOrder) {
  const status = order.whatsAppConfirmation?.responseStatus;
  return order.orderStatus === 'PENDING' && (status === 'PENDING' || status === 'EXPIRED') && hasWhatsAppConsent(order);
}

export function whatsappResendUnavailable(order: WhatsAppRecipientOrder, enabled: boolean) {
  const confirmation = order.whatsAppConfirmation;
  if (!confirmation?.consentAt || !confirmation.consentPhone) return 'WhatsApp permission was not recorded for this order.';
  if (confirmation.consentRevokedAt) return 'The customer withdrew WhatsApp permission.';
  if (!hasWhatsAppConsent(order)) return 'WhatsApp permission is for a different phone number.';
  if (!enabled) return 'WhatsApp messaging is disabled.';
  if (!canResendWhatsAppConfirmation(order)) return 'Available for pending orders awaiting confirmation.';
  return '';
}

/** Existing edit and bulk routes call this after claiming the order revision. */
export async function guardShippingTransition(tx: DbTransaction, order: ConfirmationOrder, nextStatus: string) {
  if (!['SHIPPED', 'DELIVERED'].includes(nextStatus) || nextStatus === order.orderStatus) return;
  if (nextStatus === 'SHIPPED' && releasesStock(order.orderStatus)) throw new WhatsAppOrderError('Reactivate this order before starting fulfillment.');
  if (order.orderStatus === 'CANCELLED') throw new WhatsAppOrderError('Reactivate this order before starting fulfillment.');
  if (!order.whatsAppConfirmation?.consentAt || order.orderStatus === 'SHIPPED') return;
  if (!paymentReady(order)) throw new WhatsAppOrderError('Verify the required payment before dispatch.');
  if (order.whatsAppConfirmation.responseStatus === 'CONFIRMED') return;
  if (!(await getWhatsAppSettings(tx)).allowUnconfirmedShipping) {
    throw new WhatsAppOrderError('Confirm this order before starting fulfillment.');
  }
}

export async function syncAdminOrderConfirmation(tx: DbTransaction, order: ConfirmationOrder, status: string, detailsChanged = false) {
  const confirmation = order.whatsAppConfirmation;
  if (!confirmation?.consentAt && status === 'CANCELLED' && order.orderStatus !== 'CANCELLED') {
    await tx.whatsAppOrderConfirmation.updateMany({ where: { orderId: order.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  }
  if (!confirmation || (!confirmation.consentAt && confirmation.responseStatus === 'NOT_REQUESTED')) return;
  const now = new Date();
  const result = status === order.orderStatus ? null
    : releasesStock(status) ? 'CANCELLED'
    : status === 'CONFIRMED' ? 'CONFIRMED'
    : ['SHIPPED', 'DELIVERED', 'PENDING'].includes(status) ? 'EXPIRED'
    : null;
  if (result && result !== confirmation.responseStatus && !(result === 'EXPIRED' && confirmation.responseStatus === 'CONFIRMED' && status !== 'PENDING')) {
    await tx.whatsAppOrderConfirmation.update({ where: { orderId: order.id }, data: {
      responseStatus: result, responseSource: 'ADMIN', nextReminderAt: null, revision: { increment: 1 },
      ...(result === 'CONFIRMED' && { confirmedAt: now }),
      ...(result === 'CANCELLED' && { cancelledAt: now }),
    } });
  } else if (detailsChanged) {
    await tx.whatsAppOrderConfirmation.update({ where: { orderId: order.id }, data: { revision: { increment: 1 } } });
  }
}

export async function applyWhatsAppOrderDecision(tx: DbTransaction, order: ConfirmationOrder, input: {
  action: 'CONFIRM' | 'CANCEL'; source: 'WHATSAPP' | 'ADMIN' | 'EXPIRATION'; adminEmail?: string; now: Date;
}) {
  const { action, source, now } = input;
  const confirmation = order.whatsAppConfirmation;
  const active = ['PENDING', 'CONFIRMED'].includes(order.orderStatus);
  if (!active || (action === 'CONFIRM' && (order.orderStatus !== 'PENDING' || confirmation?.responseStatus === 'CONFIRMED'))
    || (source === 'WHATSAPP' && !acceptsCustomerDecision(order, now))) return null;

  let stock: string[] = [];
  if (action === 'CANCEL') {
    const restored = await restoreStockForOrder(order.id, source === 'EXPIRATION' ? 'WhatsApp confirmation expired'
      : source === 'WHATSAPP' ? 'Cancelled by customer on WhatsApp' : 'Cancelled by administrator', tx);
    if (!restored) return null;
    stock = restored;
  } else {
    await tx.order.update({ where: { id: order.id }, data: {
      orderStatus: paymentReady(order) ? 'CONFIRMED' : 'PENDING',
      updatedAt: new Date(Math.max(now.getTime(), order.updatedAt.getTime() + 1)),
    } });
  }

  const responseStatus = action === 'CONFIRM' ? 'CONFIRMED' : 'CANCELLED';
  const data = {
    responseStatus, responseSource: source, nextReminderAt: null,
    ...(source === 'WHATSAPP' && { customerResponse: action }),
    ...(action === 'CONFIRM' ? { confirmedAt: now } : { cancelledAt: now }),
  };
  await tx.whatsAppOrderConfirmation.upsert({ where: { orderId: order.id }, create: { orderId: order.id, ...data }, update: data });

  const refundReview = action === 'CANCEL' && hasUpfrontPayment(order);
  await tx.adminAuditLog.create({ data: {
    adminEmail: input.adminEmail || 'system@orlina.internal',
    action: `ORDER_${responseStatus}`, entityType: 'Order', entityId: order.id,
    detailsJson: JSON.stringify({ source, previousOrderStatus: order.orderStatus, refundReview }),
  } });
  if (source !== 'ADMIN' || refundReview) {
    await tx.notification.create({ data: {
      orderId: order.id, type: refundReview ? 'WHATSAPP_REFUND_REVIEW' : `WHATSAPP_${responseStatus}`,
      titleEn: `Order #${order.orderNumber} ${responseStatus.toLowerCase()}`,
      titleAr: `الطلب رقم ${order.orderNumber}`,
      messageEn: refundReview ? 'Review the transfer and arrange any refund due under the existing payment policy.'
        : source === 'EXPIRATION' ? 'The WhatsApp confirmation expired.' : 'The customer responded on WhatsApp.',
      messageAr: refundReview ? 'راجعي التحويل وأعيدي المبلغ المستحق وفق سياسة الدفع.'
        : source === 'EXPIRATION' ? 'انتهت صلاحية تأكيد واتساب.' : 'تم تسجيل رد العميل على واتساب.',
    } });
  }
  return { stock, refundReview };
}
