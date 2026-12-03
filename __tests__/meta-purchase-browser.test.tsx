// @vitest-environment jsdom

import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(), clearCart: vi.fn(), fetch: vi.fn(), sendPixelEvent: vi.fn(), findFirst: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }), notFound: () => { throw new Error('NOT_FOUND'); } }));
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));
vi.mock('@/lib/locale-context', async () => {
  const { DICTIONARY } = await import('@/lib/i18n');
  return { useLocale: () => ({ locale: 'en', isRtl: false, t: DICTIONARY.en }) };
});
vi.mock('@/lib/cart-context', () => ({ useCart: () => ({
  items: [{ id: 'bag-red', productId: 'bag', colorVariantId: 'var_red', nameEn: 'Bag', nameAr: 'حقيبة', colorNameEn: 'Red', colorNameAr: 'أحمر', colorHex: '#f00', unitPrice: 500, quantity: 2, imageUrl: '/bag.jpg' }],
  subtotal: 1000, baseSubtotal: 1000, lineSubtotals: { var_red: 1000 }, clearCart: mocks.clearCart,
  isPricing: false, pricingError: '', refreshPricing: vi.fn(),
}) }));
vi.mock('@/lib/analytics/meta-pixel', () => ({ sendPixelEvent: mocks.sendPixelEvent }));
vi.mock('@/lib/prisma', () => ({ prisma: { order: { findFirst: mocks.findFirst } } }));

import { CheckoutForm } from '@/components/checkout/CheckoutForm';
import OrderConfirmationPage from '../app/order-confirmation/page';
import {
  resetConfirmedEventsForTests,
  resetMetaTrackingForTests,
  setMetaTrackingRuntime,
  trackMetaEvent,
  trackServerConfirmedEvent,
} from '@/lib/analytics/meta-events';
import type { MetaBrowserEvent } from '@/lib/analytics/meta-config';

const metaPurchase: MetaBrowserEvent = {
  eventName: 'Purchase',
  eventId: 'purchase.ord_42',
  customData: { value: 1000, currency: 'EGP', content_type: 'product', content_ids: ['var_red'], contents: [{ id: 'var_red', quantity: 2, item_price: 500 }], num_items: 2, order_id: 'ORL-2001', payment_method: 'COD' },
};
const governorates = [{ id: 'cairo', code: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة', shippingFee: 65, isActive: true }];
const pixelCalls = (name: string) => mocks.sendPixelEvent.mock.calls.filter(([eventName]) => eventName === name);

let root: Root;
let container: HTMLDivElement;

function fillCustomer() {
  const values = { fullName: 'Mona Adel', primaryPhone: '01012345678', city: 'Maadi', streetAddress: '15 Test Street', buildingDetails: 'Building 2, Floor 1' };
  act(() => {
    Object.entries(values).forEach(([id, value]) => {
      const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
}
const submit = () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

beforeEach(() => {
  vi.clearAllMocks();
  resetMetaTrackingForTests();
  resetConfirmedEventsForTests();
  setMetaTrackingRuntime({ enabled: true, relayEnabled: false });
  window.history.pushState({}, '', '/checkout');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('browser Purchase', () => {
  it('fires once after the order API confirms, with the server event ID and no relay copy', async () => {
    let resolveOrder!: (value: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise((resolve) => { resolveOrder = resolve; }));
    act(() => root.render(<CheckoutForm governorates={governorates} />));
    fillCustomer();

    await act(async () => { submit(); });
    expect(pixelCalls('Purchase')).toHaveLength(0); // nothing on Submit alone

    await act(async () => { resolveOrder({ ok: true, json: async () => ({ orderNumber: 'ORL-2001', trackingToken: 'tok', metaPurchase }) }); });
    expect(pixelCalls('Purchase')).toEqual([['Purchase', metaPurchase.customData, 'purchase.ord_42']]);
    expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual(['/api/orders/create']);
  });

  it('a double tap on Place order sends one order request and one Purchase', async () => {
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ orderNumber: 'ORL-2001', trackingToken: 'tok', metaPurchase }) });
    act(() => root.render(<CheckoutForm governorates={governorates} />));
    fillCustomer();
    await act(async () => { submit(); submit(); });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(pixelCalls('Purchase')).toHaveLength(1);
  });

  it('a failed order sends no Purchase', async () => {
    mocks.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Only 1 piece of Bag (Red) is available.' }) });
    act(() => root.render(<CheckoutForm governorates={governorates} />));
    fillCustomer();
    await act(async () => { submit(); });
    expect(container.textContent).toContain('Only 1 piece');
    expect(pixelCalls('Purchase')).toHaveLength(0);
  });

  it('the same order never fires twice in a browsing session, even after a page refresh', async () => {
    expect(trackServerConfirmedEvent(metaPurchase)).toBe('purchase.ord_42');
    expect(trackServerConfirmedEvent(metaPurchase)).toBeNull();

    // Simulate a refresh: fresh module state, same sessionStorage.
    vi.resetModules();
    const fresh = await import('@/lib/analytics/meta-events');
    fresh.setMetaTrackingRuntime({ enabled: true, relayEnabled: false });
    expect(fresh.trackServerConfirmedEvent(metaPurchase)).toBeNull();
    expect(pixelCalls('Purchase')).toHaveLength(1);

    // A different order is a different Purchase.
    expect(trackServerConfirmedEvent({ ...metaPurchase, eventId: 'purchase.ord_43' })).toBe('purchase.ord_43');
  });

  it('opening or reopening the confirmation page sends no Purchase, browser or server', async () => {
    mocks.findFirst.mockResolvedValue({
      orderNumber: 'ORL-2001', trackingToken: 'tok', paymentMethod: 'COD', paymentStatus: 'NOT_REQUIRED', finalTotal: 1065,
      requiredDeposit: 0, verifiedDeposit: 0, remainingDue: 1065, subtotal: 1000, shippingFee: 65, customerName: 'Mona Adel',
      primaryPhone: '01012345678', governorateNameEn: 'Cairo', streetAddress: '15 Test Street', city: 'Maadi', deliveryNotes: null,
      items: [], payment: null,
    });
    window.history.pushState({}, '', '/order-confirmation?order=ORL-2001&token=tok');
    for (let visit = 0; visit < 3; visit++) {
      await OrderConfirmationPage({ searchParams: Promise.resolve({ order: 'ORL-2001', token: 'tok' }) });
      expect(trackMetaEvent('Purchase', metaPurchase.customData, { eventId: metaPurchase.eventId, relay: false })).toBeNull();
    }
    expect(mocks.findFirst).toHaveBeenCalledTimes(3);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.sendPixelEvent).not.toHaveBeenCalled();
  });
});

describe('Purchase has exactly one source', () => {
  const root = path.resolve(__dirname, '..');
  const files = (dir: string): string[] => readdirSync(path.join(root, dir)).flatMap((name) => {
    const relative = path.join(dir, name);
    return statSync(path.join(root, relative)).isDirectory() ? files(relative) : /\.(ts|tsx)$/.test(name) ? [relative] : [];
  });
  const source = (file: string) => readFileSync(path.join(root, file), 'utf8');

  it('order status changes, payment review and order edits never send Meta events', () => {
    const statusCode = [
      ...files('app/api/admin'), ...files('app/admin'), ...files('components/admin'),
      'lib/order-editor.ts', 'lib/inventory.ts', 'lib/whatsapp-delivery.ts', 'lib/whatsapp-webhook.ts',
      ...files('app/order-confirmation'), ...files('app/track'), ...files('app/receipt'),
    ];
    expect(statusCode.length).toBeGreaterThan(30);
    for (const file of statusCode) {
      expect(source(file), file).not.toMatch(/lib\/analytics|sendMetaEvents|purchaseEventId|fbq\(/);
    }
  });

  it('only the order-create route builds a server Purchase, and only checkout fires the browser copy', () => {
    const all = [...files('app'), ...files('components'), ...files('lib')];
    expect(all.filter((file) => /buildPurchaseEvent\(|purchaseEventId\(/.test(source(file)) && !file.includes(`lib${path.sep}analytics`)))
      .toEqual([path.join('app', 'api', 'orders', 'create', 'route.ts')]);
    expect(all.filter((file) => /metaPurchase\)/.test(source(file))))
      .toEqual([path.join('components', 'checkout', 'CheckoutForm.tsx')]);
  });
});
