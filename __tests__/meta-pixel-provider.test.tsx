// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/lib/locale-context', () => ({ useLocale: () => ({ isRtl: false, locale: 'en', t: {} }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { MetaPixelProvider, resetPageViewTrackingForTests } from '@/components/analytics/MetaPixelProvider';
import { resetMetaPixelForTests } from '@/lib/analytics/meta-pixel';
import { resetMetaTrackingForTests, trackAddToCart, trackViewContent } from '@/lib/analytics/meta-events';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const PIXEL = '1832623447982579';

let container: HTMLDivElement;
let root: Root;

function fbqCalls(): unknown[][] {
  const queue = (window.fbq as unknown as { queue?: IArguments[] } | undefined)?.queue ?? [];
  return queue.map((args) => Array.from(args));
}
const trackCalls = (name: string) => fbqCalls().filter((call) => call[0] === 'track' && call[1] === name);

function go(pathname: string, search = '') {
  nav.pathname = pathname;
  nav.search = search;
  window.history.pushState({}, '', `${pathname}${search ? `?${search}` : ''}`);
}

async function render(consentRequired = true, strict = false) {
  const tree = <MetaPixelProvider pixelId={PIXEL} consentRequired={consentRequired} relayEnabled={false} />;
  await act(async () => { root.render(strict ? <StrictMode>{tree}</StrictMode> : tree); });
}

beforeEach(() => {
  resetMetaPixelForTests();
  resetMetaTrackingForTests();
  resetPageViewTrackingForTests();
  delete window.fbq;
  delete window._fbq;
  document.getElementById('meta-pixel-sdk')?.remove();
  document.cookie = 'orlina_ad_consent=; Max-Age=0; Path=/';
  go('/');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('Meta Pixel provider', () => {
  it('loads and initialises the Pixel exactly once with consent, and sends one initial PageView', async () => {
    document.cookie = 'orlina_ad_consent=granted; Path=/';
    await render(true, true);
    await render(true, true);
    expect(fbqCalls().filter((call) => call[0] === 'init')).toEqual([['init', PIXEL]]);
    expect(fbqCalls()).toContainEqual(['set', 'autoConfig', false, PIXEL]);
    // The library's own History API PageViews must be off, or private pages would be reported.
    expect(window.fbq?.disablePushState).toBe(true);
    expect(window.fbq?.allowDuplicatePageViews).toBe(true);
    expect(trackCalls('PageView')).toHaveLength(1);
    expect(document.querySelectorAll('script#meta-pixel-sdk')).toHaveLength(1);
    expect((document.getElementById('meta-pixel-sdk') as HTMLScriptElement).async).toBe(true);
  });

  it('sends one PageView per navigation, including back/forward, and none on private pages', async () => {
    document.cookie = 'orlina_ad_consent=granted; Path=/';
    await render(false);
    expect(trackCalls('PageView')).toHaveLength(1);

    go('/shop'); await render(false);
    go('/shop', 'category=totes'); await render(false);
    await render(false); // re-render on the same URL
    expect(trackCalls('PageView')).toHaveLength(3);

    go('/shop'); await render(false); // Back
    go('/shop', 'category=totes'); await render(false); // Forward
    expect(trackCalls('PageView')).toHaveLength(5);

    go('/order-confirmation', 'order=ORL-1&token=secret'); await render(false);
    go('/track', 'token=secret'); await render(false);
    go('/admin/orders'); await render(false);
    expect(trackCalls('PageView')).toHaveLength(5);

    go('/shop', 'category=totes'); await render(false);
    expect(trackCalls('PageView')).toHaveLength(6);
  });

  it('does not load the Pixel when the visit starts on a private page, then starts on the first public page', async () => {
    document.cookie = 'orlina_ad_consent=granted; Path=/';
    go('/track', 'token=secret');
    await render(false);
    expect(window.fbq).toBeUndefined();
    expect(document.getElementById('meta-pixel-sdk')).toBeNull();

    go('/shop');
    await render(false);
    expect(trackCalls('PageView')).toHaveLength(1);
  });

  it('loads nothing from Meta before opt-in, then tracks the current page after Accept', async () => {
    await render(true);
    expect(window.fbq).toBeUndefined();
    expect(document.getElementById('meta-pixel-sdk')).toBeNull();
    expect(container.textContent).toContain('Advertising cookies');

    const accept = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Accept')!;
    await act(async () => { accept.click(); });
    expect(document.cookie).toContain('orlina_ad_consent=granted');
    expect(trackCalls('PageView')).toHaveLength(1);
    expect(container.textContent).not.toContain('Advertising cookies');
  });

  it('drops events and loads nothing after Decline', async () => {
    await render(true);
    const decline = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Decline')!;
    await act(async () => { decline.click(); });
    trackAddToCart({ colorVariantId: 'var_red', nameEn: 'Tote', unitPrice: 1500, quantity: 1 });
    expect(window.fbq).toBeUndefined();
    expect(document.cookie).toContain('orlina_ad_consent=denied');
  });

  it('sends the initial PageView before events fired during the first render', async () => {
    document.cookie = 'orlina_ad_consent=granted; Path=/';
    go('/product/tote');
    const eventId = trackViewContent({ id: 'prod_tote', nameEn: 'Tote', categoryNameEn: 'Totes', price: 1500 });
    await render(true);
    const tracks = fbqCalls().filter((call) => call[0] === 'track');
    expect(tracks.map((call) => call[1])).toEqual(['PageView', 'ViewContent']);
    expect(tracks[1]).toEqual(['track', 'ViewContent', {
      content_type: 'product_group', content_ids: ['prod_tote'], content_name: 'Tote', content_category: 'Totes', value: 1500, currency: 'EGP',
    }, { eventID: eventId }]);
  });
});
