import { formatEgp } from './money';

export interface WhatsAppOrderPayload {
  orderNumber: string;
  customerName: string;
  primaryPhone: string;
  governorateNameEn?: string | null;
  governorateNameAr?: string | null;
  streetAddress?: string | null;
  buildingDetails?: string | null;
  city?: string | null;
  paymentMethod: string;
  subtotal: number;
  shippingFee: number;
  finalTotal: number;
  requiredDeposit?: number;
  remainingDue: number;
  trackingToken: string;
  items: Array<{
    productNameEn: string;
    productNameAr?: string | null;
    colorNameEn: string;
    colorNameAr?: string | null;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
}

/**
 * Normalizes Egyptian and international phone numbers into E.164 without leading +
 * e.g. "01271188308" -> "201271188308"
 *      "+201271188308" -> "201271188308"
 *      "00201271188308" -> "201271188308"
 */
export function formatEgyptianPhoneForMeta(phone: string): string {
  if (!phone) return '';
  let digits = phone.replace(/[^0-9]/g, '');

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('0') && digits.length === 11) {
    digits = `20${digits.slice(1)}`;
  }

  return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
}

/**
 * Builds the authoritative premium English order confirmation message for WhatsApp
 */
export function buildOrderWhatsAppText(payload: WhatsAppOrderPayload): string {
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.startsWith('http') && !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_SITE_URL
      : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : 'https://orlina-store.vercel.app';

  const trackingLink = `${siteUrl}/track?token=${encodeURIComponent(payload.trackingToken)}&order=${encodeURIComponent(payload.orderNumber)}`;

  const itemsList = payload.items
    .map(
      (item, idx) =>
        `  ${idx + 1 < 10 ? `0${idx + 1}` : idx + 1}. *${item.productNameEn.toUpperCase()}*\n` +
        `     • Color: ${item.colorNameEn}\n` +
        `     • Quantity: ${item.quantity}\n` +
        `     • Price: ${formatEgp(item.subtotal)}`
    )
    .join('\n\n');

  const destination = payload.governorateNameEn
    ? `${payload.governorateNameEn}${payload.governorateNameAr ? ` (${payload.governorateNameAr})` : ''}, Egypt`
    : 'Egypt';
  const hasUpfrontPayment = payload.paymentMethod === 'INSTAPAY' || payload.paymentMethod === 'WALLET' || (payload.requiredDeposit ?? 0) > 0;

  const paymentDesc =
    payload.paymentMethod === 'COD'
      ? 'Cash on Delivery (COD)'
      : payload.paymentMethod === 'INSTAPAY'
      ? 'InstaPay Direct Transfer'
      : payload.paymentMethod === 'WALLET'
      ? 'Mobile Wallet'
      : payload.paymentMethod;

  return (
    `✦  *O R L I N A*  ✦\n` +
    `*MAISON DE LUXE · CAIRO*\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `*ORDER CONFIRMATION*\n\n` +
    `Dear *${payload.customerName}*,\n\n` +
    `Thank you for shopping with *ORLINA*. Your bespoke handbag order has been received and registered with our boutique concierge.\n\n` +
    `📋 *ORDER REFERENCE:* #${payload.orderNumber}\n` +
    `💳 *PAYMENT METHOD:* ${paymentDesc}\n\n` +
    `─────────────────────────\n` +
    `✦ *CURATED SILHOUETTES*\n` +
    `─────────────────────────\n` +
    `${itemsList}\n\n` +
    `─────────────────────────\n` +
    `✦ *DELIVERY DESTINATION*\n` +
    `─────────────────────────\n` +
    `• *Recipient:* ${payload.customerName}\n` +
    `• *Contact:* ${payload.primaryPhone}\n` +
    `• *Governorate:* ${destination}\n` +
    (payload.streetAddress ? `• *Address:* ${payload.streetAddress}${payload.city ? `, ${payload.city}` : ''}\n` : '') +
    `\n` +
    `─────────────────────────\n` +
    `✦ *FINANCIAL BREAKDOWN*\n` +
    `─────────────────────────\n` +
    `• *Silhouettes Subtotal:* ${formatEgp(payload.subtotal)}\n` +
    `• *Boutique Delivery:* ${formatEgp(payload.shippingFee)}\n` +
    `• *Grand Total:* ${formatEgp(payload.finalTotal)}\n` +
    (hasUpfrontPayment && payload.requiredDeposit !== undefined
      ? `• *Transfer Screenshot Received For:* ${formatEgp(payload.requiredDeposit)}\n` +
        `• *Amount Due on Delivery After Approval:* *${formatEgp(payload.remainingDue)}*\n` +
        `• The upfront transfer is deducted from the balance, subject to payment review.\n\n`
      : `• *Amount Due on Delivery:* *${formatEgp(payload.remainingDue)}*\n\n`) +
    `─────────────────────────\n` +
    `✦ *LIVE ORDER TRACKING*\n` +
    `─────────────────────────\n` +
    `Track your delivery progress live:\n` +
    `${trackingLink}\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `Our concierge team is at your immediate service. Simply reply directly to this message for any questions or delivery preferences.\n\n` +
    `*With timeless elegance,*\n` +
    `*ORLINA Luxury Boutiques*\n` +
    `Concierge Hotline: +20 127 118 8308`
  );
}

/**
 * Sends order confirmation message automatically to client's phone via Meta WhatsApp Cloud API
 */
export async function sendMetaWhatsAppOrderConfirmation(
  payload: WhatsAppOrderPayload
): Promise<{ success: boolean; messageId?: string; error?: string; errorCode?: number; outcome?: 'UNKNOWN' | 'REJECTED' | 'CONFIG' | 'INVALID' }> {
  const token = process.env.META_WHATSAPP_TOKEN;
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.META_WHATSAPP_API_VERSION || 'v27.0';
  const templateName = process.env.META_WHATSAPP_TEMPLATE_NAME;
  const templateLanguage = process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || 'ar';

  if (!token || !phoneNumberId || !templateName) {
    return { success: false, error: 'WhatsApp API credentials or an approved template are not configured.', outcome: 'CONFIG' };
  }

  const recipientPhone = formatEgyptianPhoneForMeta(payload.primaryPhone);
  if (!recipientPhone) {
    return { success: false, error: 'The recipient phone number is not a valid international number.', outcome: 'INVALID' };
  }

  if (!/^[a-z0-9_]{1,512}$/.test(templateName) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(templateLanguage) || !/^v\d+\.\d+$/.test(apiVersion)) {
    return { success: false, error: 'WhatsApp template or API version configuration is invalid.', outcome: 'CONFIG' };
  }

  const clean = (value: string) => value.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').replace(/\s+/g, ' ').trim();
  const items = payload.items.map((item) => {
    const name = clean(item.productNameEn);
    const color = clean(item.colorNameEn);
    const details = [name, color, `qty ${item.quantity}`, formatEgp(item.subtotal)].filter(Boolean);
    return details.join(' - ');
  }).join('; ');
  const address = [
    payload.streetAddress,
    payload.buildingDetails,
    payload.city,
    payload.governorateNameEn,
    payload.governorateNameAr,
  ].filter((part): part is string => Boolean(part?.trim())).map((part) => clean(part)).join(', ');
  const parameters = [
    clean(payload.customerName),
    clean(payload.orderNumber),
    items,
    formatEgp(payload.finalTotal),
    address,
  ];

  if (parameters.some((parameter) => !parameter || parameter.length > 1024)) {
    return { success: false, error: 'Order details cannot be represented by the configured WhatsApp template.', outcome: 'INVALID' };
  }

  const requestBody = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientPhone,
    type: 'template',
    template: {
      name: templateName,
      language: { code: templateLanguage },
      components: [{
        type: 'body',
        parameters: parameters.map((text) => ({ type: 'text', text })),
      }],
    },
  };

  try {
    const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(4000),
      });

      let data: { messages?: Array<{ id?: string }>; error?: { code?: number } } | null = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.ok) {
        const messageId = data?.messages?.[0]?.id;
        if (!messageId) {
          return { success: false, error: 'WhatsApp API returned no message ID.', outcome: 'UNKNOWN' };
        }
        return { success: true, messageId };
      }

      const errorCode = typeof data?.error?.code === 'number' ? data.error.code : undefined;
      if (res.status !== 429 || attempt === 2) {
        console.error('[WhatsApp Cloud API] Delivery rejected', { status: res.status, errorCode });
        const outcome = res.status >= 500 || res.status === 408 ? 'UNKNOWN' : 'REJECTED';
        return { success: false, error: `WhatsApp API returned HTTP ${res.status}.`, errorCode, outcome };
      }

      const retryAfter = res.headers.get('retry-after');
      const retryAfterSeconds = retryAfter && /^\d+(?:\.\d+)?$/.test(retryAfter)
        ? Number(retryAfter)
        : null;
      const retryAfterDate = retryAfter && retryAfterSeconds === null ? Date.parse(retryAfter) : NaN;
      const delayMs = retryAfterSeconds !== null
        ? retryAfterSeconds * 1000
        : Number.isFinite(retryAfterDate)
        ? Math.max(0, retryAfterDate - Date.now())
        : retryAfter
        ? Number.POSITIVE_INFINITY
        : 500 * (attempt + 1);
      if (delayMs > 2000) {
        return { success: false, error: 'WhatsApp API rate limit requires a later retry.', errorCode, outcome: 'REJECTED' };
      }
      await new Promise((resolve) => setTimeout(resolve, Math.max(delayMs, 0)));
    }
  } catch (err: unknown) {
    console.error('[WhatsApp Cloud API] Network request failed', {
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });
    return { success: false, error: 'WhatsApp API request outcome is unknown.', outcome: 'UNKNOWN' };
  }
  return { success: false, error: 'WhatsApp API request failed.', outcome: 'UNKNOWN' };
}
