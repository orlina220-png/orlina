import { formatEgp } from './money';

export const WHATSAPP_CHECKOUT_SUBMIT_CONSENT = 'checkout-whatsapp-submit-v2';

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
  if (!phone || !/^\+?[\d\s().-]+$/.test(phone.trim())) return '';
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
    `*ORLINA Store*\n` +
    `Concierge Hotline: +20 127 118 8308`
  );
}
