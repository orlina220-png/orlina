import { z } from 'zod';
import { prisma, type DbTransaction } from '@/lib/prisma';

export const WHATSAPP_SETTINGS_KEY = 'whatsapp:order-confirmation:v1';
export const WHATSAPP_WEBHOOK_HEALTH_KEY = 'whatsapp:last-signed-event:v1';
export const WHATSAPP_CONNECTION_KEY = 'whatsapp:last-connection-check:v1';
export const REMINDER_HOURS = [1, 3, 6, 12, 24] as const;
export const HOUR = 60 * 60 * 1000;
export const CONSENT_VERSION = 'checkout-whatsapp-v1';
export const WHATSAPP_TEMPLATE_LANGUAGES = ['ar', 'en_US'] as const;

export const templateNameSchema = z.string().max(512).regex(/^[a-z0-9_]*$/);
export const whatsappSettingsSchema = z.object({
  enabled: z.boolean(),
  automaticConfirmation: z.boolean(),
  automaticReminders: z.boolean(),
  reminderHours: z.literal(REMINDER_HOURS),
  maxReminders: z.number().int().min(0).max(5),
  expirationHours: z.number().int().min(1).max(168),
  autoCancel: z.boolean(),
  allowUnconfirmedShipping: z.boolean(),
  defaultLanguage: z.enum(WHATSAPP_TEMPLATE_LANGUAGES),
  templateName: templateNameSchema,
  reminderTemplateName: templateNameSchema,
}).strict();

export type WhatsAppSettings = z.infer<typeof whatsappSettingsSchema>;

const defaults: WhatsAppSettings = {
  enabled: false,
  automaticConfirmation: true,
  automaticReminders: false,
  reminderHours: 3,
  maxReminders: 2,
  expirationHours: 24,
  autoCancel: false,
  allowUnconfirmedShipping: false,
  defaultLanguage: 'ar',
  templateName: '',
  reminderTemplateName: '',
};

export function configuredTemplate() {
  return process.env.WHATSAPP_TEMPLATE_NAME || process.env.META_WHATSAPP_TEMPLATE_NAME || '';
}

export function parseWhatsAppSettings(value?: string): WhatsAppSettings {
  if (value) {
    try {
      const parsed = whatsappSettingsSchema.safeParse({ ...defaults, ...JSON.parse(value) });
      if (parsed.success) return parsed.data;
    } catch {
      console.warn(JSON.stringify({ event: 'whatsapp_settings_invalid' }));
    }
  }
  return defaults;
}

export async function getWhatsAppSettings(db: Pick<DbTransaction, 'siteSetting'> = prisma): Promise<WhatsAppSettings> {
  const setting = await db.siteSetting.findUnique({ where: { key: WHATSAPP_SETTINGS_KEY }, select: { value: true } });
  return parseWhatsAppSettings(setting?.value);
}

export function templateFor(settings: WhatsAppSettings, reminder = false) {
  const fallback = configuredTemplate();
  const name = (reminder && settings.reminderTemplateName) || settings.templateName || fallback;
  const configuredLanguage = process.env.WHATSAPP_TEMPLATE_LANGUAGE || process.env.META_WHATSAPP_TEMPLATE_LANGUAGE;
  const language = name && name === fallback
    ? WHATSAPP_TEMPLATE_LANGUAGES.find(code => code === configuredLanguage)
    : undefined;
  return { name, language };
}
