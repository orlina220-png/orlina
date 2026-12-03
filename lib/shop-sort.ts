/**
 * Shop listing rules shared by the server (initial page + /api/shop/products) and the
 * client (instant re-filtering of already loaded cards), so both always agree on order.
 */

export const SHOP_PAGE_SIZE = 24;

export type ShopSort = 'newest' | 'best_selling';

export interface ShopColor {
  hex: string;
  nameEn: string;
  nameAr: string;
}

interface SortableProduct {
  createdAt?: string | Date | null;
  isBestSeller?: boolean | null;
}

interface ColoredProduct {
  colorVariants?: Array<{ colorHex: string; colorNameEn: string; colorNameAr: string }>;
}

export function parseShopSort(value: string | null | undefined): ShopSort {
  return value === 'best_selling' ? 'best_selling' : 'newest';
}

/** Distinct colour swatches in first-seen order (same order the shop has always shown). */
export function collectShopColors(products: ColoredProduct[]): ShopColor[] {
  const map = new Map<string, ShopColor>();
  for (const product of products) {
    for (const variant of product.colorVariants || []) {
      if (!map.has(variant.colorHex)) {
        map.set(variant.colorHex, { hex: variant.colorHex, nameEn: variant.colorNameEn, nameAr: variant.colorNameAr });
      }
    }
  }
  return Array.from(map.values());
}

/** Products that come in the colour, including sold-out variants (they stay visible, as before). */
export function filterShopByColor<T extends ColoredProduct>(products: T[], colorHex: string | null): T[] {
  if (!colorHex) return [...products];
  return products.filter((product) => product.colorVariants?.some((variant) => variant.colorHex === colorHex));
}

/** Newest first, or best sellers first (stable, so ties keep newest-first order). */
export function sortShopProducts<T extends SortableProduct>(products: T[], sort: ShopSort): T[] {
  const list = [...products];
  if (sort === 'newest') {
    list.sort((a, b) => {
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      return timeB - timeA;
    });
  } else {
    list.sort((a, b) => (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0));
  }
  return list;
}
