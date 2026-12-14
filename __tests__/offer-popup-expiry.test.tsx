// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetOffersRequestForTests } from '@/lib/offers-client';

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => React.createElement('a', props, children),
}));
const path = vi.hoisted(() => vi.fn(() => '/'));
vi.mock('next/navigation', () => ({ usePathname: path }));
vi.mock('@/lib/locale-context', () => ({ useLocale: () => ({ isRtl: false }) }));

import { OfferPopup } from '../components/layout/OfferPopup';

const baseOffer = {
  id: 'offer-1', nameEn: 'Summer edit', nameAr: '', kind: 'ORDER_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 10,
  status: 'ACTIVE', scope: 'ALL', productIds: [], quantity: 1, bundlePrice: 0, buyQuantity: 1, freeQuantity: 1,
  repeat: false, startDate: '', updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('offer popup with a CDN-cached offers response', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    path.mockReturnValue('/');
    resetOffersRequestForTests();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('defers offers until a visible route and never polls after the visit check', async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ offers: [] }) });
    vi.stubGlobal('fetch', request);
    for (const route of ['/checkout', '/receipt', '/order-confirmation']) {
      path.mockReturnValue(route);
      await act(async () => root.render(<OfferPopup />));
    }
    expect(request).not.toHaveBeenCalled();
    for (const route of ['/shop', '/checkout', '/shop']) {
      path.mockReturnValue(route);
      await act(async () => root.render(<OfferPopup />));
      await act(async () => { await vi.advanceTimersByTimeAsync(65000); });
    }
    expect(request).toHaveBeenCalledTimes(1);
  });

  async function renderWith(endDate: string) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ offers: [{ ...baseOffer, endDate }] }) }));
    await act(async () => root.render(<OfferPopup />));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  }

  it('does not show an offer whose end date already passed, even if the cached response still lists it', async () => {
    vi.setSystemTime(new Date('2026-06-10T12:00:00Z'));
    await renderWith('2026-06-01');
    expect(container.textContent).not.toContain('Summer edit');
    expect(container.innerHTML).toBe('');
  });

  it('still shows an offer that is currently active', async () => {
    vi.setSystemTime(new Date('2026-06-10T12:00:00Z'));
    await renderWith('2026-06-30');
    expect(container.innerHTML).not.toBe('');
  });
});
