// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    React.createElement('a', props, children),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({
    isRtl: false,
    t: {
      nav: { categories: 'Categories' },
      shop: {
        title: 'Shop',
        subtitle: 'Browse',
        filterColor: 'Color',
        filterAllColors: 'All colors',
        sortNewest: 'Newest',
        sortBestSelling: 'Best selling',
        resultsCount: '{count} products',
        noProducts: 'No products',
        resetFilters: 'Reset',
      },
    },
  }),
}));
vi.mock('../components/shop/ProductCard', () => ({
  ProductCard: ({ product }: { product: { id: string; nameEn: string } }) =>
    React.createElement('div', { 'data-testid': 'product' }, product.nameEn),
}));
vi.mock('../components/shop/QuickViewModal', () => ({
  QuickViewModal: () => null,
}));

import { ShopClient, type ShopProduct } from '../components/shop/ShopClient';

const products: ShopProduct[] = [{
  id: 'product-1',
  slug: 'everyday-tote',
  nameEn: 'Everyday Tote',
  nameAr: 'حقيبة يومية',
  basePrice: 1000,
  createdAt: '2026-01-01T00:00:00.000Z',
  colorVariants: [{
    id: 'variant-blue',
    colorNameEn: 'Blue',
    colorNameAr: 'أزرق',
    colorHex: '#0000ff',
    sku: 'BLUE-1',
    stock: 0,
    isAvailable: false,
  }],
  images: [],
}];

const categories = [{
  id: 'category-1',
  slug: 'shoulder-bags',
  nameEn: 'Shoulder bags',
  nameAr: 'حقائب كتف',
}];

describe('shop filters', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) await act(async () => root.unmount());
    container?.remove();
    vi.unstubAllGlobals();
    push.mockReset();
  });

  it('keeps products visible when filtering by an out-of-stock color', async () => {
    await act(async () => root.render(<ShopClient products={products} categories={categories} />));
    const colorButton = container.querySelector<HTMLButtonElement>('.boutique-select-trigger[aria-label="Color"]');
    expect(colorButton).not.toBeNull();

    await act(async () => colorButton?.click());
    const colorOption = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))
      .find((option) => option.textContent?.includes('Blue'));
    expect(colorOption).toBeDefined();

    await act(async () => colorOption?.click());

    expect(container.querySelector('[data-testid="product"]')?.textContent).toBe('Everyday Tote');
  });

  it('navigates to a selected category while preserving other shop filters', async () => {
    window.history.replaceState(null, '', '/shop?filter=sale&sort=best_selling');
    await act(async () => root.render(<ShopClient products={products} categories={categories} />));
    const categoryButton = container.querySelector<HTMLButtonElement>('.boutique-select-trigger[aria-label="Categories"]');
    expect(categoryButton).not.toBeNull();

    await act(async () => categoryButton?.click());
    const categoryOption = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))
      .find((option) => option.textContent?.includes('Shoulder bags'));
    expect(categoryOption).toBeDefined();

    await act(async () => categoryOption?.click());
    expect(push).toHaveBeenCalledWith('/shop?filter=sale&sort=best_selling&category=shoulder-bags');
  });

  it('stops automatic retries after a failed page and keeps manual recovery', async () => {
    const observe = vi.fn();
    let notify = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: (entries: {isIntersecting: boolean}[]) => void) {
        notify = () => callback([{ isIntersecting: true }]);
      }
      observe = observe;
      disconnect() {}
    });
    const request = vi.fn().mockRejectedValueOnce(Error('offline'))
      .mockResolvedValueOnce(Response.json({ products: [{ ...products[0], id: 'next' }], total: 2 }));
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<ShopClient products={products} totalCount={2} />));
    await act(async () => notify());
    await act(async () => notify());
    expect(observe).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => container.querySelector<HTMLAnchorElement>('a.text-link')?.click());
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('[data-testid="product"]')).toHaveLength(2);
  });
});
