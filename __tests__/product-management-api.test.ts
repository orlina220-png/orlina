import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  transaction: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { POST } from '../app/api/admin/products/bulk/route';

const productRows = [
  { id: 'product-1', slug: 'first-bag', basePrice: 1000, isPublished: true, isArchived: false },
  { id: 'product-2', slug: 'second-bag', basePrice: 500, isPublished: false, isArchived: false },
];

function request(body: unknown) {
  return new NextRequest('http://localhost/api/admin/products/bulk', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin@example.com' });
  mocks.findMany.mockImplementation(({ where }) => productRows.filter(product => where.id.in.includes(product.id)));
  mocks.count.mockResolvedValue(1);
  mocks.update.mockResolvedValue({});
  mocks.audit.mockResolvedValue({});
  mocks.transaction.mockImplementation((callback) => callback({
    product: { findMany: mocks.findMany, count: mocks.count, update: mocks.update },
    adminAuditLog: { create: mocks.audit },
  }));
});
afterEach(() => vi.unstubAllEnvs());

describe('bulk product management API', () => {
  it('requires an admin session and validates the selection', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await POST(request({ ids: ['product-1'], action: 'clear-offer' }))).status).toBe(401);
    mocks.session.mockResolvedValue({ email: 'admin@example.com' });
    expect((await POST(request({ ids: [], action: 'clear-offer' }))).status).toBe(400);
    expect((await POST(request({ ids: ['product-1', 'product-1'], action: 'clear-offer' }))).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('applies one percentage to selected product base prices and records each change', async () => {
    const response = await POST(request({ ids: ['product-1', 'product-2'], action: 'apply-offer', percentage: 20 }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenNthCalledWith(1, { where: { id: 'product-1' }, data: { discountPrice: 800 } });
    expect(mocks.update).toHaveBeenNthCalledWith(2, { where: { id: 'product-2' }, data: { discountPrice: 400 } });
    expect(mocks.audit).toHaveBeenCalledTimes(2);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'PRODUCT_OFFER_APPLIED', detailsJson: '{"percentage":20}' }),
    }));
    expect(await response.json()).toMatchObject({ success: true, updatedCount: 2 });
  });

  it('rejects invalid offers and prevents exceeding the active product limit', async () => {
    expect((await POST(request({ ids: ['product-1'], action: 'apply-offer', percentage: 100 }))).status).toBe(400);
    vi.stubEnv('MAX_ACTIVE_PRODUCTS', '1');
    mocks.count.mockResolvedValue(1);
    const response = await POST(request({ ids: ['product-2'], action: 'set-active', isPublished: true }));
    expect(response.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('activates selected products and records the status change', async () => {
    vi.stubEnv('MAX_ACTIVE_PRODUCTS', '5');
    const response = await POST(request({ ids: ['product-2'], action: 'set-active', isPublished: true }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: 'product-2' }, data: { isPublished: true } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'PRODUCT_STATUS_UPDATED', detailsJson: '{"isPublished":true}' }),
    }));
  });

  it('clears offers without changing product status', async () => {
    const response = await POST(request({ ids: ['product-1'], action: 'clear-offer' }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: 'product-1' }, data: { discountPrice: null } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'PRODUCT_OFFER_REMOVED' }),
    }));
  });
});
