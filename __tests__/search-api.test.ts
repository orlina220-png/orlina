import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { product: { findMany: mocks.findMany } } }));

import { runWithCloudflareDatabase } from '@/cloudflare/database-context.mjs';
import { createPublicCache } from '@/cloudflare/public-cache.mjs';
vi.mock('@/lib/product-cover', () => ({ productCovers: async (ids: string[]) =>
  new Map(ids.map(id => [id, [{ url: '/bag.webp', isMain: true }]])) }));

import { GET } from '../app/api/search/route';

function createProduct(id: string) {
  return {
    id,
    slug: id,
    nameEn: 'Everyday Tote',
    nameAr: 'حقيبة يومية',
    descriptionEn: 'A practical bag.',
    descriptionAr: 'حقيبة عملية.',
    basePrice: 1250,
    discountPrice: 1100,
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
    images: [{ url: '/bag.webp', isMain: true }],
    colorVariants: [{ colorNameEn: 'Rose', colorNameAr: 'وردي' }],
  };
}

function searchRequest(query: string, cursor?: string) {
  const params = new URLSearchParams({ q: query });
  if (cursor) params.set('cursor', cursor);
  return new NextRequest(`http://localhost/api/search?${params.toString()}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([createProduct('public-product')]);
});

describe('public product search endpoint', () => {
  it('filters the full published catalog on English and Arabic product and available-color fields', async () => {
    const response = await GET(searchRequest('rose'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, s-maxage=60, stale-while-revalidate=300');
    expect(await response.json()).toEqual({
      products: [{
        id: 'public-product',
        slug: 'public-product',
        nameEn: 'Everyday Tote',
        nameAr: 'حقيبة يومية',
        descriptionEn: 'A practical bag.',
        descriptionAr: 'حقيبة عملية.',
        price: 1250,
        salePrice: 1100,
        images: [{ url: '/bag.webp', isPrimary: true }],
        colorVariants: [{ colorNameEn: 'Rose', colorNameAr: 'وردي' }],
      }],
      nextCursor: null,
    });

    const where = mocks.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ isPublished: true, isArchived: false });
    expect(where.AND[0].OR).toEqual(expect.arrayContaining([
      { nameEn: { contains: 'rose', mode: 'insensitive' } },
      { nameAr: { contains: 'rose' } },
      { descriptionEn: { contains: 'rose', mode: 'insensitive' } },
      { descriptionAr: { contains: 'rose' } },
      {
        colorVariants: {
          some: {
            isAvailable: true,
            OR: [
              { colorNameEn: { contains: 'rose', mode: 'insensitive' } },
              { colorNameAr: { contains: 'rose' } },
            ],
          },
        },
      },
    ]));
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 21,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: expect.objectContaining({
        id: true,
        slug: true,
        colorVariants: expect.objectContaining({
          where: { isAvailable: true },
          select: { colorNameEn: true, colorNameAr: true },
        }),
      }),
    }));
  });

  it('does not query the database for an empty search', async () => {
    const response = await GET(searchRequest('   '));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ products: [], nextCursor: null });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('returns a cursor and continues after it without dropping later matches', async () => {
    mocks.findMany.mockResolvedValue(Array.from({ length: 21 }, (_, index) =>
      createProduct(`product-${String(index).padStart(2, '0')}`),
    ));

    const firstResponse = await GET(searchRequest('rose'));
    const firstPage = await firstResponse.json();
    expect(firstPage.products).toHaveLength(20);
    expect(typeof firstPage.nextCursor).toBe('string');

    mocks.findMany.mockResolvedValue([createProduct('product-20')]);
    const nextResponse = await GET(searchRequest('rose', firstPage.nextCursor));
    const nextPage = await nextResponse.json();
    expect(nextPage.products.map((product: { id: string }) => product.id)).toEqual(['product-20']);
    expect(nextPage.nextCursor).toBeNull();

    const nextWhere = mocks.findMany.mock.calls[1][0].where;
    expect(nextWhere.AND[1].OR).toEqual([
      { createdAt: { lt: new Date('2026-01-02T03:04:05.000Z') } },
      { createdAt: new Date('2026-01-02T03:04:05.000Z'), id: { gt: 'product-19' } },
    ]);
  });

  it('coalesces identical public searches and refreshes after catalog edits', async () => {
    const cache = createPublicCache();
    const load = () => runWithCloudflareDatabase(() => GET(searchRequest('rose')), cache);
    await Promise.all([load(), load()]);
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
    cache.invalidate(['store-catalog']);
    await load();
    expect(mocks.findMany).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed cursors without querying the database', async () => {
    const response = await GET(searchRequest('rose', 'not-a-cursor'));

    expect(response.status).toBe(400);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('returns a visible service error when the database query fails', async () => {
    mocks.findMany.mockRejectedValue(new Error('database connection failure'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await GET(searchRequest('rose'));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Search is temporarily unavailable.' });
    expect(log).toHaveBeenCalledWith('Product search request failed.', { code: 'unknown' });
  });
});
