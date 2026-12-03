/**
 * The one place storefront code sends Meta events from.
 *
 * Each call fires the browser Pixel and, for relayed events, posts the same event (same event_id)
 * to /api/meta/events so the server can send a Conversions API copy that Meta deduplicates.
 * Everything here is a silent no-op on the server, on untracked pages, and without consent.
 */
import {
  META_CURRENCY,
  createEventId,
  isRelayedEvent,
  isTrackablePath,
  roundMoney,
  type MetaBrowserEvent,
  type MetaContent,
  type MetaCustomData,
  type MetaEventName,
  type MetaPaymentMethod,
} from './meta-config';
import { sendPixelEvent } from './meta-pixel';

export const META_RELAY_ENDPOINT = '/api/meta/events';

type RuntimeStatus = 'initializing' | 'enabled' | 'disabled';

let status: RuntimeStatus = 'initializing';
let relayEnabled = false;
// Events fired in the instant between first render and the provider's first effect.
// Children's effects run before their parent's, so a product page can fire before the Pixel loads.
const pending: Array<() => void> = [];
const MAX_PENDING = 25;

/** Called by MetaPixelProvider once it knows whether tracking is allowed on this page load. */
export function setMetaTrackingRuntime(options: { enabled: boolean; relayEnabled: boolean }): void {
  status = options.enabled ? 'enabled' : 'disabled';
  relayEnabled = options.relayEnabled;
  const queued = pending.splice(0, pending.length);
  if (options.enabled) queued.forEach((send) => send());
}

export function isMetaTrackingEnabled(): boolean {
  return status === 'enabled';
}

export function resetMetaTrackingForTests(): void {
  status = 'initializing';
  relayEnabled = false;
  pending.length = 0;
}

function relayToServer(eventName: MetaEventName, eventId: string, eventSourceUrl: string, customData: MetaCustomData): void {
  const body = JSON.stringify({ event_name: eventName, event_id: eventId, event_source_url: eventSourceUrl, custom_data: customData });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
      && navigator.sendBeacon(META_RELAY_ENDPOINT, new Blob([body], { type: 'application/json' }))) {
      return;
    }
  } catch {
    // Fall through to fetch.
  }
  if (typeof fetch === 'function') {
    void fetch(META_RELAY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => undefined);
  }
}

/**
 * Send one Meta event. Returns the event ID used (or null when nothing will be sent).
 * Pass `eventId` to repeat a server-confirmed event; pass `relay: false` when the server already sent it.
 */
export function trackMetaEvent(
  eventName: MetaEventName,
  customData: MetaCustomData = {},
  options: { eventId?: string; relay?: boolean } = {},
): string | null {
  if (typeof window === 'undefined' || status === 'disabled') return null;
  // Capture the page now: the URL may change before a queued event is flushed.
  const pathname = window.location.pathname;
  const href = window.location.href;
  if (!isTrackablePath(pathname)) return null;

  const eventId = options.eventId ?? createEventId(eventName);
  const shouldRelay = options.relay ?? isRelayedEvent(eventName);
  const send = () => {
    sendPixelEvent(eventName, customData, eventId);
    if (shouldRelay && relayEnabled && isRelayedEvent(eventName)) relayToServer(eventName, eventId, href, customData);
  };

  if (status === 'initializing') {
    if (pending.length < MAX_PENDING) pending.push(send);
    return eventId;
  }
  send();
  return eventId;
}

// ---------------------------------------------------------------------------------------------
// Typed helpers. Content IDs follow the catalog feed: colour variant ID for a specific item
// (content_type "product"), product ID for a product page (content_type "product_group",
// matching item_group_id in the feed).
// ---------------------------------------------------------------------------------------------

export interface TrackedCartLine {
  colorVariantId: string;
  quantity: number;
  unitPrice: number;
}

export function cartContents(lines: TrackedCartLine[]): Pick<MetaCustomData, 'content_ids' | 'contents' | 'num_items' | 'content_type'> {
  const contents: MetaContent[] = lines
    .filter((line) => line.colorVariantId && line.quantity > 0)
    .map((line) => ({ id: line.colorVariantId, quantity: line.quantity, item_price: roundMoney(line.unitPrice) }));
  return {
    content_type: 'product',
    content_ids: contents.map((content) => content.id),
    contents,
    num_items: contents.reduce((sum, content) => sum + content.quantity, 0),
  };
}

export function trackViewContent(product: { id: string; nameEn: string; categoryNameEn?: string | null; price: number }): string | null {
  return trackMetaEvent('ViewContent', {
    content_type: 'product_group',
    content_ids: [product.id],
    content_name: product.nameEn.slice(0, 200),
    ...(product.categoryNameEn ? { content_category: product.categoryNameEn.slice(0, 200) } : {}),
    value: roundMoney(product.price),
    currency: META_CURRENCY,
  });
}

export function trackAddToCart(item: { colorVariantId: string; nameEn: string; unitPrice: number; quantity: number }): string | null {
  if (!item.colorVariantId || item.quantity <= 0) return null;
  return trackMetaEvent('AddToCart', {
    ...cartContents([item]),
    content_name: item.nameEn.slice(0, 200),
    value: roundMoney(item.unitPrice * item.quantity),
    currency: META_CURRENCY,
  });
}

/** `value` is the cart's product total after offers, excluding shipping (the store's value policy). */
export function trackInitiateCheckout(lines: TrackedCartLine[], value: number): string | null {
  if (!lines.length) return null;
  return trackMetaEvent('InitiateCheckout', { ...cartContents(lines), value: roundMoney(value), currency: META_CURRENCY });
}

/** Only the method name is sent: never account numbers, wallet numbers, names or screenshots. */
export function trackAddPaymentInfo(lines: TrackedCartLine[], value: number, paymentMethod: MetaPaymentMethod): string | null {
  if (!lines.length) return null;
  return trackMetaEvent('AddPaymentInfo', {
    ...cartContents(lines),
    value: roundMoney(value),
    currency: META_CURRENCY,
    payment_method: paymentMethod,
  });
}

export function trackSearch(searchString: string, productIds: string[] = []): string | null {
  const cleaned = searchString.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (cleaned.length < 2) return null;
  return trackMetaEvent('Search', {
    search_string: cleaned,
    ...(productIds.length ? { content_type: 'product_group' as const, content_ids: productIds.slice(0, 10) } : {}),
  });
}

const lastContactAt = new Map<string, number>();
/** Click-to-contact (WhatsApp, phone). Repeated taps within 3 seconds count once. */
export function trackContact(channel: 'whatsapp' | 'phone'): string | null {
  const now = Date.now();
  if (now - (lastContactAt.get(channel) ?? 0) < 3000) return null;
  lastContactAt.set(channel, now);
  return trackMetaEvent('Contact', { contact_channel: channel });
}

const CONFIRMED_EVENTS_KEY = 'orlina_meta_confirmed_events_v1';
const firedConfirmedEvents = new Set<string>();

function alreadyFired(eventId: string): boolean {
  if (firedConfirmedEvents.has(eventId)) return true;
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(CONFIRMED_EVENTS_KEY) || '[]');
    return Array.isArray(stored) && stored.includes(eventId);
  } catch {
    return false;
  }
}

function rememberFired(eventId: string): void {
  firedConfirmedEvents.add(eventId);
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(CONFIRMED_EVENTS_KEY) || '[]');
    const ids = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string' && id !== eventId) : [];
    window.sessionStorage.setItem(CONFIRMED_EVENTS_KEY, JSON.stringify([...ids, eventId].slice(-50)));
  } catch {
    // Storage unavailable (private mode): the in-memory set and Meta's event_id deduplication still apply.
  }
}

/**
 * Repeat a Purchase or Lead the server already sent, with the server's event ID (browser copy only).
 * At most once per event ID per browsing session, so a re-run of the success handler can never send a
 * second copy; Meta would also drop it, since the server copy carries the same event_id.
 */
export function trackServerConfirmedEvent(event: MetaBrowserEvent | null | undefined): string | null {
  if (typeof window === 'undefined') return null;
  if (!event || (event.eventName !== 'Purchase' && event.eventName !== 'Lead') || typeof event.eventId !== 'string') return null;
  if (alreadyFired(event.eventId)) return null;
  const sent = trackMetaEvent(event.eventName, event.customData ?? {}, { eventId: event.eventId, relay: false });
  if (sent) rememberFired(event.eventId);
  return sent;
}

export function resetConfirmedEventsForTests(): void {
  firedConfirmedEvents.clear();
  try {
    window.sessionStorage.removeItem(CONFIRMED_EVENTS_KEY);
  } catch {
    // ignore
  }
}
