import { describe, expect, it } from 'vitest';
import { offerDescription, offerInputSchema, offerState, priceOffers, type Offer } from '../lib/offers';
import { cairoDayStart, nextReportDate } from '../lib/report-dates';
import { calculateFinancials } from '../lib/money';

const now = new Date('2026-11-03T12:00:00Z');
const offer = (changes: Partial<Offer> = {}): Offer => ({
  id: 'bundle', updatedAt: now.toISOString(), nameEn: 'Four for 1000', nameAr: '',
  kind: 'BUNDLE', rewardType: 'FREE', rewardValue: 0, status: 'ACTIVE', scope: 'ALL', productIds: [],
  quantity: 4, bundlePrice: 1000, buyQuantity: 1, freeQuantity: 1, repeat: true,
  startDate: '', endDate: '', ...changes,
});
const line = (id: string, quantity = 1, unitPrice = 500, productId = id) => ({ id, productId, unitPrice, quantity });

describe('promotion pricing', () => {
  it('mixes different products and colours into a 4-for-1000 bundle', () => {
    const result = priceOffers([line('red', 1, 500, 'bag'), line('blue', 1, 500, 'bag'), line('b'), line('c')], [offer()], now);
    expect(result).toMatchObject({ baseSubtotal: 2000, discountTotal: 1000, total: 1000, appliedOffer: { groups: 1 } });
  });
  it('applies the bundle price to the lowest-priced pieces and keeps the highest-priced piece at full price', () => {
    const lines = [line('backpack', 1, 330), line('pocket', 1, 300), line('double', 1, 320), line('tongue', 1, 260)];
    const result = priceOffers(lines, [offer({ quantity: 3, bundlePrice: 750 })], now);
    // Bundle: 260 + 300 + 320 = 880 -> 750 (saves 130); the 330 piece stays at full price.
    expect(result).toMatchObject({ baseSubtotal: 1210, discountTotal: 130, total: 1080, appliedOffer: { groups: 1 } });
  });
  it('waits for a full group, repeats complete bundles and charges the remainder', () => {
    expect(priceOffers([line('a', 3)], [offer()], now).total).toBe(1500);
    expect(priceOffers([line('a', 9)], [offer()], now).total).toBe(2500);
    expect(priceOffers([line('a', 9)], [offer({ repeat: false })], now).total).toBe(3500);
  });
  it('restricts selected products and never counts excluded pieces towards the threshold', () => {
    const selected = offer({ scope: 'SELECTED', productIds: ['a'] });
    expect(priceOffers([line('a', 3), line('b')], [selected], now).discountTotal).toBe(0);
    expect(priceOffers([line('a', 4), line('b', 2)], [selected], now).total).toBe(2000);
  });
  it('buy one get two needs three pieces and makes the cheapest two free', () => {
    const gift = offer({ kind: 'BUY_GET', freeQuantity: 2 });
    expect(priceOffers([line('a'), line('b')], [gift], now).discountTotal).toBe(0);
    const result = priceOffers([line('a', 1, 600), line('b', 1, 400), line('c', 1, 200)], [gift], now);
    expect(result).toMatchObject({ total: 600, discountTotal: 600, appliedOffer: { freeQuantity: 2 } });
  });
  it('repeats gifts and honours the once-per-order setting', () => {
    const gift = offer({ kind: 'BUY_GET', freeQuantity: 2 });
    expect(priceOffers([line('a', 6)], [gift], now).total).toBe(1000);
    expect(priceOffers([line('a', 6)], [offer({ ...gift, repeat: false })], now).total).toBe(2000);
  });
  it('applies percentage, fixed-amount and fixed-price rewards to the cheapest reward pieces', () => {
    const lines = [line('a', 1, 600), line('b', 1, 400), line('c', 1, 200), line('d', 1, 100)];
    expect(priceOffers(lines, [offer({ kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'PERCENT_OFF', rewardValue: 10 })], now)).toMatchObject({ discountTotal: 10, total: 1290 });
    expect(priceOffers(lines, [offer({ kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'AMOUNT_OFF', rewardValue: 150 })], now)).toMatchObject({ discountTotal: 100, total: 1200 });
    expect(priceOffers(lines, [offer({ kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'FIXED_PRICE', rewardValue: 50 })], now)).toMatchObject({ discountTotal: 50, total: 1250 });
  });
  it('compares campaigns without stacking and ignores offers that increase the price', () => {
    const result = priceOffers([line('a', 4)], [offer(), offer({ id: 'b', bundlePrice: 800 })], now);
    expect(result.total).toBe(800);
    expect(result.appliedOffer?.id).toBe('b');
    expect(priceOffers([line('a', 4, 100)], [offer()], now).total).toBe(400);
  });
  it('compares against existing product quantity offers without double discounting', () => {
    const lines = [{ ...line('a', 4), offerQuantity: 4, offerPrice: 900 }];
    expect(priceOffers(lines, [offer()], now)).toMatchObject({ baseSubtotal: 900, discountTotal: 0, total: 900 });
    expect(priceOffers(lines, [offer({ bundlePrice: 800 })], now)).toMatchObject({ baseSubtotal: 900, discountTotal: 100, total: 800 });
  });
  it('excludes drafts, paused, upcoming and expired campaigns', () => {
    for (const changes of [{ status: 'DRAFT' as const }, { status: 'PAUSED' as const }, { startDate: '2026-11-04' }, { endDate: '2026-11-02' }]) {
      expect(priceOffers([line('a', 4)], [offer(changes)], now).discountTotal).toBe(0);
    }
  });
  it('uses inclusive Cairo calendar dates, including summer time', () => {
    const scheduled = offer({ startDate: '2026-07-03', endDate: '2026-07-03' });
    const start = cairoDayStart(scheduled.startDate);
    const end = cairoDayStart(nextReportDate(scheduled.endDate));
    expect(offerState(scheduled, new Date(start.getTime() - 1))).toBe('SCHEDULED');
    expect(offerState(scheduled, start)).toBe('ACTIVE');
    expect(offerState(scheduled, new Date(end.getTime() - 1))).toBe('ACTIVE');
    expect(offerState(scheduled, end)).toBe('EXPIRED');
  });
  it('keeps cents exact and excludes shipping from discounts and deposits', () => {
    const result = priceOffers([line('a', 4, 333.33)], [offer({ bundlePrice: 999.99 })], now);
    expect(result).toMatchObject({ baseSubtotal: 1333.32, discountTotal: 333.33, total: 999.99 });
    expect(calculateFinancials({ items: [{ unitPrice: 333.33, quantity: 4 }], shippingFee: 65, discountTotal: result.discountTotal, paymentMethod: 'INSTAPAY' })).toMatchObject({ finalTotal: 1064.99, requiredDeposit: 1064.99, expectedRemainingDue: 0 });
  });
  it('distinguishes a discount on every piece from one discount on the eligible subtotal', () => {
    const lines = [line('a', 2, 500), line('b', 1, 300)];
    const discount = { rewardType: 'AMOUNT_OFF' as const, rewardValue: 100 };
    expect(priceOffers(lines, [offer({ ...discount, kind: 'PRODUCT_DISCOUNT' })], now)).toMatchObject({ discountTotal: 300, total: 1000 });
    expect(priceOffers(lines, [offer({ ...discount, kind: 'ORDER_DISCOUNT' })], now)).toMatchObject({ discountTotal: 100, total: 1200 });
    expect(priceOffers(lines, [offer({ kind: 'PRODUCT_DISCOUNT', rewardType: 'FIXED_PRICE', rewardValue: 350 })], now)).toMatchObject({ discountTotal: 300, total: 1000 });
    expect(priceOffers(lines, [offer({ kind: 'ORDER_DISCOUNT', rewardType: 'FIXED_PRICE', rewardValue: 350 })], now)).toMatchObject({ discountTotal: 950, total: 350 });
  });
  it('applies selected-product percentage discounts and clamps amounts at zero', () => {
    const lines = [line('a', 2, 333.33), line('b', 1, 300)];
    const discount = offer({ kind: 'PRODUCT_DISCOUNT', scope: 'SELECTED', productIds: ['a'], rewardType: 'PERCENT_OFF', rewardValue: 10 });
    expect(priceOffers(lines, [discount], now)).toMatchObject({ discountTotal: 66.66, total: 900 });
    expect(priceOffers(lines, [offer({ ...discount, rewardType: 'AMOUNT_OFF', rewardValue: 1000 })], now)).toMatchObject({ discountTotal: 666.66, total: 300 });
  });
  it('checks quantity and spend thresholds against eligible products before discounts', () => {
    const discount = offer({ kind: 'ORDER_DISCOUNT', scope: 'SELECTED', productIds: ['a'], rewardType: 'AMOUNT_OFF', rewardValue: 100, minQuantity: 3, minSubtotal: 1200 });
    expect(priceOffers([line('a', 2, 500), line('b', 10, 1000)], [discount], now).discountTotal).toBe(0);
    expect(priceOffers([line('a', 3, 300), line('b', 10, 1000)], [discount], now).discountTotal).toBe(0);
    expect(priceOffers([line('a', 3, 400)], [discount], now)).toMatchObject({ discountTotal: 100, total: 1100 });
    expect(priceOffers([line('a', 3, 400)], [offer({ ...discount, minSubtotal: 1200.01 })], now).discountTotal).toBe(0);
  });
  it('limits repeat groups and caps total campaign savings before comparing quantity offers', () => {
    expect(priceOffers([line('a', 12)], [offer({ maxGroups: 2 })], now)).toMatchObject({ discountTotal: 2000, total: 4000, appliedOffer: { groups: 2 } });
    expect(priceOffers([line('a', 10)], [offer({ kind: 'BUY_GET', maxGroups: 2 })], now)).toMatchObject({ discountTotal: 1000, total: 4000, appliedOffer: { groups: 2 } });
    expect(priceOffers([line('a', 4)], [offer({ kind: 'PRODUCT_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 50, maxDiscount: 175.25 })], now)).toMatchObject({ discountTotal: 175.25, total: 1824.75 });
    const lines = [{ ...line('a', 4), offerQuantity: 4, offerPrice: 900 }];
    const discount = offer({ kind: 'ORDER_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 80, maxDiscount: 1000 });
    expect(priceOffers(lines, [discount], now)).toMatchObject({ discountTotal: 0, total: 900, appliedOffer: null });
    expect(priceOffers(lines, [offer({ ...discount, maxDiscount: 1200 })], now)).toMatchObject({ discountTotal: 100, total: 800 });
  });
  it('supports rewarding the highest-priced piece instead of the cheapest piece', () => {
    const lines = [line('a', 1, 600), line('b', 1, 400), line('c', 1, 200), line('d', 1, 100)];
    const discount = offer({ kind: 'BUY_GET', buyQuantity: 3, freeQuantity: 1, rewardType: 'PERCENT_OFF', rewardValue: 10, rewardSelection: 'MOST_EXPENSIVE' });
    expect(priceOffers(lines, [discount], now)).toMatchObject({ discountTotal: 60, total: 1240 });
    expect(priceOffers(lines.slice(0, 3), [discount], now).discountTotal).toBe(0);
  });
  it('counts buy products separately from selected reward products', () => {
    const discount = offer({ kind: 'BUY_GET', scope: 'SELECTED', productIds: ['bag'], rewardScope: 'SELECTED', rewardProductIds: ['gift'] });
    expect(priceOffers([line('bag', 1, 500), line('gift', 3, 100)], [discount], now)).toMatchObject({ discountTotal: 100, total: 700, appliedOffer: { groups: 1, freeQuantity: 1 } });
    expect(priceOffers([line('gift', 4, 100)], [discount], now).discountTotal).toBe(0);
    expect(priceOffers([line('bag', 4, 500)], [discount], now).discountTotal).toBe(0);
    expect(priceOffers([line('bag', 2, 500), line('gift', 3, 100)], [offer({ ...discount, repeat: false })], now).discountTotal).toBe(100);
  });
  it('never uses the same piece as a paid qualification and a selected reward', () => {
    const discount = offer({ kind: 'BUY_GET', buyQuantity: 2, scope: 'SELECTED', productIds: ['a', 'b'], rewardScope: 'SELECTED', rewardProductIds: ['b', 'c'], rewardSelection: 'MOST_EXPENSIVE' });
    expect(priceOffers([line('b', 2, 500)], [discount], now).discountTotal).toBe(0);
    expect(priceOffers([line('b', 4, 500)], [discount], now)).toMatchObject({ discountTotal: 500, appliedOffer: { groups: 1 } });
    // The expensive shared product must remain paid when it is needed to meet buy=2.
    expect(priceOffers([line('a', 1, 600), line('b', 1, 500), line('c', 1, 100)], [discount], now)).toMatchObject({ discountTotal: 100, total: 1100 });
    // With a second buy-only piece the shared product can now receive the reward.
    expect(priceOffers([line('a', 2, 600), line('b', 1, 500), line('c', 1, 100)], [discount], now)).toMatchObject({ discountTotal: 500, total: 1300 });
  });
  it('compares existing quantity offers across both pools without double-counting overlap', () => {
    const discount = offer({ kind: 'BUY_GET', scope: 'SELECTED', productIds: ['bag', 'gift'], rewardScope: 'SELECTED', rewardProductIds: ['gift'], maxGroups: 1 });
    const lines = [line('bag', 1, 500), { ...line('gift', 2, 100), offerQuantity: 2, offerPrice: 150 }];
    expect(priceOffers(lines, [discount], now)).toMatchObject({ baseSubtotal: 650, discountTotal: 50, total: 600 });
  });
  it('chooses fewer overlapping groups when that gives the customer a larger reward', () => {
    const discount = offer({ kind: 'BUY_GET', scope: 'SELECTED', productIds: ['a'], rewardScope: 'SELECTED', rewardProductIds: ['a', 'b'], rewardSelection: 'MOST_EXPENSIVE' });
    expect(priceOffers([line('a', 2, 1000)], [discount], now)).toMatchObject({ total: 1000, discountTotal: 1000 });
    // Two groups would reserve both expensive A pieces and reward only the 1 EGP pieces.
    expect(priceOffers([line('a', 2, 1000), line('b', 2, 1)], [discount], now)).toMatchObject({ total: 1002, discountTotal: 1000, appliedOffer: { groups: 1 } });
  });
  it('describes eligibility and limits in both customer languages', () => {
    const discount = offer({ kind: 'ORDER_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 20, minQuantity: 2, minSubtotal: 1000, maxDiscount: 150 });
    expect(offerDescription(discount)).toContain('20% off eligible subtotal');
    expect(offerDescription(discount)).toContain('minimum eligible spend 1,000 EGP before discounts');
    expect(offerDescription(discount)).toContain('up to 150 EGP off per order');
    expect(offerDescription(discount, true)).toContain('إجمالي المنتجات المؤهلة');
    expect(offerDescription(discount, true)).toContain('بحد أقصى للخصم');
  });
});

describe('promotion validation', () => {
  const input = () => { const { id, updatedAt, ...value } = offer(); return value; };
  it('rejects empty selection, invalid date ranges and fractional quantities', () => {
    expect(offerInputSchema.safeParse({ ...input(), scope: 'SELECTED' }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), startDate: '2026-11-04', endDate: '2026-11-03' }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), quantity: 4.5 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), bundlePrice: -1 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), endDate: '2026-02-31' }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), kind: 'BUY_GET', rewardType: 'PERCENT_OFF', rewardValue: 101 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...input(), kind: 'BUY_GET', rewardType: 'FIXED_PRICE', rewardValue: 0 }).success).toBe(false);
  });
  it('defaults legacy offers to a free reward', () => {
    const { rewardType: _rewardType, rewardValue: _rewardValue, ...legacy } = input();
    expect(offerInputSchema.parse(legacy)).toMatchObject({ rewardType: 'FREE', rewardValue: 0 });
  });
  it('validates custom thresholds, limits, reward pools and discount kinds', () => {
    for (const changes of [
      { minQuantity: 0 }, { minQuantity: 1.5 }, { minSubtotal: -1 },
      { maxDiscount: 0 }, { maxGroups: 0 }, { maxGroups: 1.5 },
      { kind: 'BUY_GET', rewardScope: 'SELECTED', rewardProductIds: [] },
      { kind: 'PRODUCT_DISCOUNT', rewardType: 'FREE' },
      { kind: 'ORDER_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 101 },
      { kind: 'PRODUCT_DISCOUNT', rewardType: 'AMOUNT_OFF', rewardValue: 0 },
    ]) expect(offerInputSchema.safeParse({ ...input(), ...changes }).success).toBe(false);
    expect(offerInputSchema.parse({ ...input(), maxDiscount: null, maxGroups: null, minSubtotal: 1000.125 })).toMatchObject({ maxDiscount: null, maxGroups: null, minSubtotal: 1000.13 });
  });
  it('ignores irrelevant buy/get refinements for other promotion kinds and deduplicates pools', () => {
    expect(offerInputSchema.safeParse({ ...input(), kind: 'ORDER_DISCOUNT', rewardType: 'PERCENT_OFF', rewardValue: 10, buyQuantity: 100, freeQuantity: 100, rewardScope: 'SELECTED', rewardProductIds: [] }).success).toBe(true);
    expect(offerInputSchema.parse({ ...input(), kind: 'BUY_GET', rewardScope: 'SELECTED', rewardProductIds: ['gift', 'gift'] }).rewardProductIds).toEqual(['gift']);
  });
});
