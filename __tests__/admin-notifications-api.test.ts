import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  session: vi.fn(),
  requireAdminSession: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAdminSession: mocks.session,
  requireAdminSession: mocks.requireAdminSession,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: mocks.summary,
    notification: {
      findMany: mocks.findMany,
      count: mocks.count,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
    $transaction: mocks.transaction,
  },
}));

import { NextRequest } from 'next/server';
import { GET, POST } from '../app/api/admin/notifications/route';

beforeEach(() => {
  vi.clearAllMocks();
  const session = { userId: 'admin', email: 'admin@example.test', name: 'Admin', role: 'ADMIN' };
  mocks.session.mockResolvedValue(session);
  mocks.requireAdminSession.mockResolvedValue(session);
  mocks.findMany.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.update.mockResolvedValue({});
  mocks.updateMany.mockResolvedValue({ count: 0 });
  mocks.transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
});

describe('admin notifications API', () => {
  it('does not query private notification data without an admin session', async () => {
    mocks.session.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('loads only a private unread count and cursor until the list is opened', async () => {
    mocks.summary.mockResolvedValue([{ unreadCount: 2, latest: 'last' }]);
    const response = await GET(new NextRequest('http://localhost/api/admin/notifications?summary=1'));
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ unreadCount: 2, latest: 'last' });
    expect(mocks.findMany).not.toHaveBeenCalled();
    mocks.session.mockResolvedValue(null);
    expect((await GET(new NextRequest('http://localhost/api/admin/notifications?summary=1'))).status).toBe(401);
    expect(mocks.summary).toHaveBeenCalledTimes(1);
  });

  it('loads live notification data and unread count in one transaction', async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ notifications: [], unreadCount: 0 });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 30,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: expect.objectContaining({ id: true, isRead: true, createdAt: true }),
    }));
    expect(mocks.count).toHaveBeenCalledWith({ where: { isRead: false } });
  });

  it('surfaces database failures as a server error rather than an auth response', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.findMany.mockRejectedValue(new Error('database connection failure'));

    const response = await GET();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Failed to load notifications.' });
    expect(log).toHaveBeenCalledWith('Admin notification query failed.', { code: 'unknown' });
  });

  it('returns 401 before any write when POST has no admin session', async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error('UNAUTHORIZED: Admin session required'));

    const response = await POST(new NextRequest('http://localhost/api/admin/notifications', {
      method: 'POST',
      body: JSON.stringify({ markAll: true }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed POST JSON without writing notifications', async () => {
    const response = await POST(new NextRequest('http://localhost/api/admin/notifications', {
      method: 'POST',
      body: '{"markAll":',
    }));

    expect(response.status).toBe(400);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('keeps notification database failures as server errors', async () => {
    mocks.updateMany.mockRejectedValue(new Error('database connection failure'));
    const response = await POST(new NextRequest('http://localhost/api/admin/notifications', {
      method: 'POST',
      body: JSON.stringify({ markAll: true }),
    }));

    expect(response.status).toBe(500);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { isRead: false },
      data: { isRead: true },
    });
  });
});
