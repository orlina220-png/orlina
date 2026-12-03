import { describe, expect, it, vi } from 'vitest';
import { detectProductColor, productColorSwatchStyle } from '../lib/product-colors';
import { assignProductImage, emptyProductVariant, moveColorImage, moveProductImage, normalizeProductImages, removeProductImage, updateVariantColorName, validateProductMediaDraft, type ProductImageDraft } from '../lib/product-media';
import { initialProductVariant } from '../lib/product-image';
import { parseProductMedia, syncProductMedia } from '../lib/product-media-server';

describe('Automatic product colours', () => {
  it('recognises English aliases and distinctly named shades', () => {
    expect(detectProductColor('  NAVY BLUE ')?.hex).toBe('#20364F');
    expect(detectProductColor('light-blue')?.hex).toBe('#A1C5DE');
    expect(detectProductColor('blue')?.hex).toBe('#4774AB');
    expect(detectProductColor('Classic Noir')?.nameEn).toBe('Black');
    expect(detectProductColor('Tiger')?.nameAr).toBe('تايجر');
    expect(detectProductColor('نقشة النمر')?.nameEn).toBe('Tiger print');
    expect(productColorSwatchStyle('Tiger print', '#D6A15F').backgroundImage).toContain('repeating-linear-gradient');
    expect(updateVariantColorName(emptyProductVariant('tiger'), 'en', 'Tiger').colorNameAr).toBe('تايجر');
  });
  it('recognises Arabic spelling, diacritics, and spacing', () => {
    expect(detectProductColor('أَسْوَد')?.nameEn).toBe('Black');
    expect(detectProductColor('نبيتى')?.nameEn).toBe('Burgundy');
    expect(detectProductColor('أوفوايت')?.nameEn).toBe('Off white');
    expect(detectProductColor('ازرق غامق')?.nameEn).toBe('Navy');
  });
  it('starts new colours with genuinely empty editable fields', () => {
    const variant = emptyProductVariant('new');
    expect([variant.colorNameEn, variant.colorNameAr, variant.stock, variant.priceOverride, variant.colorHex]).toEqual(['', '', '', '', '']);
  });
  it('fills the swatch and the other language immediately', () => {
    const variant = updateVariantColorName(emptyProductVariant('new'), 'en', 'Burgundy');
    expect(variant.colorHex).toBe('#70283E');
    expect(variant.colorNameAr).toBe('نبيتي');
    expect(updateVariantColorName(emptyProductVariant('arabic'), 'ar', 'أزرق').colorNameEn).toBe('Blue');
  });
  it('preserves a manually written translation', () => {
    const variant = updateVariantColorName({ ...emptyProductVariant('new'), colorNameAr: 'اختيار خاص' }, 'en', 'Pink');
    expect(variant.colorNameAr).toBe('اختيار خاص');
    expect(variant.colorHex).toBe('#D99AAF');
  });
  it('updates an existing canonical translation when a saved colour is renamed', () => {
    const saved = { ...emptyProductVariant('saved'), colorNameEn: 'Black', colorNameAr: 'أسود', colorHex: '#171717', colorSource: 'custom' as const };
    const typing = updateVariantColorName(saved, 'en', 'Pin');
    const renamed = updateVariantColorName(typing, 'en', 'Pink');
    expect(renamed.colorNameAr).toBe('وردي');
    expect(renamed.colorHex).toBe('#D99AAF');
  });
  it('does not guess unknown or mixed colours, or leave a stale automatic swatch', () => {
    expect(detectProductColor('black and white')).toBeUndefined();
    const initial = updateVariantColorName(emptyProductVariant('new'), 'en', 'Black');
    const cleared = updateVariantColorName(initial, 'en', '');
    expect(cleared.colorHex).toBe('');
    expect(cleared.colorNameAr).toBe('');
    const unknown = updateVariantColorName(initial, 'en', 'Special custom shade');
    expect(unknown.colorHex).toBe('');
    expect(validateProductMediaDraft([unknown], [])).toContain('Choose a swatch');
  });
  it('keeps a custom shade for an unknown name', () => {
    const custom = { ...emptyProductVariant('new'), colorHex: '#AA1133', colorSource: 'custom' as const };
    expect(updateVariantColorName(custom, 'en', 'My special colour').colorHex).toBe('#AA1133');
  });
});

describe('Product photo editing', () => {
  const photos: ProductImageDraft[] = [
    { clientId: 'a', url: '/a.jpg', colorVariantId: 'black', isMain: true },
    { clientId: 'b', url: '/b.jpg', colorVariantId: 'pink', isMain: false },
    { clientId: 'c', url: '/c.jpg', colorVariantId: 'black', isMain: false },
  ];
  it('promotes a new cover when the cover is removed, and permits an empty gallery', () => {
    const remaining = removeProductImage(photos, 'a');
    expect(remaining[0].clientId).toBe('b');
    expect(remaining.map((image) => image.isMain)).toEqual([true, false]);
    expect(removeProductImage([photos[0]], 'a')).toEqual([]);
  });
  it('reorders photos without changing their colour links or mutating the original', () => {
    const moved = moveProductImage(photos, 'c', 0);
    expect(moved.map((image) => image.clientId)).toEqual(['c', 'a', 'b']);
    expect(moved[0]).toMatchObject({ isMain: true, colorVariantId: 'black' });
    expect(photos[0]).toMatchObject({ clientId: 'a', isMain: true });
  });
  it('keeps videos in the gallery without making them the product photo cover', () => {
    const mixed = normalizeProductImages([
      { clientId: 'video', url: '/clip.mp4', colorVariantId: null, isMain: true },
      { clientId: 'photo', url: '/cover.webp', colorVariantId: null, isMain: false },
    ]);
    expect(mixed.map((image) => image.isMain)).toEqual([false, true]);
    expect(parseProductMedia({ images: [{ url: '/uploads/products/clip.mp4' }] }).images).toHaveLength(1);
  });
  it('reorders photos inside a colour while preserving other colour slots', () => {
    const moved = moveColorImage(photos, 'c', -1);
    expect(moved.map((image) => image.clientId)).toEqual(['c', 'b', 'a']);
    expect(moveColorImage(photos, 'b', -1)).toEqual(photos);
  });
  it('reassigns a photo and enforces one cover', () => {
    const result = assignProductImage(photos, 'a', null);
    expect(result[0].colorVariantId).toBeNull();
    expect(normalizeProductImages(result.map((image) => ({ ...image, isMain: true }))).filter((image) => image.isMain)).toHaveLength(1);
  });
  it('uses the cover photograph’s available colour when opening a product', () => {
    const variants = [{ id: 'black', isAvailable: true, stock: 4 }, { id: 'pink', isAvailable: true, stock: 3 }];
    expect(initialProductVariant(variants, [{ isMain: true, colorVariantId: 'pink' }])?.id).toBe('pink');
    expect(initialProductVariant([{ ...variants[1], stock: 0 }, variants[0]], [{ isMain: true, colorVariantId: 'pink' }])?.id).toBe('black');
  });
});

describe('Saved media validation and history', () => {
  it('accepts removing every photo and preserves a zero price override', () => {
    expect(parseProductMedia({ images: [] }).images).toEqual([]);
    const result = parseProductMedia({ colorVariants: [{ id: 'new', colorNameEn: 'Blue', colorNameAr: '', colorHex: '#4774AB', stock: '', priceOverride: 0 }] });
    expect(result.colorVariants?.[0]).toMatchObject({ stock: 0, priceOverride: 0 });
  });
  it('rejects invalid colour data, duplicate client IDs, and unsafe image URLs', () => {
    expect(() => parseProductMedia({ images: [{ url: 'javascript:alert(1)' }] })).toThrow();
    const variant = { id: 'same', colorNameEn: 'Blue', colorHex: '#4774AB', stock: 1 };
    expect(() => parseProductMedia({ colorVariants: [variant, variant] })).toThrow(/unique/);
    expect(() => parseProductMedia({ colorVariants: [{ ...variant, colorHex: '' }] })).toThrow(/swatch/);
  });
  it('unlinks rather than deletes a colour referenced by historical orders', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([{ id: 'old', colorNameEn: 'Old', _count: { orderItems: 2 } }]),
        create: vi.fn().mockResolvedValue({ id: 'new-db', colorNameEn: 'Blue' }), update: vi.fn(), delete: vi.fn(),
      },
      productImage: { updateMany: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
    };
    await syncProductMedia(tx as unknown as Parameters<typeof syncProductMedia>[0], { id: 'product', slug: 'test', nameEn: 'Bag', nameAr: 'Bag' }, parseProductMedia({ colorVariants: [{ id: 'new-client', colorNameEn: 'Blue', colorHex: '#4774AB', stock: 1 }], images: [{ url: '/photo.jpg', colorVariantId: 'new-client' }] }));
    expect(tx.productColorVariant.delete).not.toHaveBeenCalled();
    expect(tx.productColorVariant.update).toHaveBeenCalledWith({ where: { id: 'old' }, data: { isAvailable: false } });
    expect(tx.productImage.create.mock.calls[0][0].data).toMatchObject({ colorVariantId: 'new-db', displayOrder: 0, isMain: true });
  });
});
