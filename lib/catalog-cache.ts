import { revalidatePath } from 'next/cache';
import { prisma } from './prisma';
import { CATEGORIES_TAG, HOME_TAG, PRODUCT_DETAILS_TAG, RELATED_TAG, invalidatePublicData, productTag } from './public-cache';

/** Tag on every cached storefront catalog read (layout category menu, shop listing). */
export const STORE_CATALOG_TAG = 'store-catalog';
/** Legacy tag on the shop listing cache; kept so older cache entries are cleared too. */
export const SHOP_PRODUCTS_TAG = 'shop-products';

/**
 * How long cached storefront reads and pages live before a time-based refresh. Admin edits and
 * orders that move stock clear them on demand, so this is only a safety net; every page inherits
 * the shortest cache time of what it reads, so a short value here made every page refresh every
 * few minutes (and run a function each time) on Vercel.
 */
export const STORE_CACHE_SECONDS = 86400;

/**
 * Drop cached catalog reads right away after an admin change to products, categories or stock,
 * so the long cache lifetimes that keep database traffic low never show stale data after an edit.
 */
export function revalidateStoreCatalog(slugs: Iterable<string> = [], categoryChange = false) {
  const productTags = Array.from(new Set(slugs), productTag);
  const invalidateAllDetails = categoryChange || productTags.length > 32 || productTags.some(tag => tag.length > 192);
  invalidatePublicData(STORE_CATALOG_TAG, SHOP_PRODUCTS_TAG, HOME_TAG, RELATED_TAG, CATEGORIES_TAG,
    ...(invalidateAllDetails ? [PRODUCT_DETAILS_TAG] : productTags));
}

/**
 * Refresh the storefront after stock changed on the given colour variants.
 *
 * Only the affected product pages are regenerated. Invalidating every product page on each order
 * edit was the main source of ISR writes, and order edits that do not move stock (status, address,
 * notes, payments) never change what the storefront shows, so callers skip this when nothing moved.
 */
export async function revalidateStorefrontStock(variantIds: Iterable<string>, knownSlugs?: Iterable<string>) {
  const ids = [...new Set(variantIds)];
  if (!ids.length) return;

  let slugs = new Set<string>();
  try {
    const variants = knownSlugs ? null : await prisma.productColorVariant.findMany({
      where: { id: { in: ids } },
      select: { product: { select: { slug: true } } },
    });
    slugs = new Set(knownSlugs ?? variants?.map((variant) => variant.product.slug));
    if (!slugs.size) throw new Error('No product slugs resolved');
    for (const slug of slugs) revalidatePath(`/product/${slug}`);
  } catch {
    // If the lookup fails, fall back to refreshing every product page: stale stock is worse than extra writes.
    revalidatePath('/product/[slug]', 'page');
    invalidatePublicData(PRODUCT_DETAILS_TAG);
  }

  revalidatePath('/');
  revalidatePath('/shop');
  const productTags = Array.from(slugs, productTag);
  invalidatePublicData(STORE_CATALOG_TAG, SHOP_PRODUCTS_TAG, HOME_TAG,
    ...(productTags.length > 32 || productTags.some(tag => tag.length > 192) ? [PRODUCT_DETAILS_TAG] : productTags));
}
