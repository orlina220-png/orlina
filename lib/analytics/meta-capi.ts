/**
 * Meta Conversions API (server-side events). Server-only: reads META_ACCESS_TOKEN.
 *
 * - Customer identifiers are normalised and SHA-256 hashed here, before anything leaves the server.
 * - fbp / fbc / IP / user agent are sent unhashed, as Meta requires.
 * - Never logs the access token, the request URL, or any customer data.
 *
 * Reference (Meta docs, checked Nov 2026): POST https://graph.facebook.com/{API_VERSION}/{PIXEL_ID}/events
 * with a `data` array (max 1,000 events), optional top-level `test_event_code`, token as the
 * `access_token` query parameter. event_time is Unix seconds and may be at most 7 days old.
 */
import { createHash } from 'crypto';
import { isIP } from 'net';
import type { NextRequest } from 'next/server';
import { normalizeEgyptianPhone } from '@/lib/phone';
import { parseConsent, isMarketingAllowed, type ConsentState } from './consent';
import {
  CONSENT_COOKIE,
  META_CURRENCY,
  isValidPixelId,
  roundMoney,
  sanitizeTrackedUrl,
  type MetaCustomData,
  type MetaEventName,
} from './meta-config';

const GRAPH_API_ORIGIN = 'https://graph.facebook.com';
/** Latest version on Meta's Graph API changelog (introduced 4 Nov 2026). Override with META_GRAPH_API_VERSION. */
export const DEFAULT_META_GRAPH_API_VERSION = 'v27.0';

export interface MetaCapiConfig {
  pixelId: string;
  accessToken: string;
  apiVersion: string;
  testEventCode: string | null;
}

export function getMetaCapiConfig(env: NodeJS.ProcessEnv = process.env): MetaCapiConfig | null {
  const pixelId = (env.META_PIXEL_ID || env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();
  const accessToken = (env.META_ACCESS_TOKEN || '').trim();
  if (!isValidPixelId(pixelId) || accessToken.length < 20) return null;
  const requested = (env.META_GRAPH_API_VERSION || '').trim();
  const apiVersion = /^v\d{1,3}\.\d$/.test(requested) ? requested : DEFAULT_META_GRAPH_API_VERSION;
  const testEventCode = (env.META_TEST_EVENT_CODE || '').trim() || null;
  return { pixelId, accessToken, apiVersion, testEventCode };
}

export function isMetaCapiConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return getMetaCapiConfig(env) !== null;
}

// ---------------------------------------------------------------------------------------------
// Normalisation + hashing (Meta "Customer Information Parameters")
// ---------------------------------------------------------------------------------------------

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Lowercase, letters only, any script (Arabic names stay Arabic, UTF-8 encoded before hashing). */
function lettersOnly(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[^\p{L}]/gu, '');
}

export function normalizeEmailForMeta(email: string | null | undefined): string | null {
  const value = (email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  // Placeholder addresses generated for customers who left email blank are not real identifiers.
  if (value.endsWith('@client.orlina-eg.com')) return null;
  return value;
}

/** Egyptian mobile to E.164 digits without "+": 01012345678 -> 201012345678. */
export function normalizePhoneForMeta(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const local = normalizeEgyptianPhone(phone);
  if (/^01[0125]\d{8}$/.test(local)) return `20${local.slice(1)}`;
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function splitFullName(fullName: string | null | undefined): { firstName: string | null; lastName: string | null } {
  const parts = (fullName || '').trim().split(/\s+/).map(lettersOnly).filter(Boolean);
  if (!parts.length) return { firstName: null, lastName: null };
  return { firstName: parts[0], lastName: parts.length > 1 ? parts[parts.length - 1] : null };
}

export function normalizeLocationForMeta(value: string | null | undefined): string | null {
  const normalized = lettersOnly(value || '');
  return normalized.length >= 2 ? normalized : null;
}

/** Meta cookies are opaque but have a fixed shape; anything else is dropped rather than forwarded. */
const FB_COOKIE_PATTERN = /^fb\.\d\.\d{10,16}\.[A-Za-z0-9_\-.]{1,500}$/;

export function sanitizeFbCookie(value: string | null | undefined): string | null {
  const trimmed = (value || '').trim();
  return trimmed.length <= 600 && FB_COOKIE_PATTERN.test(trimmed) ? trimmed : null;
}

/** fbc built from an ad click's fbclid when the _fbc cookie is not there yet (format fb.1.<ms>.<fbclid>). */
export function fbcFromUrl(url: string | null | undefined, nowMs: number = Date.now()): string | null {
  if (!url) return null;
  try {
    const fbclid = new URL(url).searchParams.get('fbclid');
    if (!fbclid || !/^[A-Za-z0-9_\-.]{10,500}$/.test(fbclid)) return null;
    return `fb.1.${nowMs}.${fbclid}`;
  } catch {
    return null;
  }
}

export interface MetaUserInput {
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  city?: string | null;
  region?: string | null;
  countryCode?: string | null;
  externalId?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
}

export type MetaUserData = Partial<Record<'em' | 'ph' | 'fn' | 'ln' | 'ct' | 'st' | 'country' | 'external_id', string[]>> & {
  client_ip_address?: string;
  client_user_agent?: string;
  fbp?: string;
  fbc?: string;
};

export function buildUserData(input: MetaUserInput): MetaUserData {
  const data: MetaUserData = {};
  const hashed = (key: keyof Omit<MetaUserData, 'client_ip_address' | 'client_user_agent' | 'fbp' | 'fbc'>, value: string | null) => {
    if (value) data[key] = [sha256(value)];
  };
  hashed('em', normalizeEmailForMeta(input.email));
  hashed('ph', normalizePhoneForMeta(input.phone));
  const { firstName, lastName } = splitFullName(input.fullName);
  hashed('fn', firstName);
  hashed('ln', lastName);
  hashed('ct', normalizeLocationForMeta(input.city));
  hashed('st', normalizeLocationForMeta(input.region));
  const country = (input.countryCode || '').trim().toLowerCase();
  hashed('country', /^[a-z]{2}$/.test(country) ? country : null);
  hashed('external_id', input.externalId ? input.externalId.trim() : null);
  if (input.clientIp && isIP(input.clientIp)) data.client_ip_address = input.clientIp;
  if (input.userAgent) data.client_user_agent = input.userAgent.slice(0, 1000);
  const fbp = sanitizeFbCookie(input.fbp);
  if (fbp) data.fbp = fbp;
  const fbc = sanitizeFbCookie(input.fbc);
  if (fbc) data.fbc = fbc;
  return data;
}

// ---------------------------------------------------------------------------------------------
// Request context (IP, user agent, Meta cookies, consent) read once from the incoming request.
// ---------------------------------------------------------------------------------------------

export interface MetaRequestContext {
  clientIp: string | null;
  userAgent: string | null;
  fbp: string | null;
  fbc: string | null;
  consent: ConsentState;
  marketingAllowed: boolean;
  /** Same-origin page that made the request (sanitised), from the Referer header. */
  pageUrl: string | null;
  /** Origin the request arrived on (e.g. https://orlina-store.vercel.app); fallback for siteOrigin(). */
  requestOrigin?: string | null;
}

export function firstForwardedIp(header: string | null): string | null {
  const candidate = (header || '').split(',')[0]?.trim() || '';
  return isIP(candidate) ? candidate : null;
}

export function getMetaRequestContext(req: NextRequest, consentRequired?: boolean): MetaRequestContext {
  const consent = parseConsent(req.cookies.get(CONSENT_COOKIE)?.value);
  const referer = req.headers.get('referer');
  let pageUrl: string | null = null;
  try {
    if (referer && new URL(referer).host === req.nextUrl.host) pageUrl = sanitizeTrackedUrl(referer);
  } catch {
    pageUrl = null;
  }
  return {
    // On Cloudflare the first X-Forwarded-For entry is whatever the client sent; CF-Connecting-IP is
    // set by Cloudflare. Vercel overwrites X-Forwarded-For but passes CF-Connecting-IP through untouched.
    clientIp: (process.env.ORLINA_CLOUDFLARE === '1' ? firstForwardedIp(req.headers.get('cf-connecting-ip')) : null)
      ?? firstForwardedIp(req.headers.get('x-forwarded-for')) ?? firstForwardedIp(req.headers.get('x-real-ip')),
    userAgent: req.headers.get('user-agent'),
    fbp: sanitizeFbCookie(req.cookies.get('_fbp')?.value),
    // fbclid is case sensitive, so read it from the raw referer, not the sanitised copy.
    fbc: sanitizeFbCookie(req.cookies.get('_fbc')?.value) ?? fbcFromUrl(referer && pageUrl ? referer : null),
    consent,
    marketingAllowed: isMarketingAllowed(consent, consentRequired),
    pageUrl,
    requestOrigin: req.nextUrl.origin,
  };
}

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$|\.localhost$/i;

function publicOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return LOCAL_HOSTS.test(url.hostname) ? null : url.origin;
  } catch {
    return null;
  }
}

/**
 * Public site origin for absolute links Meta receives (catalog links, event_source_url fallbacks).
 * NEXT_PUBLIC_SITE_URL wins when it names a real domain. When it is missing or still points at
 * localhost (the code default), the domain the request actually arrived on is used instead, so a
 * missing production setting can never send Meta localhost links. Local development stays local.
 */
export function siteOrigin(requestOrigin?: string | null, configured: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  return publicOrigin(configured)
    ?? publicOrigin(requestOrigin)
    ?? (() => {
      try {
        return new URL(configured || requestOrigin || 'http://localhost:3000').origin;
      } catch {
        return 'http://localhost:3000';
      }
    })();
}

// ---------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------

export interface MetaServerEvent {
  event_name: MetaEventName;
  event_time: number;
  event_id: string;
  event_source_url: string;
  action_source: 'website';
  user_data: MetaUserData;
  custom_data?: MetaCustomData;
}

export type MetaSendResult =
  | { status: 'sent'; eventsReceived: number | null; attempts: number }
  | { status: 'skipped'; reason: 'not_configured' | 'no_events' }
  | { status: 'failed'; attempts: number; httpStatus: number | null; errorCode: number | null };

interface SendOptions {
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  timeoutMs?: number;
  /** Delay between attempts; injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  config?: MetaCapiConfig | null;
  logSuccess?: boolean;
}

interface GraphError {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  is_transient?: boolean;
  fbtrace_id?: string;
}

// Graph API codes Meta documents as temporary (unknown error, service, throttling).
const TRANSIENT_GRAPH_CODES = new Set([1, 2, 4, 17, 32, 341, 613]);

function isRetryable(httpStatus: number | null, error: GraphError | null): boolean {
  if (httpStatus === null) return true; // network error or timeout
  if (httpStatus === 429 || httpStatus >= 500) return true;
  return Boolean(error?.is_transient) || (error?.code !== undefined && TRANSIENT_GRAPH_CODES.has(error.code));
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function sendMetaEvents(events: MetaServerEvent[], options: SendOptions = {}): Promise<MetaSendResult> {
  const config = options.config === undefined ? getMetaCapiConfig() : options.config;
  if (!config) return { status: 'skipped', reason: 'not_configured' };
  if (!events.length) return { status: 'skipped', reason: 'no_events' };

  const fetchImpl = options.fetchImpl ?? fetch;
  const maxAttempts = Math.max(1, Math.min(options.maxAttempts ?? 3, 5));
  const timeoutMs = options.timeoutMs ?? 5000;
  const sleep = options.sleep ?? defaultSleep;
  const url = `${GRAPH_API_ORIGIN}/${config.apiVersion}/${config.pixelId}/events?access_token=${encodeURIComponent(config.accessToken)}`;
  const body = JSON.stringify({
    data: events.slice(0, 1000),
    ...(config.testEventCode ? { test_event_code: config.testEventCode } : {}),
  });
  const summary = events.map((event) => `${event.event_name}:${event.event_id}`).join(',');

  let httpStatus: number | null = null;
  let graphError: GraphError | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    httpStatus = null;
    graphError = null;
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
        cache: 'no-store',
      });
      httpStatus = response.status;
      const json = (await response.json().catch(() => null)) as { events_received?: number; error?: GraphError; fbtrace_id?: string } | null;
      if (response.ok) {
        if (options.logSuccess) {
          console.info('[Meta CAPI] delivered', { events: summary, received: json?.events_received ?? null, testMode: Boolean(config.testEventCode), fbtrace_id: json?.fbtrace_id ?? null });
        }
        return { status: 'sent', eventsReceived: typeof json?.events_received === 'number' ? json.events_received : null, attempts: attempt };
      }
      graphError = json?.error ?? null;
    } catch (err) {
      // Never log the error object itself: some runtimes include the request URL (with the token).
      graphError = { message: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error' };
    } finally {
      clearTimeout(timer);
    }

    const retry = attempt < maxAttempts && isRetryable(httpStatus, graphError);
    console.warn('[Meta CAPI] delivery failed', {
      events: summary,
      attempt,
      httpStatus,
      code: graphError?.code ?? null,
      subcode: graphError?.error_subcode ?? null,
      type: graphError?.type ?? null,
      message: (graphError?.message || '').slice(0, 200),
      fbtrace_id: graphError?.fbtrace_id ?? null,
      willRetry: retry,
    });
    if (!retry) break;
    // Retrying is safe: Meta keeps the first copy of an event_id and drops repeats.
    await sleep(300 * 3 ** (attempt - 1));
  }
  return { status: 'failed', attempts: maxAttempts, httpStatus, errorCode: graphError?.code ?? null };
}

// ---------------------------------------------------------------------------------------------
// Event builders used by the order, contact and relay routes.
// ---------------------------------------------------------------------------------------------

export interface PurchaseOrderInput {
  id: string;
  orderNumber: string;
  customerId: string | null;
  customerName: string;
  primaryPhone: string;
  city: string;
  governorateNameEn: string;
  paymentMethod: string;
  subtotal: number;
  discountTotal: number;
  createdAt?: Date;
}

export interface PurchaseLineInput {
  colorVariantId: string;
  quantity: number;
  subtotal: number;
}

/**
 * Purchase value policy: products after all discounts and offers, excluding shipping
 * (order.subtotal - order.discountTotal), in EGP. Shipping is pass-through delivery cost.
 */
export function purchaseValue(order: Pick<PurchaseOrderInput, 'subtotal' | 'discountTotal'>): number {
  return roundMoney(Math.max(0, order.subtotal - order.discountTotal));
}

export function buildPurchaseCustomData(order: PurchaseOrderInput, lines: PurchaseLineInput[]): MetaCustomData {
  const contents = lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ id: line.colorVariantId, quantity: line.quantity, item_price: roundMoney(line.subtotal / line.quantity) }));
  const paymentMethod = order.paymentMethod === 'COD' || order.paymentMethod === 'INSTAPAY' || order.paymentMethod === 'WALLET' ? order.paymentMethod : undefined;
  return {
    value: purchaseValue(order),
    currency: META_CURRENCY,
    content_type: 'product',
    content_ids: contents.map((content) => content.id),
    contents,
    num_items: contents.reduce((sum, content) => sum + content.quantity, 0),
    order_id: order.orderNumber,
    ...(paymentMethod ? { payment_method: paymentMethod } : {}),
  };
}

export function buildPurchaseEvent(args: {
  order: PurchaseOrderInput;
  lines: PurchaseLineInput[];
  eventId: string;
  context: MetaRequestContext;
}): MetaServerEvent {
  const { order, lines, eventId, context } = args;
  return {
    event_name: 'Purchase',
    event_time: Math.floor((order.createdAt?.getTime() ?? Date.now()) / 1000),
    event_id: eventId,
    event_source_url: context.pageUrl ?? `${siteOrigin(context.requestOrigin)}/checkout`,
    action_source: 'website',
    user_data: buildUserData({
      phone: order.primaryPhone,
      fullName: order.customerName,
      city: order.city,
      region: order.governorateNameEn,
      countryCode: 'eg',
      externalId: order.customerId,
      clientIp: context.clientIp,
      userAgent: context.userAgent,
      fbp: context.fbp,
      fbc: context.fbc,
    }),
    custom_data: buildPurchaseCustomData(order, lines),
  };
}

export function buildLeadEvent(args: {
  eventId: string;
  phone: string;
  email?: string | null;
  fullName?: string | null;
  context: MetaRequestContext;
}): MetaServerEvent {
  const { eventId, context } = args;
  return {
    event_name: 'Lead',
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    event_source_url: context.pageUrl ?? `${siteOrigin(context.requestOrigin)}/contact`,
    action_source: 'website',
    user_data: buildUserData({
      phone: args.phone,
      email: args.email,
      fullName: args.fullName,
      countryCode: 'eg',
      clientIp: context.clientIp,
      userAgent: context.userAgent,
      fbp: context.fbp,
      fbc: context.fbc,
    }),
  };
}
