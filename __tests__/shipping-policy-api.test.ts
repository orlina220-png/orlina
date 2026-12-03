import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DEFAULT_SHIPPING_POLICY } from '../lib/shipping-policy';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  transaction: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  findUniqueOrThrow: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: mocks.revalidateTag,
  unstable_cache: (callback: () => unknown) => callback,
}));

import { PUT } from '../app/api/admin/shipping-policy/route';

const request = (body: unknown) => new NextRequest('http://localhost/api/admin/shipping-policy', {
  method: 'PUT',
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin@example.com' });
  mocks.findUnique.mockResolvedValue(null);
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.create.mockResolvedValue(undefined);
  mocks.findUniqueOrThrow.mockResolvedValue({ updatedAt: new Date('2026-10-28T00:00:00.000Z') });
  mocks.transaction.mockImplementation((callback) => callback({
    siteSetting: {
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
      create: mocks.create,
      findUniqueOrThrow: mocks.findUniqueOrThrow,
    },
    adminAuditLog: { create: mocks.audit },
  }));
});

describe('shipping policy API', () => {
  it('requires an admin session', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await PUT(request({ policy: DEFAULT_SHIPPING_POLICY, revision: null }))).status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('saves the policy, revision, and audit record', async () => {
    const response = await PUT(request({ policy: DEFAULT_SHIPPING_POLICY, revision: null }));
    expect(response.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ key: 'shipping_policy_content' }),
    }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'SHIPPING_POLICY_UPDATED' }),
    }));
    expect(mocks.revalidateTag).toHaveBeenCalledWith('shipping-policy', { expire: 0 });
    expect((await response.json()).policy).toEqual(DEFAULT_SHIPPING_POLICY);
  });

  it('rejects invalid bilingual policy content', async () => {
    const response = await PUT(request({ policy: { en: {}, ar: {} }, revision: null }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('prevents overwriting a policy changed in another session', async () => {
    mocks.findUnique.mockResolvedValue({
      value: JSON.stringify({ policy: DEFAULT_SHIPPING_POLICY, revision: 'newer-revision' }),
    });
    const response = await PUT(request({ policy: DEFAULT_SHIPPING_POLICY, revision: null }));
    expect(response.status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
