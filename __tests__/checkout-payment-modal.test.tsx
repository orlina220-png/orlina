// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutForm } from '@/components/checkout/CheckoutForm';

const mocks = vi.hoisted(() => ({
  locale: 'ar' as 'en' | 'ar',
  push: vi.fn(),
  clearCart: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));

vi.mock('@/lib/locale-context', async () => {
  const { DICTIONARY } = await import('@/lib/i18n');
  return {
    useLocale: () => ({
      locale: mocks.locale,
      isRtl: mocks.locale === 'ar',
      t: DICTIONARY[mocks.locale],
    }),
  };
});

vi.mock('@/lib/cart-context', () => ({
  useCart: () => ({
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        colorVariantId: 'red',
        nameEn: 'Luxury Bag',
        nameAr: 'حقيبة فاخرة',
        colorNameEn: 'Burgundy',
        colorNameAr: 'بورجوندي',
        colorHex: '#532735',
        unitPrice: 1200,
        quantity: 1,
        imageUrl: '/bag.jpg',
      },
    ],
    subtotal: 1200,
    baseSubtotal: 1200,
    lineSubtotals: { red: 1200 },
    clearCart: mocks.clearCart,
    isPricing: false,
    pricingError: '',
    refreshPricing: vi.fn(),
  }),
}));

const governorates = [
  { id: 'cairo', code: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة', shippingFee: 65, isActive: true },
];

const settings = {
  instapay_account: 'orlina@instapay',
  instapay_name: 'ORLINA',
  instapay_payment_link: 'https://ipn.eg/S/orlina',
  wallet_number: '01012345678',
  wallet_name: 'ORLINA Wallet',
};

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('Checkout Dedicated Payment Method Modal Screen', () => {
  it('opens full-screen payment method dialog when clicking Change Payment Method button', () => {
    act(() => {
      root.render(<CheckoutForm governorates={governorates} settings={settings} />);
    });

    const openBtn = container.querySelector<HTMLButtonElement>('.checkout-open-payment-btn');
    expect(openBtn).not.toBeNull();

    // Dialog element is portaled to document.body
    const dialog = document.getElementById('paymentMethodFullPage');
    expect(dialog).not.toBeNull();
    expect(dialog?.classList.contains('is-open')).toBe(false);

    // Click button to open
    act(() => {
      openBtn?.click();
    });

    expect(dialog?.classList.contains('is-open')).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    // Click Back button
    const backBtn = dialog?.querySelector<HTMLButtonElement>('header button');
    expect(backBtn).not.toBeNull();
    act(() => {
      backBtn?.click();
    });

    expect(dialog?.classList.contains('is-open')).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('selects payment method from the dialog and updates the checkout state', () => {
    vi.useFakeTimers();
    act(() => {
      root.render(<CheckoutForm governorates={governorates} settings={settings} />);
    });

    const openBtn = container.querySelector<HTMLButtonElement>('.checkout-open-payment-btn');
    act(() => {
      openBtn?.click();
    });

    const dialog = document.getElementById('paymentMethodFullPage')!;
    const methodCards = dialog.querySelectorAll<HTMLDivElement>('.payment-method-card');
    expect(methodCards.length).toBe(3);

    // Card 1 is InstaPay (Card 0 is COD, Card 2 is Mobile Wallet)
    const instapayCard = methodCards[1];
    act(() => {
      instapayCard.click();
    });

    expect(instapayCard.classList.contains('is-active')).toBe(true);

    // Fast-forward auto-return timer (180ms)
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(dialog.classList.contains('is-open')).toBe(false);

    // Checkout card on page reflects InstaPay selection
    const activeRadio = container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]');
    expect(activeRadio?.checked).toBe(true);

    vi.useRealTimers();
  });
});
