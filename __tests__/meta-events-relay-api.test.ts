import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ after: vi.fn((callback: () => unknown) => callback()), fetch: vi.fn() }));
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});

import { POST } from '../app/api/meta/events/route';

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const validEvent = {
  event_name: 'AddToCart',
  event_id: 'addtocart.0b6a3f7e-5c1d-4b8e-9f2a-7d3c1e5a9b40',
  event_source_url: 'https://orlina.example/product/tote?fbclid=IwAR2F4-abcdefghij',
  custom_data: {
    content_type: 'product',
    content_ids: ['var_red'],
    contents: [{ id: 'var_red', quantity: 1, item_price: 1500 }],
    value: 1500,
    currency: 'EGP',
    num_items: 1,
  },
};

function relay(body: unknown, { consent = 'granted', site = 'same-origin', ip = '41.33.10.2', ua = UA }: { consent?: string | null; site?: string; ip?: string; ua?: string } = {}) {
  const headers = new Headers({ 'content-type': 'application/json', 'user-agent': ua, 'x-forwarded-for': ip, 'sec-fetch-site': site });
  if (consent) headers.set('cookie', `orlina_ad_consent=${consent}; _fbp=fb.1.1764150000000.1234567890`);
  return new NextRequest('https://orlina.example/api/meta/events', { method: 'POST', headers, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_META_PIXEL_ID', '1832623447982579');
  vi.stubEnv('META_ACCESS_TOKEN', 'EAAB-test-token-value-1234567890');
  vi.stubEnv('META_TEST_EVENT_CODE', '');
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
  vi.stubGlobal('fetch', mocks.fetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Meta event relay', () => {
  it('forwards a valid same-origin event to the Conversions API with the browser event ID', async () => {
    const response = await POST(relay(validEvent));
    expect(response.status).toBe(202);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    const sent = JSON.parse((mocks.fetch.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.data[0]).toMatchObject({
      event_name: 'AddToCart',
      event_id: validEvent.event_id,
      action_source: 'website',
      event_source_url: validEvent.event_source_url,
      custom_data: validEvent.custom_data,
      user_data: { client_ip_address: '41.33.10.2', client_user_agent: UA, fbp: 'fb.1.1764150000000.1234567890' },
    });
    expect(sent.data[0].user_data.fbc).toMatch(/^fb\.1\.\d+\.IwAR2F4-abcdefghij$/);
  });

  it.each(['Purchase', 'Lead', 'PageView'])('refuses %s from the browser', async (eventName) => {
    const response = await POST(relay({ ...validEvent, event_name: eventName }));
    expect(response.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('sends nothing without advertising consent', async () => {
    expect((await POST(relay(validEvent, { consent: null }))).status).toBe(204);
    expect((await POST(relay(validEvent, { consent: 'denied' }))).status).toBe(204);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('rejects cross-site requests, bots, untracked pages and unknown fields', async () => {
    expect((await POST(relay(validEvent, { site: 'cross-site' }))).status).toBe(403);
    expect((await POST(relay(validEvent, { ua: 'Googlebot/2.1' }))).status).toBe(204);
    expect((await POST(relay({ ...validEvent, event_source_url: 'https://orlina.example/track?token=secret' }))).status).toBe(400);
    expect((await POST(relay({ ...validEvent, event_source_url: 'https://evil.example/product/tote' }))).status).toBe(400);
    expect((await POST(relay({ ...validEvent, custom_data: { ...validEvent.custom_data, phone: '01012345678' } }))).status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('does nothing when Conversions API credentials are missing', async () => {
    vi.stubEnv('META_ACCESS_TOKEN', '');
    expect((await POST(relay(validEvent))).status).toBe(204);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('rate-limits a single client', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 61; i++) lastStatus = (await POST(relay(validEvent, { ip: '10.9.8.7' }))).status;
    expect(lastStatus).toBe(429);
  });
});
