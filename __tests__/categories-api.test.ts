import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ session: vi.fn(), transaction: vi.fn(), last: vi.fn(), lookup: vi.fn(), create: vi.fn(), audit: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
import { POST } from '../app/api/admin/categories/route';

const request = (body: unknown) => new NextRequest('http://localhost/api/admin/categories', { method: 'POST', body: JSON.stringify(body) });
const category = { nameEn: 'Shoulder bags', nameAr: 'شنط كتف' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin', userId: 'admin-1' });
  mocks.last.mockResolvedValue({ displayOrder: 4 });
  mocks.lookup.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ ...category, slug: 'shoulder-bags', id: 'category-new', _count: { products: 0 } });
  mocks.transaction.mockImplementation(callback => callback({ category: { findFirst: mocks.last, findUnique: mocks.lookup, create: mocks.create }, adminAuditLog: { create: mocks.audit } }));
});

describe('category creation', () => {
  it('requires an admin session', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await POST(request(category))).status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('creates an active category with the next display order and an audit record', async () => {
    const response = await POST(request(category));
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: { ...category, slug: 'shoulder-bags', displayOrder: 5, isActive: true } }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'CATEGORY_CREATED', entityId: 'category-new' }) }));
    expect((await response.json()).category.id).toBe('category-new');
  });
  it('rejects missing names', async () => {
    expect((await POST(request({ ...category, nameAr: '' }))).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('generates a unique URL slug without asking the admin to enter one', async () => {
    mocks.lookup.mockResolvedValueOnce({ id: 'existing-category' }).mockResolvedValueOnce(null);
    await POST(request(category));
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ slug: 'shoulder-bags-2' }),
    }));
  });
  it('returns a recoverable conflict if a generated slug is claimed concurrently', async () => {
    mocks.create.mockRejectedValue({ code: 'P2002' });
    expect((await POST(request(category))).status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
