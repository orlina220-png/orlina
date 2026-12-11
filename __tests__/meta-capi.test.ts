import { createHash } from 'crypto';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPurchaseCustomData,
  getMetaRequestContext,
  buildPurchaseEvent,
  buildUserData,
  fbcFromUrl,
  getMetaCapiConfig,
  normalizePhoneForMeta,
  purchaseValue,
  sendMetaEvents,
  siteOrigin,
  splitFullName,
  type MetaCapiConfig,
  type MetaServerEvent,
} from '@/lib/analytics/meta-capi';
import { isTrackablePath, pageViewKey, purchaseEventId, sanitizeTrackedUrl } from '@/lib/analytics/meta-config';
import { isMarketingAllowed } from '@/lib/analytics/consent';

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const config: MetaCapiConfig = { pixelId: '1832623447982579', accessToken: 'EAAB-secret-token-value-123456', apiVersion: 'v27.0', testEventCode: null };
const event: MetaServerEvent = {
  event_name: 'AddToCart',
  event_time: 1764150000,
  event_id: 'addtocart.11111111-2222-3333-4444-555555555555',
  event_source_url: 'https://orlina.example/product/tote',
  action_source: 'website',
  user_data: { client_user_agent: 'Mozilla/5.0' },
};

afterEach(() => vi.restoreAllMocks());

describe('Meta customer data normalisation', () => {
  it('formats Egyptian mobiles as country code + digits before hashing', () => {
    expect(normalizePhoneForMeta('010 1234 5678')).toBe('201012345678');
    expect(normalizePhoneForMeta('+201012345678')).toBe('201012345678');
    expect(normalizePhoneForMeta('00201112345678')).toBe('201112345678');
    expect(normalizePhoneForMeta('')).toBeNull();
  });

  it('splits Latin and Arabic names into lowercase letters only', () => {
    expect(splitFullName('  Nourhan  Ahmed-Ali ')).toEqual({ firstName: 'nourhan', lastName: 'ahmedali' });
    expect(splitFullName('نورهان أحمد')).toEqual({ firstName: 'نورهان', lastName: 'أحمد' });
    expect(splitFullName('Mona')).toEqual({ firstName: 'mona', lastName: null });
  });

  it('hashes identifiers with SHA-256 and leaves fbp, fbc, IP and user agent unhashed', () => {
    const data = buildUserData({
      phone: '01012345678',
      email: ' Mona@Example.COM ',
      fullName: 'Mona Adel',
      city: 'New Cairo',
      region: 'Cairo',
      countryCode: 'EG',
      externalId: 'customer-1',
      clientIp: '41.33.10.2',
      userAgent: 'Mozilla/5.0',
      fbp: 'fb.1.1764150000000.1234567890',
      fbc: 'fb.1.1764150000000.IwAR2F4-abc_DEF',
    });
    expect(data.ph).toEqual([sha('201012345678')]);
    expect(data.em).toEqual([sha('mona@example.com')]);
    expect(data.fn).toEqual([sha('mona')]);
    expect(data.ln).toEqual([sha('adel')]);
    expect(data.ct).toEqual([sha('newcairo')]);
    expect(data.st).toEqual([sha('cairo')]);
    expect(data.country).toEqual([sha('eg')]);
    expect(data.external_id).toEqual([sha('customer-1')]);
    expect(data.client_ip_address).toBe('41.33.10.2');
    expect(data.fbp).toBe('fb.1.1764150000000.1234567890');
    expect(data.fbc).toBe('fb.1.1764150000000.IwAR2F4-abc_DEF');
    expect(JSON.stringify(data)).not.toContain('01012345678');
  });

  it('drops placeholder emails, invalid IPs and malformed Meta cookies', () => {
    const data = buildUserData({ email: '01012345678@client.orlina-eg.com', clientIp: 'not-an-ip', fbp: '<script>', fbc: 'fb.1.x.y' });
    expect(data).toEqual({});
  });

  it('builds fbc from an ad click fbclid, keeping its case', () => {
    expect(fbcFromUrl('https://orlina.example/?fbclid=IwAR2F4-dbP0l7Mn1', 1554763741205)).toBe('fb.1.1554763741205.IwAR2F4-dbP0l7Mn1');
    expect(fbcFromUrl('https://orlina.example/shop', 1)).toBeNull();
  });
});

describe('Meta URL and consent policy', () => {
  it('never tracks pages that carry private order tokens or admin activity', () => {
    for (const path of ['/admin', '/admin/orders', '/api/meta/events', '/order-confirmation', '/track', '/receipt']) {
      expect(isTrackablePath(path)).toBe(false);
    }
    for (const path of ['/', '/shop', '/product/tote', '/checkout', '/contact', '/tracking-guide']) {
      expect(isTrackablePath(path)).toBe(true);
    }
  });

  it('strips private query parameters and fragments from event URLs', () => {
    expect(sanitizeTrackedUrl('https://orlina.example/track?token=abc&order=ORL-1&utm_source=fb#x')).toBe('https://orlina.example/track?utm_source=fb');
    expect(sanitizeTrackedUrl('javascript:alert(1)')).toBeNull();
  });

  it('uses one PageView key per path + query and ignores hashes', () => {
    expect(pageViewKey('/shop', '?category=totes')).toBe('/shop?category=totes');
    expect(pageViewKey('/shop', '')).toBe('/shop');
  });

  it('requires an explicit opt-in by default and honours a decline when consent is optional', () => {
    expect(isMarketingAllowed('unset', true)).toBe(false);
    expect(isMarketingAllowed('granted', true)).toBe(true);
    expect(isMarketingAllowed('unset', false)).toBe(true);
    expect(isMarketingAllowed('denied', false)).toBe(false);
  });
});

describe('Purchase value policy', () => {
  const order = {
    id: 'ord_1', orderNumber: 'ORL-1001', customerId: 'cus_1', customerName: 'Mona Adel', primaryPhone: '01012345678',
    city: 'Maadi', governorateNameEn: 'Cairo', paymentMethod: 'COD', subtotal: 2000, discountTotal: 250, createdAt: new Date('2026-11-26T10:00:00Z'),
  };
  const lines = [{ colorVariantId: 'var_red', quantity: 2, subtotal: 1500 }, { colorVariantId: 'var_black', quantity: 1, subtotal: 500 }];

  it('reports products after discounts, excluding shipping, in EGP with variant IDs', () => {
    expect(purchaseValue(order)).toBe(1750);
    expect(buildPurchaseCustomData(order, lines)).toEqual({
      value: 1750,
      currency: 'EGP',
      content_type: 'product',
      content_ids: ['var_red', 'var_black'],
      contents: [{ id: 'var_red', quantity: 2, item_price: 750 }, { id: 'var_black', quantity: 1, item_price: 500 }],
      num_items: 3,
      order_id: 'ORL-1001',
      payment_method: 'COD',
    });
  });

  it('uses a stable order-derived event ID and the order creation time', () => {
    const built = buildPurchaseEvent({
      order,
      lines,
      eventId: purchaseEventId(order.id),
      context: { clientIp: null, userAgent: 'UA', fbp: null, fbc: null, consent: 'granted', marketingAllowed: true, pageUrl: 'https://orlina.example/checkout' },
    });
    expect(built.event_id).toBe('purchase.ord_1');
    expect(built.event_time).toBe(Math.floor(order.createdAt.getTime() / 1000));
    expect(built.action_source).toBe('website');
    expect(built.event_source_url).toBe('https://orlina.example/checkout');
  });
});

describe('Conversions API delivery', () => {
  it('is skipped without credentials and rejects malformed configuration', async () => {
    expect(getMetaCapiConfig(env({ NEXT_PUBLIC_META_PIXEL_ID: '1832623447982579' }))).toBeNull();
    expect(getMetaCapiConfig(env({ NEXT_PUBLIC_META_PIXEL_ID: 'abc', META_ACCESS_TOKEN: 'x'.repeat(40) }))).toBeNull();
    const fetchImpl = vi.fn();
    expect(await sendMetaEvents([event], { config: null, fetchImpl })).toEqual({ status: 'skipped', reason: 'not_configured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('defaults to Graph API v27.0 and accepts an explicit version override', () => {
    const base = { NEXT_PUBLIC_META_PIXEL_ID: '1832623447982579', META_ACCESS_TOKEN: 'x'.repeat(40) };
    expect(getMetaCapiConfig(env(base))?.apiVersion).toBe('v27.0');
    expect(getMetaCapiConfig(env({ ...base, META_GRAPH_API_VERSION: 'v26.0' }))?.apiVersion).toBe('v26.0');
    expect(getMetaCapiConfig(env({ ...base, META_GRAPH_API_VERSION: 'latest' }))?.apiVersion).toBe('v27.0');
  });

  it('posts the documented payload and includes the test event code only when set', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ events_received: 1, fbtrace_id: 'trace' }), { status: 200 }));
    const result = await sendMetaEvents([event], { config: { ...config, testEventCode: 'TEST123' }, fetchImpl });
    expect(result).toEqual({ status: 'sent', eventsReceived: 1, attempts: 1 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith('https://graph.facebook.com/v27.0/1832623447982579/events?access_token=')).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual({ data: [event], test_event_code: 'TEST123' });
  });

  it('retries transient failures and never logs the access token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 2, is_transient: true, message: 'Service temporarily unavailable' } }), { status: 500 }))
      .mockRejectedValueOnce(new TypeError(`fetch failed https://graph.facebook.com/?access_token=${config.accessToken}`))
      .mockResolvedValueOnce(new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
    const result = await sendMetaEvents([event], { config, fetchImpl, sleep: async () => undefined });
    expect(result).toEqual({ status: 'sent', eventsReceived: 1, attempts: 3 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(config.accessToken);
  });

  it('does not retry permanent errors such as an invalid parameter', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: 100, message: 'Invalid parameter' } }), { status: 400 }));
    const result = await sendMetaEvents([event], { config, fetchImpl, sleep: async () => undefined });
    expect(result).toMatchObject({ status: 'failed', httpStatus: 400, errorCode: 100 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('public site origin for links sent to Meta', () => {
  it('uses NEXT_PUBLIC_SITE_URL when it names a real domain', () => {
    expect(siteOrigin('https://orlina-store.vercel.app', 'https://orlina.eg/')).toBe('https://orlina.eg');
  });

  it('falls back to the domain the request arrived on when the setting is missing or local', () => {
    expect(siteOrigin('https://orlina-store.vercel.app', 'http://localhost:3000')).toBe('https://orlina-store.vercel.app');
    expect(siteOrigin('https://orlina-store.vercel.app', undefined)).toBe('https://orlina-store.vercel.app');
    expect(siteOrigin('https://orlina-store.vercel.app', 'not a url')).toBe('https://orlina-store.vercel.app');
  });

  it('stays local during local development', () => {
    expect(siteOrigin('http://localhost:3100', 'http://localhost:3000')).toBe('http://localhost:3000');
    expect(siteOrigin(null, undefined)).toBe('http://localhost:3000');
  });

  it('Purchase falls back to the request domain, not localhost, when no page URL is known', () => {
    const built = buildPurchaseEvent({
      order: { id: 'ord_9', orderNumber: 'ORL-9', customerId: null, customerName: 'Mona', primaryPhone: '01012345678', city: 'Maadi', governorateNameEn: 'Cairo', paymentMethod: 'COD', subtotal: 300, discountTotal: 0 },
      lines: [{ colorVariantId: 'var_1', quantity: 1, subtotal: 300 }],
      eventId: 'purchase.ord_9',
      context: { clientIp: null, userAgent: 'UA', fbp: null, fbc: null, consent: 'granted', marketingAllowed: true, pageUrl: null, requestOrigin: 'https://orlina-store.vercel.app' },
    });
    expect(built.event_source_url.startsWith('https://orlina-store.vercel.app/')).toBe(true);
  });
});

describe('getMetaRequestContext client IP', () => {
  afterEach(() => vi.unstubAllEnvs());
  const forged = () => new NextRequest('https://orlina-store.pages.dev/api/meta/events', {
    headers: { 'x-forwarded-for': '203.0.113.9, 41.33.10.2', 'cf-connecting-ip': '41.33.10.2' },
  });

  it('uses the address Cloudflare observed, not a client-supplied X-Forwarded-For entry', () => {
    vi.stubEnv('ORLINA_CLOUDFLARE', '1');
    expect(getMetaRequestContext(forged()).clientIp).toBe('41.33.10.2');
  });

  it('keeps the platform-written X-Forwarded-For on Vercel, where CF-Connecting-IP is not trusted', () => {
    vi.stubEnv('ORLINA_CLOUDFLARE', '');
    expect(getMetaRequestContext(forged()).clientIp).toBe('203.0.113.9');
  });
});

describe('automatic advertising consent (store owner decision)', () => {
  it('treats visitors without a choice as accepted, but honours an explicit decline', async () => {
    const { isMarketingAllowed } = await import('@/lib/analytics/consent');
    const { META_CONSENT_REQUIRED } = await import('@/lib/analytics/meta-config');
    expect(META_CONSENT_REQUIRED).toBe(process.env.NEXT_PUBLIC_META_CONSENT_REQUIRED === 'true');
    expect(isMarketingAllowed('unset', false)).toBe(true);
    expect(isMarketingAllowed('granted', false)).toBe(true);
    expect(isMarketingAllowed('denied', false)).toBe(false);
    expect(isMarketingAllowed('unset', true)).toBe(false);
  });
});
