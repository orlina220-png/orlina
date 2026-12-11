import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  createMessage: vi.fn(),
  after: vi.fn(async (callback: () => unknown) => { await callback(); }),
}));
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: mocks.after };
});
vi.mock('@/lib/prisma', () => ({ prisma: {
  notification: { create: vi.fn(async () => ({})) },
  contactMessage: { create: mocks.createMessage },
} }));

import { POST } from '../app/api/contact/route';

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const contact = (consent: string | null, overrides: Record<string, unknown> = {}) => new NextRequest('https://orlina.example/api/contact', {
  method: 'POST',
  body: JSON.stringify({ name: 'Salma Tarek', phone: '01112345678', email: 'Salma@Example.com', subject: 'Wholesale', message: 'I would like a quote.', ...overrides }),
  headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', referer: 'https://orlina.example/contact', ...(consent ? { cookie: `orlina_ad_consent=${consent}` } : {}) },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_META_PIXEL_ID', '1832623447982579');
  vi.stubEnv('META_ACCESS_TOKEN', 'EAAB-test-token-value-1234567890');
  vi.stubGlobal('fetch', mocks.fetch);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
  mocks.createMessage.mockResolvedValue({ id: 'msg_9' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Meta Lead from the contact form', () => {
  it('reports a Lead only after the message is stored, with one stable event ID', async () => {
    const json = await (await POST(contact('granted'))).json();
    expect(json.metaLead).toEqual({ eventName: 'Lead', eventId: 'lead.msg_9', customData: {} });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    const event = JSON.parse((mocks.fetch.mock.calls[0][1] as RequestInit).body as string).data[0];
    expect(event).toMatchObject({
      event_name: 'Lead', event_id: 'lead.msg_9', event_source_url: 'https://orlina.example/contact',
      user_data: { ph: [sha('201112345678')], em: [sha('salma@example.com')], fn: [sha('salma')], ln: [sha('tarek')] },
    });
    expect(JSON.stringify(event)).not.toContain('quote');
  });

  it('sends no Lead when validation fails or the visitor declined advertising cookies', async () => {
    expect((await POST(contact('granted', { phone: '123' }))).status).toBe(400);
    const json = await (await POST(contact('denied'))).json();
    expect(json.success).toBe(true);
    expect(json.metaLead).toBeNull();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
