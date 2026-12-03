import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendMetaWhatsAppOrderConfirmation } from '@/lib/whatsapp';

const payload = {
  orderNumber: 'ORL-123',
  customerName: 'Test Customer',
  primaryPhone: '01012345678',
  governorateNameEn: 'Cairo',
  streetAddress: '12 Main Street',
  buildingDetails: 'Building 3, Floor 2',
  city: 'Maadi',
  paymentMethod: 'COD',
  subtotal: 1000,
  shippingFee: 65,
  finalTotal: 1065,
  remainingDue: 1065,
  trackingToken: 'private-tracking-token',
  items: [{
    productNameEn: 'Leather Bag',
    colorNameEn: 'Black',
    quantity: 2,
    unitPrice: 500,
    subtotal: 1000,
  }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('WhatsApp template delivery', () => {
  it('sends only the configured template with the documented five body parameters', async () => {
    vi.stubEnv('META_WHATSAPP_TOKEN', 'test-token');
    vi.stubEnv('META_WHATSAPP_PHONE_NUMBER_ID', '1392603437274986');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', 'order_confirmation');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_LANGUAGE', 'ar');
    vi.stubEnv('META_WHATSAPP_API_VERSION', 'v27.0');
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ messages: [{ id: 'wamid.test' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendMetaWhatsAppOrderConfirmation(payload);

    expect(result).toEqual({ success: true, messageId: 'wamid.test' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v27.0/1392603437274986/messages');
    expect(options.headers.Authorization).toBe('Bearer test-token');
    const requestBody = JSON.parse(options.body);
    expect(requestBody.type).toBe('template');
    expect(requestBody.template).toEqual({
      name: 'order_confirmation',
      language: { code: 'ar' },
      components: [{
        type: 'body',
        parameters: [
          { type: 'text', text: 'Test Customer' },
          { type: 'text', text: 'ORL-123' },
          { type: 'text', text: 'Leather Bag - Black - qty 2 - 1,000 EGP' },
          { type: 'text', text: '1,065 EGP' },
          { type: 'text', text: '12 Main Street, Building 3, Floor 2, Maadi, Cairo' },
        ],
      }],
    });
    expect(requestBody).not.toHaveProperty('text');
    expect(options.body).not.toContain('private-tracking-token');
  });

  it('does not send free-form or fallback messages when no template is configured', async () => {
    vi.stubEnv('META_WHATSAPP_TOKEN', 'test-token');
    vi.stubEnv('META_WHATSAPP_PHONE_NUMBER_ID', '1392603437274986');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendMetaWhatsAppOrderConfirmation(payload);

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries a rate-limited request when Meta permits an immediate retry', async () => {
    vi.stubEnv('META_WHATSAPP_TOKEN', 'test-token');
    vi.stubEnv('META_WHATSAPP_PHONE_NUMBER_ID', '1392603437274986');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', 'order_confirmation');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 4 } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.retry' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendMetaWhatsAppOrderConfirmation(payload);

    expect(result).toEqual({ success: true, messageId: 'wamid.retry' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry a rejected authorization request or return Meta error text', async () => {
    vi.stubEnv('META_WHATSAPP_TOKEN', 'test-token');
    vi.stubEnv('META_WHATSAPP_PHONE_NUMBER_ID', '1392603437274986');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', 'order_confirmation');
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: { code: 190, message: 'do not expose this detail' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await sendMetaWhatsAppOrderConfirmation(payload);

    expect(result.outcome).toBe('REJECTED');
    expect(result.errorCode).toBe(190);
    expect(result.error).not.toContain('do not expose');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('records server errors as uncertain and does not risk a duplicate retry', async () => {
    vi.stubEnv('META_WHATSAPP_TOKEN', 'test-token');
    vi.stubEnv('META_WHATSAPP_PHONE_NUMBER_ID', '1392603437274986');
    vi.stubEnv('META_WHATSAPP_TEMPLATE_NAME', 'order_confirmation');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await sendMetaWhatsAppOrderConfirmation(payload);

    expect(result.outcome).toBe('UNKNOWN');
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
