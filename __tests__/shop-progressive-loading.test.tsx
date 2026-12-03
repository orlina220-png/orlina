// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ children, scroll: _scroll, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean }) =>
    React.createElement('a', props, children),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({
    isRtl: false,
    t: {
      nav: { categories: 'Categories' },
      shop: {
        title: 'Shop', subtitle: 'Browse', filterColor: 'Color', filterAllColors: 'All colors',
        sortNewest: 'Newest', sortBestSelling: 'Best selling', resultsCount: '{count} products',
        noProducts: 'No products', resetFilters: 'Reset',
      },
    },
  }),
}));
vi.mock('../components/shop/ProductCard', () => ({
  ProductCard: ({ product }: { product: { id: string } }) => React.createElement('div', { 'data-testid': 'product' }, product.id),
}));

import { ShopClient, type ShopProduct } from '../components/shop/ShopClient';

function product(index: number, colorHex = '#000000'): ShopProduct {
  return {
    id: `p${index}`,
    slug: `bag-${index}`,
    nameEn: `Bag ${index}`,
    nameAr: '',
    basePrice: 500,
    createdAt: new Date(Date.UTC(2026, 0, 100 - index)).toISOString(),
    colorVariants: [{ id: `v${index}`, colorNameEn: colorHex === '#ff0000' ? 'Red' : 'Black', colorNameAr: '', colorHex, sku: `S${index}`, stock: 1, isAvailable: true }],
    images: [],
  };
}

let intersect: (() => void) | null = null;

describe('shop progressive loading', () => {
  let container: HTMLDivElement;
  let root: Root;
  const fetchMock = vi.fn();

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
      observe() { intersect = () => this.callback([{ isIntersecting: true }]); }
      disconnect() { intersect = null; }
    });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    intersect = null;
  });

  const rendered = () => Array.from(container.querySelectorAll('[data-testid="product"]')).map((node) => node.textContent);

  it('renders the first page, then loads the rest once without duplicate requests', async () => {
    const firstPage = Array.from({ length: 24 }, (_, index) => product(index));
    const rest = Array.from({ length: 6 }, (_, index) => product(index + 24));
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ products: rest, total: 30 }) });

    await act(async () => root.render(<ShopClient products={firstPage} totalCount={30} initialCategory="totes" />));
    expect(rendered()).toHaveLength(24);
    expect(container.textContent).toContain('30 products');
    // Crawlable link to the next page is in the markup.
    expect(container.querySelector('a[href="/shop?category=totes&page=2"]')).not.toBeNull();

    await act(async () => { intersect?.(); intersect?.(); });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/shop/products?category=totes&offset=24&limit=24');
    expect(rendered()).toHaveLength(30);
    // Everything is loaded: no more link, no observer, no further requests.
    expect(container.querySelector('a[href*="page="]')).toBeNull();
    expect(intersect).toBeNull();
  });

  it('filters loaded cards instantly and asks the server for the full colour match', async () => {
    const firstPage = Array.from({ length: 24 }, (_, index) => product(index, index < 2 ? '#ff0000' : '#000000'));
    const serverRed = [product(0, '#ff0000'), product(1, '#ff0000'), product(40, '#ff0000')];
    let resolve: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((done) => { resolve = done; }));

    await act(async () => root.render(
      <ShopClient
        products={firstPage}
        totalCount={41}
        availableColors={[{ hex: '#000000', nameEn: 'Black', nameAr: '' }, { hex: '#ff0000', nameEn: 'Red', nameAr: '' }]}
      />,
    ));

    await act(async () => container.querySelector<HTMLButtonElement>('.boutique-select-trigger[aria-label="Color"]')?.click());
    const red = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]')).find((option) => option.textContent?.includes('Red'));
    await act(async () => red?.click());

    // Instant: the two red bags already on the page.
    expect(rendered()).toEqual(['p0', 'p1']);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/shop/products?color=%23ff0000&offset=0&limit=24');

    await act(async () => resolve({ ok: true, json: async () => ({ products: serverRed, total: 3 }) }));
    expect(rendered()).toEqual(['p0', 'p1', 'p40']);
    expect(container.textContent).toContain('3 products');
  });

  it('sends the catalogue version so a new order or edit bypasses older CDN copies', async () => {
    const firstPage = Array.from({ length: 24 }, (_, index) => product(index));
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ products: [product(24)], total: 25 }) });
    await act(async () => root.render(<ShopClient products={firstPage} totalCount={25} catalogVersion={1795600000000} />));
    await act(async () => { intersect?.(); });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/shop/products?offset=24&limit=24&v=1795600000000');
  });

  it('never calls the API when the whole list arrived with the page', async () => {
    const all = [product(0, '#ff0000'), product(1)];
    await act(async () => root.render(<ShopClient products={all} />));
    await act(async () => container.querySelector<HTMLButtonElement>('.boutique-select-trigger[aria-label="Color"]')?.click());
    const red = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]')).find((option) => option.textContent?.includes('Red'));
    await act(async () => red?.click());
    expect(rendered()).toEqual(['p0']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
