import { createHash, createHmac, randomUUID } from 'node:crypto';
import { prisma, type DbTransaction } from '@/lib/prisma';
import { getWhatsAppDeliveryStatusRank, queueCustomerAcknowledgment, TEMPLATE_KINDS } from '@/lib/whatsapp-delivery';
import { buttonPayload, secretsEqual, whatsAppConfig } from '@/lib/whatsapp-meta';
import { acceptsCustomerDecision, applyWhatsAppOrderDecision, lockWhatsAppOrder } from '@/lib/whatsapp-orders';
import { getWhatsAppSettings, HOUR, WHATSAPP_WEBHOOK_HEALTH_KEY } from '@/lib/whatsapp-settings';

type Fields = Record<string, unknown>;
const asFields = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const list = (value: unknown) => Array.isArray(value) ? value.map(asFields) : [];
const str = (value: unknown) => typeof value === 'string' && value.length <= 512 ? value : '';
const digits = (value: unknown) => /^[1-9]\d{7,14}$/.test(str(value)) ? `+${value}` : '';
const RETENTION = 30 * 24 * HOUR;

function scopedUserHash(value: unknown, secret: string) {
  const id = str(value);
  return /^[A-Z]{2}\.[a-zA-Z0-9]{1,128}$/.test(id)
    ? createHmac('sha256', secret).update(`orlina-whatsapp-recipient-v1:${id}`).digest('hex') : '';
}

function eventTime(timestamp: unknown, now: Date) {
  const value = str(timestamp);
  if (!/^\d{1,11}$/.test(value)) return null;
  const time = Number(value) * 1000;
  return time >= now.getTime() - 8 * 24 * HOUR && time <= now.getTime() + 5 * 60_000 ? new Date(time) : null;
}

async function recordEvent(tx: DbTransaction, input: { eventType: string; messageId: string; status?: string; occurredAt: Date }) {
  const { eventType, messageId, status, occurredAt } = input;
  const key = JSON.stringify([eventType, messageId, status, status ? occurredAt.getTime() : null]);
  const eventKey = createHash('sha256').update(key).digest('hex');
  const inserted = await tx.whatsAppWebhookEvent.createMany({ data: { ...input, eventKey, purgeAfter: new Date(Date.now() + RETENTION) }, skipDuplicates: true });
  return inserted.count === 1;
}

async function ingestStatus(value: Fields, occurredAt: Date, secret: string) {
  const messageId = str(value.id);
  const status = str(value.status).toUpperCase();
  const recipient = digits(value.recipient_id);
  if (!messageId || !getWhatsAppDeliveryStatusRank(status)) return;
  const callback = str(value.biz_opaque_callback_data);
  const pricing = asFields(value.pricing);
  const pricingType = ['regular', 'free_customer_service', 'free_entry_point', 'free_group_customer_service'].includes(str(pricing.type)) ? str(pricing.type) : undefined;
  const recipientUserHash = scopedUserHash(value.recipient_user_id, secret);
  const rawCode = list(value.errors)[0]?.code;
  const errorCode = typeof rawCode === 'number' && Number.isSafeInteger(rawCode) ? String(rawCode) : null;

  await prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "WhatsAppMessage" WHERE "messageId" = ${messageId}
      OR (id = ${callback} AND "messageId" IS NULL AND status IN ('SENDING', 'UNKNOWN')) FOR UPDATE`;
    if (rows.length === 1) {
      const job = await tx.whatsAppMessage.findUniqueOrThrow({ where: { id: rows[0].id }, include: { confirmation: true } });
      if (recipient ? job.confirmation.consentPhone !== recipient : !job.messageId) return;
      if (!(await recordEvent(tx, { eventType: 'MESSAGE_STATUS', messageId, status, occurredAt }))) return;
      const higherStatus = getWhatsAppDeliveryStatusRank(status) >= getWhatsAppDeliveryStatusRank(job.status);
      const delivery = status === 'DELIVERED' || status === 'READ';
      const earlier = (date: Date | null) => !date || occurredAt < date ? occurredAt : date;
      await tx.whatsAppMessage.update({ where: { id: job.id }, data: {
        messageId,
        ...(higherStatus && { status, errorCode, lastError: status === 'FAILED' ? 'Meta reported a delivery failure.' : null }),
        ...(status === 'SENT' ? { sentAt: earlier(job.sentAt) } : { sentAt: job.sentAt ?? occurredAt }),
        ...(delivery && { deliveredAt: earlier(job.deliveredAt) }),
        ...(status === 'READ' && { readAt: earlier(job.readAt) }),
        ...(status === 'FAILED' && { failedAt: earlier(job.failedAt) }),
        ...(pricingType && (delivery || !job.pricingType) && { pricingType }),
        ...(recipient && recipientUserHash && !job.recipientUserHash && { recipientUserHash }),
      } });
      if (TEMPLATE_KINDS.includes(job.kind) && ((!job.messageId && status !== 'FAILED') || (job.status === 'FAILED' && delivery))) {
        const settings = await getWhatsAppSettings(tx);
        await tx.whatsAppOrderConfirmation.updateMany({
          where: { orderId: job.orderId, responseStatus: 'PENDING', revision: job.revision, nextReminderAt: null, consentRevokedAt: null },
          data: { nextReminderAt: new Date(Math.max(occurredAt.getTime(), job.lastAttemptAt?.getTime() ?? 0) + settings.reminderHours * HOUR) },
        });
      }
      return;
    }
    // Earlier releases saved one delivery record directly on the order confirmation.
    const legacyRows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "WhatsAppOrderConfirmation" WHERE "messageId" = ${messageId} FOR UPDATE`;
    if (legacyRows.length !== 1) return;
    const legacy = await tx.whatsAppOrderConfirmation.findUniqueOrThrow({ where: { id: legacyRows[0].id } });
    if (!(await recordEvent(tx, { eventType: 'MESSAGE_STATUS', messageId, status, occurredAt }))) return;
    if (getWhatsAppDeliveryStatusRank(status) <= getWhatsAppDeliveryStatusRank(legacy.status)) return;
    const delivered = status === 'DELIVERED' || status === 'READ';
    await tx.whatsAppOrderConfirmation.update({ where: { id: legacy.id }, data: {
      status, ...(delivered && { deliveredAt: legacy.deliveredAt ?? occurredAt }),
      ...(status === 'READ' && { readAt: occurredAt }),
      lastError: status === 'FAILED' ? 'Meta reported a delivery failure.' : null,
    } });
  });
}

async function ingestMessage(value: Fields, occurredAt: Date, now: Date, secret: string) {
  const messageId = str(value.id);
  const sender = digits(value.from);
  const senderHash = scopedUserHash(value.from_user_id, secret);
  if (!messageId || (!sender && !senderHash)) return [];
  const payload = value.type === 'button' ? str(asFields(value.button).payload)
    : value.type === 'interactive' ? str(asFields(asFields(value.interactive).button_reply).id) : '';
  const context = str(asFields(value.context).id);
  const stop = value.type === 'text' && /^(stop|unsubscribe|إيقاف|ايقاف|إلغاء الاشتراك|الغاء الاشتراك)$/i.test(str(asFields(value.text).body).trim());
  if (stop) {
    await prisma.$transaction(async tx => {
      if (!(await recordEvent(tx, { eventType: 'OPT_OUT', messageId, occurredAt }))) return;
      const recipients = sender ? [sender] : (await tx.whatsAppOrderConfirmation.findMany({
        where: { messages: { some: { recipientUserHash: senderHash } } }, select: { consentPhone: true }, distinct: ['consentPhone'],
      })).flatMap(confirmation => confirmation.consentPhone ?? []);
      await tx.whatsAppOrderConfirmation.updateMany({ where: { consentPhone: { in: recipients }, consentAt: { lte: new Date(occurredAt.getTime() + 999) }, consentRevokedAt: null },
        data: { consentRevokedAt: now, nextReminderAt: null } });
    });
    return [];
  }
  const jobId = /^([a-z0-9]{15,45})\.[a-zA-Z0-9_-]{43}$/.exec(payload)?.[1];
  if (!jobId || !context) return [];
  const action = (['CONFIRM', 'CANCEL'] as const).find(candidate => secretsEqual(payload, buttonPayload(secret, jobId, candidate)));
  if (!action) return [];

  return prisma.$transaction(async tx => {
    const job = await tx.whatsAppMessage.findUnique({ where: { id: jobId }, select: { orderId: true } });
    if (!job) return [];
    const order = await lockWhatsAppOrder(tx, job.orderId);
    const confirmation = order?.whatsAppConfirmation;
    if (!order || !confirmation || (sender && sender !== confirmation.consentPhone) || !acceptsCustomerDecision(order, now)) return [];
    const sent = await tx.whatsAppMessage.findUniqueOrThrow({ where: { id: jobId } });
    if (!TEMPLATE_KINDS.includes(sent.kind) || sent.revision !== confirmation.revision
      || !sent.lastAttemptAt || occurredAt.getTime() + 60_000 < sent.lastAttemptAt.getTime()) return [];
    // If Meta responds before the sender persisted its message ID, ask Meta to redeliver the reply.
    if (!sent.messageId && ['SENDING', 'UNKNOWN'].includes(sent.status)) throw new Error('Message context is still being reconciled.');
    if (sent.messageId !== context) return [];
    if (!sender) {
      // Meta may omit the phone for a user with a username. The signed status binds
      // the scoped user ID to the original, verified recipient before it authorizes any reply.
      if (!sent.recipientUserHash) throw new Error('Message recipient is still being reconciled.');
      if (!secretsEqual(senderHash, sent.recipientUserHash)) return [];
    }
    if (!(await getWhatsAppSettings(tx)).enabled) return [];
    if (!(await recordEvent(tx, { eventType: 'ORDER_BUTTON', messageId, occurredAt }))) return [];
    const result = await applyWhatsAppOrderDecision(tx, order, { action, source: 'WHATSAPP', now });
    if (!result) return [];
    if (now.getTime() - occurredAt.getTime() < 23 * HOUR) {
      await queueCustomerAcknowledgment(tx, confirmation, sent.language, action, occurredAt, messageId);
    }
    return result.stock;
  });
}

export async function processWhatsAppWebhookPayload(payload: unknown) {
  const config = whatsAppConfig();
  const body = asFields(payload);
  const now = new Date();
  const stock = new Set<string>();
  if (body.object !== 'whatsapp_business_account' || !config.businessId || !config.phoneId || !config.appSecret) return stock;
  let verifiedAccount = false;
  for (const entry of list(body.entry)) {
    if (entry.id !== config.businessId) continue;
    for (const change of list(entry.changes)) {
      const value = asFields(change.value);
      if (change.field !== 'messages' || asFields(value.metadata).phone_number_id !== config.phoneId) continue;
      verifiedAccount = true;
      for (const status of list(value.statuses)) {
        const occurredAt = eventTime(status.timestamp, now);
        if (occurredAt) await ingestStatus(status, occurredAt, config.appSecret);
      }
      for (const message of list(value.messages)) {
        const occurredAt = eventTime(message.timestamp, now);
        if (!occurredAt) continue;
        const changed = await ingestMessage(message, occurredAt, now, config.appSecret);
        changed.forEach(id => stock.add(id));
      }
    }
  }
  if (verifiedAccount) {
    await prisma.$executeRaw`INSERT INTO "SiteSetting" (id, key, value, "updatedAt")
      VALUES (${randomUUID()}, ${WHATSAPP_WEBHOOK_HEALTH_KEY}, ${now.toISOString()}, ${now})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = EXCLUDED."updatedAt"
      WHERE "SiteSetting"."updatedAt" < ${new Date(now.getTime() - 60_000)}`;
  }
  return stock;
}
