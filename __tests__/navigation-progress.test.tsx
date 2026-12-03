// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const route = vi.hoisted(() => ({ pathname: '/shop', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

import { NavigationProgress } from '@/components/layout/NavigationProgress';
import { startNavigationProgress } from '@/lib/navigation-progress';

let container: HTMLDivElement;
let root: Root;
const bar = () => container.querySelector('.route-progress');
const width = () => parseFloat((container.querySelector<HTMLElement>('.route-progress-bar')?.style.width) || '0');
const render = () => act(() => root.render(<NavigationProgress />));

function clickLink(href: string, init: MouseEventInit = {}, attributes: Record<string, string> = {}) {
  const link = document.createElement('a');
  link.href = href;
  Object.entries(attributes).forEach(([key, value]) => link.setAttribute(key, value));
  // Stand-in for Next's <Link>, which handles the navigation itself.
  link.addEventListener('click', (event) => event.preventDefault());
  document.body.append(link);
  act(() => { link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })); });
  link.remove();
}

function navigateTo(pathname: string, search = '') {
  route.pathname = pathname;
  route.search = search;
  window.history.pushState({}, '', `${pathname}${search ? `?${search}` : ''}`);
  render();
  act(() => { vi.advanceTimersByTime(20); });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  route.pathname = '/shop';
  route.search = '';
  window.history.replaceState({}, '', '/shop');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('page navigation progress bar', () => {
  it('starts on an internal link click, keeps moving while loading and finishes on the new page', () => {
    render();
    expect(bar()).toBeNull();

    clickLink('/product/rose-bag');
    expect(bar()!.className).toContain('is-loading');
    const first = width();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(width()).toBeGreaterThan(first);
    expect(width()).toBeLessThan(90.01);

    navigateTo('/product/rose-bag');
    expect(bar()!.className).toContain('is-done');
    expect(width()).toBe(100);
    act(() => { vi.advanceTimersByTime(500); });
    expect(bar()).toBeNull();
  });

  it('finishes when only the filters (query string) change', () => {
    render();
    clickLink('/shop?category=totes');
    expect(bar()).not.toBeNull();
    navigateTo('/shop', 'category=totes');
    act(() => { vi.advanceTimersByTime(500); });
    expect(bar()).toBeNull();
  });

  it('starts for router.push navigations and ignores pushes to the page already open', () => {
    render();
    act(() => startNavigationProgress('/shop'));
    expect(bar()).toBeNull();
    act(() => startNavigationProgress('/shop?sort=price'));
    expect(bar()).not.toBeNull();
  });

  it.each([
    ['a #section jump', '/shop#reviews', {}, {}],
    ['a new tab', '/product/x', {}, { target: '_blank' }],
    ['a ctrl-click', '/product/x', { ctrlKey: true }, {}],
    ['an external site', 'https://instapay.eg/pay', {}, {}],
    ['a download', '/files/invoice.pdf', {}, { download: '' }],
  ])('ignores %s', (_label, href, init, attributes) => {
    render();
    clickLink(href, init, attributes);
    expect(bar()).toBeNull();
  });

  it('never stays on screen if a navigation never completes', () => {
    render();
    clickLink('/admin/orders');
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(bar()!.className).toContain('is-done');
    act(() => { vi.advanceTimersByTime(500); });
    expect(bar()).toBeNull();
  });
});
