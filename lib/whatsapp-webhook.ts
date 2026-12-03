import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getWhatsAppDeliveryStatusRank, isFinalWhatsAppDeliveryStatus } from '@/lib/whatsapp-delivery';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function statusName(status: string): string | null {
  const normalized = status.toLowerCase();
  return ['sent', 'delivered', 'read', 'failed'].includes(normalized) ? normalized : null;
}

function webhookEventKey(parts: Array<string | null>): string {
  return createHash('sha256').update(parts.join('|')).digest('hex');
}

async function saveWebhookEvent(event: {
  eventKey: string;
  eventType: string;
  messageId: string;
  status: string | null;
}) {
  await prisma.$transaction(async (tx) => {
    const inserted = await tx.whatsAppWebhookEvent.createMany({
      data: {
        eventKey: event.eventKey,
        eventType: event.eventType,
        messageId: event.messageId,
        status: event.status,
      },
      skipDuplicates: true,
    });
    if (inserted.count === 0 || !event.status) return;

    const delivery = await tx.whatsAppOrderConfirmation.findUnique({
      where: { messageId: event.messageId },
      select: { id: true, status: true },
    });
    if (!delivery) return;

    const nextStatus = event.status.toUpperCase();
    if (delivery.status === 'READ') return;
    if (delivery.status === 'DELIVERED' && nextStatus !== 'READ') return;
    if (delivery.status === 'FAILED' && nextStatus !== 'DELIVERED' && nextStatus !== 'READ') return;
    if (isFinalWhatsAppDeliveryStatus(delivery.status) && nextStatus === 'FAILED') return;
    if (nextStatus !== 'FAILED' && getWhatsAppDeliveryStatusRank(nextStatus) <= getWhatsAppDeliveryStatusRank(delivery.status)) return;

    const receivedAt = new Date();
    await tx.whatsAppOrderConfirmation.update({
      where: { id: delivery.id },
      data: {
        status: nextStatus,
        ...(nextStatus === 'DELIVERED' || nextStatus === 'READ' ? { deliveredAt: receivedAt } : {}),
        ...(nextStatus === 'READ' ? { readAt: receivedAt } : {}),
        ...(nextStatus === 'FAILED' ? { lastError: 'Meta reported a WhatsApp delivery failure.' } : {}),
      },
    });
  });
}

export async function processWhatsAppWebhookPayload(payload: unknown): Promise<void> {
  if (!isRecord(payload) || !Array.isArray(payload.entry)) return;

  for (const rawEntry of payload.entry) {
    if (!isRecord(rawEntry) || !Array.isArray(rawEntry.changes)) continue;
    const entryId = stringValue(rawEntry.id);

    for (const rawChange of rawEntry.changes) {
      if (!isRecord(rawChange) || !isRecord(rawChange.value)) continue;
      const value = rawChange.value;

      if (Array.isArray(value.messages)) {
        for (const rawMessage of value.messages) {
          if (!isRecord(rawMessage)) continue;
          const messageId = stringValue(rawMessage.id);
          if (!messageId) continue;

          await saveWebhookEvent({
            eventKey: webhookEventKey(['INBOUND_MESSAGE', entryId, messageId]),
            eventType: 'INBOUND_MESSAGE',
            messageId,
            status: null,
          });
        }
      }

      if (Array.isArray(value.statuses)) {
        for (const rawStatus of value.statuses) {
          if (!isRecord(rawStatus)) continue;
          const messageId = stringValue(rawStatus.id);
          const rawStatusName = stringValue(rawStatus.status);
          const normalizedStatus = rawStatusName ? statusName(rawStatusName) : null;
          if (!messageId || !normalizedStatus) continue;

          await saveWebhookEvent({
            eventKey: webhookEventKey([
              'MESSAGE_STATUS',
              entryId,
              messageId,
              normalizedStatus,
              stringValue(rawStatus.timestamp),
              stringValue(rawStatus.recipient_id),
            ]),
            eventType: 'MESSAGE_STATUS',
            messageId,
            status: normalizedStatus,
          });
        }
      }
    }
  }
}
