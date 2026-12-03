import type { Metadata } from 'next';
import { ShopClient } from '@/components/shop/ShopClient';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { getShopListing } from '@/lib/shop-listing';
import { parseShopSort, SHOP_PAGE_SIZE } from '@/lib/shop-sort';

export const metadata: Metadata = {
  title: 'Shop All Handbags',
  description: 'Explore the full ORLINO luxury handbag collection. Classic totes, chic shoulder bags, and versatile crossbody styles.',
};

// Cached for a day; admin edits and orders that move stock refresh it at once (see lib/catalog-cache.ts).
export const revalidate = 86400;

// Deep links (?page=N) render the first N pages, so crawlers and no-JS visitors can reach every product.
const MAX_SHOP_PAGES = 50;

async function ShopPage({ searchParams }: { searchParams: Promise<{ category?: string; filter?: string; sort?: string; page?: string }> }) {
  const query = await searchParams;
  const sort = parseShopSort(query.sort);
  const page = Math.min(MAX_SHOP_PAGES, Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1));
  // Only the first page of cards is rendered and sent; the grid loads the rest as the shopper scrolls.
  const listing = await getShopListing({
    category: query.category,
    filter: query.filter,
    sort,
    offset: 0,
    limit: page * SHOP_PAGE_SIZE,
  });

  return (
    <ShopClient
      key={`${query.category || ''}:${query.filter || ''}:${query.sort || ''}`}
      products={listing.products}
      totalCount={listing.total}
      availableColors={listing.availableColors}
      catalogVersion={listing.version}
      categories={listing.categories}
      initialCategory={query.category ?? null}
      initialFilter={query.filter ?? null}
      initialSort={sort}
    />
  );
}

export default withDatabaseDiagnostics('store.shop', ShopPage);
