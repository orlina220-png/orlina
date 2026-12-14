import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  productFindMany: vi.fn(),
  productFindUnique: vi.fn(),
  heroSlideFindMany: vi.fn(),
  queryRaw: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: { findMany: mocks.productFindMany, findUnique: mocks.productFindUnique },
    heroSlide: { findMany: mocks.heroSlideFindMany },
    $queryRaw: mocks.queryRaw,
    $transaction: mocks.transaction,
  },
}));
vi.mock('next/cache', () => ({ unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn }));
vi.mock('@/components/home/HomeClient', () => ({ HomeClient: () => null }));
vi.mock('@/components/shop/ShopClient', () => ({ ShopClient: () => null }));
vi.mock('@/components/product/ProductViewClient', () => ({ ProductViewClient: () => null }));
vi.mock('react', async () => {
  const react = await vi.importActual<typeof import('react')>('react');
  return { ...react, cache: (callback: (...args: never[]) => unknown) => callback };
});

import HomePage from '../app/page';
import ShopPage from '../app/shop/page';
import ProductPage from '../app/product/[slug]/page';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.productFindMany.mockResolvedValue([]);
  mocks.productFindUnique.mockResolvedValue({
    id: 'product',
    slug: 'product',
    nameEn: 'Everyday Tote',
    nameAr: 'حقيبة يومية',
    descriptionEn: 'A practical bag.',
    descriptionAr: 'حقيبة عملية.',
    basePrice: 1250,
    discountPrice: null,
    isPublished: true,
    isArchived: false,
    category: null,
    colorVariants: [],
    images: [],
  });
  mocks.heroSlideFindMany.mockResolvedValue([]);
  mocks.queryRaw.mockResolvedValue([]);
  mocks.transaction.mockImplementation(callback => callback({
    heroSlide: { findMany: mocks.heroSlideFindMany },
    product: { findMany: mocks.productFindMany },
    $queryRaw: async () => [
      { shelf: 'new', id: 'both' }, { shelf: 'best', id: 'both' },
      { shelf: 'sale', id: 'invalid', basePrice: 10, discountPrice: 15, offerQuantity: null, offerPrice: null },
      ...Array.from({ length: 12 }, (_, i) => ({ shelf: 'sale', id: 'sale' + i, basePrice: 10, discountPrice: 5 })),
    ],
  }));
});

function expectUnavailableVariantsIncluded(select: Record<string, unknown>) {
  expect(select.colorVariants).toEqual(expect.objectContaining({
    orderBy: { displayOrder: 'asc' },
    select: expect.objectContaining({
      id: true,
      colorNameEn: true,
      colorNameAr: true,
      colorHex: true,
      sku: true,
      isAvailable: true,
      stock: true,
      priceOverride: true,
      restockedAt: true,
    }),
  }));
  expect(select.colorVariants).not.toHaveProperty('where');
}

describe('store product variant projections', () => {
  it('passes unavailable variants through homepage collection queries', async () => {
    await HomePage();

    expect(mocks.productFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.productFindMany.mock.calls[0][0].where.id.in).toEqual(['both', ...Array.from({ length: 8 }, (_, i) => 'sale' + i)]);
    for (const [args] of mocks.productFindMany.mock.calls) {
      expectUnavailableVariantsIncluded(args.select);
    }
  });

  it('passes unavailable variants through the shop listing query', async () => {
    mocks.queryRaw.mockImplementation(async (sql: TemplateStringsArray) =>
      sql[0].includes('WITH visible') ? [{ ids: ['product'], total: 1, availableColors: [] }] : []);
    await ShopPage({ searchParams: Promise.resolve({}) });

    expect(mocks.productFindMany).toHaveBeenCalledTimes(1);
    expectUnavailableVariantsIncluded(mocks.productFindMany.mock.calls[0][0].select);
  });

  it('passes unavailable variants through the product detail query', async () => {
    await ProductPage({ params: Promise.resolve({ slug: 'product' }) });

    expectUnavailableVariantsIncluded(mocks.productFindUnique.mock.calls[0][0].select);
  });
});
