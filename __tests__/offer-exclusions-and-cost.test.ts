import { describe, expect, it } from 'vitest';
import { offerIncludesProduct, offerInputSchema, priceOffers, type Offer } from '../lib/offers';
import { parseCostPrice, productProfit } from '../lib/product-cost';

const now = new Date('2026-11-03T12:00:00Z');
const offer = (changes: Partial<Offer> = {}): Offer => ({
  id: 'bundle', updatedAt: now.toISOString(), nameEn: 'Three for 750', nameAr: '',
  kind: 'BUNDLE', rewardType: 'FREE', rewardValue: 0, status: 'ACTIVE', scope: 'ALL', productIds: [],
  quantity: 3, bundlePrice: 750, buyQuantity: 1, freeQuantity: 1, repeat: true,
  startDate: '', endDate: '', ...changes,
});
const line = (productId: string, quantity = 1, unitPrice = 500) => ({ id: productId, productId, unitPrice, quantity });

describe('offers that exclude products', () => {
  it('leaves excluded products out of an all-products offer', () => {
    const cart = [line('tote'), line('clutch'), line('premium')];
    // Without exclusions the three pieces make a 3-for-750 bundle.
    expect(priceOffers(cart, [offer()], now).total).toBe(750);
    // Excluding the premium bag: only two eligible pieces, so no bundle and full price.
    const excluded = priceOffers(cart, [offer({ excludedProductIds: ['premium'] })], now);
    expect(excluded).toMatchObject({ discountTotal: 0, total: 1500, appliedOffer: null });
    // A third eligible piece completes the bundle again; the excluded bag stays at full price.
    expect(priceOffers([...cart, line('mini')], [offer({ excludedProductIds: ['premium'] })], now).total).toBe(1250);
  });

  it('applies percentage discounts only to products that are not excluded', () => {
    const tenOff = offer({ kind: 'PRODUCT_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 10, excludedProductIds: ['premium'] });
    expect(priceOffers([line('tote'), line('premium')], [tenOff], now)).toMatchObject({ discountTotal: 50, total: 950 });
  });

  it('keeps chosen-products offers and old saved offers working', () => {
    expect(offerIncludesProduct({ scope: 'SELECTED', productIds: ['tote'], excludedProductIds: ['tote'] })('tote')).toBe(true);
    expect(offerIncludesProduct({ scope: 'ALL', productIds: [] })('anything')).toBe(true);
    const { id: _id, updatedAt: _updatedAt, ...input } = offer({ excludedProductIds: ['a', 'a', 'b'] });
    const saved = offerInputSchema.parse(input);
    expect(offerInputSchema.parse({ ...input, excludedProductIds: undefined }).excludedProductIds).toBeUndefined();
    expect(saved.excludedProductIds).toEqual(['a', 'b']);
  });
});

describe('product purchase cost', () => {
  it('accepts a cost, a blank (clears it) or nothing (unchanged), and rejects bad values', () => {
    expect(parseCostPrice(900)).toEqual({ ok: true, cost: 900 });
    expect(parseCostPrice('899.999')).toEqual({ ok: true, cost: 900 });
    expect(parseCostPrice('')).toEqual({ ok: true, cost: null });
    expect(parseCostPrice(null)).toEqual({ ok: true, cost: null });
    expect(parseCostPrice(undefined)).toEqual({ ok: true, cost: undefined });
    for (const bad of [-1, 'abc', Number.NaN, 20_000_000, {}]) expect(parseCostPrice(bad)).toEqual({ ok: false });
  });

  it('shows profit per piece and margin against the website price', () => {
    expect(productProfit(900, 1500)).toEqual({ profit: 600, margin: 40 });
    expect(productProfit(1600, 1500)).toEqual({ profit: -100, margin: -6.7 });
    expect(productProfit(null, 1500)).toBeNull();
    expect(productProfit(900, 0)).toBeNull();
  });
});
