import { randomUUID } from 'node:crypto';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isWhatsAppAdminOrigin } from '@/lib/whatsapp-admin';
import { isWhatsAppConfigured, loadApprovedWhatsAppTemplates, sendWhatsAppMessage, whatsAppE164 } from '@/lib/whatsapp-meta';
import { templateFor, whatsappSettingsSchema, WHATSAPP_CONNECTION_KEY, WHATSAPP_SETTINGS_KEY, WHATSAPP_TEMPLATE_LANGUAGES } from '@/lib/whatsapp-settings';

const headers = { 'Cache-Control': 'private, no-store' };
const reply = (data: object, status = 200) => Response.json(data, { status, headers });

async function saveConnection(ok: boolean) {
  const value = JSON.stringify({ ok, at: new Date().toISOString() });
  await prisma.siteSetting.upsert({ where: { key: WHATSAPP_CONNECTION_KEY }, create: { key: WHATSAPP_CONNECTION_KEY, value }, update: { value } });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session || session.role !== 'ADMIN') return reply({ error: 'Unauthorized' }, 401);
  if (!isWhatsAppAdminOrigin(request)) return reply({ error: 'Forbidden' }, 403);
  const body = await request.json().catch(() => null);

  try {
    if (body?.action === 'connection') {
      if (!isWhatsAppConfigured()) return reply({ error: 'Configure the server-side WhatsApp credentials first.' }, 409);
      try {
        const templates = await loadApprovedWhatsAppTemplates();
        await saveConnection(true);
        return reply({ success: true, templates });
      } catch {
        await saveConnection(false);
        return reply({ error: 'Meta connection failed. Check sender and business account access in Meta.' }, 502);
      }
    }

    if (body?.action === 'test') {
      const recipient = whatsAppE164(process.env.WHATSAPP_TEST_RECIPIENT || '');
      if (!recipient || !isWhatsAppConfigured()) return reply({ error: 'Configure WhatsApp and the server-side test recipient first.' }, 409);
      const now = new Date();
      const key = 'whatsapp:last-test-attempt:v1';
      const reserved = await prisma.$executeRaw`INSERT INTO "SiteSetting" (id, key, value, "updatedAt")
        VALUES (${randomUUID()}, ${key}, 'attempted', ${now}) ON CONFLICT (key) DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"
        WHERE "SiteSetting"."updatedAt" < ${new Date(now.getTime() - 5 * 60_000)}`;
      if (!reserved) return reply({ error: 'Wait five minutes between test sends.' }, 429);
      const result = await sendWhatsAppMessage(recipient, { type: 'template', template: { name: 'hello_world', language: { code: 'en_US' } } });
      await prisma.adminAuditLog.create({ data: {
        adminEmail: session.email, action: 'WHATSAPP_TEST_MESSAGE', entityType: 'WhatsApp', detailsJson: JSON.stringify({ outcome: result.kind }),
      } });
      return result.kind === 'sent' ? reply({ success: true }) : reply({ error: result.error }, 502);
    }

    if (body?.action !== 'save') return reply({ error: 'Invalid action.' }, 400);
    const parsed = whatsappSettingsSchema.safeParse(body.settings);
    if (!parsed.success) return reply({ error: 'Check the settings and try again.' }, 400);
    const settings = parsed.data;
    if (settings.enabled) {
      if (!isWhatsAppConfigured()) return reply({ error: 'Configure the server-side WhatsApp credentials before enabling.' }, 409);
      const approved = await loadApprovedWhatsAppTemplates().catch(() => null);
      if (!approved) return reply({ error: 'Could not verify the approved templates in Meta.' }, 502);
      for (const selection of [templateFor(settings), templateFor(settings, true)]) {
        const requiredLanguages = selection.language ? [selection.language] : WHATSAPP_TEMPLATE_LANGUAGES;
        if (!selection.name || !requiredLanguages.every(language => approved.some(template => template.name === selection.name && template.language === language))) {
          return reply({ error: selection.language
            ? `The server-configured Utility template needs an approved ${selection.language} version.`
            : 'Select a compatible approved Utility template with Arabic and English (US) versions.' }, 422);
        }
      }
    }
    const value = JSON.stringify(settings);
    await prisma.$transaction(async tx => {
      await tx.siteSetting.upsert({ where: { key: WHATSAPP_SETTINGS_KEY }, create: { key: WHATSAPP_SETTINGS_KEY, value }, update: { value } });
      await tx.adminAuditLog.create({ data: {
        adminEmail: session.email, action: 'WHATSAPP_SETTINGS_UPDATED', entityType: 'WhatsApp', detailsJson: value,
      } });
    });
    return reply({ success: true });
  } catch {
    console.error(JSON.stringify({ event: 'whatsapp_admin_settings_failed' }));
    return reply({ error: 'WhatsApp settings could not complete this request.' }, 500);
  }
}
