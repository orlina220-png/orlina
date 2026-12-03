import { createHash } from 'node:crypto';
import { sendNotification, setVapidDetails } from 'web-push';
import { prisma } from './prisma';

const SUBSCRIPTION_KEY_PREFIX = 'admin-push:v1:';

export interface AdminOrderPush {
  orderId: string;
  orderNumber: string;
  customerName: string;
  finalTotal: number;
  paymentMethod: string;
}

export function getAdminPushPublicKey() {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT
    ? process.env.VAPID_PUBLIC_KEY
    : '';
}

export function adminPushSubscriptionKey(endpoint: string) {
  const hash = createHash('sha256').update(endpoint).digest('hex');
  return SUBSCRIPTION_KEY_PREFIX + hash;
}

export async function sendAdminOrderPush(order: AdminOrderPush) {
  const publicKey = getAdminPushPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    console.warn('[Admin push] Push is not configured; set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT.');
    return;
  }

  const records = await prisma.siteSetting.findMany({ where: { key: { startsWith: SUBSCRIPTION_KEY_PREFIX } } });
  if (!records.length) return;
  const subscriptions = records.map(record => ({
    key: record.key,
    ...JSON.parse(record.value) as { endpoint: string; p256dh: string; auth: string },
  }));

  setVapidDetails(subject, publicKey, privateKey);
  const payload = JSON.stringify({
    title: `New order #${order.orderNumber}`,
    body: `${order.customerName} · ${order.finalTotal} EGP · ${order.paymentMethod}`,
    url: `/admin/orders/${encodeURIComponent(order.orderId)}`,
  });

  await Promise.all(subscriptions.map(async subscription => {
    try {
      await sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload);
    } catch (error) {
      const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
        ? error.statusCode
        : undefined;
      if (statusCode === 404 || statusCode === 410) {
        await prisma.siteSetting.deleteMany({ where: { key: subscription.key } });
        return;
      }
      console.error('[Admin push] Could not deliver order notification:', {
        orderNumber: order.orderNumber,
        statusCode,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }));
}
