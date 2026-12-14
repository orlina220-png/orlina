// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutForm } from '@/components/checkout/CheckoutForm';
import { DICTIONARY } from '@/lib/i18n';
import { WHATSAPP_CHECKOUT_SUBMIT_CONSENT } from '@/lib/whatsapp';

const mocks = vi.hoisted(() => ({
  locale: 'en' as 'en' | 'ar', push: vi.fn(), clearCart: vi.fn(), fetch: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));
vi.mock('@/lib/locale-context', async () => {
  const { DICTIONARY } = await import('@/lib/i18n');
  return { useLocale: () => ({ locale: mocks.locale, isRtl: mocks.locale === 'ar', t: DICTIONARY[mocks.locale] }) };
});
vi.mock('@/lib/cart-context', () => ({ useCart: () => ({
  items: [{ id: 'bag-red', productId: 'bag', colorVariantId: 'red', nameEn: 'Bag', nameAr: 'حقيبة', colorNameEn: 'Red', colorNameAr: 'أحمر', colorHex: '#f00', unitPrice: 500, quantity: 1, imageUrl: '/bag.jpg' }],
  subtotal: 500, baseSubtotal: 500, lineSubtotals: { red: 500 }, clearCart: mocks.clearCart,
  isPricing: false, pricingError: '', refreshPricing: vi.fn(),
}) }));

const governorates = [
  { id: 'cairo', code: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة', shippingFee: 65, isActive: true },
  { id: 'alex', code: 'alex', nameEn: 'Alexandria', nameAr: 'الإسكندرية', shippingFee: 85, isActive: true },
];
const settings = {
  instapay_account: 'merchant@instapay', instapay_name: 'Store',
  instapay_payment_link: 'https://ipn.eg/S/test-store', wallet_number: '01098765432', wallet_name: 'Store wallet',
};
let root: Root;
let container: HTMLDivElement;
const submitButton = () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const render = (whatsAppEnabled = false) => act(() =>
  root.render(<CheckoutForm governorates={governorates} settings={settings} whatsAppEnabled={whatsAppEnabled} />));

async function upload() {
  const input = container.querySelector<HTMLInputElement>('#proofUpload')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['receipt'], 'receipt.png', { type: 'image/png' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

function fillCustomer(overrides: Partial<Record<'fullName' | 'primaryPhone' | 'city' | 'streetAddress' | 'buildingDetails' | 'transferFromName' | 'transferFromAccount', string>> = {}) {
  const values = {
    fullName: 'Test Customer',
    primaryPhone: '01012345678',
    city: 'Maadi',
    streetAddress: '15 Test Street',
    buildingDetails: 'Building 2, Floor 1, Apartment 3',
    transferFromName: 'Test Account Holder',
    transferFromAccount: '01098765432',
    ...overrides,
  };
  act(() => {
    Object.entries(values).forEach(([id, value]) => {
      const input = container.querySelector<HTMLInputElement>(`#${id}`);
      if (!input) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.locale = 'en';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:receipt') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('checkout payment requirements', () => {
  it.each(['en', 'ar'] as const)('shows full COD payment due on delivery with no transfer fields in %s', locale => {
    mocks.locale = locale;
    render();
    expect(container.querySelector<HTMLInputElement>('input[value="COD"]')!.checked).toBe(true);
    expect(container.querySelector('.checkout-transfer-panel')).toBeNull();
    expect(container.querySelector('#proofUpload')).toBeNull();
    expect(container.querySelector('#transferFromName')).toBeNull();
    expect(container.querySelector('#transferFromAccount')).toBeNull();
    expect(container.querySelector('.checkout-transfer-card')).toBeNull();
    expect(submitButton().disabled).toBe(false);
    expect(container.textContent).toContain(DICTIONARY[locale].checkout.codDesc);
    expect(container.textContent).not.toContain(locale === 'ar' ? 'لا يلزم أي تحويل مسبق' : 'No upfront transfer required');
    expect(container.querySelector('.checkout-summary-card')!.textContent).not.toContain(DICTIONARY[locale].checkout.remainingDueTitle);
    expect(container.querySelector('.checkout-summary-card')!.textContent).not.toContain(locale === 'ar' ? 'لن تحتاج إلى تحويل أي مبلغ الآن' : 'No payment is required now.');
  });

  it('allows switching from prepaid checkout to COD in the payment chooser', () => {
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('#checkoutOpenPaymentBtn')!.click());

    const codOption = Array.from(document.querySelectorAll<HTMLElement>('#paymentMethodFullPage .payment-method-card'))
      .find(option => option.textContent?.includes(DICTIONARY.en.checkout.cod));
    expect(codOption).toBeDefined();
    act(() => codOption!.click());

    expect(container.querySelector<HTMLInputElement>('input[value="COD"]')!.checked).toBe(true);
    expect(container.querySelector('.checkout-transfer-panel')).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });

  it('updates the full upfront transfer amount when the governorate changes', () => {
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Delivery governorate"]')!.click());
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(item => item.textContent?.includes('Alexandria'));
    expect(option).toBeDefined();
    act(() => option!.click());
    expect(container.querySelector('.checkout-transfer-amount strong')!.textContent).toBe('585 EGP');
  });

  it.each(['INSTAPAY', 'WALLET'] as const)('shows the full order total until the receipt is uploaded for %s', async method => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ uploadToken: 'full-payment-proof' }) });
    render();
    act(() => container.querySelector<HTMLInputElement>(`input[value="${method}"]`)!.click());
    const transferAmount = () => container.querySelector('.checkout-transfer-amount strong')!.textContent;
    expect(transferAmount()).toBe('565 EGP');
    const upfrontRow = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.en.checkout.upfrontTransferRequired + ':')!;
    expect(upfrontRow.parentElement!.textContent).toContain('565 EGP');
    expect(upfrontRow.parentElement!.textContent).not.toContain('−');
    const balanceRow = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.en.checkout.remainingDueTitle + ':')!;
    expect(balanceRow.parentElement!.textContent).toContain('565 EGP');
    expect(container.textContent).toContain('Nothing is due on delivery.');

    await upload();
    const submittedTransfer = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.en.checkout.upfrontTransferSubmitted + ':')!;
    expect(submittedTransfer.parentElement!.textContent).toContain('− 565 EGP');
    expect(balanceRow.parentElement!.textContent).toContain('0 EGP');

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Delivery governorate"]')!.click());
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(item => item.textContent?.includes('Alexandria'));
    expect(option).toBeDefined();
    act(() => option!.click());
    expect(transferAmount()).toBe('585 EGP');
  });

  it.each(['INSTAPAY', 'WALLET'] as const)('deducts the submitted order total in Arabic for %s', async method => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ uploadToken: 'full-payment-proof' }) });
    mocks.locale = 'ar';
    render();
    act(() => container.querySelector<HTMLInputElement>(`input[value="${method}"]`)!.click());
    expect(container.querySelector('.checkout-transfer-amount strong')!.textContent).toBe('٥٦٥ ج.م');
    const upfrontRow = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.ar.checkout.upfrontTransferRequired + ':')!;
    expect(upfrontRow.parentElement!.textContent).toContain('٥٦٥ ج.م');
    const balanceRow = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.ar.checkout.remainingDueTitle + ':')!;
    expect(balanceRow.parentElement!.textContent).toContain('٥٦٥ ج.م');
    await upload();
    expect(upfrontRow.parentElement!.textContent).toContain('− ٥٦٥ ج.م');
    expect(balanceRow.parentElement!.textContent).toContain('٠ ج.م');
  });

  it.each([false, true])('submits COD with the WhatsApp checkout option enabled: %s', async whatsAppEnabled => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ orderNumber: 'ORL-1', trackingToken: 'track-1' }) });
    render(whatsAppEnabled);
    if (whatsAppEnabled) {
      expect(container.querySelector('input[type="checkbox"]')).toBeNull();
      expect(submitButton().textContent).toBe('Place order & get WhatsApp confirmation');
      expect(submitButton().getAttribute('aria-describedby')).toBe('checkout-whatsapp-notice');
    }
    fillCustomer();
    await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch.mock.calls[0][0]).toBe('/api/orders/create');
    const body = JSON.parse(mocks.fetch.mock.calls[0][1].body);
    expect(body.whatsAppConsent).toBe(whatsAppEnabled ? WHATSAPP_CHECKOUT_SUBMIT_CONSENT : undefined);
    expect(body).toMatchObject({ paymentMethod: 'COD', expectedSubtotal: 500 });
    expect(body).not.toHaveProperty('proofUploadToken');
    expect(body).not.toHaveProperty('transferFromName');
    expect(body).not.toHaveProperty('transferFromAccount');
    expect(mocks.clearCart).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledWith('/order-confirmation?order=ORL-1&token=track-1');
  });

  it('blocks direct submission when delivery details are incomplete', async () => {
    render();
    expect(container.querySelector('form')!.noValidate).toBe(true);
    fillCustomer({ buildingDetails: ' ' });
    await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(container.textContent).toContain('Please enter your building, floor, and apartment details.');
    expect(container.querySelector('[role="alert"]')!.className).toContain('bg-red-50');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('blocks direct submission when transfer sender details are missing', async () => {
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    fillCustomer({ transferFromName: '' });
    await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(container.textContent).toContain('Please enter the name on the sending account.');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('keeps checkout blocked while an upload is pending or has failed', async () => {
    let resolveUpload!: (response: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise(resolve => { resolveUpload = resolve; }));
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    await upload();
    expect(submitButton().disabled).toBe(true);
    await act(async () => { resolveUpload({ ok: false, json: async () => ({ error: 'Upload failed' }) }); });
    expect(submitButton().disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Upload failed');
  });

  it('shows a useful message when the upload server cannot be reached', async () => {
    mocks.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    await upload();
    expect(submitButton().disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Could not reach the upload server');
    expect(container.querySelector('img[alt="Payment transfer screenshot"]')?.getAttribute('src')).toBe('blob:receipt');
  });

  it('discards a proof upload that completes after the transfer method changes', async () => {
    let resolveUpload!: (response: unknown) => void;
    mocks.fetch.mockReturnValueOnce(new Promise(resolve => { resolveUpload = resolve; }));
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    await upload();
    const signal = mocks.fetch.mock.calls[0][1].signal;
    act(() => container.querySelector<HTMLInputElement>('input[value="WALLET"]')!.click());
    expect(signal.aborted).toBe(true);
    await act(async () => { resolveUpload({ ok: true, json: async () => ({ uploadToken: 'old-channel-proof' }) }); });
    expect(submitButton().disabled).toBe(true);
    expect(container.querySelector('img[alt="Payment transfer screenshot"]')).toBeNull();
  });

  it('keeps the same order reference when retrying an ambiguous response after editing', async () => {
    mocks.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ orderNumber: 'ORL-1', trackingToken: 'track-1' }) });
    render();
    fillCustomer();
    const submit = () => act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await submit();
    fillCustomer({ buildingDetails: 'Unit 12' });
    await submit();
    const [first, second] = mocks.fetch.mock.calls.map(call => JSON.parse(call[1].body));
    expect(second.buildingDetails).toBe('Unit 12');
    expect(first.idempotencyKey).toEqual(expect.any(String));
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(mocks.push).toHaveBeenCalledOnce();
  });

  describe('governorates that require the delivery fee in advance', () => {
    const prepayGovernorates = [governorates[0], { ...governorates[1], requiresShippingPrepayment: true }];
    const renderPrepay = () => act(() => root.render(<CheckoutForm governorates={prepayGovernorates} settings={settings} />));
    const chooseAlexandria = () => {
      const label = mocks.locale === 'ar' ? 'محافظة التوصيل' : 'Delivery governorate';
      act(() => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click());
      const name = mocks.locale === 'ar' ? 'الإسكندرية' : 'Alexandria';
      const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(item => item.textContent?.includes(name));
      act(() => option!.click());
    };

    it('keeps COD receipt-free for governorates without the setting', () => {
      renderPrepay();
      expect(container.querySelector('.checkout-transfer-panel')).toBeNull();
      expect(container.querySelector('.checkout-prepay-notice')).toBeNull();
      expect(submitButton().disabled).toBe(false);
    });

    it('asks COD customers for the delivery fee transfer and blocks the order until the receipt uploads', async () => {
      mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ uploadToken: 'shipping-fee-proof' }) });
      renderPrepay();
      chooseAlexandria();
      expect(container.querySelector<HTMLInputElement>('input[value="COD"]')!.checked).toBe(true);
      expect(container.querySelector('.checkout-prepay-notice')!.textContent).toContain('85 EGP');
      expect(container.querySelector('.checkout-transfer-amount strong')!.textContent).toBe('85 EGP');
      expect(container.querySelector('#checkout-transfer-title')!.textContent).toBe('Delivery fee in advance');
      expect(container.querySelector('#proofUpload')).not.toBeNull();
      expect(container.textContent).not.toContain('merchant@instapay');
      expect(container.textContent).not.toContain('01098765432');
      expect(submitButton().disabled).toBe(true);

      fillCustomer();
      await upload();
      const balanceRow = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.en.checkout.remainingDueTitle + ':')!;
      expect(balanceRow.parentElement!.textContent).toContain('500 EGP');
      expect(submitButton().disabled).toBe(false);

      mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ orderNumber: 'ORL-2', trackingToken: 'track-2' }) });
      await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
      expect(mocks.fetch.mock.calls[1][0]).toBe('/api/orders/create');
      expect(JSON.parse(mocks.fetch.mock.calls[1][1].body)).toMatchObject({
        paymentMethod: 'COD',
        governorateCode: 'alex',
        proofUploadToken: 'shipping-fee-proof',
        transferFromName: 'Test Account Holder',
        transferFromAccount: '01098765432',
      });
    });

    it('keeps COD deposit channel selection and details inside Payment Method', () => {
      renderPrepay();
      chooseAlexandria();
      act(() => container.querySelector<HTMLButtonElement>('#checkoutOpenPaymentBtn')!.click());

      const modal = document.getElementById('paymentMethodFullPage')!;
      expect(modal.textContent).toContain('merchant@instapay');
      expect(container.textContent).not.toContain('merchant@instapay');

      const walletOption = Array.from(modal.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))
        .find(button => button.textContent?.includes('Mobile Wallet'));
      expect(walletOption).toBeDefined();
      act(() => walletOption!.click());

      expect(walletOption!.getAttribute('aria-pressed')).toBe('true');
      expect(modal.textContent).toContain('01098765432');
      expect(container.textContent).not.toContain('01098765432');

      const confirmButton = Array.from(modal.querySelectorAll<HTMLButtonElement>('button'))
        .find(button => button.textContent?.includes('Confirm & Return to Checkout'));
      act(() => confirmButton!.click());

      expect(modal.classList.contains('is-open')).toBe(false);
      expect(container.textContent).toContain('Wallet');
    });

    it('shows the Arabic delivery-fee prompt', () => {
      mocks.locale = 'ar';
      renderPrepay();
      chooseAlexandria();
      expect(container.querySelector('.checkout-transfer-amount strong')!.textContent).toBe('٨٥ ج.م');
      expect(container.querySelector('#checkout-transfer-title')!.textContent).toBe('تحويل مصاريف الشحن مقدمًا');
    });

    it('asks for the full total, not just the fee, when paying by transfer', () => {
      renderPrepay();
      chooseAlexandria();
      act(() => container.querySelector<HTMLInputElement>('input[value="WALLET"]')!.click());
      expect(container.querySelector('.checkout-transfer-amount strong')!.textContent).toBe('585 EGP');
      expect(container.querySelector('.checkout-prepay-notice')).toBeNull();
    });
  });

  it('submits prepaid checkout with a full-order proof token', async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ uploadToken: 'full-order-proof' }) });
    render();
    act(() => container.querySelector<HTMLInputElement>('input[value="INSTAPAY"]')!.click());
    fillCustomer();
    await upload();
    const balance = Array.from(container.querySelectorAll('.checkout-summary-card span')).find(span => span.textContent === DICTIONARY.en.checkout.remainingDueTitle + ':')!;
    expect(balance.parentElement!.textContent).toContain('0 EGP');
    expect(container.querySelector('img[alt="Payment transfer screenshot"]')?.getAttribute('src')).toBe('blob:receipt');
    expect(submitButton().disabled).toBe(false);
    await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(mocks.fetch.mock.calls[0][0]).toBe('/api/proof/upload');
    expect(mocks.fetch.mock.calls[1][0]).toBe('/api/orders/create');
    expect(JSON.parse(mocks.fetch.mock.calls[1][1].body)).toMatchObject({
      paymentMethod: 'INSTAPAY',
      proofUploadToken: 'full-order-proof',
      expectedSubtotal: 500,
      transferFromName: 'Test Account Holder',
      transferFromAccount: '01098765432',
    });
  });
});
