import { describe, expect, it } from 'vitest';
import { getProductPrice, getQuantityOfferSubtotal } from '../lib/product-pricing';

describe('getProductPrice', () => {
  it('applies the product discount proportionally to color-specific prices', () => {
    expect(getProductPrice(1000, 800, 1500)).toEqual({
      price: 1200,
      originalPrice: 1500,
      hasDiscount: true,
    });
  });

  it('uses the product offer for the base price and ignores invalid discounts', () => {
    expect(getProductPrice(1000, 750)).toEqual({ price: 750, originalPrice: 1000, hasDiscount: true });
    expect(getProductPrice(1000, 1200, 1500)).toEqual({ price: 1500, originalPrice: 1500, hasDiscount: false });
  });
});

describe('getQuantityOfferSubtotal', () => {
  it('applies complete quantity bundles and charges regular price for remaining items', () => {
    expect(getQuantityOfferSubtotal(500, 1, 4, 1000)).toBe(500);
    expect(getQuantityOfferSubtotal(500, 4, 4, 1000)).toBe(1000);
    expect(getQuantityOfferSubtotal(500, 5, 4, 1000)).toBe(1500);
    expect(getQuantityOfferSubtotal(500, 8, 4, 1000)).toBe(2000);
  });

  it('uses the existing discounted unit price and ignores invalid or non-saving offers', () => {
    expect(getQuantityOfferSubtotal(300, 4, 4, 1000)).toBe(1000);
    expect(getQuantityOfferSubtotal(500, 4, 4, 2500)).toBe(2000);
    expect(getQuantityOfferSubtotal(500, 3, 1, 1000)).toBe(1500);
  });
});
