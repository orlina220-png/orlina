import { prisma } from '@/lib/prisma';
import { isWhatsAppConfigured } from '@/lib/whatsapp-meta';
import { HOUR, WHATSAPP_CONNECTION_KEY, WHATSAPP_WEBHOOK_HEALTH_KEY } from '@/lib/whatsapp-settings';

export function isWhatsAppAdminOrigin(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const url = new URL(request.url);
  const host = request.headers.get('host');
  return origin === url.origin || Boolean(host && origin === `${url.protocol}//${host}`);
}

export const whatsAppDate = (value: Date | string | null | undefined) => value
  ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(value)) : '—';

export const whatsAppLabel = (value?: string | null) => ({ PENDING: 'Pending confirmation', NOT_REQUESTED: 'Not requested',
  WHATSAPP: 'WhatsApp', EXPIRED: 'Confirmation expired', UNKNOWN: 'Awaiting delivery evidence' }[value ?? '']
  || (value ? value.toLowerCase().replaceAll('_', ' ').replace(/^./, character => character.toUpperCase()) : '—'));

export async function getWhatsAppHealth() {
  const records = await prisma.siteSetting.findMany({ where: { key: { in: [WHATSAPP_WEBHOOK_HEALTH_KEY, WHATSAPP_CONNECTION_KEY] } }, select: { key: true, value: true } });
  const timestamp = records.find(row => row.key === WHATSAPP_WEBHOOK_HEALTH_KEY)?.value;
  const webhookAt = timestamp && Number.isFinite(Date.parse(timestamp)) ? timestamp : null;
  let connection: { ok: boolean; at: string } | null = null;
  try {
    const parsed = JSON.parse(records.find(row => row.key === WHATSAPP_CONNECTION_KEY)?.value || 'null');
    if (parsed && typeof parsed.ok === 'boolean' && typeof parsed.at === 'string' && Number.isFinite(Date.parse(parsed.at))) connection = parsed;
  } catch { /* A new connection check replaces invalid health data. */ }
  return { configured: isWhatsAppConfigured(), webhookAt, connection };
}

export type WhatsAppHealth = Awaited<ReturnType<typeof getWhatsAppHealth>>;

export async function getWhatsAppSummary() {
  const since = new Date(Date.now() - 30 * 24 * HOUR);
  const [[messages], [orders], [legacy]] = await Promise.all([
    prisma.$queryRaw<{ sent: number; delivered: number; read: number; failed: number; billed: number }[]>`
      SELECT count("sentAt")::int AS sent, count("deliveredAt")::int AS delivered, count("readAt")::int AS read,
        count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
        count(*) FILTER (WHERE "deliveredAt" IS NOT NULL AND "pricingType" = 'regular')::int AS billed
      FROM "WhatsAppMessage" WHERE "createdAt" >= ${since}`,
    prisma.$queryRaw<{ eligible: number; confirmed: number; cancelled: number; pending: number; averageMinutes: number | null }[]>`
      SELECT count(*) FILTER (WHERE "consentAt" >= ${since})::int AS eligible,
        count(*) FILTER (WHERE "consentAt" >= ${since} AND "responseStatus" = 'CONFIRMED')::int AS confirmed,
        count(*) FILTER (WHERE "consentAt" >= ${since} AND "responseStatus" = 'CANCELLED')::int AS cancelled,
        count(*) FILTER (WHERE "responseStatus" = 'PENDING' AND "expiresAt" > now() AT TIME ZONE 'UTC')::int AS pending,
        avg(extract(epoch FROM "confirmedAt" - "consentAt") / 60) FILTER (WHERE "consentAt" >= ${since} AND "responseStatus" = 'CONFIRMED')::float8 AS "averageMinutes"
      FROM "WhatsAppOrderConfirmation" WHERE "consentAt" IS NOT NULL`,
    prisma.$queryRaw<{ sent: number; delivered: number; read: number; failed: number }[]>`
      SELECT count("sentAt")::int AS sent, count("deliveredAt")::int AS delivered, count("readAt")::int AS read,
        count(*) FILTER (WHERE status = 'FAILED')::int AS failed
      FROM "WhatsAppOrderConfirmation" WHERE "consentAt" IS NULL AND "createdAt" >= ${since}`,
  ]);
  return { ...orders, ...messages, sent: messages.sent + legacy.sent, delivered: messages.delivered + legacy.delivered,
    read: messages.read + legacy.read, failed: messages.failed + legacy.failed };
}

export function getWhatsAppActivity() {
  return prisma.whatsAppMessage.findMany({ take: 25, orderBy: { createdAt: 'desc' }, select: {
    id: true, kind: true, status: true, templateName: true, createdAt: true, lastError: true,
    confirmation: { select: { order: { select: { id: true, orderNumber: true } } } },
  } });
}
