import { NextRequest, NextResponse } from 'next/server';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { getShopListing } from '@/lib/shop-listing';
import { parseShopSort, SHOP_PAGE_SIZE } from '@/lib/shop-sort';

const MAX_LIMIT = 48;
const MAX_OFFSET = 5000;

function cleanParam(value: string | null, maxLength = 100) {
  const trimmed = value?.trim() ?? '';
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

function cleanInt(value: string | null, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

/**
 * Next slice of the /shop grid (progressive loading). Reads the same cached catalog data as the
 * page itself, so scrolling adds no database queries, and the response is shared through the CDN.
 */
export const GET = withDatabaseDiagnostics('api.shop.products.GET', async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const listing = await getShopListing({
      category: cleanParam(params.get('category')),
      filter: cleanParam(params.get('filter'), 20),
      sort: parseShopSort(params.get('sort')),
      color: cleanParam(params.get('color'), 32),
      offset: cleanInt(params.get('offset'), 0, 0, MAX_OFFSET),
      limit: cleanInt(params.get('limit'), SHOP_PAGE_SIZE, 1, MAX_LIMIT),
    });
    // Requests carry the catalogue version (`v`) the page was rendered with. An order or admin edit
    // rebuilds the catalogue cache, the next /shop render gets a new version, and its requests miss
    // the CDN, so stock is current right away. Unversioned requests get only a short cache.
    const versioned = Boolean(params.get('v'));
    return NextResponse.json(
      { products: listing.products, total: listing.total },
      { headers: { 'Cache-Control': versioned ? 'public, s-maxage=300, stale-while-revalidate=60' : 'public, s-maxage=15' } },
    );
  } catch (error) {
    console.error('Shop page request failed.', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: 'Products are temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
});
