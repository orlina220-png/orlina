// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileBottomNav } from '../components/layout/MobileBottomNav';
import { DICTIONARY } from '../lib/i18n';

const mocks = vi.hoisted(() => ({
  pathname: '/',
  locale: 'en' as 'en' | 'ar',
  toggleCart: vi.fn(),
  totalCount: 0,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
}));

vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({
    locale: mocks.locale,
    isRtl: mocks.locale === 'ar',
    t: DICTIONARY[mocks.locale],
  }),
}));

vi.mock('@/lib/cart-context', () => ({
  useCart: () => ({
    toggleCart: mocks.toggleCart,
    totalCount: mocks.totalCount,
  }),
}));

let container: HTMLDivElement;
let root: Root;

const render = (props?: { onOpenSearch?: () => void; isSearchOpen?: boolean }) => {
  const onOpenSearch = props?.onOpenSearch ?? vi.fn();
  return act(() =>
    root.render(
      <StrictMode>
        <MobileBottomNav onOpenSearch={onOpenSearch} isSearchOpen={props?.isSearchOpen} />
      </StrictMode>,
    ),
  );
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.pathname = '/';
  mocks.locale = 'en';
  mocks.totalCount = 0;
  mocks.toggleCart.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('MobileBottomNav Floating Island', () => {
  it('renders floating capsule and separate circular cart button on home page', async () => {
    await render();
    const nav = container.querySelector('nav.mobile-bottom-nav');
    expect(nav).not.toBeNull();

    // Home link should be active and display the label
    const homeLink = nav!.querySelector('a[href="/"]');
    expect(homeLink).not.toBeNull();
    expect(homeLink!.textContent).toContain('Home');

    // Cart button exists
    const cartButton = nav!.querySelector('button[aria-label^="Shopping Cart"]');
    expect(cartButton).not.toBeNull();
  });

  it('triggers onOpenSearch when search button is clicked', async () => {
    const onOpenSearch = vi.fn();
    await render({ onOpenSearch });

    const searchBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Search"]')!;
    expect(searchBtn).not.toBeNull();
    await act(async () => {
      searchBtn.click();
    });
    expect(onOpenSearch).toHaveBeenCalledTimes(1);
  });

  it('triggers toggleCart when cart circle is clicked and shows count badge', async () => {
    mocks.totalCount = 3;
    await render();

    const cartBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Shopping Cart (3)"]')!;
    expect(cartBtn).not.toBeNull();
    expect(cartBtn.textContent).toContain('3');

    await act(async () => {
      cartBtn.click();
    });
    expect(mocks.toggleCart).toHaveBeenCalledTimes(1);
  });

  it('expands shop tab when browsing /shop', async () => {
    mocks.pathname = '/shop';
    await render();

    const shopLink = container.querySelector('a[href="/shop"]')!;
    expect(shopLink).not.toBeNull();
    expect(shopLink.textContent).toContain('Shop All');

    // Home link is now icon-only (does not contain label text)
    const homeLink = container.querySelector('a[href="/"]')!;
    expect(homeLink.textContent).not.toContain('Home');
  });

  it('hides completely on /checkout, /admin and /order-confirmation', async () => {
    mocks.pathname = '/checkout';
    await render();
    expect(container.querySelector('nav.mobile-bottom-nav')).toBeNull();

    mocks.pathname = '/admin';
    await render();
    expect(container.querySelector('nav.mobile-bottom-nav')).toBeNull();

    mocks.pathname = '/order-confirmation';
    await render();
    expect(container.querySelector('nav.mobile-bottom-nav')).toBeNull();
  });

  it('renders correctly in Arabic (RTL)', async () => {
    mocks.locale = 'ar';
    mocks.totalCount = 2;
    await render();

    const nav = container.querySelector('nav.mobile-bottom-nav')!;
    expect(nav).not.toBeNull();
    expect(nav.textContent).toContain('الرئيسية');

    const cartBtn = nav.querySelector('button[aria-label="سلة التسوق (2)"]');
    expect(cartBtn).not.toBeNull();
  });
});
