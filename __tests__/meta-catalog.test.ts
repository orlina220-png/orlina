import { describe, expect, it } from 'vitest';
import { buildArabicOverrideRows, buildMetaCatalogItems, META_CATALOG_COLUMNS, toCsv, type CatalogProductRecord } from '@/lib/analytics/meta-catalog';

const product = (overrides: Partial<CatalogProductRecord> = {}): CatalogProductRecord => ({
  id: 'prod_tote',
  slug: 'everyday-tote',
  nameEn: 'Everyday "Tote"',
  nameAr: 'حقيبة يومية',
  descriptionEn: 'A roomy tote,\nlined in satin.',
  descriptionAr: 'حقيبة واسعة',
  basePrice: 2000,
  discountPrice: 1500,
  category: { nameEn: 'Totes', nameAr: 'توت' },
  colorVariants: [
    { id: 'var_red', colorNameEn: 'Red', colorNameAr: 'أحمر', stock: 3, isAvailable: true, priceOverride: null },
    { id: 'var_black', colorNameEn: 'Black', colorNameAr: 'أسود', stock: 0, isAvailable: true, priceOverride: null },
  ],
  images: [
    { url: 'https://res.cloudinary.com/demo/image/upload/main.jpg', colorVariantId: null, isMain: true },
    { url: 'https://res.cloudinary.com/demo/image/upload/red.jpg', colorVariantId: 'var_red', isMain: false },
    { url: '/brand/detail.webp', colorVariantId: null, isMain: false },
    { url: 'https://res.cloudinary.com/demo/video/upload/clip.mp4', colorVariantId: null, isMain: false },
  ],
  ...overrides,
});

describe('Meta catalog feed', () => {
  it('lists each colour as an item grouped by product, with real prices, stock and images', () => {
    const { items, skipped } = buildMetaCatalogItems([product()], { siteOrigin: 'https://orlina.example', brand: 'ORLINA' });
    expect(skipped).toEqual({ noImage: 0, noPrice: 0 });
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      id: 'var_red',
      item_group_id: 'prod_tote',
      title: 'Everyday "Tote"',
      description: 'A roomy tote, lined in satin.',
      availability: 'in stock',
      condition: 'new',
      price: '2000.00 EGP',
      sale_price: '1500.00 EGP',
      link: 'https://orlina.example/product/everyday-tote',
      image_link: 'https://res.cloudinary.com/demo/image/upload/red.jpg',
      additional_image_link: 'https://res.cloudinary.com/demo/image/upload/main.jpg,https://orlina.example/brand/detail.webp',
      brand: 'ORLINA',
      product_type: 'Totes',
      color: 'Red',
    });
    expect(items[1]).toMatchObject({ id: 'var_black', availability: 'out of stock', image_link: 'https://res.cloudinary.com/demo/image/upload/main.jpg' });
  });

  it('marks admin-disabled colours out of stock and applies colour price overrides', () => {
    const { items } = buildMetaCatalogItems([product({
      discountPrice: null,
      colorVariants: [{ id: 'var_gold', colorNameEn: 'Gold', colorNameAr: '', stock: 9, isAvailable: false, priceOverride: 2400 }],
    })], { siteOrigin: 'https://orlina.example', brand: 'ORLINA' });
    expect(items[0]).toMatchObject({ availability: 'out of stock', price: '2400.00 EGP', sale_price: '' });
  });

  it('leaves out items without a real photo or price instead of inventing them', () => {
    const { items, skipped } = buildMetaCatalogItems([
      product({ id: 'no_photo', images: [{ url: 'https://res.cloudinary.com/demo/video/upload/clip.mp4', colorVariantId: null, isMain: true }] }),
      product({ id: 'no_price', basePrice: 0, discountPrice: null }),
    ], { siteOrigin: 'https://orlina.example', brand: 'ORLINA' });
    expect(items).toHaveLength(0);
    expect(skipped).toEqual({ noImage: 2, noPrice: 2 });
  });

  it('writes valid CSV with quoted cells and an Arabic override feed for the same IDs', () => {
    const { items } = buildMetaCatalogItems([product()], { siteOrigin: 'https://orlina.example', brand: 'ORLINA' });
    const csv = toCsv(META_CATALOG_COLUMNS, items);
    expect(csv.split('\n')[0]).toBe(META_CATALOG_COLUMNS.join(','));
    expect(csv).toContain('"Everyday ""Tote"""');
    expect(csv.trim().split('\n')).toHaveLength(3);
    const arabic = buildArabicOverrideRows([product()], new Set(items.map((item) => item.id)));
    expect(arabic).toEqual([
      { id: 'var_red', override: 'ar_AR', title: 'حقيبة يومية', description: 'حقيبة واسعة' },
      { id: 'var_black', override: 'ar_AR', title: 'حقيبة يومية', description: 'حقيبة واسعة' },
    ]);
  });
});

describe('Meta catalog feed with R2 media', () => {
  it('links the original photo instead of the WebP variant, because Meta documents JPEG/PNG', () => {
    const r2 = 'https://orlina-media.example.workers.dev/catalog/0123456789abcdef0123456789abcdef';
    const { items } = buildMetaCatalogItems([product({
      images: [{ url: `${r2}/960.webp`, colorVariantId: null, isMain: true }],
    })], { siteOrigin: 'https://orlina.example', brand: 'ORLINA' });
    expect(items[0].image_link).toBe(`${r2}/original`);
  });
});
