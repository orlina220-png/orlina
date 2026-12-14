import { it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as filter } from '@/app/api/admin/orders/catalog/route';
import { GET as offers } from '@/app/api/admin/offers/products/route';
const mock = vi.hoisted(() => ({ auth: vi.fn(), products: vi.fn(), raw: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getAdminSession: mock.auth }));
vi.mock('@/lib/prisma', () => ({ prisma: { product: { findMany: mock.products }, $queryRaw: mock.raw } }));
beforeEach(() => vi.resetAllMocks());
const url = 'http://localhost/api/admin/orders/catalog?mode=filter&page=2&q=Bag';

it('never runs admin picker queries without a session', async () => {
  for (const response of [await filter(new NextRequest(url)), await offers()]) {
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }
  expect(mock.products).not.toHaveBeenCalled();
  expect(mock.raw).not.toHaveBeenCalled();
});
it('filters on the server and loads only one page of names including drafts', async () => {
  mock.auth.mockResolvedValue({ userId: 'a' });
  mock.products.mockResolvedValue(Array.from({ length: 21 }, (_, id) => ({ id })));
  const response = await filter(new NextRequest(url));
  const data = await response.json();
  expect(data.products).toHaveLength(20);
  expect(data.hasMore).toBe(true);
  expect(mock.products.mock.calls[0][0]).toMatchObject({
    skip: 20, take: 21, where: { isArchived: false }, select: { id: true, nameEn: true, nameAr: true },
  });
  expect(mock.products.mock.calls[0][0].where.isPublished).toBeUndefined();
});
