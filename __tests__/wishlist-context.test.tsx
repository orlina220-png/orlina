// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WishlistProvider, useWishlist } from '../lib/wishlist-context';

function WishlistButtons() {
  const { hasProduct, isLoaded, toggleProduct } = useWishlist();
  const saved = hasProduct('product-1');

  return (
    <>
      <span data-testid="wishlist-loaded">{String(isLoaded)}</span>
      <button aria-label="Product card wishlist" aria-pressed={saved} onClick={() => toggleProduct('product-1')} />
      <button aria-label="Product details wishlist" aria-pressed={saved} onClick={() => toggleProduct('product-1')} />
    </>
  );
}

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

describe('wishlist context', () => {
  it('keeps product card and detail buttons in sync and persists saved products', async () => {
    await act(async () => {
      root.render(<WishlistProvider><WishlistButtons /></WishlistProvider>);
    });

    expect(container.querySelector('[data-testid="wishlist-loaded"]')?.textContent).toBe('true');
    const buttons = container.querySelectorAll('button');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');

    await act(async () => {
      buttons[0].click();
    });

    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('orlina_guest_wishlist_v1') || '[]')).toEqual(['product-1']);
  });
});
