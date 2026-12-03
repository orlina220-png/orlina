// @vitest-environment jsdom

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetOffersRequestForTests } from '@/lib/offers-client';
import { HeroSlider } from '@/components/home/HeroSlider';
import { DICTIONARY } from '@/lib/i18n';

const mocks = vi.hoisted(() => ({
  locale: 'en' as 'en' | 'ar',
  fetch: vi.fn(),
}));

vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({
    locale: mocks.locale,
    isRtl: mocks.locale === 'ar',
    t: DICTIONARY[mocks.locale],
  }),
}));

vi.mock('next/image', () => ({
  default: ({ src, alt, priority }: { src: string; alt: string; priority?: boolean }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-priority={priority ? 'true' : 'false'} />
  ),
}));

let container: HTMLDivElement;
let root: Root;

const sampleOffer = {
  id: 'test-offer-1',
  nameEn: '3 Luxury Pieces for 750 EGP',
  nameAr: '٣ قطع فاخرة بـ ٧٥٠ ج.م',
  kind: 'BUNDLE',
  rewardType: 'FREE',
  rewardValue: 0,
  status: 'ACTIVE',
  scope: 'ALL',
  productIds: [],
  quantity: 3,
  bundlePrice: 750,
  buyQuantity: 1,
  freeQuantity: 1,
  repeat: true,
  startDate: '',
  endDate: '',
  updatedAt: new Date().toISOString(),
};

beforeEach(() => {
  mocks.fetch.mockReset();
  resetOffersRequestForTests();
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', mocks.fetch);
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('HeroSlider with Dynamic Offer 3rd Slide', () => {
  it('renders only the 2 base slides when no offer is active', async () => {
    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ offers: [] }),
    });

    await act(async () => {
      root.render(
        <StrictMode>
          <HeroSlider />
        </StrictMode>
      );
    });

    const slides = container.querySelectorAll('.campaign-slide');
    expect(slides.length).toBe(2);

    const paginationButtons = container.querySelectorAll('.slide-pagination button');
    expect(paginationButtons.length).toBe(2);
  });

  it('renders the offer slide as the FIRST slide with campaign-special-offer image when an offer is active', async () => {
    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ offers: [sampleOffer] }),
    });

    await act(async () => {
      root.render(
        <StrictMode>
          <HeroSlider />
        </StrictMode>
      );
    });

    const slides = container.querySelectorAll('.campaign-slide');
    expect(slides.length).toBe(3);

    const paginationButtons = container.querySelectorAll('.slide-pagination button');
    expect(paginationButtons.length).toBe(3);

    // First slide is now the active offer with the generated campaign special offer image
    const firstSlideImg = slides[0].querySelector('img');
    expect(firstSlideImg).not.toBeNull();
    expect(firstSlideImg?.getAttribute('src')).toBe('/brand/campaign-special-offer.webp');

    // First slide contains offer title & CTA
    expect(slides[0].textContent).toContain('Exclusive Offer.');
    expect(slides[0].textContent).toContain('Shop the offer');
  });

  it('automatically removes the offer slide when the offer expires or is deactivated', async () => {
    // Initial fetch returns an active offer with an endDate in the past
    const expiredOffer = {
      ...sampleOffer,
      endDate: '2020-01-01',
    };

    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ offers: [expiredOffer] }),
    });

    await act(async () => {
      root.render(
        <StrictMode>
          <HeroSlider />
        </StrictMode>
      );
    });

    // Since endDate is in the past, offerState is EXPIRED, so offer isn't active
    const slides = container.querySelectorAll('.campaign-slide');
    expect(slides.length).toBe(2);
  });
});
