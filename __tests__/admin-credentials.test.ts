import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminSession: vi.fn(),
  setAdminSessionCookie: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  createAuditLog: vi.fn(),
  transaction: vi.fn(),
  compare: vi.fn(),
  hash: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAdminSession: mocks.getAdminSession,
  setAdminSessionCookie: mocks.setAdminSessionCookie,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminUser: { findUnique: mocks.findUnique },
    $transaction: mocks.transaction,
  },
}));

vi.mock('bcryptjs', () => ({
  default: { compare: mocks.compare, hash: mocks.hash },
}));

import { PUT } from '../app/api/admin/auth/credentials/route';

describe('admin credentials route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminSession.mockResolvedValue({
      userId: 'admin-1',
      email: 'oldname',
      name: 'Admin',
      role: 'ADMIN',
    });
    mocks.findUnique.mockResolvedValue({ id: 'admin-1', email: 'oldname', passwordHash: 'old-hash' });
    mocks.compare.mockResolvedValue(true);
    mocks.hash.mockResolvedValue('new-hash');
    mocks.transaction.mockImplementation(async (callback) => callback({
      adminUser: { update: mocks.update },
      adminAuditLog: { create: mocks.createAuditLog },
    }));
  });

  it('requires an authenticated admin and current password', async () => {
    mocks.getAdminSession.mockResolvedValue(null);
    const response = await PUT(new NextRequest('http://localhost/api/admin/auth/credentials', {
      method: 'PUT',
      body: JSON.stringify({ username: 'newname', currentPassword: 'current', newPassword: '' }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it('updates username and password together and refreshes the session', async () => {
    const response = await PUT(new NextRequest('http://localhost/api/admin/auth/credentials', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ' NewName ', currentPassword: 'current', newPassword: 'new-password-123' }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: 'admin-1' } });
    expect(mocks.compare).toHaveBeenCalledWith('current', 'old-hash');
    expect(mocks.hash).toHaveBeenCalledWith('new-password-123', 12);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'admin-1' },
      data: { email: 'newname', passwordHash: 'new-hash' },
    });
    expect(mocks.setAdminSessionCookie).toHaveBeenCalledWith({
      userId: 'admin-1',
      email: 'newname',
      name: 'Admin',
      role: 'ADMIN',
    });
    expect(await response.json()).toMatchObject({ success: true, username: 'newname' });
  });

  it('rejects an incorrect current password without changing credentials', async () => {
    mocks.compare.mockResolvedValue(false);
    const response = await PUT(new NextRequest('http://localhost/api/admin/auth/credentials', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'newname', currentPassword: 'incorrect', newPassword: '' }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.setAdminSessionCookie).not.toHaveBeenCalled();
  });
});
