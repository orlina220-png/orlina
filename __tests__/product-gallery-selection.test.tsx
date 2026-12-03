// @vitest-environment jsdom

import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GalleryImage } from '../components/product/ProductGallery';

type MockImageProps = {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
};

vi.mock('next/image', async () => {
  const react = await vi.importActual<typeof import('react')>('react');

  return {
    default: ({ src, alt, className, style }: MockImageProps) =>
      react.createElement('img', { src, alt, className, style }),
  };
});
vi.mock('@/lib/locale-context', () => ({
  useLocale: () => ({ isRtl: false }),
}));

import { ProductGallery } from '../components/product/ProductGallery';

const images: GalleryImage[] = Array.from({ length: 6 }, (_, index) => ({
  id: `image-${index + 1}`,
  url: `/product-${index + 1}.webp`,
  colorVariantId: index < 3 ? 'red' : 'blue',
}));

function GalleryHarness() {
  const [selectedColorId, setSelectedColorId] = useState('red');

  return (
    <>
      <button type="button" onClick={() => setSelectedColorId('blue')}>Choose blue</button>
      <output data-testid="selected-color">{selectedColorId}</output>
      <ProductGallery
        images={images}
        selectedColorId={selectedColorId}
        onImageSelect={setSelectedColorId}
      />
    </>
  );
}

describe('product gallery color and image selection', () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    if (root) await act(async () => root.unmount());
    container?.remove();
  });

  it('shows every image and keeps the selected image and color in sync', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => root.render(<GalleryHarness />));

    const thumbnails = container.querySelectorAll<HTMLButtonElement>(
      'button[aria-label^="Thumbnail"]',
    );
    expect(thumbnails).toHaveLength(images.length);
    expect(container.querySelector('.product-gallery-container > div img')?.getAttribute('src'))
      .toBe('/product-1.webp');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button:not([aria-label])')?.click();
    });
    expect(container.querySelector('[data-testid="selected-color"]')?.textContent).toBe('blue');
    expect(container.querySelector('.product-gallery-container > div img')?.getAttribute('src'))
      .toBe('/product-4.webp');

    await act(async () => thumbnails[5].click());
    expect(container.querySelector('[data-testid="selected-color"]')?.textContent).toBe('blue');
    expect(container.querySelector('.product-gallery-container > div img')?.getAttribute('src'))
      .toBe('/product-6.webp');

    await act(async () => thumbnails[0].click());
    expect(container.querySelector('[data-testid="selected-color"]')?.textContent).toBe('red');
    expect(container.querySelector('.product-gallery-container > div img')?.getAttribute('src'))
      .toBe('/product-1.webp');
  });
});
