import { z } from 'zod';
import { roundEgp } from './money';
import { getQuantityOfferSubtotal } from './product-pricing';
import { cairoDayStart, nextReportDate, validReportDate } from './report-dates';

export const OFFER_KEY_PREFIX = 'promotion:v1:';
const date = z.string().refine(value => !value || validReportDate(value), 'Choose a valid date.');
const productIds = z.array(z.string().min(1).max(100)).max(1000).transform(ids => [...new Set(ids)]);
export const offerInputSchema = z.object({
  nameEn: z.string().trim().min(2, 'Enter an offer name.').max(100),
  nameAr: z.string().trim().max(100).default(''),
  kind: z.enum(['BUNDLE', 'BUY_GET', 'PRODUCT_DISCOUNT', 'ORDER_DISCOUNT']),
  rewardType: z.enum(['FREE', 'PERCENT_OFF', 'AMOUNT_OFF', 'FIXED_PRICE']).default('FREE'),
  rewardValue: z.number().finite().min(0).max(1000000).default(0),
  status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED']),
  scope: z.enum(['ALL', 'SELECTED']),
  productIds,
  /** With scope ALL: products left out of the offer (they never get it or count toward it). */
  excludedProductIds: productIds.optional(),
  quantity: z.number().int().min(2).max(100),
  bundlePrice: z.number().finite().min(0.01).max(1000000).transform(roundEgp),
  buyQuantity: z.number().int().min(1).max(100),
  freeQuantity: z.number().int().min(1).max(100),
  repeat: z.boolean(),
  minQuantity: z.number().int().min(1).max(1000).optional(),
  minSubtotal: z.number().finite().min(0).max(1000000).transform(roundEgp).optional(),
  maxDiscount: z.number().finite().min(0.01).max(1000000).transform(roundEgp).nullable().optional(),
  maxGroups: z.number().int().min(1).max(1000).nullable().optional(),
  rewardSelection: z.enum(['CHEAPEST', 'MOST_EXPENSIVE']).optional(),
  rewardScope: z.enum(['SAME', 'SELECTED']).optional(),
  rewardProductIds: productIds.optional(),
  startDate: date,
  endDate: date,
}).strict().superRefine((offer, ctx) => {
  if (offer.scope === 'SELECTED' && offer.productIds.length === 0) ctx.addIssue({ code: 'custom', path: ['productIds'], message: 'Choose at least one product.' });
  if (offer.startDate && offer.endDate && offer.endDate < offer.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date must be on or after the start date.' });
  if (offer.kind === 'BUY_GET' && offer.buyQuantity + offer.freeQuantity > 100) ctx.addIssue({ code: 'custom', path: ['freeQuantity'], message: 'A buy/get group cannot exceed 100 pieces.' });
  if (offer.kind === 'BUY_GET' && offer.rewardScope === 'SELECTED' && !offer.rewardProductIds?.length) ctx.addIssue({ code: 'custom', path: ['rewardProductIds'], message: 'Choose at least one reward product.' });
  if ((offer.kind === 'PRODUCT_DISCOUNT' || offer.kind === 'ORDER_DISCOUNT') && offer.rewardType === 'FREE') ctx.addIssue({ code: 'custom', path: ['rewardType'], message: 'Choose a discount type. Use 100% off for a free offer.' });
  if (offer.kind !== 'BUNDLE' && offer.rewardType !== 'FREE' && offer.rewardValue <= 0) ctx.addIssue({ code: 'custom', path: ['rewardValue'], message: 'Enter a reward value greater than zero.' });
  if (offer.kind !== 'BUNDLE' && offer.rewardType === 'PERCENT_OFF' && offer.rewardValue > 100) ctx.addIssue({ code: 'custom', path: ['rewardValue'], message: 'Percentage discount cannot exceed 100%.' });
});
export type OfferInput = z.infer<typeof offerInputSchema>;
export type Offer = OfferInput & { id: string; updatedAt: string };
export type OfferState = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'SCHEDULED' | 'EXPIRED';

export function offerState(offer: OfferInput, now = new Date()): OfferState {
  if (offer.status !== 'ACTIVE') return offer.status;
  if (offer.startDate && now < cairoDayStart(offer.startDate)) return 'SCHEDULED';
  if (offer.endDate && now >= cairoDayStart(nextReportDate(offer.endDate))) return 'EXPIRED';
  return 'ACTIVE';
}

export function offerDescription(offer: OfferInput, isRtl = false) {
  const amount = (value: number) => value.toLocaleString(isRtl ? 'ar-EG' : 'en-US');
  let description: string;
  if (offer.kind === 'PRODUCT_DISCOUNT' || offer.kind === 'ORDER_DISCOUNT') {
    const target = offer.kind === 'PRODUCT_DISCOUNT' ? (isRtl ? 'كل قطعة مؤهلة' : 'each eligible piece') : (isRtl ? 'إجمالي المنتجات المؤهلة' : 'eligible subtotal');
    if (offer.rewardType === 'PERCENT_OFF') description = isRtl ? `خصم ${amount(offer.rewardValue)}% على ${target}` : `${amount(offer.rewardValue)}% off ${target}`;
    else if (offer.rewardType === 'AMOUNT_OFF') description = isRtl ? `خصم ${amount(offer.rewardValue)} ج.م على ${target}` : `${amount(offer.rewardValue)} EGP off ${target}`;
    else description = isRtl ? `${target} مقابل ${amount(offer.rewardValue)} ج.م` : `${target[0].toUpperCase() + target.slice(1)} for ${amount(offer.rewardValue)} EGP`;
  } else if (offer.kind === 'BUNDLE') description = isRtl
    ? `${offer.quantity} قطع مقابل ${offer.bundlePrice.toLocaleString('ar-EG')} ج.م`
    : `${offer.quantity} pieces for ${offer.bundlePrice.toLocaleString('en-US')} EGP`;
  else if (offer.rewardType === 'FREE') description = isRtl
    ? `اشترِ ${offer.buyQuantity} واحصل على ${offer.freeQuantity} مجاناً`
    : `Buy ${offer.buyQuantity}, get ${offer.freeQuantity} free`;
  else if (offer.rewardType === 'PERCENT_OFF') description = isRtl
    ? `اشترِ ${offer.buyQuantity} واحصل على خصم ${offer.rewardValue}% على ${offer.freeQuantity}`
    : `Buy ${offer.buyQuantity}, get ${offer.rewardValue}% off ${offer.freeQuantity}`;
  else if (offer.rewardType === 'AMOUNT_OFF') description = isRtl
    ? `اشترِ ${offer.buyQuantity} واحصل على خصم ${offer.rewardValue.toLocaleString('ar-EG')} ج.م على ${offer.freeQuantity}`
    : `Buy ${offer.buyQuantity}, get ${offer.rewardValue.toLocaleString('en-US')} EGP off ${offer.freeQuantity}`;
  else description = isRtl
    ? `اشترِ ${offer.buyQuantity} واحصل على ${offer.freeQuantity} بسعر ${offer.rewardValue.toLocaleString('ar-EG')} ج.م للقطعة`
    : `Buy ${offer.buyQuantity}, get ${offer.freeQuantity} for ${offer.rewardValue.toLocaleString('en-US')} EGP each`;
  const conditions: string[] = [];
  if ((offer.minQuantity ?? 1) > 1) conditions.push(isRtl ? `بحد أدنى ${offer.minQuantity} قطع مؤهلة` : `minimum ${offer.minQuantity} eligible pieces`);
  if ((offer.minSubtotal ?? 0) > 0) conditions.push(isRtl ? `بحد أدنى مشتريات مؤهلة ${amount(offer.minSubtotal!)} ج.م قبل الخصم` : `minimum eligible spend ${amount(offer.minSubtotal!)} EGP before discounts`);
  if (offer.maxDiscount != null) conditions.push(isRtl ? `بحد أقصى للخصم ${amount(offer.maxDiscount)} ج.م للطلب` : `up to ${amount(offer.maxDiscount)} EGP off per order`);
  if ((offer.kind === 'BUNDLE' || offer.kind === 'BUY_GET') && offer.repeat && offer.maxGroups != null) conditions.push(isRtl ? `بحد أقصى ${offer.maxGroups} مجموعات للطلب` : `up to ${offer.maxGroups} groups per order`);
  if (offer.kind === 'BUY_GET') {
    if (offer.rewardScope === 'SELECTED') conditions.push(isRtl ? 'المكافأة على منتجات محددة' : 'selected reward products');
    if (offer.rewardSelection === 'MOST_EXPENSIVE') conditions.push(isRtl ? 'المكافأة على القطع المؤهلة الأعلى سعراً' : 'highest-priced eligible rewards');
  }
  return conditions.length ? description + ' · ' + conditions.join(' · ') : description;
}

export interface OfferPriceLine {
  id: string;
  productId: string;
  unitPrice: number;
  quantity: number;
  offerQuantity?: number | null;
  offerPrice?: number | null;
}
export interface OfferPricing {
  baseSubtotal: number;
  discountTotal: number;
  total: number;
  lineSubtotals: Record<string, number>;
  appliedOffer: { id: string; nameEn: string; nameAr: string; descriptionEn: string; descriptionAr: string; groups: number; freeQuantity: number } | null;
}

interface PriceUnit { index: number; price: number; productId: string }

function rewardSaving(price: number, offer: OfferInput) {
  if (offer.rewardType === 'PERCENT_OFF') return Math.min(price, Math.round(price * offer.rewardValue / 100));
  if (offer.rewardType === 'AMOUNT_OFF') return Math.min(price, Math.round(offer.rewardValue * 100));
  if (offer.rewardType === 'FIXED_PRICE') return Math.max(0, price - Math.round(offer.rewardValue * 100));
  return price;
}

/** Reserve paid pieces before selecting rewards, including when the product pools overlap. */
function buyGetRewards(buyUnits: PriceUnit[], rewardUnits: PriceUnit[], offer: OfferInput) {
  const buyIndexes = new Set(buyUnits.map(unit => unit.index));
  const unionSize = new Set([...buyUnits, ...rewardUnits].map(unit => unit.index)).size;
  const possible = Math.min(
    Math.floor(buyUnits.length / offer.buyQuantity),
    Math.floor(rewardUnits.length / offer.freeQuantity),
    Math.floor(unionSize / (offer.buyQuantity + offer.freeQuantity)),
  );
  const groupLimit = Math.min(possible, offer.repeat ? (offer.maxGroups ?? possible) : 1);
  if (!groupLimit) return { groups: 0, rewards: [] as PriceUnit[] };
  const direction = offer.rewardSelection === 'MOST_EXPENSIVE' ? -1 : 1;
  const ordered = [...rewardUnits].sort((a, b) => direction * (a.price - b.price) || a.index - b.index);
  // With overlapping separate pools, more groups can reserve an expensive reward
  // as a paid piece. Compare feasible group counts so the customer gets the best total.
  const overlaps = offer.rewardScope === 'SELECTED' && rewardUnits.some(unit => buyIndexes.has(unit.index));
  let best = { groups: 0, rewards: [] as PriceUnit[] };
  let bestSaving = -1;
  for (let groups = overlaps ? 1 : groupLimit; groups <= groupLimit; groups++) {
    let sharedAllowance = buyUnits.length - groups * offer.buyQuantity;
    const rewards: PriceUnit[] = [];
    let saving = 0;
    for (const unit of ordered) {
      if (buyIndexes.has(unit.index)) {
        if (!sharedAllowance) continue;
        sharedAllowance--;
      }
      rewards.push(unit);
      saving += rewardSaving(unit.price, offer);
      if (rewards.length === groups * offer.freeQuantity) break;
    }
    if (saving >= bestSaving) { bestSaving = saving; best = { groups, rewards }; }
  }
  return best;
}

/** Whether a product takes part in the offer: chosen ones, or all except the excluded ones. */
export function offerIncludesProduct(offer: Pick<OfferInput, 'scope' | 'productIds' | 'excludedProductIds'>) {
  if (offer.scope === 'SELECTED') {
    const chosen = new Set(offer.productIds);
    return (productId: string) => chosen.has(productId);
  }
  const excluded = new Set(offer.excludedProductIds ?? []);
  return (productId: string) => !excluded.has(productId);
}

/** One best campaign per cart. Product quantity offers and campaigns never stack on the same eligible pool. */
export function priceOffers(lines: OfferPriceLine[], offers: Offer[], now = new Date()): OfferPricing {
  const lineSubtotals = Object.fromEntries(lines.map(line => [
    line.id, getQuantityOfferSubtotal(line.unitPrice, line.quantity, line.offerQuantity, line.offerPrice),
  ]));
  const base = lines.reduce((sum, line) => sum + Math.round(lineSubtotals[line.id] * 100), 0);
  let unitIndex = 0;
  // Server/cart validation bounds the cart to 1,000 pieces. Use cents throughout.
  const allUnits = lines.flatMap(line => Array.from({ length: line.quantity }, () => ({ index: unitIndex++, price: Math.round(line.unitPrice * 100), productId: line.productId })));
  let best = 0;
  let appliedOffer: OfferPricing['appliedOffer'] = null;
  for (const offer of [...offers].sort((a, b) => a.id.localeCompare(b.id))) {
    if (offerState(offer, now) !== 'ACTIVE') continue;
    const inOffer = offerIncludesProduct(offer);
    const eligible = lines.filter(line => inOffer(line.productId));
    const units = allUnits.filter(unit => inOffer(unit.productId));
    const buySubtotal = units.reduce((sum, unit) => sum + unit.price, 0);
    if (units.length < (offer.minQuantity ?? 1) || buySubtotal < Math.round((offer.minSubtotal ?? 0) * 100)) continue;
    let campaignLines = eligible;
    let campaignSaving = 0;
    let appliedGroups = 0;
    let rewardCount = 0;
    if (offer.kind === 'BUNDLE') {
      const possibleGroups = Math.floor(units.length / offer.quantity);
      const groups = Math.min(possibleGroups, offer.repeat ? (offer.maxGroups ?? possibleGroups) : 1);
      // The bundle price covers the lowest-priced eligible pieces; higher-priced pieces stay at full price.
      const prices = units.map(unit => unit.price).sort((a, b) => a - b);
      for (let group = 0; group < groups; group++) {
        const cost = prices.slice(group * offer.quantity, (group + 1) * offer.quantity).reduce((sum, price) => sum + price, 0);
        const saving = Math.max(0, cost - Math.round(offer.bundlePrice * 100));
        campaignSaving += saving;
        if (saving > 0) appliedGroups++;
      }
    } else if (offer.kind === 'BUY_GET') {
      const rewardIds = new Set(offer.rewardProductIds ?? []);
      const rewardUnits = offer.rewardScope === 'SELECTED' ? allUnits.filter(unit => rewardIds.has(unit.productId)) : units;
      const selection = buyGetRewards(units, rewardUnits, offer);
      campaignSaving = selection.rewards.reduce((sum, unit) => sum + rewardSaving(unit.price, offer), 0);
      appliedGroups = selection.groups;
      rewardCount = selection.rewards.length;
      if (offer.rewardScope === 'SELECTED') campaignLines = lines.filter(line => eligible.includes(line) || rewardIds.has(line.productId));
    } else if (offer.kind === 'PRODUCT_DISCOUNT') {
      campaignSaving = units.reduce((sum, unit) => sum + rewardSaving(unit.price, offer), 0);
      appliedGroups = 1;
    } else {
      campaignSaving = rewardSaving(buySubtotal, offer);
      appliedGroups = 1;
    }
    if (offer.maxDiscount != null) campaignSaving = Math.min(campaignSaving, Math.round(offer.maxDiscount * 100));
    const regular = campaignLines.reduce((sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity, 0);
    const eligibleBaseline = campaignLines.reduce((sum, line) => sum + Math.round(lineSubtotals[line.id] * 100), 0);
    const additionalSaving = Math.max(0, eligibleBaseline - (regular - campaignSaving));
    if (additionalSaving > best) {
      best = additionalSaving;
      appliedOffer = {
        id: offer.id, nameEn: offer.nameEn, nameAr: offer.nameAr,
        descriptionEn: offerDescription(offer), descriptionAr: offerDescription(offer, true),
        groups: appliedGroups, freeQuantity: rewardCount,
      };
    }
  }
  return { baseSubtotal: base / 100, discountTotal: best / 100, total: (base - best) / 100, lineSubtotals, appliedOffer };
}

/** The deal as a short, bold figure for banners, e.g. "20%" + "OFF". Null when the offer has no simple figure. */
export function offerHeadline(offer: OfferInput, isRtl = false): { big: string; unit: string } | null {
  const num = (value: number) => value.toLocaleString(isRtl ? 'ar-EG' : 'en-US');
  const discount = offer.kind === 'PRODUCT_DISCOUNT' || offer.kind === 'ORDER_DISCOUNT';
  if (discount && offer.rewardType === 'PERCENT_OFF') return { big: `${num(offer.rewardValue)}%`, unit: isRtl ? 'خصم' : 'OFF' };
  if (discount && offer.rewardType === 'AMOUNT_OFF') return { big: num(offer.rewardValue), unit: isRtl ? 'ج.م خصم' : 'EGP OFF' };
  if (offer.kind === 'BUY_GET' && offer.rewardType === 'FREE') return { big: `${num(offer.buyQuantity)}+${num(offer.freeQuantity)}`, unit: isRtl ? 'مجاناً' : 'FREE' };
  if (offer.kind === 'BUNDLE') return { big: num(offer.quantity), unit: isRtl ? `قطع بـ ${num(offer.bundlePrice)} ج.م` : `for ${num(offer.bundlePrice)} EGP` };
  return null;
}
