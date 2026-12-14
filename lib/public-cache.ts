import { getCloudflareRequest } from '@/cloudflare/database-context.mjs';
import { revalidateTag } from 'next/cache';

export const HOME_TAG = 'store-home';
export const CATEGORIES_TAG = 'store-categories';
export const RELATED_TAG = 'store-related';
export const PRODUCT_DETAILS_TAG = 'store-product-details';
export const PUBLIC_SETTINGS_TAG = 'store-public-settings';
export const PUBLIC_OFFERS_TAG = 'store-public-offers';
export const CHECKOUT_SHIPPING_TAG = 'checkout-shipping';

export function productTag(slug: string) {
  return `product:${encodeURIComponent(slug)}`;
}

export function readPublicData<T>(key: string, tags: string[], seconds: number, load: () => Promise<T>, fallback = load): Promise<T> {
  const request = getCloudflareRequest();
  if (!request?.cache) return fallback();
  return request.cache.read(key, tags, seconds * 1000, load, (status: string) => {
    if (request.metrics) request.metrics.cache[status] = (request.metrics.cache[status] ?? 0) + 1;
  });
}

export function invalidatePublicData(...tags: string[]) {
  const request = getCloudflareRequest();
  request?.cache?.invalidate(tags);
  for (const tag of tags) {
    request?.invalidations.add(tag);
    if (tag.length <= 256) revalidateTag(tag, { expire: 0 });
  }
}
