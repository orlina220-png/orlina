import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { SHOP_PRODUCTS_TAG, STORE_CACHE_SECONDS, STORE_CATALOG_TAG } from './catalog-cache';
import { getProductPrice, getQuantityOfferSubtotal } from './product-pricing';
import { collectShopColors, filterShopByColor, SHOP_PAGE_SIZE, sortShopProducts, type ShopColor, type ShopSort } from './shop-sort';
import type { Prisma } from '@prisma/client';
import { readPublicData } from './public-cache';
import { getStoreCategories, productCardSelect, visibleProduct } from './store-catalog';

function loadShopIndex() {
  // Return colours in display order without sending a variant id and parent id for every swatch.
  return prisma.$queryRaw<Array<{
    id: string; categoryId: string | null; createdAt: Date; isNewArrival: boolean; isBestSeller: boolean;
    basePrice: number; discountPrice: number | null; offerQuantity: number | null; offerPrice: number | null;
    colors: [string, string, string][];
  }>>`
    SELECT p.id, p."categoryId", p."createdAt", p."isNewArrival", p."isBestSeller",
      p."basePrice", p."discountPrice", p."offerQuantity", p."offerPrice",
      COALESCE(json_agg(json_build_array(v."colorNameEn", v."colorNameAr", v."colorHex")
        ORDER BY v."displayOrder", v.id) FILTER (WHERE v.id IS NOT NULL), '[]') AS colors
    FROM "Product" p LEFT JOIN "ProductColorVariant" v ON v."productId" = p.id
    WHERE p."isPublished" AND NOT p."isArchived"
    GROUP BY p.id ORDER BY p."createdAt" DESC, p.id`.then(rows => ({
      products: rows.map(({ colors, ...product }) => ({
        ...product, colorVariants: colors.map(([colorNameEn, colorNameAr, colorHex]) => ({ colorNameEn, colorNameAr, colorHex })),
      })),
      version: Date.now(),
    }));
}

const tags = [STORE_CATALOG_TAG, SHOP_PRODUCTS_TAG];
const nextIndex = unstable_cache(loadShopIndex, ['shop-index-v1'], { revalidate: STORE_CACHE_SECONDS, tags });
const shopCardSelect = { ...productCardSelect, createdAt: true } satisfies Prisma.ProductSelect;
const loadCards = (ids: string[]) => prisma.product.findMany({
  where: { ...visibleProduct, id: { in: ids } }, select: shopCardSelect,
});
const nextCards = unstable_cache(loadCards, ['shop-cards-v1'], { revalidate: STORE_CACHE_SECONDS, tags });

type ShopIndexProduct = Awaited<ReturnType<typeof loadShopIndex>>['products'][number];
export type ShopListingProduct = Awaited<ReturnType<typeof loadCards>>[number];
export type ShopCategory = Pick<Awaited<ReturnType<typeof getStoreCategories>>[number], 'id' | 'slug' | 'nameEn' | 'nameAr'>;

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

function isOnSale(product: ShopIndexProduct) {
  return getProductPrice(product.basePrice, product.discountPrice).hasDiscount ||
    (product.offerQuantity !== null && product.offerPrice !== null &&
      getQuantityOfferSubtotal(product.basePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) < product.basePrice * product.offerQuantity);
}

/** One page of the shop grid with the same filtering and ordering rules the shop has always used. */
export async function getShopListing(query: ShopListingQuery): Promise<ShopListing> {
  const [{ products, version }, storeCategories] = await Promise.all([
    readPublicData('shop-index', tags, 600, loadShopIndex, nextIndex), getStoreCategories(),
  ]);
  const categories = storeCategories.map(({ id, slug, nameEn, nameAr }) => ({ id, slug, nameEn, nameAr }));
  const categoryId = categories.find(({ slug }) => slug === query.category)?.id;
  const visible = products.filter(product => (!query.category || product.categoryId === categoryId) &&
    (query.filter === 'sale' ? isOnSale(product) : query.filter !== 'new' || product.isNewArrival));
  const ordered = sortShopProducts(filterShopByColor(visible, query.color ?? null), query.sort ?? 'newest');
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const limit = Math.max(1, Math.floor(query.limit ?? SHOP_PAGE_SIZE));
  const ids = ordered.slice(offset, offset + limit).map(({ id }) => id);
  const rows = ids.length ? await readPublicData(`shop-cards:${ids.join(',')}`, tags, 300,
    () => loadCards(ids), () => nextCards(ids)) : [];
  const cards = new Map(rows.map((product) => [product.id, product]));
  return {
    products: ids.flatMap(id => cards.get(id) ?? []),
    total: ordered.length,
    availableColors: collectShopColors(visible),
    categories,
    version,
  };
}
