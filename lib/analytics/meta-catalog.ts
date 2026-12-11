/**
 * Meta (Facebook / Instagram) product catalog feed builder.
 *
 * One catalog item per colour variant:
 *   id            = colour variant ID  -> matches content_ids (content_type "product") in AddToCart,
 *                                         InitiateCheckout, AddPaymentInfo and Purchase
 *   item_group_id = product ID         -> matches content_ids (content_type "product_group") in ViewContent
 *
 * Only real data is used: items without a real product photo or without a price are left out
 * rather than filled with placeholders. Archived and unpublished products never reach this builder.
 */
import { isVideoMediaUrl, shareImageUrl } from '@/lib/media';
import { getProductPrice } from '@/lib/product-pricing';
import { META_CURRENCY } from './meta-config';

export interface CatalogVariantRecord {
  id: string;
  colorNameEn: string;
  colorNameAr: string;
  stock: number;
  isAvailable: boolean;
  priceOverride: number | null;
}

export interface CatalogProductRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  basePrice: number;
  discountPrice: number | null;
  category: { nameEn: string; nameAr: string } | null;
  colorVariants: CatalogVariantRecord[];
  images: Array<{ url: string; colorVariantId: string | null; isMain: boolean }>;
}

export const META_CATALOG_COLUMNS = [
  'id',
  'item_group_id',
  'title',
  'description',
  'availability',
  'condition',
  'price',
  'sale_price',
  'link',
  'image_link',
  'additional_image_link',
  'brand',
  'product_type',
  'color',
] as const;

export type MetaCatalogItem = Record<(typeof META_CATALOG_COLUMNS)[number], string>;

export interface CatalogBuildResult {
  items: MetaCatalogItem[];
  skipped: { noImage: number; noPrice: number };
}

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;
const MAX_ADDITIONAL_IMAGES = 10;

function clean(text: string | null | undefined, max: number): string {
  return (text || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function formatPrice(amount: number): string {
  return `${(Math.round(amount * 100) / 100).toFixed(2)} ${META_CURRENCY}`;
}

export function absoluteMediaUrl(url: string, siteOrigin: string): string | null {
  if (/^https:\/\//i.test(url)) return url;
  if (/^http:\/\//i.test(url)) return url;
  if (url.startsWith('/') && !url.startsWith('//')) return `${siteOrigin}${url}`;
  return null;
}

export function buildMetaCatalogItems(
  products: CatalogProductRecord[],
  options: { siteOrigin: string; brand: string },
): CatalogBuildResult {
  const items: MetaCatalogItem[] = [];
  const skipped = { noImage: 0, noPrice: 0 };

  for (const product of products) {
    const photos = product.images
      .filter((image) => !isVideoMediaUrl(image.url))
      .map((image) => ({ ...image, absolute: absoluteMediaUrl(shareImageUrl(image.url), options.siteOrigin) }))
      .filter((image): image is typeof image & { absolute: string } => Boolean(image.absolute));
    const shared = photos.filter((image) => !image.colorVariantId);
    const main = photos.find((image) => image.isMain);
    const title = clean(product.nameEn, MAX_TITLE);
    const description = clean(product.descriptionEn, MAX_DESCRIPTION) || title;

    for (const variant of product.colorVariants) {
      const own = photos.filter((image) => image.colorVariantId === variant.id);
      const ordered = [...new Set([...own, ...(main ? [main] : []), ...shared].map((image) => image.absolute))];
      if (!ordered.length) {
        skipped.noImage++;
        continue;
      }
      const { price, originalPrice, hasDiscount } = getProductPrice(product.basePrice, product.discountPrice, variant.priceOverride);
      if (!(originalPrice > 0) || !(price >= 0)) {
        skipped.noPrice++;
        continue;
      }
      items.push({
        id: variant.id,
        item_group_id: product.id,
        title,
        description,
        availability: variant.isAvailable && variant.stock > 0 ? 'in stock' : 'out of stock',
        condition: 'new',
        price: formatPrice(originalPrice),
        sale_price: hasDiscount && price < originalPrice ? formatPrice(price) : '',
        link: `${options.siteOrigin}/product/${encodeURIComponent(product.slug)}`,
        image_link: ordered[0],
        additional_image_link: ordered.slice(1, 1 + MAX_ADDITIONAL_IMAGES).join(','),
        brand: clean(options.brand, 100),
        product_type: clean(product.category?.nameEn, 750),
        color: clean(variant.colorNameEn, 100),
      });
    }
  }
  return { items, skipped };
}

/**
 * Arabic language-override feed (Commerce Manager > Catalog > Data sources > Add language feed).
 * Only the localised text columns plus `id` and `override`.
 */
export function buildArabicOverrideRows(products: CatalogProductRecord[], baseItemIds: Set<string>): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  for (const product of products) {
    const title = clean(product.nameAr, MAX_TITLE);
    if (!title) continue;
    const description = clean(product.descriptionAr, MAX_DESCRIPTION) || title;
    for (const variant of product.colorVariants) {
      if (!baseItemIds.has(variant.id)) continue;
      rows.push({ id: variant.id, override: 'ar_AR', title, description });
    }
  }
  return rows;
}

function csvCell(value: string): string {
  return `"${value.replace(/\r?\n|\r/g, ' ').replace(/"/g, '""')}"`;
}

export function toCsv(columns: readonly string[], rows: Array<Record<string, string>>): string {
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column] ?? '')).join(','));
  return `${lines.join('\n')}\n`;
}
