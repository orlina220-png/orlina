// @vitest-environment jsdom

import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileBottomNav } from '../components/layout/MobileBottomNav';
import { Navbar } from '../components/layout/Navbar';
import { DICTIONARY } from '../lib/i18n';
import { normalizeStorePathname } from '../lib/use-store-pathname';

// Vercel's background ISR revalidation renders the root route with usePathname() === '/index',
// while the browser hydrates the same HTML at '/'. The storefront chrome must render identically.
const mocks = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({ locale: 'en', isRtl: false, t: DICTIONARY.en, toggleLocale: () => {} }),
}));
vi.mock('@/lib/cart-context', () => ({
  useCart: () => ({ toggleCart: () => {}, totalCount: 0 }),
}));

let container: HTMLDivElement;
let root: Root | null;

function serverThenHydrate(element: React.ReactElement, serverPathname: string, clientPathname: string) {
  mocks.pathname = serverPathname;
  container.innerHTML = renderToString(element);
  const serverHtml = container.innerHTML;
  const recoverableErrors: unknown[] = [];
  mocks.pathname = clientPathname;
  act(() => {
    root = hydrateRoot(container, element, { onRecoverableError: (error) => recoverableErrors.push(error) });
  });
  return { serverHtml, recoverableErrors };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = null;
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('normalizeStorePathname', () => {
  it('maps the ISR revalidation path of the root route to /', () => {
    expect(normalizeStorePathname('/index')).toBe('/');
    expect(normalizeStorePathname('/')).toBe('/');
    expect(normalizeStorePathname(null)).toBe('/');
  });

  it('leaves every other path untouched', () => {
    expect(normalizeStorePathname('/shop')).toBe('/shop');
    expect(normalizeStorePathname('/product/index-bag')).toBe('/product/index-bag');
    expect(normalizeStorePathname('/terms')).toBe('/terms');
  });
});

describe('storefront chrome hydration on the homepage', () => {
  it('MobileBottomNav rendered at /index hydrates at / without a mismatch', () => {
    const { serverHtml, recoverableErrors } = serverThenHydrate(
      <MobileBottomNav onOpenSearch={() => {}} />,
      '/index',
      '/',
    );
    expect(recoverableErrors).toEqual([]);
    // The server HTML already shows the active Home tab with its label.
    expect(serverHtml).toContain('animate-nav-label');
  });

  it('Navbar rendered at /index marks Home as the current page', () => {
    const { serverHtml, recoverableErrors } = serverThenHydrate(
      <Navbar onOpenSearch={() => {}} categories={[]} />,
      '/index',
      '/',
    );
    expect(recoverableErrors).toEqual([]);
    expect(serverHtml).toContain('nav-home-link is-active');
  });
});
