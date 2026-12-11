import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ webhook: vi.fn(async () => new Set<string>()) }));
vi.mock('@/lib/whatsapp-webhook', () => ({ processWhatsAppWebhookPayload: mocks.webhook }));

import { GET, POST } from '@/app/api/webhooks/whatsapp/route';

const url = 'https://orlina.example/api/webhooks/whatsapp';
const appSecret = 'test-meta-app-secret';
function request(body: string, signedBody = body) {
  const signature = createHmac('sha256', appSecret).update(signedBody).digest('hex');
  return new Request(url, { method: 'POST', headers: { 'x-hub-signature-256': `sha256=${signature}` }, body });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN', 'test-verify-token');
  vi.stubEnv('WHATSAPP_APP_SECRET', appSecret);
});
afterEach(() => vi.unstubAllEnvs());

describe('WhatsApp webhook endpoint', () => {
  it('returns the exact verification challenge', async () => {
    const response = await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=challenge-123`));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('challenge-123');
  });

  it('retains compatibility with the legacy verification token alias', async () => {
    vi.stubEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN', '');
    vi.stubEnv('META_WHATSAPP_VERIFY_TOKEN', '');
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'legacy');
    expect((await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=legacy&hub.challenge=ok`))).status).toBe(200);
  });

  it('rejects an incorrect verification token', async () => {
    expect((await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=bogus&hub.challenge=ok`))).status).toBe(403);
  });

  it('rejects missing and tampered signatures before ingesting JSON', async () => {
    expect((await POST(new Request(url, { method: 'POST', body: '{}' }))).status).toBe(401);
    expect((await POST(request('{"valid":true}', '{"valid":false}'))).status).toBe(401);
    expect(mocks.webhook).not.toHaveBeenCalled();
  });

  it('verifies raw UTF-8 bytes before parsing and safely bounds the body size', async () => {
    expect((await POST(request('{\n"text": "أورلينا"\n}'))).status).toBe(200);
    expect(mocks.webhook).toHaveBeenCalledWith({ text: 'أورلينا' });
    expect((await POST(request('x'.repeat(1024 * 1024 + 1)))).status).toBe(413);
    expect((await POST(request('x'))).status).toBe(400);
  });
});
