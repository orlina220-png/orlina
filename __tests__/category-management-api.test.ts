import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  transaction: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { DELETE, PATCH } from '../app/api/admin/categories/[id]/route';

const routeContext = { params: Promise.resolve({ id: 'category-1' }) };
const patchRequest = (body: unknown) => new NextRequest('http://localhost/api/admin/categories/category-1', {
  method: 'PATCH',
  body: JSON.stringify(body),
});
const deleteRequest = () => new NextRequest('http://localhost/api/admin/categories/category-1', { method: 'DELETE' });
const category = { id: 'category-1', nameEn: 'Totes', nameAr: 'حقائب', isActive: true, _count: { products: 2 } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin@example.com' });
  mocks.findUnique.mockResolvedValue(category);
  mocks.update.mockResolvedValue({ ...category, isActive: false });
  mocks.delete.mockResolvedValue(category);
  mocks.transaction.mockImplementation((callback) => callback({
    category: { findUnique: mocks.findUnique, update: mocks.update, delete: mocks.delete },
    adminAuditLog: { create: mocks.audit },
  }));
});

describe('category management API', () => {
  it('requires an admin session for updates and deletes', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await PATCH(patchRequest({ isActive: false }), routeContext)).status).toBe(401);
    expect((await DELETE(deleteRequest(), routeContext)).status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('updates category names without changing the existing slug', async () => {
    const response = await PATCH(patchRequest({ nameEn: 'New totes', nameAr: 'حقائب جديدة' }), routeContext);
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'category-1' },
      data: { nameEn: 'New totes', nameAr: 'حقائب جديدة' },
    });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'CATEGORY_UPDATED', entityId: 'category-1' }),
    }));
  });

  it('supports activating and deactivating a category', async () => {
    expect((await PATCH(patchRequest({ isActive: false }), routeContext)).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'category-1' },
      data: { isActive: false },
    });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'CATEGORY_STATUS_UPDATED' }),
    }));
  });

  it('rejects partial name updates and missing updates', async () => {
    expect((await PATCH(patchRequest({ nameEn: 'New totes' }), routeContext)).status).toBe(400);
    expect((await PATCH(patchRequest({}), routeContext)).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('deletes categories and records how many products lose their category', async () => {
    const response = await DELETE(deleteRequest(), routeContext);
    expect(response.status).toBe(200);
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: 'category-1' } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: 'CATEGORY_DELETED',
        detailsJson: expect.stringContaining('"unassignedProductCount":2'),
      }),
    }));
    expect(await response.json()).toMatchObject({ success: true, unassignedProductCount: 2 });
  });
});
