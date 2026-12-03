import { describe, expect, it } from 'vitest';
import { isVideoMediaUrl } from '../lib/media';

function resolveCategoryImage(category: {
  imageUrl?: string | null;
  products: Array<{
    images: Array<{ url: string }>;
  }>;
}): string | null {
  const categoryProductImage =
    category.products
      .flatMap((product) => product.images)
      .find((image) => !isVideoMediaUrl(image.url))?.url || null;
  return category.imageUrl || categoryProductImage;
}

describe('Category image selection logic', () => {
  it('selects explicit category imageUrl when available', () => {
    const category = {
      imageUrl: '/images/categories/totes.jpg',
      products: [
        { images: [{ url: '/products/clip1.mp4' }] },
      ],
    };
    expect(resolveCategoryImage(category)).toBe('/images/categories/totes.jpg');
  });

  it('skips video when first image is a video and picks the second image', () => {
    const category = {
      imageUrl: null,
      products: [
        {
          images: [
            { url: '/products/intro.mp4' },
            { url: '/products/photo1.webp' },
          ],
        },
      ],
    };
    expect(resolveCategoryImage(category)).toBe('/products/photo1.webp');
  });

  it('skips first two videos and picks the third image', () => {
    const category = {
      imageUrl: null,
      products: [
        {
          images: [
            { url: '/products/reel.mp4' },
            { url: '/products/clip.webm' },
            { url: '/products/valid-photo.jpg' },
          ],
        },
      ],
    };
    expect(resolveCategoryImage(category)).toBe('/products/valid-photo.jpg');
  });

  it('handles products with no images and picks from the next product', () => {
    const category = {
      imageUrl: null,
      products: [
        { images: [] },
        { images: [{ url: '/products/photo-from-p2.jpg' }] },
      ],
    };
    expect(resolveCategoryImage(category)).toBe('/products/photo-from-p2.jpg');
  });

  it('handles multiple products with different image orders and selects the first valid photo', () => {
    const category = {
      imageUrl: null,
      products: [
        { images: [{ url: '/video1.mp4' }, { url: '/video2.mov' }] },
        { images: [{ url: '/video3.mp4' }] },
        { images: [{ url: '/hero-handbag.webp' }, { url: '/extra.jpg' }] },
      ],
    };
    expect(resolveCategoryImage(category)).toBe('/hero-handbag.webp');
  });

  it('returns null if every product image in the category is a video and category has no imageUrl', () => {
    const category = {
      imageUrl: null,
      products: [
        { images: [{ url: '/video1.mp4' }, { url: '/video2.webm' }] },
      ],
    };
    expect(resolveCategoryImage(category)).toBeNull();
  });
});
