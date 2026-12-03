import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { SHOP_PRODUCTS_TAG, STORE_CACHE_SECONDS, STORE_CATALOG_TAG } from './catalog-cache';
import { getProductPrice, getQuantityOfferSubtotal } from './product-pricing';
import { collectShopColors, filterShopByColor, SHOP_PAGE_SIZE, sortShopProducts, type ShopColor, type ShopSort } from './shop-sort';

// One cached catalog read per category/filter, shared by the /shop page and /api/shop/products, so loading
// further pages never adds database queries. Cached a day; admin edits and stock changes clear it via revalidateStoreCatalog().
const getShopData = unstable_cache(async (category: string, filter: string) => {
  const query = { category, filter };
  const [products, categories] = await Promise.all([prisma.product.findMany({
    where: {
      isPublished: true,
      isArchived: false,
      ...(query.category ? { category: { slug: query.category, isActive: true } } : {}),
      ...(query.filter === 'new' ? { isNewArrival: true } : {}),
      ...(query.filter === 'sale' ? {
        OR: [
          { discountPrice: { not: null } },
          { offerQuantity: { not: null }, offerPrice: { not: null } },
        ],
      } : {}),
    },
    select: {
      id: true,
      slug: true,
      nameEn: true,
      nameAr: true,
      basePrice: true,
      discountPrice: true,
      offerQuantity: true,
      offerPrice: true,
      isNewArrival: true,
      isBestSeller: true,
      createdAt: true,
      colorVariants: {
        orderBy: { displayOrder: 'asc' },
        select: {
          id: true,
          colorNameEn: true,
          colorNameAr: true,
          colorHex: true,
          sku: true,
          stock: true,
          priceOverride: true,
          isAvailable: true,
          restockedAt: true,
        },
      },
      images: {
        orderBy: { displayOrder: 'asc' },
        select: { id: true, url: true, colorVariantId: true, isMain: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  }), prisma.category.findMany({
    where: {
      isActive: true,
      products: { some: { isPublished: true, isArchived: false } },
    },
    select: { id: true, slug: true, nameEn: true, nameAr: true },
    orderBy: { displayOrder: 'asc' },
  })]);
  // Changes every time this cache entry is rebuilt (e.g. right after an order or admin edit).
  // The grid sends it with every page request, so CDN-cached pages are never older than the page itself.
  const version = Date.now();
  return [products, categories, version] as const;
}, ['shop-data-v2'], { revalidate: STORE_CACHE_SECONDS, tags: [STORE_CATALOG_TAG, SHOP_PRODUCTS_TAG] });

type ShopData = Awaited<ReturnType<typeof getShopData>>;
export type ShopListingProduct = ShopData[0][number];
export type ShopCategory = ShopData[1][number];

export interface ShopListingQuery {
  category?: string | null;
  filter?: string | null;
  sort?: ShopSort;
  color?: string | null;
  offset?: number;
  limit?: number;
}

export interface ShopListing {
  products: ShopListingProduct[];
  total: number;
  availableColors: ShopColor[];
  categories: ShopCategory[];
  /** Identifies the cached catalogue snapshot; changes whenever stock, prices or products change. */
  version: number;
}

function isOnSale(product: ShopListingProduct) {
  return getProductPrice(product.basePrice, product.discountPrice).hasDiscount ||
    (product.offerQuantity !== null && product.offerPrice !== null &&
      getQuantityOfferSubtotal(product.basePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) < product.basePrice * product.offerQuantity);
}

/** One page of the shop grid with the same filtering and ordering rules the shop has always used. */
export async function getShopListing(query: ShopListingQuery): Promise<ShopListing> {
  const [products, categories, version] = await getShopData(query.category ?? '', query.filter ?? '');
  const visible = query.filter === 'sale' ? products.filter(isOnSale) : products;
  const ordered = sortShopProducts(filterShopByColor(visible, query.color ?? null), query.sort ?? 'newest');
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const limit = Math.max(1, Math.floor(query.limit ?? SHOP_PAGE_SIZE));
  return {
    products: ordered.slice(offset, offset + limit),
    total: ordered.length,
    availableColors: collectShopColors(visible),
    categories,
    version,
  };
}
