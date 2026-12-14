import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { SHOP_PRODUCTS_TAG, STORE_CACHE_SECONDS, STORE_CATALOG_TAG } from './catalog-cache';
import { getProductPrice, getQuantityOfferSubtotal } from './product-pricing';
import { collectShopColors, filterShopByColor, SHOP_PAGE_SIZE, sortShopProducts, type ShopColor, type ShopSort } from './shop-sort';
import type { Prisma } from '@prisma/client';
import { readPublicData } from './public-cache';
import { getStoreCategories, productCardSelect, visibleProduct } from './store-catalog';

// Only sale candidates need JS bundle rounding. Keep the exact checkout price rules.
function loadSaleIndex() {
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
      AND (p."discountPrice" IS NOT NULL OR (p."offerQuantity" IS NOT NULL AND p."offerPrice" IS NOT NULL))
    GROUP BY p.id ORDER BY p."createdAt" DESC, p.id`.then(rows => ({
      products: rows.map(({ colors, ...product }) => ({
        ...product, colorVariants: colors.map(([colorNameEn, colorNameAr, colorHex]) => ({ colorNameEn, colorNameAr, colorHex })),
      })),
      version: Date.now(),
    }));
}

const tags = [STORE_CATALOG_TAG, SHOP_PRODUCTS_TAG];
const nextIndex = unstable_cache(loadSaleIndex, ['sale-index-v2'], { revalidate: STORE_CACHE_SECONDS, tags });
const shopCardSelect = { ...productCardSelect, createdAt: true } satisfies Prisma.ProductSelect;
const loadCards = (ids: string[]) => prisma.product.findMany({
  where: { ...visibleProduct, id: { in: ids } }, select: shopCardSelect,
});
const nextCards = unstable_cache(loadCards, ['shop-cards-v1'], { revalidate: STORE_CACHE_SECONDS, tags });

type ShopIndexProduct = Awaited<ReturnType<typeof loadSaleIndex>>['products'][number];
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

interface Slice {
  ids: string[];
  total: number;
  availableColors: ShopColor[];
}

interface WindowQuery {
  category: string | null;
  newestOnly: boolean;
  bestFirst: boolean;
  color: string | null;
  offset: number;
  limit: number;
}

// Keep swatches in first-seen order across the whole category, including sold out colors.
// A single statement sees one snapshot for the total, ordered ids and swatches.
async function loadWindow({ category, newestOnly, bestFirst, color, offset, limit }: WindowQuery) {
  const [slice] = await prisma.$queryRaw<Slice[]>`
    WITH visible AS (
      SELECT p.id, p."createdAt", p."isBestSeller"
      FROM "Product" p WHERE p."isPublished" AND NOT p."isArchived"
        AND (${category}::text IS NULL OR p."categoryId" = ${category})
        AND (NOT ${newestOnly} OR p."isNewArrival")
    ), matches AS (
      SELECT p.* FROM visible p
      WHERE ${color}::text IS NULL OR EXISTS (
        SELECT 1 FROM "ProductColorVariant" v WHERE v."productId" = p.id AND v."colorHex" = ${color}
      )
    ), palette AS (
      SELECT DISTINCT ON (v."colorHex") v."colorHex", v."colorNameEn", v."colorNameAr",
        p."createdAt", p.id, v."displayOrder", v.id AS variant
      FROM visible p JOIN "ProductColorVariant" v ON v."productId" = p.id
      ORDER BY v."colorHex", p."createdAt" DESC, p.id, v."displayOrder", v.id
    )
    SELECT ARRAY(SELECT id FROM matches ORDER BY (${bestFirst} AND "isBestSeller") DESC,
        "createdAt" DESC, id LIMIT ${limit} OFFSET ${offset}) AS ids,
      (SELECT COUNT(*)::int FROM matches) AS total,
      COALESCE((SELECT json_agg(json_build_object('hex', "colorHex", 'nameEn', "colorNameEn", 'nameAr', "colorNameAr")
        ORDER BY "createdAt" DESC, id, "displayOrder", variant) FROM palette), '[]') AS "availableColors"`;
  return { ...slice, version: Date.now() };
}

const nextWindow = unstable_cache(loadWindow, ['shop-window-v1'], { revalidate: STORE_CACHE_SECONDS, tags });

async function pageIndex(query: ShopListingQuery, category: string | null) {
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const limit = Math.min(1200, Math.max(1, Math.floor(query.limit ?? SHOP_PAGE_SIZE)));
  if (query.filter !== 'sale') {
    const params = { category, newestOnly: query.filter === 'new', bestFirst: query.sort === 'best_selling',
      color: query.color || null, offset, limit };
    const key = !category && !params.newestOnly && !params.bestFirst && !params.color && !offset && limit === SHOP_PAGE_SIZE
      ? 'shop-index' : 'shop-window:' + JSON.stringify(params);
    return readPublicData(key, tags, 600, () => loadWindow(params), () => nextWindow(params));
  }

  const { products, version } = await readPublicData('sale-index', tags, 600, loadSaleIndex, nextIndex);
  const visible = products.filter(p => (!category || p.categoryId === category) && isOnSale(p));
  const ordered = sortShopProducts(filterShopByColor(visible, query.color ?? null), query.sort ?? 'newest');
  return { ids: ordered.slice(offset, offset + limit).map(p => p.id), total: ordered.length,
    availableColors: collectShopColors(visible), version };
}

export async function getShopListing(query: ShopListingQuery): Promise<ShopListing> {
  const storeCategories = await getStoreCategories();
  const categories = storeCategories.map(({ id, slug, nameEn, nameAr }) => ({ id, slug, nameEn, nameAr }));
  const category = categories.find(({ slug }) => slug === query.category)?.id;
  if (query.category && !category) {
    return { products: [], total: 0, availableColors: [], categories, version: Date.now() };
  }
  const { ids, total, availableColors, version } = await pageIndex(query, category ?? null);
  const rows = ids.length ? await readPublicData(`shop-cards:${ids.join(',')}`, tags, 300,
    () => loadCards(ids), () => nextCards(ids)) : [];
  const cards = new Map(rows.map((product) => [product.id, product]));
  return {
    products: ids.flatMap(id => cards.get(id) ?? []),
    total,
    availableColors,
    categories,
    version,
  };
}
