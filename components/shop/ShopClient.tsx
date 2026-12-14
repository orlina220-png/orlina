'use client';

import { readSignal } from '@/lib/read-signal';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import Link from '@/components/ui/IntentLink';
import { useLocale } from '@/lib/locale-context';
import {
  collectShopColors,
  filterShopByColor,
  SHOP_PAGE_SIZE,
  sortShopProducts,
  type ShopColor,
  type ShopSort,
} from '@/lib/shop-sort';
import { ProductCard, type ProductCardProps } from './ProductCard';
import { ShopControls } from './ShopControls';

export type ShopProduct = ProductCardProps['product'] & { createdAt?: string | Date };

interface ShopClientProps {
  /** The first page of products (or the whole list when it fits in one page). */
  products: ShopProduct[];
  /** Products matching the category/filter in total; defaults to `products.length`. */
  totalCount?: number;
  /** Colour swatches across all matching products; derived from `products` when omitted. */
  availableColors?: ShopColor[];
  /** Catalogue snapshot id from the server; sent with page requests so cached pages match current stock. */
  catalogVersion?: number;
  categories?: Array<{ id: string; slug: string; nameEn: string; nameAr: string }>;
  initialCategory?: string | null;
  initialFilter?: string | null;
  initialSort?: ShopSort;
}

interface ShopPageResponse {
  products: ShopProduct[];
  total: number;
}

export function ShopClient({
  products: initialProducts,
  totalCount,
  availableColors: serverColors,
  catalogVersion,
  categories = [],
  initialCategory = null,
  initialFilter = null,
  initialSort = 'newest',
}: ShopClientProps) {
  const { t, isRtl } = useLocale();
  const initialTotal = totalCount ?? initialProducts.length;
  // When every matching product already arrived with the page, colour and sort changes stay fully local.
  const allLoaded = initialTotal <= initialProducts.length;

  // State for the 3 controls: Color, Newest, Best Selling (Q19)
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<ShopSort>(initialSort);
  const [items, setItems] = useState<ShopProduct[]>(() => sortShopProducts(initialProducts, initialSort));
  const [total, setTotal] = useState(initialTotal);
  const [isLoading, setIsLoading] = useState(false);

  // Every product received so far, used to re-filter instantly while the server fills in the rest.
  const knownProducts = useRef(new Map(initialProducts.map((product) => [product.id, product])));
  const inFlight = useRef<AbortController | null>(null);
  const autoPaused = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const availableColors = useMemo(
    () => serverColors ?? collectShopColors(initialProducts),
    [serverColors, initialProducts],
  );

  useEffect(() => () => inFlight.current?.abort(), []);

  const remember = useCallback((products: ShopProduct[]) => {
    for (const product of products) knownProducts.current.set(product.id, product);
  }, []);

  const requestPage = useCallback(async (color: string | null, sort: ShopSort, offset: number, signal: AbortSignal) => {
    const params = new URLSearchParams();
    if (initialCategory) params.set('category', initialCategory);
    if (initialFilter) params.set('filter', initialFilter);
    if (sort !== 'newest') params.set('sort', sort);
    if (color) params.set('color', color);
    params.set('offset', String(offset));
    params.set('limit', String(SHOP_PAGE_SIZE));
    if (catalogVersion) params.set('v', String(catalogVersion));
    const response = await fetch(`/api/shop/products?${params.toString()}`, { signal: readSignal(signal) });
    if (!response.ok) throw new Error('Shop page request failed');
    return (await response.json()) as ShopPageResponse;
  }, [catalogVersion, initialCategory, initialFilter]);

  /** Apply a colour/sort change: show what is already loaded at once, then fetch the real first page. */
  const changeView = useCallback((color: string | null, sort: ShopSort) => {
    autoPaused.current = false;
    setSelectedColor(color);
    setSortBy(sort);
    inFlight.current?.abort();
    inFlight.current = null;

    const local = sortShopProducts(filterShopByColor([...knownProducts.current.values()], color), sort);
    setItems(local);
    if (allLoaded) {
      setTotal(local.length);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    inFlight.current = controller;
    setIsLoading(true);
    requestPage(color, sort, 0, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        remember(data.products);
        setItems(data.products);
        setTotal(data.total);
      })
      .catch(() => { if (!controller.signal.aborted) autoPaused.current = true; })
      .finally(() => {
        if (inFlight.current === controller) {
          inFlight.current = null;
          setIsLoading(false);
        }
      });
  }, [allLoaded, remember, requestPage]);

  const hasMore = items.length < total;

  const loadMore = useCallback(() => {
    if (inFlight.current || !hasMore) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setIsLoading(true);
    requestPage(selectedColor, sortBy, items.length, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        remember(data.products);
        // Only one request runs at a time and view changes abort it, so `items` is still current here.
        const seen = new Set(items.map((product) => product.id));
        const next = [...items, ...data.products.filter((product) => !seen.has(product.id))];
        autoPaused.current = next.length === items.length;
        setItems(next);
        // If the catalogue shrank since the page loaded, stop asking for more.
        setTotal(data.products.length ? data.total : next.length);
      })
      .catch(() => { if (!controller.signal.aborted) autoPaused.current = true; })
      .finally(() => {
        if (inFlight.current === controller) {
          inFlight.current = null;
          setIsLoading(false);
        }
      });
  }, [hasMore, items, remember, requestPage, selectedColor, sortBy]);

  // Load the next page shortly before the shopper reaches the end of the grid.
  useEffect(() => {
    const node = sentinelRef.current;
    // Only a manual retry or a filter change can resume after a failed or duplicate page.
    if (autoPaused.current || !node || !hasMore || isLoading || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (!document.hidden && !autoPaused.current && entries.some(entry => entry.isIntersecting)) loadMore();
    }, { rootMargin: '900px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoading, loadMore]);

  // Crawlable link to the next page (rendered server-side for the first N pages).
  const nextPageHref = useMemo(() => {
    const params = new URLSearchParams();
    if (initialCategory) params.set('category', initialCategory);
    if (initialFilter) params.set('filter', initialFilter);
    if (sortBy !== 'newest') params.set('sort', sortBy);
    params.set('page', String(Math.floor(items.length / SHOP_PAGE_SIZE) + 1));
    return `/shop?${params.toString()}`;
  }, [initialCategory, initialFilter, items.length, sortBy]);

  return (
    <div className="shop-page editorial-container py-12 md:py-20">

      {/* Editorial Header */}
      <div className="shop-heading text-center max-w-2xl mx-auto mb-12">
        <span className="eyebrow justify-center mb-3">
          {isRtl ? 'منتجات أورلينا' : 'An edit of everyday muses'}
        </span>
        <h1 className="font-serif text-5xl sm:text-6xl md:text-7xl text-[#532735]">
          {t.shop.title}
        </h1>
        <p className="mt-3 text-sm text-gray-600 font-sans">
          {t.shop.subtitle}
        </p>
      </div>

      {/* STRICT THREE CONTROLS (Q19: Color, Newest, Best Selling) */}
      <ShopControls
        availableColors={availableColors}
        categories={categories}
        selectedColor={selectedColor}
        selectedCategory={initialCategory}
        onSelectColor={(color) => changeView(color, sortBy)}
        sortBy={sortBy}
        onSelectSort={(sort) => changeView(selectedColor, sort)}
      />

      {/* Results Header */}
      <div className="text-xs text-gray-500 font-medium mb-6">
        {t.shop.resultsCount.replace('{count}', String(total))}
      </div>

      {/* Product Grid (Q20: 4 cols desktop, 3 medium, 2 mobile) */}
      {items.length > 0 ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6" aria-busy={isLoading}>
            {items.map((product, index) => (
              <ProductCard
                key={`${product.id}-${selectedColor ?? 'all'}`}
                index={index}
                product={product}
                preferredColorHex={selectedColor}
              />
            ))}
          </div>
          {hasMore && (
            <div ref={sentinelRef} className="flex justify-center pt-10">
              <Link
                href={nextPageHref}
                scroll={false}
                className="text-link"
                onClick={(event) => {
                  event.preventDefault();
                  loadMore();
                }}
              >
                {isRtl ? 'عرض المزيد' : 'Show more'}
              </Link>
            </div>
          )}
        </>
      ) : isLoading ? null : (
        <div className="text-center py-20 bg-white rounded-sm border border-[#E9D9DE] p-8">
          <p className="font-serif text-xl text-[#532735] font-bold">
            {t.shop.noProducts}
          </p>
          {initialTotal === 0 ? <Link href="/shop" className="button-primary mt-6">{isRtl ? 'تسوّقي كل الحقائب' : 'Explore all bags'}</Link> : <button
            onClick={() => changeView(null, sortBy)}
            className="mt-4 px-6 py-2.5 rounded-full bg-[#532735] text-[#FCF7F8] text-xs font-semibold hover:bg-[#A56A78] hover:text-[#532735] transition-colors"
          >
            {t.shop.resetFilters}
          </button>}
        </div>
      )}
    </div>
  );
}
