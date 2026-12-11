/**
 * Shared Meta (Facebook / Instagram) tracking configuration and types.
 *
 * Safe to import from both client and server code: it only reads NEXT_PUBLIC_* values,
 * which Next.js inlines at build time. Server-only secrets live in lib/analytics/meta-capi.ts.
 */

export const META_CURRENCY = 'EGP' as const;

/** Public Pixel / Dataset ID (the same ID is used for Conversions API). */
export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();

/**
 * Consent policy. By the store owner's decision, advertising cookies are accepted automatically:
 * no consent banner is shown and the Meta Pixel loads for every visitor, except one who has
 * explicitly declined before (that choice is still honoured, and the privacy policy explains the
 * tracking). Set NEXT_PUBLIC_META_CONSENT_REQUIRED=true to return to opt-in with the banner.
 */
export const META_CONSENT_REQUIRED = process.env.NEXT_PUBLIC_META_CONSENT_REQUIRED === 'true';

/** First-party cookie that stores the visitor's advertising-cookie choice (read by browser and server). */
export const CONSENT_COOKIE = 'orlina_ad_consent';
export const CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

export function isValidPixelId(id: string | undefined | null): id is string {
  return typeof id === 'string' && /^\d{10,20}$/.test(id);
}

export type MetaEventName =
  | 'PageView'
  | 'ViewContent'
  | 'Search'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase'
  | 'Lead'
  | 'Contact';

export type MetaPaymentMethod = 'COD' | 'INSTAPAY' | 'WALLET';

export interface MetaContent {
  id: string;
  quantity: number;
  item_price?: number;
}

/** custom_data accepted by both the Pixel and the Conversions API. */
export interface MetaCustomData {
  value?: number;
  currency?: typeof META_CURRENCY;
  content_ids?: string[];
  content_type?: 'product' | 'product_group';
  contents?: MetaContent[];
  content_name?: string;
  content_category?: string;
  num_items?: number;
  search_string?: string;
  order_id?: string;
  payment_method?: MetaPaymentMethod;
  contact_channel?: 'whatsapp' | 'phone';
}

/**
 * Browser events the server relay forwards to the Conversions API.
 * Purchase and Lead are never accepted from the browser: the order and contact routes send them
 * from the server after the database write succeeds, so a crafted request cannot fake a conversion.
 * PageView is browser-only to avoid one serverless invocation per page.
 */
export const RELAYED_EVENTS = ['ViewContent', 'Search', 'AddToCart', 'InitiateCheckout', 'AddPaymentInfo', 'Contact'] as const;
export type RelayedEventName = (typeof RELAYED_EVENTS)[number];

export function isRelayedEvent(name: string): name is RelayedEventName {
  return (RELAYED_EVENTS as readonly string[]).includes(name);
}

/** A server-confirmed conversion the browser repeats with the same event ID so Meta deduplicates it. */
export interface MetaBrowserEvent {
  eventName: 'Purchase' | 'Lead';
  eventId: string;
  customData: MetaCustomData;
}

export const EVENT_ID_PATTERN = /^[A-Za-z0-9._:-]{8,120}$/;

/** Unique ID for one logical conversion; the Pixel and Conversions API copies share it. */
export function createEventId(eventName: string): string {
  const random = globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
  return `${eventName.toLowerCase()}.${random}`;
}

/** Stable per order, so retries, replays and the browser copy can never count one order twice. */
export const purchaseEventId = (orderId: string) => `purchase.${orderId}`;
/** Stable per stored contact message. */
export const leadEventId = (contactMessageId: string) => `lead.${contactMessageId}`;

/**
 * Pages Meta must never see. Their URLs carry private order tracking tokens, and admin activity
 * is not customer behaviour. The Pixel sends the page URL with every event, so these paths send
 * no events at all (including PageView).
 */
const UNTRACKED_PATH_PREFIXES = ['/admin', '/api', '/order-confirmation', '/track', '/receipt', '/access-denied'];

export function isTrackablePath(pathname: string): boolean {
  return !UNTRACKED_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Query parameters that are private (order access tokens) and must never reach Meta. */
const SENSITIVE_QUERY_PARAMS = ['token', 'trackingtoken', 'tracking_token', 'order', 'phone', 'email'];

/** Absolute URL with private parameters and the fragment removed; null when it is not a valid http(s) URL. */
export function sanitizeTrackedUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_QUERY_PARAMS.includes(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.hash = '';
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** PageView key: one PageView per distinct committed URL (path + query), hash changes ignored. */
export function pageViewKey(pathname: string, search: string): string {
  const query = search.startsWith('?') ? search.slice(1) : search;
  return query ? `${pathname}?${query}` : pathname;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
