import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  productFindMany: vi.fn(),
  productFindUnique: vi.fn(),
  heroSlideFindMany: vi.fn(),
  categoryFindMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: { findMany: mocks.productFindMany, findUnique: mocks.productFindUnique },
    heroSlide: { findMany: mocks.heroSlideFindMany },
    category: { findMany: mocks.categoryFindMany },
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
  mocks.categoryFindMany.mockResolvedValue([]);
  mocks.transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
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

    expect(mocks.productFindMany).toHaveBeenCalledTimes(3);
    for (const [args] of mocks.productFindMany.mock.calls) {
      expectUnavailableVariantsIncluded(args.select);
    }
  });

  it('passes unavailable variants through the shop listing query', async () => {
    await ShopPage({ searchParams: Promise.resolve({}) });

    expect(mocks.productFindMany).toHaveBeenCalledTimes(1);
    expectUnavailableVariantsIncluded(mocks.productFindMany.mock.calls[0][0].select);
  });

  it('passes unavailable variants through the product detail query', async () => {
    await ProductPage({ params: Promise.resolve({ slug: 'product' }) });

    expect(mocks.productFindUnique).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        colorVariants: expect.objectContaining({
          orderBy: { displayOrder: 'asc' },
        }),
      }),
    }));
    expect(mocks.productFindUnique.mock.calls[0][0].include.colorVariants).not.toHaveProperty('where');
  });
});
