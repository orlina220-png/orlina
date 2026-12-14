// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OffersClient } from '../components/admin/OffersClient';
import { formatEgp } from '../lib/money';
import type { Offer } from '../lib/offers';

let container: HTMLDivElement;
let root: Root;
const products = [
  { id: 'p1', nameEn: 'Rose bag', nameAr: '', basePrice: 500, discountPrice: null, isPublished: true, category: null },
  { id: 'p2', nameEn: 'City bag', nameAr: '', basePrice: 400, discountPrice: null, isPublished: true, category: null },
];
function click(element: HTMLElement) { act(() => element.click()); }
function input(element: HTMLInputElement, value: string) {
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); });
}
function select(element: HTMLSelectElement, value: string) {
  act(() => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('change', { bubbles: true })); });
}
function chooseDiscount(label: string) {
  click(container.querySelector<HTMLButtonElement>('#offer-discount-type')!);
  click([...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.querySelector('strong')?.textContent === label)!);
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    const payload = JSON.parse(init.body);
    return { ok: true, json: async () => ({ offer: { ...payload.offer, id: payload.id ?? 'saved', updatedAt: '2026-11-03T12:00:00Z' } }) };
  }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
describe('offer editor', () => {
  it('waits for the scoped picker before fetching a private product list and reuses it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ products }) })));
    act(() => root.render(<OffersClient initialOffers={[]} />));
    expect(fetch).not.toHaveBeenCalled();
    const scopes = container.querySelectorAll<HTMLInputElement>('input[name="offer-scope"]');
    await act(async () => scopes[1].click());
    expect(container.querySelector('.offer-product-option input[value="p1"]')).not.toBeNull();
    click(scopes[0]);
    click(scopes[1]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('creates a scoped gift offer with selected products and an explicit active status', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Buy 1, get 2 free')!);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Gift edit');
    const scopes = container.querySelectorAll<HTMLInputElement>('input[name="offer-scope"]');
    click(scopes[1]);
    click(container.querySelector<HTMLInputElement>('.offer-product-option input[value="p1"]')!);
    click(container.querySelectorAll<HTMLInputElement>('input[name="offer-status"]')[1]);
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'BUY_GET', buyQuantity: 1, freeQuantity: 2, scope: 'SELECTED', productIds: ['p1'], status: 'ACTIVE' });
    expect(container.textContent).toContain('Offer saved.');
    expect(container.querySelectorAll('.offer-card')).toHaveLength(1);
  });
  it('prevents saving a selected-products offer with no products', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Bundle edit');
    click(container.querySelectorAll<HTMLInputElement>('input[name="offer-scope"]')[1]);
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(fetch).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Choose at least one product.');
  });
  it('creates a buy-three get-ten-percent-off-the-fourth promotion', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Buy 3, get 10% off 4th')!);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Fourth piece discount');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'PERCENT_OFF', rewardValue: 10 });
    expect(container.textContent).toContain('Buy 3, get 10% off 1');
  });
  it('lets the editor switch a reward to a fixed price', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Buy 1, get 1 free')!);
    chooseDiscount('Fixed price · EGP');
    input(container.querySelectorAll<HTMLInputElement>('input[type="number"]')[2], '250');
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Reward price');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'BUY_GET', rewardType: 'FIXED_PRICE', rewardValue: 250 });
  });
  it('customizes a product discount with quantity conditions and a cap, and tests both qualifying and non-qualifying bags', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('.offer-type-picker button')].find(button => button.querySelector('strong')?.textContent === 'Product discount') as HTMLElement);
    click(container.querySelector<HTMLButtonElement>('#offer-discount-type')!);
    expect([...document.body.querySelectorAll('[role="option"] strong')].map(option => option.textContent)).toEqual(['Percentage off', 'Amount off · EGP', 'Fixed price · EGP']);
    act(() => document.body.querySelector('[role="listbox"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Custom product offer');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Minimum eligible pieces"]')!, '3');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Maximum discount per order"]')!, '75');
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(75));
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '2');
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(0));
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '4');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'PRODUCT_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 10, minQuantity: 3, maxDiscount: 75 });
    expect(container.querySelector('.offer-card-meta')?.textContent).toContain('Minimum 3 pieces');
  });
  it('previews and saves a spend-based order discount without repeating it per piece', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Spend 1,000, save 100')!);
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(100));
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '1');
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(0));
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '4');
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(100));
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Spend and save');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'ORDER_DISCOUNT', rewardType: 'AMOUNT_OFF', rewardValue: 100, minSubtotal: 1000 });
  });
  it('chooses separate reward products, reward selection and a repeat limit', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Buy 1, get 1 free')!);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Buy rose, get city');
    click(container.querySelectorAll<HTMLInputElement>('input[name="offer-scope"]')[1]);
    click(container.querySelector<HTMLInputElement>('.offer-product-option input[value="p1"]')!);
    select(container.querySelector('select[aria-label="Reward products"]')!, 'SELECTED');
    click(container.querySelector<HTMLInputElement>('.offer-reward-products input[value="p2"]')!);
    select(container.querySelector('select[aria-label="Reward selection"]')!, 'MOST_EXPENSIVE');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Maximum groups per order"]')!, '2');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '1');
    expect(container.querySelector('[data-testid="sample-savings"]')?.textContent).toBe(formatEgp(250));
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'BUY_GET', scope: 'SELECTED', productIds: ['p1'], rewardScope: 'SELECTED', rewardProductIds: ['p2'], rewardSelection: 'MOST_EXPENSIVE', maxGroups: 2 });
  });
  it('requires products for a separately selected reward', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    click([...container.querySelectorAll('button')].find(button => button.textContent === 'Buy 1, get 1 free')!);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Choose a reward');
    select(container.querySelector('select[aria-label="Reward products"]')!, 'SELECTED');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(fetch).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/reward product/i);
  });
  it('clears hidden invalid bundle and group values when changing kinds, while invalid sample inputs do not block saving', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    input(container.querySelectorAll<HTMLInputElement>('input[type="number"]')[1], '');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Maximum groups per order"]')!, '0');
    click([...container.querySelectorAll('.offer-type-picker button')].find(button => button.querySelector('strong')?.textContent === 'Product discount') as HTMLElement);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Product discount after bundle');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Sample eligible quantity"]')!, '1001');
    expect(container.querySelector<HTMLFormElement>('form')?.noValidate).toBe(true);
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ kind: 'PRODUCT_DISCOUNT', bundlePrice: 1000, maxGroups: null });
    expect(payload.offer).not.toHaveProperty('sampleQuantity');
  });
  it('removes an invalid group cap when repeats are turned off', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'One bundle only');
    input(container.querySelector<HTMLInputElement>('input[aria-label="Maximum groups per order"]')!, '0');
    click(container.querySelector<HTMLInputElement>('input[aria-label="Repeat within the same order"]')!);
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const payload = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(payload.offer).toMatchObject({ repeat: false, maxGroups: null });
  });
  it('shows validation feedback beside the save button', async () => {
    act(() => root.render(<OffersClient initialOffers={[]} products={products} />));
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(fetch).not.toHaveBeenCalled();
    expect(container.querySelector('#offer-save-error')?.textContent).toBe('Enter an offer name.');
    expect(container.querySelector('form')?.getAttribute('aria-describedby')).toBe('offer-save-error');
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
  it('preserves a configured offer when editing and duplicating it', async () => {
    const configured: Offer = {
      id: '5dcae3f1-8f62-483e-8b6f-25310ecfe9a5', updatedAt: '2026-11-01T12:00:00Z', nameEn: 'Configured reward', nameAr: '',
      kind: 'BUY_GET', rewardType: 'PERCENT_OFF', rewardValue: 20, status: 'ACTIVE', scope: 'SELECTED', productIds: ['p1'],
      quantity: 4, bundlePrice: 1000, buyQuantity: 2, freeQuantity: 1, repeat: true, minQuantity: 2, minSubtotal: 500,
      maxDiscount: 250, maxGroups: 3, rewardScope: 'SELECTED', rewardProductIds: ['p2'], rewardSelection: 'MOST_EXPENSIVE', startDate: '', endDate: '',
    };
    act(() => root.render(<OffersClient initialOffers={[configured]} products={products} />));
    container.querySelector<HTMLFormElement>('form')!.scrollIntoView = vi.fn();
    click([...container.querySelectorAll<HTMLButtonElement>('.offer-card-actions button')].find(button => button.textContent === 'Edit')!);
    input(container.querySelector<HTMLInputElement>('input[placeholder="e.g. The four-piece edit"]')!, 'Updated reward');
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const edited = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(edited).toMatchObject({ id: configured.id, expectedUpdatedAt: configured.updatedAt, offer: { nameEn: 'Updated reward', minQuantity: 2, minSubtotal: 500, maxDiscount: 250, maxGroups: 3, rewardScope: 'SELECTED', rewardProductIds: ['p2'], rewardSelection: 'MOST_EXPENSIVE' } });
    click([...container.querySelectorAll<HTMLButtonElement>('.offer-card-actions button')].find(button => button.textContent === 'Duplicate')!);
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const duplicated = JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string);
    expect(duplicated).not.toHaveProperty('id');
    expect(duplicated).not.toHaveProperty('expectedUpdatedAt');
    expect(duplicated.offer).toMatchObject({ nameEn: 'Updated reward copy', status: 'DRAFT', minQuantity: 2, minSubtotal: 500, maxDiscount: 250, maxGroups: 3, rewardScope: 'SELECTED', rewardProductIds: ['p2'], rewardSelection: 'MOST_EXPENSIVE' });
  });
});
