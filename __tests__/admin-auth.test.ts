import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  compare: vi.fn(),
  createAuditLog: vi.fn(),
  cookies: vi.fn(),
  cookieGet: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    adminUser: { findUnique: mocks.findUnique },
    adminAuditLog: { create: mocks.createAuditLog },
  },
}));

vi.mock('bcryptjs', () => ({
  default: { compare: mocks.compare },
}));

vi.mock('next/headers', () => ({
  cookies: mocks.cookies,
}));

import {
  authenticateAdmin,
  createSessionToken,
  getAdminSession,
  verifySessionToken,
} from '@/lib/auth';

describe('admin authentication and sessions', () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_SECRET = 'test-secret-with-at-least-thirty-two-characters';
    delete process.env.NEXTAUTH_SECRET;
    mocks.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'orlinaadmin',
      passwordHash: 'bcrypt-hash',
      name: 'ORLINA Administrator',
      role: 'ADMIN',
    });
    mocks.compare.mockResolvedValue(true);
    mocks.createAuditLog.mockResolvedValue({});
    mocks.cookieGet.mockReturnValue(undefined);
    mocks.cookies.mockResolvedValue({ get: mocks.cookieGet });
  });

  it('invalidates a Pages session after the administrator revision changes', async () => {
    vi.stubEnv('ORLINA_PAGES_PRODUCTION', '1');
    const session = { userId: 'admin-1', email: 'admin@example.test', name: 'Admin', role: 'ADMIN' };
    mocks.findUnique.mockResolvedValue({ role: 'ADMIN', updatedAt: new Date('2026-12-03T00:00:00Z') });
    const token = await createSessionToken(session);
    await expect(verifySessionToken(token)).resolves.toEqual(session);
    mocks.findUnique.mockResolvedValue({ role: 'ADMIN', updatedAt: new Date('2026-12-04T00:00:00Z') });
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it('does not accept a Pages session on the Vercel deployment', async () => {
    vi.stubEnv('ORLINA_PAGES_PRODUCTION', '1');
    const session = { userId: 'admin-1', email: 'admin@example.test', name: 'Admin', role: 'ADMIN' };
    mocks.findUnique.mockResolvedValue({ role: 'ADMIN', updatedAt: new Date('2026-12-03T00:00:00Z') });
    const token = await createSessionToken(session);
    vi.stubEnv('ORLINA_PAGES_PRODUCTION', '');
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it('authenticates the exact configured identifier and preserves password whitespace', async () => {
    const result = await authenticateAdmin(' ORLINAADMIN ', ' exact password ');

    expect(mocks.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'orlinaadmin' } }));
    expect(mocks.compare).toHaveBeenCalledWith(' exact password ', 'bcrypt-hash');
    expect(result).toMatchObject({ userId: 'admin-1', role: 'ADMIN' });
  });

  it('does not map generic usernames to an arbitrary administrator', async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(authenticateAdmin('admin', 'password')).resolves.toBeNull();
    expect(mocks.compare).not.toHaveBeenCalled();
  });

  it('rejects users without the ADMIN role', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'orlinaadmin',
      passwordHash: 'bcrypt-hash',
      name: 'ORLINA Administrator',
      role: 'STAFF',
    });

    await expect(authenticateAdmin('orlinaadmin', 'password')).resolves.toBeNull();
    expect(mocks.compare).not.toHaveBeenCalled();
  });

  it('issues and verifies an admin session token and rejects non-admin claims', async () => {
    const adminSession = {
      userId: 'admin-1',
      email: 'orlinaadmin',
      name: 'ORLINA Administrator',
      role: 'ADMIN',
    };
    const token = await createSessionToken(adminSession);

    await expect(verifySessionToken(token)).resolves.toEqual(adminSession);
    await expect(verifySessionToken(await createSessionToken({ ...adminSession, role: 'STAFF' }))).resolves.toBeNull();

    mocks.cookieGet.mockReturnValue({ value: token });
    await expect(getAdminSession()).resolves.toEqual(adminSession);
  });

  it('requires a strong configured session secret', async () => {
    process.env.AUTH_SECRET = 'short';
    delete process.env.NEXTAUTH_SECRET;

    await expect(createSessionToken({
      userId: 'admin-1',
      email: 'orlinaadmin',
      name: 'ORLINA Administrator',
      role: 'ADMIN',
    })).rejects.toThrow('must contain at least 32 characters');
  });
});
