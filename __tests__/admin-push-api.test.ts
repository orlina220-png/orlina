import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { siteSetting: { upsert: mocks.upsert, deleteMany: mocks.deleteMany } } }));

import { DELETE, GET, POST } from '../app/api/admin/push-subscriptions/route';

const subscription = {
  endpoint: 'https://push.example/device',
  keys: { p256dh: 'device-public-key', auth: 'device-auth-key' },
};
const request = (method: string, body?: unknown) => new NextRequest('https://orlina.example/api/admin/push-subscriptions', {
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin@example.com' });
});
afterEach(() => vi.unstubAllEnvs());

describe('admin push subscription API', () => {
  it('requires an admin session and exposes only the public VAPID key', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', 'public-key');
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private-key');
    vi.stubEnv('VAPID_SUBJECT', 'mailto:admin@example.com');
    mocks.session.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    mocks.session.mockResolvedValue({ email: 'admin@example.com' });
    expect(await (await GET()).json()).toEqual({ publicKey: 'public-key' });
  });

  it('stores the device subscription without exposing its endpoint as a setting key', async () => {
    const response = await POST(request('POST', subscription));
    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { key: expect.stringMatching(/^admin-push:v1:[a-f0-9]{64}$/) },
      create: {
        key: expect.stringMatching(/^admin-push:v1:[a-f0-9]{64}$/),
        value: JSON.stringify({ endpoint: subscription.endpoint, p256dh: 'device-public-key', auth: 'device-auth-key' }),
      },
      update: {
        value: JSON.stringify({ endpoint: subscription.endpoint, p256dh: 'device-public-key', auth: 'device-auth-key' }),
      },
    });
  });

  it('rejects insecure or malformed endpoints and removes an unsubscribed device', async () => {
    expect((await POST(request('POST', { ...subscription, endpoint: 'http://push.example/device' }))).status).toBe(400);
    expect((await POST(request('POST', { ...subscription, keys: { auth: '' } }))).status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect((await DELETE(request('DELETE', { endpoint: subscription.endpoint }))).status).toBe(200);
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { key: expect.stringMatching(/^admin-push:v1:[a-f0-9]{64}$/) } });
  });
});
