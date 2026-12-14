import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  productFindMany: vi.fn(),
  window: vi.fn(),
  indexProducts: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock('next/cache', () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: { findMany: mocks.productFindMany },
    $queryRaw: mocks.queryRaw,
  },
}));

import { getShopListing } from '../lib/shop-listing';

function product(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `p${index}`,
    slug: `bag-${index}`,
    nameEn: `Bag ${index}`,
    nameAr: `حقيبة ${index}`,
    basePrice: 500,
    discountPrice: null,
    offerQuantity: null,
    offerPrice: null,
    isNewArrival: false,
    isBestSeller: false,
    // Database order is newest first.
    createdAt: new Date(Date.UTC(2026, 0, 100 - index)),
    colorVariants: [{ id: `v${index}`, colorNameEn: index % 2 ? 'Red' : 'Black', colorNameAr: '', colorHex: index % 2 ? '#ff0000' : '#000000', sku: `S${index}`, stock: 1, priceOverride: null, isAvailable: true, restockedAt: null }],
    images: [],
    ...overrides,
  };
}

describe('getShopListing', () => {
  beforeEach(() => {
    mocks.indexProducts.mockReset();
    mocks.window.mockReset();
    mocks.productFindMany.mockReset().mockImplementation(async ({ where }) =>
      (await mocks.indexProducts()).filter((p: { id: string }) => where.id.in.includes(p.id)));
    mocks.queryRaw.mockReset().mockImplementation(async (sql: TemplateStringsArray) => {
      if (sql[0].includes('WITH visible')) return [await mocks.window()];
      if (!sql[0].includes('json_build_array')) return [];
      return (await mocks.indexProducts()).map((p: ReturnType<typeof product>) => ({
        ...p, colors: p.colorVariants.map(v => [v.colorNameEn, v.colorNameAr, v.colorHex]),
      }));
    });
  });

  it('returns one page of products with the full total and colour list', async () => {
    mocks.indexProducts.mockResolvedValue(Array.from({ length: 60 }, (_, index) => product(index)));
    mocks.window.mockResolvedValueOnce({
      ids: Array.from({ length: 24 }, (_, i) => 'p' + i), total: 60,
      availableColors: [{hex:'#000000'}, {hex:'#ff0000'}],
    }).mockResolvedValueOnce({ ids: Array.from({ length: 12 }, (_, i) => 'p' + (48 + i)), total: 60, availableColors: [] });
    const first = await getShopListing({ offset: 0, limit: 24 });
    expect(first.products.map((item) => item.id)).toEqual(Array.from({ length: 24 }, (_, index) => `p${index}`));
    expect(first.total).toBe(60);
    expect(first.availableColors.map((color) => color.hex)).toEqual(['#000000', '#ff0000']);
    const index = mocks.queryRaw.mock.calls.find(([sql]) => sql[0].includes('WITH visible'));
    expect(index?.[0][0]).not.toContain('ProductImage');
    expect(mocks.productFindMany.mock.calls[0][0].where.id.in).toHaveLength(24);

    const last = await getShopListing({ offset: 48, limit: 24 });
    expect(last.products.map((item) => item.id)).toEqual(Array.from({ length: 12 }, (_, index) => `p${index + 48}`));
  });

  it('hydrates cards in the order returned by the database window', async () => {
    mocks.indexProducts.mockResolvedValue([
      product(0),
      product(1),
      product(2, { isBestSeller: true }),
      product(3, { isBestSeller: true }),
    ]);
    mocks.window.mockResolvedValueOnce({ ids: ['p1','p3'], total: 2, availableColors: [{},{}] })
      .mockResolvedValueOnce({ ids: ['p2','p3'], total: 4, availableColors: [] });
    const red = await getShopListing({ color: '#ff0000', offset: 0, limit: 24 });
    expect(red.products.map((item) => item.id)).toEqual(['p1', 'p3']);
    expect(red.total).toBe(2);
    // Colour swatches still cover every product in the category, not only the filtered ones.
    expect(red.availableColors).toHaveLength(2);

    const best = await getShopListing({ sort: 'best_selling', offset: 0, limit: 2 });
    expect(best.products.map((item) => item.id)).toEqual(['p2', 'p3']);
    expect(best.total).toBe(4);
  });

  it('keeps only real discounts on the sale filter', async () => {
    mocks.indexProducts.mockResolvedValue([
      product(0, { discountPrice: 400 }),
      product(1, { discountPrice: 600 }),
    ]);
    const sale = await getShopListing({ filter: 'sale' });
    expect(sale.products.map((item) => item.id)).toEqual(['p0']);
  });
});
