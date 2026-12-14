import { timingSafeEqual } from 'crypto';
import { connection, NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { STORE_CATALOG_TAG } from '@/lib/catalog-cache';
import { readPublicData } from '@/lib/public-cache';
import { siteOrigin } from '@/lib/analytics/meta-capi';
import {
  META_CATALOG_COLUMNS,
  buildArabicOverrideRows,
  buildMetaCatalogItems,
  toCsv,
  type CatalogProductRecord,
} from '@/lib/analytics/meta-catalog';

/**
 * Meta catalog data feed: GET /feeds/meta-catalog.csv  (Arabic language feed: ?lang=ar)
 *
 * Public product data only (no customer, stock-count or admin data). Lives outside /api because
 * robots.txt disallows /api/. Optional META_CATALOG_FEED_TOKEN: when set, Meta must fetch
 * /feeds/meta-catalog.csv?key=<token>.
 * Cached for 15 minutes and cleared immediately by admin product/category/stock changes.
 */

export const maxDuration = 20;

const loadCatalogRecords = async (): Promise<CatalogProductRecord[]> => prisma.product.findMany({
  where: { isPublished: true, isArchived: false },
  orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
  select: {
    id: true,
    slug: true,
    nameEn: true,
    nameAr: true,
    descriptionEn: true,
    descriptionAr: true,
    basePrice: true,
    discountPrice: true,
    category: { select: { nameEn: true, nameAr: true } },
    colorVariants: {
      orderBy: { displayOrder: 'asc' },
      select: { id: true, colorNameEn: true, colorNameAr: true, stock: true, isAvailable: true, priceOverride: true },
    },
    images: {
      orderBy: [{ displayOrder: 'asc' }],
      select: { url: true, colorVariantId: true, isMain: true },
    },
  },
});
const getCatalogRecords = unstable_cache(loadCatalogRecords, ['meta-catalog-feed-v1'], { revalidate: 900, tags: [STORE_CATALOG_TAG] });

function keyMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const requiredKey = (process.env.META_CATALOG_FEED_TOKEN || '').trim();
  if (requiredKey && !keyMatches(req.nextUrl.searchParams.get('key'), requiredKey)) {
    return new NextResponse('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const products = await readPublicData('meta-catalog', [STORE_CATALOG_TAG], 900, loadCatalogRecords, getCatalogRecords);
    // Links must use the public domain even if NEXT_PUBLIC_SITE_URL is missing in this environment.
    const origin = siteOrigin(req.nextUrl.origin);
    if (/localhost|127\.0\.0\.1/.test(origin) && process.env.VERCEL_ENV === 'production') {
      console.warn('[Meta catalog] feed links resolve to a local address; set NEXT_PUBLIC_SITE_URL');
    }
    const { items, skipped } = buildMetaCatalogItems(products, {
      siteOrigin: origin,
      brand: (process.env.META_CATALOG_BRAND || 'ORLINA').trim(),
    });
    if (skipped.noImage || skipped.noPrice) {
      console.warn('[Meta catalog] items left out of the feed', skipped);
    }

    const arabic = req.nextUrl.searchParams.get('lang') === 'ar';
    const csv = arabic
      ? toCsv(['id', 'override', 'title', 'description'], buildArabicOverrideRows(products, new Set(items.map((item) => item.id))))
      : toCsv(META_CATALOG_COLUMNS, items);

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `inline; filename="orlina-meta-catalog${arabic ? '-ar' : ''}.csv"`,
        'Cache-Control': requiredKey ? 'private, no-store' : 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch (err) {
    console.error('[Meta catalog] feed generation failed:', err instanceof Error ? err.message : 'unknown error');
    return new NextResponse('Catalog temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' } });
  }
}
