import { createHmac } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  createMany: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: mocks.transaction },
}));

import { GET, POST } from '@/app/api/webhooks/whatsapp/route';

const appSecret = 'test-meta-app-secret';

function signedRequest(body: string) {
  const signature = createHmac('sha256', appSecret).update(body).digest('hex');
  return new Request('https://orlina.example/api/webhooks/whatsapp', {
    method: 'POST',
    headers: { 'x-hub-signature-256': `sha256=${signature}` },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('META_WHATSAPP_VERIFY_TOKEN', 'test-verify-token');
  vi.stubEnv('META_WHATSAPP_APP_SECRET', appSecret);
  mocks.createMany.mockResolvedValue({ count: 1 });
  mocks.findUnique.mockResolvedValue({ id: 'delivery-1', status: 'SENT' });
  mocks.update.mockResolvedValue({});
  mocks.transaction.mockImplementation((callback) => callback({
    whatsAppWebhookEvent: { createMany: mocks.createMany },
    whatsAppOrderConfirmation: { findUnique: mocks.findUnique, update: mocks.update },
  }));
});

describe('WhatsApp webhook', () => {
  it('verifies Meta using only the configured webhook verify token', async () => {
    const response = await GET(new Request(
      'https://orlina.example/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=challenge-123'
    ));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('challenge-123');
  });

  it('accepts the existing WHATSAPP_VERIFY_TOKEN environment variable', async () => {
    vi.stubEnv('META_WHATSAPP_VERIFY_TOKEN', '');
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'legacy-verify-token');
    const response = await GET(new Request(
      'https://orlina.example/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=legacy-verify-token&hub.challenge=challenge-legacy'
    ));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('challenge-legacy');
  });

  it('rejects a wrong verify token without returning the challenge', async () => {
    const response = await GET(new Request(
      'https://orlina.example/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=secret'
    ));

    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('secret');
  });

  it('rejects unsigned and invalidly signed POST events', async () => {
    const unsigned = await POST(new Request('https://orlina.example/api/webhooks/whatsapp', {
      method: 'POST',
      body: '{}',
    }));
    const invalid = await POST(new Request('https://orlina.example/api/webhooks/whatsapp', {
      method: 'POST',
      headers: { 'x-hub-signature-256': `sha256=${'0'.repeat(64)}` },
      body: '{}',
    }));

    expect(unsigned.status).toBe(401);
    expect(invalid.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('records inbound messages and idempotently updates outbound delivery status', async () => {
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{
        id: 'business-account',
        changes: [{
          field: 'messages',
          value: {
            messages: [{ id: 'wamid.inbound', type: 'text' }],
            statuses: [{ id: 'wamid.order', status: 'delivered', timestamp: '123', recipient_id: '201000000000' }],
          },
        }],
      }],
    });
    mocks.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 0 });

    const first = await POST(signedRequest(body));
    const duplicate = await POST(signedRequest(body));

    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(mocks.createMany).toHaveBeenCalledTimes(4);
    expect(mocks.findUnique).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'DELIVERED', deliveredAt: expect.any(Date) }),
    }));
  });
});
