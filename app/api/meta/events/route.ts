import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { EVENT_ID_PATTERN, META_CURRENCY, RELAYED_EVENTS, isTrackablePath, sanitizeTrackedUrl } from '@/lib/analytics/meta-config';
import { buildUserData, fbcFromUrl, getMetaCapiConfig, getMetaRequestContext, sendMetaEvents, type MetaServerEvent } from '@/lib/analytics/meta-capi';
import { createRateLimiter } from '@/lib/analytics/rate-limit';

/**
 * Browser -> Conversions API relay.
 *
 * The storefront posts each relayed Pixel event here with the same event_id, so Meta receives a
 * server copy (useful when an ad blocker stops the Pixel) and deduplicates the pair.
 * Purchase and Lead are rejected: those are sent by the order and contact routes after the
 * database write succeeds, so this public endpoint cannot be used to fake conversions.
 */

export const maxDuration = 10;

const MAX_BODY_BYTES = 8 * 1024;
const allowRequest = createRateLimiter({ limit: 60, windowMs: 60_000 });
const BOT_USER_AGENT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime/i;

const money = z.number().finite().min(0).max(10_000_000);
const contentId = z.string().min(1).max(100);

const customDataSchema = z.object({
  value: money.optional(),
  currency: z.literal(META_CURRENCY).optional(),
  content_ids: z.array(contentId).max(50).optional(),
  content_type: z.enum(['product', 'product_group']).optional(),
  contents: z.array(z.object({
    id: contentId,
    quantity: z.number().int().min(1).max(1000),
    item_price: money.optional(),
  }).strict()).max(50).optional(),
  content_name: z.string().max(200).optional(),
  content_category: z.string().max(200).optional(),
  num_items: z.number().int().min(0).max(1000).optional(),
  search_string: z.string().max(100).optional(),
  payment_method: z.enum(['COD', 'INSTAPAY', 'WALLET']).optional(),
  contact_channel: z.enum(['whatsapp', 'phone']).optional(),
}).strict();

const relayEventSchema = z.object({
  event_name: z.enum(RELAYED_EVENTS),
  event_id: z.string().regex(EVENT_ID_PATTERN),
  event_source_url: z.string().url().max(2000),
  custom_data: customDataSchema.default({}),
}).strict();

function isSameOrigin(req: NextRequest): boolean {
  const fetchSite = req.headers.get('sec-fetch-site');
  if (fetchSite) return fetchSite === 'same-origin';
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}

const accepted = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
  // Nothing to do without Conversions API credentials; the Pixel still works on its own.
  if (!getMetaCapiConfig()) return accepted();
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const declaredLength = Number(req.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });

  const context = getMetaRequestContext(req);
  // Same consent rule as the browser: no server copy without the visitor's consent.
  if (!context.marketingAllowed) return accepted();
  if (!context.userAgent || BOT_USER_AGENT.test(context.userAgent)) return accepted();
  if (!allowRequest(context.clientIp ?? 'unknown')) return NextResponse.json({ error: 'Too many events' }, { status: 429 });

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });

  let parsed: z.infer<typeof relayEventSchema>;
  try {
    const result = relayEventSchema.safeParse(JSON.parse(raw));
    if (!result.success) return NextResponse.json({ error: 'Invalid event' }, { status: 400 });
    parsed = result.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // event_source_url must be a trackable page on this site; strip private query parameters.
  let sourceUrl: URL;
  try {
    sourceUrl = new URL(parsed.event_source_url);
  } catch {
    return NextResponse.json({ error: 'Invalid event' }, { status: 400 });
  }
  if (sourceUrl.host !== req.nextUrl.host || !isTrackablePath(sourceUrl.pathname)) {
    return NextResponse.json({ error: 'Invalid event source' }, { status: 400 });
  }
  const eventSourceUrl = sanitizeTrackedUrl(parsed.event_source_url)!;

  const event: MetaServerEvent = {
    event_name: parsed.event_name,
    event_time: Math.floor(Date.now() / 1000),
    event_id: parsed.event_id,
    event_source_url: eventSourceUrl,
    action_source: 'website',
    user_data: buildUserData({
      countryCode: null,
      clientIp: context.clientIp,
      userAgent: context.userAgent,
      fbp: context.fbp,
      // Landing pages from an ad carry fbclid before the Pixel has stored the _fbc cookie.
      fbc: context.fbc ?? fbcFromUrl(parsed.event_source_url),
    }),
    custom_data: parsed.custom_data,
  };

  // Respond immediately; delivery (with retries) runs after the response is sent.
  after(async () => {
    await sendMetaEvents([event]).catch(() => undefined);
  });

  return NextResponse.json({ ok: true }, { status: 202 });
}
