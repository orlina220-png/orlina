/** Keep the subject of the original wide campaign photographs in portrait frames. */
export function productImagePosition(url: string): string {
  if (url.includes('campaign-see-yourself')) return '15% center';
  if (url.includes('campaign-crafted-detail')) return '100% center';
  if (url.includes('campaign-carry-your-style')) return '25% center';
  return 'center';
}

export function initialProductVariant<T extends { id: string; isAvailable: boolean; stock: number }>(variants: T[], images: Array<{ isMain?: boolean; colorVariantId?: string | null }>): T | undefined {
  const available = variants.filter((variant) => variant.isAvailable && variant.stock > 0);
  const cover = images.find((image) => image.isMain) || images[0];
  return available.find((variant) => variant.id === cover?.colorVariantId) || available[0] || variants.find((variant) => variant.isAvailable) || variants[0];
}
