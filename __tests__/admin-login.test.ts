import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  authenticateAdmin: vi.fn(),
  setAdminSessionCookie: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  authenticateAdmin: mocks.authenticateAdmin,
  setAdminSessionCookie: mocks.setAdminSessionCookie,
}));

import { POST } from '../app/api/admin/auth/login/route';

describe('admin login route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authenticateAdmin.mockResolvedValue({
      userId: 'admin-1',
      email: 'orlinaadmin',
      name: 'ORLINA Administrator',
      role: 'ADMIN',
    });
    mocks.setAdminSessionCookie.mockResolvedValue(undefined);
  });

  it('creates a session cookie after successful authentication', async () => {
    const response = await POST(new NextRequest('http://localhost/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'orlinaadmin', password: 'strong password' }),
    }));

    expect(response.status).toBe(200);
    expect(mocks.authenticateAdmin).toHaveBeenCalledWith('orlinaadmin', 'strong password');
    expect(mocks.setAdminSessionCookie).toHaveBeenCalledWith({
      userId: 'admin-1',
      email: 'orlinaadmin',
      name: 'ORLINA Administrator',
      role: 'ADMIN',
    });
    expect(await response.json()).toMatchObject({ success: true });
  });

  it('does not create a session for invalid credentials', async () => {
    mocks.authenticateAdmin.mockResolvedValue(null);
    const response = await POST(new NextRequest('http://localhost/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'orlinaadmin', password: 'wrong password' }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.setAdminSessionCookie).not.toHaveBeenCalled();
  });

  it('returns a client error for malformed login payloads', async () => {
    const response = await POST(new NextRequest('http://localhost/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    }));

    expect(response.status).toBe(400);
    expect(mocks.authenticateAdmin).not.toHaveBeenCalled();
  });
});
