import type { Prisma } from '@prisma/client';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { CATEGORIES_TAG, readPublicData } from './public-cache';

export const visibleProduct = { isPublished: true, isArchived: false } as const;

export const productCardSelect = {
  id: true, slug: true, nameEn: true, nameAr: true,
  basePrice: true, discountPrice: true, offerQuantity: true, offerPrice: true,
  isNewArrival: true, isBestSeller: true,
  colorVariants: {
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true, colorNameEn: true, colorNameAr: true, colorHex: true, sku: true,
      stock: true, priceOverride: true, isAvailable: true, restockedAt: true,
    },
  },
  images: {
    orderBy: { displayOrder: 'asc' },
    select: { id: true, url: true, colorVariantId: true, isMain: true },
  },
} satisfies Prisma.ProductSelect;

type StoreCategory = { id: string; slug: string; nameEn: string; nameAr: string; imageUrl: string | null };

// Keep each former nested `take` inside PostgreSQL. Prisma's separate relation reads transferred
// the candidate products and images before applying the per-parent limits in the client.
function loadStoreCategories() {
  return prisma.$queryRaw<StoreCategory[]>`
    SELECT c.id, c.slug, c."nameEn", c."nameAr", COALESCE(NULLIF(c."imageUrl", ''), photo.url) AS "imageUrl"
    FROM "Category" c
    LEFT JOIN LATERAL (
      SELECT media.url
      FROM (
        SELECT p.id, p."createdAt" FROM "Product" p
        WHERE p."categoryId" = c.id AND p."isPublished" AND NOT p."isArchived"
        ORDER BY p."createdAt" DESC, p.id LIMIT 8
      ) candidate
      CROSS JOIN LATERAL (
        SELECT i.id, i.url, i."isMain", i."displayOrder" FROM "ProductImage" i WHERE i."productId" = candidate.id
        ORDER BY i."isMain" DESC, i."displayOrder", i.id LIMIT 4
      ) media
      WHERE regexp_replace(media.url, '[?#].*$', '') !~* '\\.(mp4|webm|mov|m4v)$'
      ORDER BY candidate."createdAt" DESC, candidate.id, media."isMain" DESC, media."displayOrder", media.id
      LIMIT 1
    ) photo ON NULLIF(c."imageUrl", '') IS NULL
    WHERE c."isActive" AND EXISTS (
      SELECT 1 FROM "Product" p WHERE p."categoryId" = c.id AND p."isPublished" AND NOT p."isArchived"
    )
    ORDER BY c."displayOrder", c.id`;
}

const nextStoreCategories = unstable_cache(loadStoreCategories, ['store-categories-v2'], {
  revalidate: 1800, tags: [CATEGORIES_TAG],
});

export const getStoreCategories = cache(() =>
  readPublicData('categories', [CATEGORIES_TAG], 1800, loadStoreCategories, nextStoreCategories));
