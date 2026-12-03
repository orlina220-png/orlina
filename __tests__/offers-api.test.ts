import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ session: vi.fn(), transaction: vi.fn(), products: vi.fn(), create: vi.fn(), update: vi.fn(), record: vi.fn(), audit: vi.fn(), list: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction, siteSetting: { findMany: mocks.list } } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
import { GET, POST } from '../app/api/admin/offers/route';

const input = { nameEn: 'Four for 1000', nameAr: '', kind: 'BUNDLE', rewardType: 'FREE', rewardValue: 0, status: 'ACTIVE', scope: 'ALL', productIds: [], quantity: 4, bundlePrice: 1000, buyQuantity: 1, freeQuantity: 1, repeat: true, startDate: '', endDate: '' };
const request = (body: unknown) => new NextRequest('http://localhost/api/admin/offers', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin@example.com' });
  mocks.products.mockResolvedValue([{ id: 'p1' }]);
  mocks.record.mockResolvedValue({ updatedAt: new Date('2026-11-03T12:00:00Z') });
  mocks.update.mockResolvedValue({ count: 1 });
  mocks.list.mockResolvedValue([]);
  mocks.transaction.mockImplementation(callback => callback({ product: { findMany: mocks.products }, siteSetting: { create: mocks.create, updateMany: mocks.update, findUniqueOrThrow: mocks.record }, adminAuditLog: { create: mocks.audit } }));
});
describe('offers administration', () => {
  it('protects both reads and writes', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await POST(request({ offer: input }))).status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('persists a complete offer and audit record without modifying product prices', async () => {
    const response = await POST(request({ offer: input }));
    expect(response.status).toBe(201);
    const data = await response.json();
    expect(data.offer).toMatchObject(input);
    expect(mocks.create).toHaveBeenCalledWith({ data: { key: 'promotion:v1:' + data.offer.id, value: JSON.stringify({ ...input, excludedProductIds: [] }) } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'OFFER_CREATED' }) }));
  });
  it('saves customizable buy/get reward settings', async () => {
    const customized = { ...input, nameEn: 'Fourth piece discount', kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'PERCENT_OFF', rewardValue: 10 };
    const response = await POST(request({ offer: customized }));
    expect(response.status).toBe(201);
    expect((await response.json()).offer).toMatchObject(customized);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: { key: expect.any(String), value: JSON.stringify({ ...customized, excludedProductIds: [] }) } }));
  });
  it('persists conditional product and order discounts with per-order limits', async () => {
    for (const kind of ['PRODUCT_DISCOUNT', 'ORDER_DISCOUNT']) {
      const customized = { ...input, kind, rewardType: 'PERCENT_OFF', rewardValue: 15, minQuantity: 3, minSubtotal: 1000, maxDiscount: 200 };
      const response = await POST(request({ offer: customized }));
      expect(response.status).toBe(201);
      expect((await response.json()).offer).toMatchObject(customized);
    }
  });
  it('validates purchase and reward products together without double-counting overlapping selections', async () => {
    mocks.products.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]);
    const customized = { ...input, kind: 'BUY_GET', scope: 'SELECTED', productIds: ['p1'], rewardScope: 'SELECTED', rewardProductIds: ['p1', 'p2'], rewardSelection: 'MOST_EXPENSIVE', maxGroups: 2 };
    const response = await POST(request({ offer: customized }));
    expect(response.status).toBe(201);
    expect(mocks.products).toHaveBeenCalledWith({ where: { id: { in: ['p1', 'p2'] }, isArchived: false }, select: { id: true } });
    expect((await response.json()).offer).toMatchObject(customized);
  });
  it('rejects an unavailable reward product before writing or activating the offer', async () => {
    mocks.products.mockResolvedValue([]);
    const response = await POST(request({ offer: { ...input, kind: 'BUY_GET', rewardScope: 'SELECTED', rewardProductIds: ['missing'] } }));
    expect(response.status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('clears product selections that do not belong to the saved offer type', async () => {
    const response = await POST(request({ offer: { ...input, productIds: ['unused-buy'], rewardScope: 'SELECTED', rewardProductIds: ['unused-reward'] } }));
    expect(response.status).toBe(201);
    expect((await response.json()).offer).toMatchObject({ productIds: [], rewardProductIds: [] });
    expect(mocks.products).not.toHaveBeenCalled();
  });
  it('validates selected products and input bounds', async () => {
    expect((await POST(request({ offer: { ...input, scope: 'SELECTED', productIds: [] } }))).status).toBe(400);
    mocks.products.mockResolvedValue([]);
    expect((await POST(request({ offer: { ...input, scope: 'SELECTED', productIds: ['missing'] } }))).status).toBe(400);
    expect((await POST(request({ offer: { ...input, buyQuantity: 101 } }))).status).toBe(400);
  });
  it('rejects stale concurrent edits without recording success', async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    const response = await POST(request({ id: '82984240-09f2-4330-9664-7fa08f730a08', expectedUpdatedAt: '2026-11-03T10:00:00Z', offer: input }));
    expect(response.status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('saves excluded products for all-products offers and drops them for chosen products', async () => {
    const excluded = await POST(request({ offer: { ...input, excludedProductIds: ['premium', 'premium'] } }));
    expect((await excluded.json()).offer).toMatchObject({ scope: 'ALL', excludedProductIds: ['premium'] });
    mocks.products.mockResolvedValue([{ id: 'p1' }]);
    const chosen = await POST(request({ offer: { ...input, scope: 'SELECTED', productIds: ['p1'], excludedProductIds: ['premium'] } }));
    expect((await chosen.json()).offer).toMatchObject({ scope: 'SELECTED', excludedProductIds: [] });
  });
});
