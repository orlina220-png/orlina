import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { formatEgyptianPhoneForMeta, type WhatsAppOrderPayload } from '@/lib/whatsapp';

export function whatsAppConfig() {
  return {
    token: process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_WHATSAPP_TOKEN,
    phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.META_WHATSAPP_PHONE_NUMBER_ID,
    businessId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID,
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || process.env.META_WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN,
    appSecret: process.env.WHATSAPP_APP_SECRET || process.env.META_WHATSAPP_APP_SECRET,
    version: process.env.WHATSAPP_API_VERSION || process.env.META_WHATSAPP_API_VERSION || 'v27.0',
  };
}

export function isWhatsAppConfigured(config = whatsAppConfig()) {
  return Boolean(config.token && config.appSecret && config.verifyToken && config.phoneId?.match(/^\d+$/)
    && config.businessId?.match(/^\d+$/) && /^v\d+\.\d+$/.test(config.version));
}

export function secretsEqual(left: string, right: string) {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(left), hash(right));
}

export function whatsAppE164(value: string) {
  if (!/^\+?[\d\s().-]+$/.test(value.trim())) return '';
  const digits = formatEgyptianPhoneForMeta(value);
  return digits ? '+' + digits : '';
}

type ButtonAction = 'CONFIRM' | 'CANCEL';

export function buttonPayload(secret: string, jobId: string, action: ButtonAction) {
  const digest = createHmac('sha256', secret).update(`orlina-whatsapp-button-v1:${jobId}:${action}`).digest('base64url');
  return `${jobId}.${digest}`;
}

function parameter(value: string, limit: number) {
  return Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, limit).join('') || '—';
}

type TemplateOrder = Pick<WhatsAppOrderPayload, 'items' | 'orderNumber' | 'customerName' | 'finalTotal' | 'paymentMethod' | 'streetAddress' | 'buildingDetails' | 'city' | 'governorateNameAr' | 'governorateNameEn'>;

export function orderTemplate(templateName: string, language: string, order: TemplateOrder, jobId: string, secret: string) {
  const arabic = language === 'ar';
  const products = order.items.map(item => {
    const product = arabic ? item.productNameAr || item.productNameEn : item.productNameEn;
    const color = arabic ? item.colorNameAr || item.colorNameEn : item.colorNameEn;
    return `${product} (${color}) ×${item.quantity}`;
  });
  const productSummary = products.reduce((summary, product) => `${summary}${summary ? ', ' : ''}${product}`, '');
  const paymentLabels: Record<string, [string, string]> = {
    COD: ['Cash on delivery', 'الدفع عند الاستلام'],
    INSTAPAY: ['InstaPay', 'إنستاباي'],
    WALLET: ['Mobile wallet', 'محفظة إلكترونية'],
  };
  const address = [order.streetAddress, order.buildingDetails, order.city, arabic ? order.governorateNameAr : order.governorateNameEn].filter(Boolean).join(', ');
  const parameters = [
    parameter(order.customerName, 75),
    parameter(order.orderNumber, 40),
    Array.from(productSummary).length > 260 ? parameter(productSummary, 259) + '…' : parameter(productSummary, 260),
    order.finalTotal.toFixed(2),
    paymentLabels[order.paymentMethod]?.[arabic ? 1 : 0] || parameter(order.paymentMethod, 30),
    Array.from(address).length > 260 ? parameter(address, 259) + '…' : parameter(address, 260),
  ];
  return {
    name: templateName,
    language: { code: language },
    components: [
      { type: 'body', parameters: parameters.map(text => ({ type: 'text', text })) },
      ...(['CONFIRM', 'CANCEL'] as const).map((action, index) => ({
        type: 'button', sub_type: 'quick_reply', index: String(index),
        parameters: [{ type: 'payload', payload: buttonPayload(secret, jobId, action) }],
      })),
    ],
  };
}

type SendResult = { kind: 'sent'; id: string } | { kind: 'retry' | 'failed' | 'unknown'; error: string; code?: string; retryAfter?: number };

const throttleCodes = new Set(['4', '17', '32', '613', '80007', '130429', '131056']);

export async function sendWhatsAppMessage(to: string, body: Record<string, unknown>, jobId?: string): Promise<SendResult> {
  const config = whatsAppConfig();
  if (!isWhatsAppConfigured(config)) return { kind: 'failed', error: 'WhatsApp API configuration is incomplete.' };
  try {
    const response = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), ...body,
        ...(jobId && { biz_opaque_callback_data: jobId }) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const data = await response.json().catch(() => null);
    const id = data?.messages?.[0]?.id;
    if (response.ok && typeof id === 'string' && id.length > 0 && id.length <= 512) return { kind: 'sent', id };
    const code = Number.isSafeInteger(data?.error?.code) ? String(data.error.code) : undefined;
    const error = `Meta returned HTTP ${response.status}${code ? ` (code ${code})` : ''}.`;
    if (response.status === 429 || (code && throttleCodes.has(code) && response.status < 500)) {
      const header = response.headers.get('retry-after');
      const delay = header && /^\d+$/.test(header) ? Number(header) * 1000 : header ? Date.parse(header) - Date.now() : 0;
      return { kind: 'retry', error, code, retryAfter: Number.isFinite(delay) ? Math.max(0, delay) : 0 };
    }
    if (response.ok || response.status === 408 || response.status >= 500) return { kind: 'unknown', error: 'Meta message acceptance could not be determined.', code };
    return { kind: 'failed', error, code };
  } catch {
    return { kind: 'unknown', error: 'Meta message acceptance could not be determined.' };
  }
}

export async function loadApprovedWhatsAppTemplates() {
  const config = whatsAppConfig();
  if (!isWhatsAppConfigured(config)) throw new Error('Configure the server-side WhatsApp credentials first.');
  const base = `https://graph.facebook.com/${config.version}`;
  async function read(path: string) {
    const response = await fetch(`${base}/${path}`, {
      headers: { Authorization: `Bearer ${config.token}` }, cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Meta connection check returned HTTP ${response.status}.`);
    return response.json();
  }

  let hasSender = false;
  let senderCursor = '';
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ fields: 'id', limit: '100' });
    if (senderCursor) query.set('after', senderCursor);
    const numbers = await read(`${config.businessId}/phone_numbers?${query}`);
    hasSender = Array.isArray(numbers?.data) && numbers.data.some((number: { id?: string }) => number?.id === config.phoneId);
    senderCursor = numbers?.paging?.next && numbers?.paging?.cursors?.after;
    if (hasSender || !senderCursor) break;
  }
  if (!hasSender) throw new Error('The configured number is not attached to the WhatsApp Business Account.');
  const templates: { name: string; language: string }[] = [];
  let cursor = '';
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ fields: 'name,language,status,category,components,parameter_format', limit: '100' });
    if (cursor) query.set('after', cursor);
    const result = await read(`${config.businessId}/message_templates?${query}`);
    for (const template of Array.isArray(result?.data) ? result.data : []) {
      if (template.status !== 'APPROVED' || template.category !== 'UTILITY' || template.parameter_format === 'NAMED'
        || !['ar', 'en_US'].includes(template.language) || !/^[a-z0-9_]{1,512}$/.test(template.name)) continue;
      const components: Array<{ type: string; text?: string; format?: string; buttons?: Array<{ type: string; text: string }> }> =
        Array.isArray(template.components) ? template.components : [];
      const body = components.find(component => component?.type === 'BODY');
      const buttons = components.find(component => component?.type === 'BUTTONS')?.buttons;
      const variables = typeof body?.text === 'string' ? [...body.text.matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1]) : [];
      const header = components.find(component => component?.type === 'HEADER');
      const supportedHeader = !header || (header.format === 'TEXT' && typeof header.text === 'string' && !header.text.includes('{{'));
      const buttonLabels = template.language === 'ar' ? ['تأكيد الطلب', 'إلغاء الطلب'] : ['Confirm Order', 'Cancel Order'];
      if (supportedHeader && variables.join(',') === '1,2,3,4,5,6' && Array.isArray(buttons) && buttons.length === 2
        && buttons.every((button: { type: string; text: string }, index: number) => button.type === 'QUICK_REPLY' && button.text === buttonLabels[index])) {
        templates.push({ name: template.name, language: template.language });
      }
    }
    cursor = result?.paging?.next && result?.paging?.cursors?.after;
    if (!cursor) break;
  }
  return templates;
}
