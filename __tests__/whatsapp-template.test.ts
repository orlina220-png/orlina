import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buttonPayload, loadApprovedWhatsAppTemplates, orderTemplate, sendWhatsAppMessage } from '@/lib/whatsapp-meta';

const order = {
  orderNumber: 'ORL-123', customerName: 'Test\nCustomer', finalTotal: 1065, paymentMethod: 'COD',
  streetAddress: '12 Main Street', buildingDetails: 'Building 3, Floor 2', city: 'Maadi', governorateNameEn: 'Cairo', governorateNameAr: 'القاهرة',
  items: [{ productNameEn: 'Leather Bag', productNameAr: 'حقيبة جلدية', colorNameEn: 'Black', colorNameAr: 'أسود', quantity: 2, unitPrice: 500, subtotal: 1000 }],
};

beforeEach(() => {
  for (const [key, value] of Object.entries({ WHATSAPP_ACCESS_TOKEN: 'synthetic-token', WHATSAPP_PHONE_NUMBER_ID: '101',
    WHATSAPP_BUSINESS_ACCOUNT_ID: '102', WHATSAPP_APP_SECRET: 'synthetic-secret', WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'synthetic-verify',
    WHATSAPP_API_VERSION: 'v27.0' })) vi.stubEnv(key, value);
});

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('WhatsApp Meta messages', () => {
  it.each([['en_US', 'Cash on delivery', 'Leather Bag'], ['ar', 'الدفع عند الاستلام', 'حقيبة جلدية']])('sends six positional parameters and two opaque buttons in %s', async (language, payment, product) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: 'wamid.test' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const jobId = 'samplejob123456789';
    const template = orderTemplate('orlina_order_confirmation_v1', language, order, jobId, 'synthetic-secret');
    const result = await sendWhatsAppMessage('+201012345678', { type: 'template', template }, jobId);
    expect(result).toEqual({ kind: 'sent', id: 'wamid.test' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://graph.facebook.com/v27.0/101/messages');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ to: '201012345678', biz_opaque_callback_data: jobId, template: { language: { code: language } } });
    const [main, confirm, cancel] = body.template.components;
    expect(main.parameters.map((item: { text: string }) => item.text)).toEqual(['Test Customer', 'ORL-123', expect.stringContaining(product), '1065.00', payment, expect.stringContaining('Building 3')]);
    expect(confirm.parameters[0].payload).toBe(buttonPayload('synthetic-secret', jobId, 'CONFIRM'));
    expect(cancel.parameters[0].payload).not.toBe(confirm.parameters[0].payload);
    expect(buttonPayload('synthetic-secret', 'anotherjob1234567', 'CONFIRM')).not.toBe(confirm.parameters[0].payload);
  });

  it('returns a durable retry signal for a documented throttle', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: { code: 130429 } }, { status: 429, headers: { 'Retry-After': '80' } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendWhatsAppMessage('+201012345678', {})).toMatchObject({ kind: 'retry', retryAfter: 80_000 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('does not blindly retry responses with ambiguous acceptance', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({}, { status: 503 })).mockRejectedValueOnce(new Error('connection lost'));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendWhatsAppMessage('+201012345678', {})).toMatchObject({ kind: 'unknown' });
    expect(await sendWhatsAppMessage('+201012345678', {})).toMatchObject({ kind: 'unknown' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('makes no network request when credentials are incomplete', async () => {
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', '');
    vi.stubEnv('META_WHATSAPP_TOKEN', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendWhatsAppMessage('+201012345678', {})).toMatchObject({ kind: 'failed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers only approved Utility templates with the correct button order and parameters', async () => {
    const body = { type: 'BODY', text: 'Hello {{1}}, order {{2}} contains {{3}} for {{4}} by {{5}} to {{6}}. Please respond.' };
    const button = (text: string) => ({ type: 'QUICK_REPLY', text });
    const components = (labels: string[]) => [body, { type: 'BUTTONS', buttons: labels.map(button) }];
    const template = { name: 'orlina_orders', language: 'en_US', status: 'APPROVED', category: 'UTILITY', components: components(['Confirm Order', 'Cancel Order']) };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ data: [{ id: '101' }] })).mockResolvedValueOnce(Response.json({ data: [
      template, { ...template, name: 'wrong_order', components: components(['Cancel Order', 'Confirm Order']) },
      { ...template, name: 'marketing', category: 'MARKETING' }, { ...template, name: 'pending', status: 'PENDING' },
    ] })));
    expect(await loadApprovedWhatsAppTemplates()).toEqual([{ name: 'orlina_orders', language: 'en_US' }]);
  });
});
