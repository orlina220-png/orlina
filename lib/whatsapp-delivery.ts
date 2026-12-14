import type { WhatsAppMessage, WhatsAppOrderConfirmation } from '@prisma/client';
import { prisma, type DbTransaction } from '@/lib/prisma';
import { isWhatsAppConfigured, orderTemplate, sendWhatsAppMessage, whatsAppConfig, whatsAppE164 } from '@/lib/whatsapp-meta';
import { acceptsCustomerDecision, applyWhatsAppOrderDecision, hasUpfrontPayment, hasWhatsAppConsent, lockWhatsAppOrder } from '@/lib/whatsapp-orders';
import { getWhatsAppSettings, HOUR, templateFor, type WhatsAppSettings } from '@/lib/whatsapp-settings';

const MAX_ATTEMPTS = 5;
const ACK_WINDOW = 24 * HOUR - 5 * 60_000;
export const TEMPLATE_KINDS = ['INITIAL', 'RESEND', 'REMINDER', 'MANUAL_REMINDER'];

export async function queueOrderTemplate(tx: DbTransaction, confirmation: WhatsAppOrderConfirmation, settings: WhatsAppSettings, kind: string, key: string) {
  const template = templateFor(settings, ['REMINDER', 'MANUAL_REMINDER'].includes(kind));
  return tx.whatsAppMessage.create({ data: {
    orderId: confirmation.orderId, kind, dedupKey: key, templateName: template.name,
    language: template.language || confirmation.language || settings.defaultLanguage, category: 'UTILITY', revision: confirmation.revision,
  } });
}

export async function startWhatsAppConfirmation(tx: DbTransaction, orderId: string, phone: string, preferredLanguage: unknown, consentVersion: string) {
  const settings = await getWhatsAppSettings(tx);
  const consentPhone = whatsAppE164(phone);
  if (!settings.enabled || !consentPhone) return false;
  const now = new Date();
  const confirmation = await tx.whatsAppOrderConfirmation.create({ data: {
    orderId, status: 'QUEUED', responseStatus: 'PENDING', consentPhone, consentAt: now, consentVersion,
    language: preferredLanguage === 'ar' ? 'ar' : preferredLanguage === 'en' ? 'en_US' : settings.defaultLanguage,
    expiresAt: new Date(now.getTime() + settings.expirationHours * HOUR),
  } });
  if (!settings.automaticConfirmation) return false;
  await queueOrderTemplate(tx, confirmation, settings, 'INITIAL', `initial:${orderId}`);
  return true;
}

export async function queueCustomerAcknowledgment(tx: DbTransaction, confirmation: WhatsAppOrderConfirmation, language: string, action: 'CONFIRM' | 'CANCEL', occurredAt: Date, inboundId: string) {
  await tx.whatsAppMessage.create({ data: {
    orderId: confirmation.orderId, kind: action === 'CONFIRM' ? 'ACK_CONFIRMED' : 'ACK_CANCELLED',
    dedupKey: `ack:${inboundId}`, language, category: 'SERVICE',
    revision: confirmation.revision, replyBy: new Date(occurredAt.getTime() + ACK_WINDOW),
  } });
}

function acknowledgment(kind: string, orderNumber: string, arabic: boolean, paid: boolean) {
  if (kind === 'ACK_CONFIRMED') return arabic
    ? `تم تأكيد طلبك رقم ${orderNumber}. شكرًا لاختيارك أورلينا!`
    : `Your order #${orderNumber} has been confirmed. Thank you for choosing ORLINA!`;
  return arabic
    ? `تم إلغاء طلبك رقم ${orderNumber}.${paid ? ' سنراجع التحويل ونتواصل معك بشأن أي مبلغ مستحق.' : ''}`
    : `Your order #${orderNumber} has been cancelled.${paid ? ' We will review your transfer and contact you about any refund due.' : ''}`;
}

async function claimJob(job: WhatsAppMessage, settings: WhatsAppSettings) {
  return prisma.$transaction(async tx => {
    const order = await lockWhatsAppOrder(tx, job.orderId);
    const confirmation = order?.whatsAppConfirmation;
    if (!order || !confirmation) return null;
    const now = new Date();
    const template = TEMPLATE_KINDS.includes(job.kind);
    const allowed = template ? acceptsCustomerDecision(order, now)
      && (job.kind !== 'INITIAL' || settings.automaticConfirmation)
      && (job.kind !== 'REMINDER' || settings.automaticReminders)
      : job.replyBy && job.replyBy > now
        && confirmation.responseStatus === (job.kind === 'ACK_CONFIRMED' ? 'CONFIRMED' : 'CANCELLED');
    const where = { id: job.id, status: 'QUEUED', availableAt: { lte: now } };
    if (!settings.enabled || !allowed || !hasWhatsAppConsent(order) || confirmation.revision !== job.revision) {
      await tx.whatsAppMessage.updateMany({ where, data: { status: 'SKIPPED', lastError: 'The order or messaging settings are no longer eligible.' } });
      return null;
    }
    const claim = await tx.whatsAppMessage.updateMany({ where, data: { status: 'SENDING', attempts: { increment: 1 }, lastAttemptAt: now, lastError: null } });
    if (claim.count !== 1) return null;
    const items = template ? await tx.orderItem.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' },
      select: { productNameEn: true, productNameAr: true, colorNameEn: true, colorNameAr: true, quantity: true, unitPrice: true, subtotal: true } }) : [];
    return { order, items, recipient: confirmation.consentPhone! };
  });
}

async function dispatchJob(job: WhatsAppMessage, settings: WhatsAppSettings) {
  const claimed = await claimJob(job, settings);
  if (!claimed) return;

  const now = new Date();
  const { order, items, recipient } = claimed;
  const config = whatsAppConfig();
  const template = TEMPLATE_KINDS.includes(job.kind);
  const result = template && (!job.templateName || !/^[a-z0-9_]{1,512}$/.test(job.templateName) || !config.appSecret)
    ? { kind: 'failed' as const, error: 'Configure an approved interactive Utility template.' }
    : await sendWhatsAppMessage(recipient, template ? {
      type: 'template', template: orderTemplate(job.templateName!, job.language, { ...order, items }, job.id, config.appSecret!),
    } : {
      type: 'text', text: { body: acknowledgment(job.kind, order.orderNumber, job.language === 'ar', hasUpfrontPayment(order)) },
    }, job.id);

  if (result.kind === 'sent') {
    await prisma.$transaction(async tx => {
      // A delivery webhook may already have recorded a stronger state using the callback data.
      await tx.whatsAppMessage.updateMany({ where: { id: job.id, messageId: null, status: { in: ['SENDING', 'UNKNOWN'] } }, data: {
        status: 'SENT', messageId: result.id, sentAt: now,
      } });
      if (template) {
        await tx.whatsAppOrderConfirmation.updateMany({
          where: { orderId: job.orderId, responseStatus: 'PENDING', revision: job.revision, consentRevokedAt: null },
          data: { nextReminderAt: new Date(now.getTime() + settings.reminderHours * HOUR) },
        });
      }
    });
    return;
  }

  const delay = Math.max(60_000 * 2 ** job.attempts, result.retryAfter ?? 0);
  const retryAt = new Date(now.getTime() + Math.min(delay, 7 * 24 * HOUR));
  const retry = result.kind === 'retry' && job.attempts + 1 < MAX_ATTEMPTS
    && delay <= 7 * 24 * HOUR && (!job.replyBy || retryAt < job.replyBy);
  const status = retry ? 'QUEUED' : result.kind === 'unknown' ? 'UNKNOWN' : 'FAILED';
  await prisma.whatsAppMessage.updateMany({ where: { id: job.id, status: 'SENDING' }, data: {
    status, lastError: result.error, errorCode: result.code,
    ...(retry ? { availableAt: retryAt } : { failedAt: now }),
  } });
  console.warn(JSON.stringify({ event: 'whatsapp_dispatch_outcome', jobId: job.id, status, code: result.code }));
}

export async function dispatchWhatsAppOrderConfirmation(orderId: string, messageId?: string) {
  const job = await prisma.whatsAppMessage.findFirst({
    where: { orderId, ...(messageId && { id: messageId }), status: 'QUEUED', availableAt: { lte: new Date() } }, orderBy: { availableAt: 'asc' },
  });
  if (job) await dispatchJob(job, await getWhatsAppSettings());
}

export async function prepareDueWhatsAppOrders(settings: WhatsAppSettings, now: Date) {
  const dueDeadline = { responseStatus: 'PENDING', expiresAt: { lte: now } };
  const dueReminder = { responseStatus: 'PENDING', nextReminderAt: { lte: now }, expiresAt: { gt: now },
    reminderCount: { lt: settings.maxReminders }, consentRevokedAt: null };
  const [expired, reminders] = await Promise.all([
    prisma.whatsAppOrderConfirmation.findMany({ where: dueDeadline, orderBy: { expiresAt: 'asc' }, take: 12, select: { orderId: true } }),
    settings.enabled && settings.automaticReminders && isWhatsAppConfigured()
      ? prisma.whatsAppOrderConfirmation.findMany({ where: dueReminder, orderBy: { nextReminderAt: 'asc' }, take: 12, select: { orderId: true } }) : [],
  ]);
  const stock = new Set<string>();
  for (const { orderId } of expired) {
    const reverted = await prisma.$transaction(async tx => {
      const order = await lockWhatsAppOrder(tx, orderId);
      const confirmation = order?.whatsAppConfirmation;
      if (!order || confirmation?.responseStatus !== 'PENDING' || !confirmation.expiresAt || confirmation.expiresAt > now) return [];
      // Require delivery evidence before automatically cancelling any unanswered order.
      if (settings.enabled && settings.autoCancel && hasWhatsAppConsent(order) && !hasUpfrontPayment(order) && order.orderStatus === 'PENDING') {
        const delivered = await tx.whatsAppMessage.findFirst({ where: { orderId, kind: { in: TEMPLATE_KINDS },
          revision: confirmation.revision, deliveredAt: { lte: confirmation.expiresAt } }, select: { id: true } });
        if (delivered) {
          const result = await applyWhatsAppOrderDecision(tx, order, { action: 'CANCEL', source: 'EXPIRATION', now });
          if (result) return result.stock;
        }
      }
      await tx.whatsAppOrderConfirmation.update({ where: { orderId }, data: { responseStatus: 'EXPIRED', responseSource: 'EXPIRATION', nextReminderAt: null } });
      return [];
    });
    reverted.forEach(id => stock.add(id));
  }
  for (const { orderId } of reminders) {
    await prisma.$transaction(async tx => {
      const order = await lockWhatsAppOrder(tx, orderId);
      const confirmation = order?.whatsAppConfirmation;
      if (!order || !confirmation || !confirmation.nextReminderAt || confirmation.nextReminderAt > now
        || confirmation.reminderCount >= settings.maxReminders) return;
      await tx.whatsAppOrderConfirmation.update({ where: { orderId }, data: { nextReminderAt: null,
        ...(acceptsCustomerDecision(order, now) && { reminderCount: { increment: 1 } }) } });
      if (!acceptsCustomerDecision(order, now)) return;
      await queueOrderTemplate(tx, confirmation, settings, 'REMINDER', `reminder:${orderId}:${confirmation.reminderCount + 1}`);
    });
  }
  return stock;
}

export async function runWhatsAppJobs() {
  const now = new Date();
  const interrupted = new Date(now.getTime() - 10 * 60_000);
  // The five-minute safety sweep must still notice webhooks, retries, reminders, abandoned
  // dispatches and expirations, including when there has been no storefront traffic.
  const [due] = await prisma.$queryRaw<{ orders: boolean; queued: boolean; interrupted: boolean; retention: boolean }[]>`
    SELECT
      (EXISTS (SELECT 1 FROM "WhatsAppOrderConfirmation" WHERE "responseStatus" = 'PENDING' AND "expiresAt" <= ${now})
        OR EXISTS (SELECT 1 FROM "WhatsAppOrderConfirmation" WHERE "responseStatus" = 'PENDING'
          AND "nextReminderAt" <= ${now} AND "expiresAt" > ${now} AND "consentRevokedAt" IS NULL)) AS orders,
      EXISTS (SELECT 1 FROM "WhatsAppMessage" WHERE status = 'QUEUED' AND "availableAt" <= ${now}) AS queued,
      EXISTS (SELECT 1 FROM "WhatsAppMessage" WHERE status = 'SENDING' AND "lastAttemptAt" <= ${interrupted}) AS interrupted,
      EXISTS (SELECT 1 FROM "WhatsAppWebhookEvent" WHERE "purgeAfter" <= ${now}) AS retention`;
  const settings = due.orders || due.queued ? await getWhatsAppSettings() : null;
  const stock = due.orders && settings ? await prepareDueWhatsAppOrders(settings, now) : new Set<string>();
  if (due.interrupted) await prisma.whatsAppMessage.updateMany({ where: { status: 'SENDING', lastAttemptAt: { lte: interrupted } },
    data: { status: 'UNKNOWN', lastError: 'Dispatch was interrupted. Meta may have accepted the message.' } });
  // The retention deadline is only set for new webhook records. Historical events have no deadline.
  if (due.retention) await prisma.$executeRaw`DELETE FROM "WhatsAppWebhookEvent" WHERE id IN (
    SELECT id FROM "WhatsAppWebhookEvent" WHERE "purgeAfter" <= ${now} ORDER BY "purgeAfter" LIMIT 500
  )`;
  // Preparing orders above can itself enqueue a reminder.
  if (!settings) return stock;
  const jobs = await prisma.whatsAppMessage.findMany({ where: { status: 'QUEUED', availableAt: { lte: now } },
    orderBy: { availableAt: 'asc' }, take: 12 });
  for (const job of jobs) {
    try { await dispatchJob(job, settings); }
    catch { console.error(JSON.stringify({ event: 'whatsapp_dispatch_persistence_failed', jobId: job.id })); }
  }
  return stock;
}

// Delivered and read evidence always outranks a failure or late sent event.
export function getWhatsAppDeliveryStatusRank(status: string): number {
  return ['SENT', 'FAILED', 'DELIVERED', 'READ'].indexOf(status) + 1;
}
