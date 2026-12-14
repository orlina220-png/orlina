// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WishlistPageClient } from '@/components/wishlist/WishlistPageClient';
import type { ProductCardProps } from '@/components/shop/ProductCard';
import { WishlistProvider } from '@/lib/wishlist-context';

vi.mock('@/lib/locale-context', () => ({ useLocale: () => ({ isRtl: false }) }));
vi.mock('@/components/shop/ProductCard', () => ({
  ProductCard: ({ product }: { product: { id: string } }) => (
    <div data-testid="wishlist-product" data-product-id={product.id} />
  ),
}));

const product = (id: string): ProductCardProps['product'] => ({
  id,
  slug: id,
  nameEn: 'Bag',
  nameAr: 'حقيبة',
  basePrice: 500,
  colorVariants: [],
  images: [],
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('wishlist page', () => {
  it('renders only saved products that are still in the published catalog', async () => {
    localStorage.setItem('orlina_guest_wishlist_v1', JSON.stringify(['bag-2', 'unpublished', 'bag-1']));
    const fetch = vi.fn(async () => Response.json({ products: [product('bag-1'), product('bag-2')] }));
    vi.stubGlobal('fetch', fetch);
    await act(async () => {
      root.render(
        <WishlistProvider>
          <WishlistPageClient />
        </WishlistProvider>,
      );
    });

    expect(Array.from(container.querySelectorAll('[data-testid="wishlist-product"]'))
      .map((item) => item.getAttribute('data-product-id')))
      .toEqual(['bag-2', 'bag-1']);
    expect(fetch).toHaveBeenCalledWith('/api/wishlist/products', expect.objectContaining({
      method: 'POST', body: JSON.stringify(['bag-2', 'unpublished', 'bag-1']),
    }));
  });
});
