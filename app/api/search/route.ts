import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { readPublicData } from '@/lib/public-cache';
import { STORE_CATALOG_TAG } from '@/lib/catalog-cache';
import { productCovers } from '@/lib/product-cover';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { createRateLimiter } from '@/lib/analytics/rate-limit';
import { trustedClientIp } from '@/lib/request-identity';

export const dynamic = 'force-dynamic';

const searchPageSize = 20;
const allowSearch = createRateLimiter({ limit: 90, windowMs: 60_000 });

interface SearchCursor {
  id: string;
  createdAt: Date;
}

function decodeCursor(value: string): SearchCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('id' in parsed) ||
      typeof parsed.id !== 'string' || !parsed.id || parsed.id.length > 128 || parsed.id.includes('\0') ||
      !('createdAt' in parsed) ||
      typeof parsed.createdAt !== 'string'
    ) {
      return null;
    }

    const createdAt = new Date(parsed.createdAt);
    return Number.isNaN(createdAt.getTime()) ? null : { id: parsed.id, createdAt };
  } catch {
    return null;
  }
}

function encodeCursor(product: { id: string; createdAt: Date }) {
  return Buffer.from(JSON.stringify({
    id: product.id,
    createdAt: product.createdAt.toISOString(),
  })).toString('base64url');
}

export const GET = withDatabaseDiagnostics('api.search.GET', async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  const cursorValue = request.nextUrl.searchParams.get('cursor');
  if (query.includes('\0') || query.length > 120 || (cursorValue?.length ?? 0) > 512) {
    return NextResponse.json({ error: 'Search input is too long.' }, { status: 400, headers: { 'Cache-Control': 'private, no-store' } });
  }

  if (!query) {
    return NextResponse.json(
      { products: [], nextCursor: null },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  const ip = trustedClientIp(request.headers);
  if (ip && !allowSearch(ip)) {
    return NextResponse.json({ error: 'Too many searches. Try again in a minute.' }, {
      status: 429, headers: { 'Cache-Control': 'private, no-store', 'Retry-After': '60' },
    });
  }

  const cursor = cursorValue ? decodeCursor(cursorValue) : null;
  if (cursorValue && !cursor) {
    return NextResponse.json({ error: 'Invalid search cursor.' }, { status: 400 });
  }

  const conditions: Prisma.ProductWhereInput[] = [
    {
      OR: [
        { nameEn: { contains: query, mode: 'insensitive' } },
        { nameAr: { contains: query } },
        { descriptionEn: { contains: query, mode: 'insensitive' } },
        { descriptionAr: { contains: query } },
        {
          colorVariants: {
            some: {
              isAvailable: true,
              OR: [
                { colorNameEn: { contains: query, mode: 'insensitive' } },
                { colorNameAr: { contains: query } },
              ],
            },
          },
        },
      ],
    },
  ];

  if (cursor) {
    conditions.push({
      OR: [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { gt: cursor.id } },
      ],
    });
  }

  try {
    // Keep search text out of persistent cache keys. Throttling and validation run even on hits.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([query, cursor])));
    const records = await readPublicData('search:' + Buffer.from(digest).toString('hex'), [STORE_CATALOG_TAG], 60, async () => {
      const matches = await prisma.product.findMany({
        where: {
          isPublished: true,
          isArchived: false,
          AND: conditions,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: searchPageSize + 1,
        select: {
          id: true,
          slug: true,
          nameEn: true,
          nameAr: true,
          descriptionEn: true,
          descriptionAr: true,
          basePrice: true,
          discountPrice: true,
          createdAt: true,
          colorVariants: {
            where: { isAvailable: true },
            select: { colorNameEn: true, colorNameAr: true },
          },
        },
      });
      const covers = await productCovers(matches.slice(0, searchPageSize).map(product => product.id));
      return matches.map(product => ({ ...product, images: covers.get(product.id) ?? [] }));
    });

    const hasMore = records.length > searchPageSize;
    const page = records.slice(0, searchPageSize);
    const products = page.map((product) => ({
      id: product.id,
      slug: product.slug,
      nameEn: product.nameEn,
      nameAr: product.nameAr,
      descriptionEn: product.descriptionEn,
      descriptionAr: product.descriptionAr,
      price: product.basePrice,
      salePrice: product.discountPrice,
      images: product.images.map((image) => ({ url: image.url, isPrimary: image.isMain })),
      colorVariants: product.colorVariants,
    }));

    return NextResponse.json(
      {
        products,
        nextCursor: hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]) : null,
      },
      // Results depend only on the URL (q + cursor), so the CDN can share them across visitors.
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
    console.error('Product search request failed.', { code });
    return NextResponse.json(
      { error: 'Search is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
});
