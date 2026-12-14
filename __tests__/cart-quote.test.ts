import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ variants: vi.fn(), settings: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { productColorVariant: { findMany: mocks.variants }, siteSetting: { findMany: mocks.settings } } }));
import { cartItemsSchema, quoteCart } from '../lib/cart-quote';
import { POST } from '../app/api/cart/quote/route';
import { NextRequest } from 'next/server';

const variant = { id: 'red', productId: 'bag', isAvailable: true, stock: 20, priceOverride: null, colorNameEn: 'Red', colorNameAr: '', colorHex: '#f00', sku: 'RED', product: { basePrice: 500, discountPrice: null, offerQuantity: null, offerPrice: null, nameEn: 'Bag', nameAr: '', isPublished: true, isArchived: false, images: [] } };
const offer = { nameEn: 'Bundle', nameAr: '', kind: 'BUNDLE', status: 'ACTIVE', scope: 'ALL', productIds: [], quantity: 4, bundlePrice: 1000, buyQuantity: 1, freeQuantity: 1, repeat: true, startDate: '', endDate: '' };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.variants.mockResolvedValue([variant]);
  mocks.settings.mockResolvedValue([{ key: 'promotion:v1:bundle', value: JSON.stringify(offer), updatedAt: new Date() }]);
});
describe('authoritative cart quote', () => {
  it('merges duplicate variants and calculates promotions from database prices', async () => {
    expect(await quoteCart([{ colorVariantId: 'red', quantity: 2 }, { colorVariantId: 'red', quantity: 2 }])).toMatchObject({ baseSubtotal: 2000, discountTotal: 1000, total: 1000, lines: [{ quantity: 4, subtotal: 2000 }] });
  });
  it('ignores client-submitted prices, discounts and product IDs', async () => {
    const response = await POST(new NextRequest('http://localhost/api/cart/quote', { method: 'POST', body: JSON.stringify({ items: [{ colorVariantId: 'red', quantity: 4, productId: 'fake', unitPrice: 1 }], discountTotal: 999999 }) }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ total: 1000, discountTotal: 1000 });
  });
  it('rejects insufficient stock including repeated rows and free items', async () => {
    await expect(quoteCart([{ colorVariantId: 'red', quantity: 12 }, { colorVariantId: 'red', quantity: 12 }])).rejects.toThrow(/20 pieces/);
  });
  it('returns the same pricing without fetching images or transferring line details when requested', async () => {
    const items = [{ colorVariantId: 'red', quantity: 4 }];
    const request = (pricingOnly: boolean) => new NextRequest('http://localhost/api/cart/quote', {
      method: 'POST', body: JSON.stringify({ items, pricingOnly }),
    });
    const { lines, ...pricing } = await (await POST(request(false))).json();
    expect(lines).toHaveLength(1);
    const response = await POST(request(true));
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(pricing);
    expect(mocks.variants).toHaveBeenLastCalledWith(expect.objectContaining({
      select: expect.objectContaining({ product: { select: expect.objectContaining({ images: false }) } }),
    }));
  });
  it('rejects unavailable and forged variants and unreasonable cart quantities', async () => {
    await expect(quoteCart([{ colorVariantId: 'missing', quantity: 1 }])).rejects.toThrow(/no longer available/);
    mocks.variants.mockResolvedValue([{ ...variant, product: { ...variant.product, isArchived: true } }]);
    await expect(quoteCart([{ colorVariantId: 'red', quantity: 1 }])).rejects.toThrow(/no longer available/);
    expect(cartItemsSchema.safeParse([{ colorVariantId: 'red', quantity: 1.5 }]).success).toBe(false);
    expect(cartItemsSchema.safeParse([{ colorVariantId: 'red', quantity: -1 }]).success).toBe(false);
  });
});
