import { roundEgp } from './money';

export function getQuantityOfferSubtotal(
  unitPrice: number,
  quantity: number,
  offerQuantity?: number | null,
  offerPrice?: number | null
): number {
  if (
    !Number.isInteger(quantity) || quantity <= 0 ||
    typeof offerQuantity !== 'number' || !Number.isInteger(offerQuantity) || offerQuantity < 2 ||
    typeof offerPrice !== 'number' || !Number.isFinite(offerPrice) || offerPrice < 0
  ) {
    return roundEgp(unitPrice * (Number.isFinite(quantity) ? Math.max(0, quantity) : 0));
  }

  const offerBundles = Math.floor(quantity / offerQuantity);
  const remainder = quantity % offerQuantity;
  const bundlePrice = Math.min(offerPrice, unitPrice * offerQuantity);
  return roundEgp(offerBundles * bundlePrice + remainder * unitPrice);
}

export function getProductPrice(
  basePrice: number,
  discountPrice: number | null,
  priceOverride?: number | null
) {
  const hasDiscount = basePrice > 0 && discountPrice !== null && discountPrice >= 0 && discountPrice < basePrice;
  const originalPrice = priceOverride ?? basePrice;
  const price = hasDiscount
    ? roundEgp(originalPrice * discountPrice / basePrice)
    : originalPrice;

  return { price, originalPrice, hasDiscount };
}
