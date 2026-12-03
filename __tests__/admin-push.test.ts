import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  deleteMany: vi.fn(),
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { siteSetting: { findMany: mocks.findMany, deleteMany: mocks.deleteMany } } }));
vi.mock('web-push', () => ({ setVapidDetails: mocks.setVapidDetails, sendNotification: mocks.sendNotification }));

import { adminPushSubscriptionKey, sendAdminOrderPush } from '../lib/admin-push';

const order = { orderId: 'order-1', orderNumber: 'ORL-1', customerName: 'Test customer', finalTotal: 565, paymentMethod: 'COD' };
const configured = () => {
  vi.stubEnv('VAPID_PUBLIC_KEY', 'public-key');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private-key');
  vi.stubEnv('VAPID_SUBJECT', 'mailto:admin@example.com');
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.deleteMany.mockResolvedValue({ count: 1 });
  mocks.sendNotification.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe('admin order push delivery', () => {
  it('does not attempt delivery until VAPID is configured', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sendAdminOrderPush(order);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledOnce();
    warning.mockRestore();
  });

  it('sends an order notification to every registered phone', async () => {
    configured();
    mocks.findMany.mockResolvedValue([
      { key: 'push-1', value: JSON.stringify({ endpoint: 'https://push.example/one', p256dh: 'key-1', auth: 'auth-1' }) },
      { key: 'push-2', value: JSON.stringify({ endpoint: 'https://push.example/two', p256dh: 'key-2', auth: 'auth-2' }) },
    ]);

    await sendAdminOrderPush(order);

    expect(mocks.setVapidDetails).toHaveBeenCalledWith('mailto:admin@example.com', 'public-key', 'private-key');
    expect(mocks.sendNotification).toHaveBeenCalledTimes(2);
    expect(mocks.sendNotification).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/one', keys: { p256dh: 'key-1', auth: 'auth-1' } },
      JSON.stringify({ title: 'New order #ORL-1', body: 'Test customer · 565 EGP · COD', url: '/admin/orders/order-1' }),
    );
  });

  it('removes expired phone subscriptions and reports temporary delivery errors', async () => {
    configured();
    mocks.findMany.mockResolvedValue([
      { key: 'expired', value: JSON.stringify({ endpoint: 'https://push.example/expired', p256dh: 'key', auth: 'auth' }) },
      { key: 'temporary', value: JSON.stringify({ endpoint: 'https://push.example/temporary', p256dh: 'key', auth: 'auth' }) },
    ]);
    mocks.sendNotification.mockImplementation(async ({ endpoint }) => {
      const statusCode = endpoint.endsWith('expired') ? 410 : 503;
      throw Object.assign(new Error('delivery failed'), { statusCode });
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await sendAdminOrderPush(order);

    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { key: 'expired' } });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('uses a stable, opaque setting key for each subscription endpoint', () => {
    expect(adminPushSubscriptionKey('https://push.example/device')).toBe(adminPushSubscriptionKey('https://push.example/device'));
    expect(adminPushSubscriptionKey('https://push.example/device')).not.toContain('push.example');
  });
});
