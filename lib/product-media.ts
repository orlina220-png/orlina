import { detectProductColor } from './product-colors';
import { isVideoMediaUrl } from './media';

export interface ProductVariantDraft {
  id: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  stock: number | string;
  priceOverride: number | string | null;
  sku: string;
  isAvailable?: boolean;
  colorSource?: 'auto' | 'custom';
  autoNameEn?: boolean;
  autoNameAr?: boolean;
}

export interface ProductImageDraft {
  clientId: string;
  url: string;
  isMain: boolean;
  colorVariantId: string | null;
}

export function emptyProductVariant(id: string): ProductVariantDraft {
  return { id, colorNameEn: '', colorNameAr: '', colorHex: '', stock: '', priceOverride: '', sku: '', colorSource: 'auto' };
}

export function updateVariantColorName(variant: ProductVariantDraft, language: 'en' | 'ar', value: string): ProductVariantDraft {
  const field = language === 'en' ? 'colorNameEn' : 'colorNameAr';
  const counterpart = language === 'en' ? 'colorNameAr' : 'colorNameEn';
  const autoField = language === 'en' ? 'autoNameEn' : 'autoNameAr';
  const autoCounterpart = language === 'en' ? 'autoNameAr' : 'autoNameEn';
  const previousColor = detectProductColor(variant[field]);
  const translatedColor = detectProductColor(variant[counterpart]);
  const canTranslate = !variant[counterpart] || variant[autoCounterpart] || (previousColor && translatedColor && previousColor.hex === translatedColor.hex);
  const match = detectProductColor(value);
  const next = { ...variant, [field]: value, [autoField]: false };
  if (match) {
    next.colorHex = match.hex;
    next.colorSource = 'auto';
    if (canTranslate) {
      next[counterpart] = language === 'en' ? match.nameAr : match.nameEn;
      next[autoCounterpart] = true;
    }
  } else {
    if (variant.colorSource === 'auto') next.colorHex = '';
    if (canTranslate) { next[counterpart] = ''; next[autoCounterpart] = true; }
  }
  return next;
}

export function normalizeProductImages(images: ProductImageDraft[]): ProductImageDraft[] {
  const coverIndex = images.findIndex((image) => !isVideoMediaUrl(image.url));
  return images.map((image, index) => ({ ...image, isMain: index === coverIndex }));
}

export function removeProductImage(images: ProductImageDraft[], clientId: string) {
  return normalizeProductImages(images.filter((image) => image.clientId !== clientId));
}

export function moveProductImage(images: ProductImageDraft[], clientId: string, targetIndex: number) {
  const from = images.findIndex((image) => image.clientId === clientId);
  if (from < 0 || targetIndex < 0 || targetIndex >= images.length) return images;
  const next = [...images];
  const [moved] = next.splice(from, 1);
  next.splice(targetIndex, 0, moved);
  return normalizeProductImages(next);
}

export function moveColorImage(images: ProductImageDraft[], clientId: string, direction: number) {
  const image = images.find((item) => item.clientId === clientId);
  if (!image) return images;
  const group = images.filter((item) => item.colorVariantId === image.colorVariantId);
  const target = group[group.findIndex((item) => item.clientId === clientId) + direction];
  if (!target) return images;
  const from = images.findIndex((item) => item.clientId === clientId);
  const to = images.findIndex((item) => item.clientId === target.clientId);
  const next = [...images];
  [next[from], next[to]] = [next[to], next[from]];
  return normalizeProductImages(next);
}

export function assignProductImage(images: ProductImageDraft[], clientId: string, variantId: string | null) {
  return normalizeProductImages(images.map((image) => image.clientId === clientId ? { ...image, colorVariantId: variantId } : image));
}

export function validateProductMediaDraft(variants: ProductVariantDraft[], images: ProductImageDraft[]): string | null {
  if (!variants.length) return 'Add at least one colour.';
  for (const [index, variant] of variants.entries()) {
    if (!variant.colorNameEn.trim()) return `Enter a name for colour ${index + 1}. You can start in English or Arabic.`;
    if (!/^#[0-9a-f]{6}$/i.test(variant.colorHex)) return `Choose a swatch for ${variant.colorNameEn}, or use a recognised colour name.`;
    if (!Number.isInteger(Number(variant.stock)) || Number(variant.stock) < 0) return `Enter a whole, non-negative quantity for ${variant.colorNameEn}.`;
    if (variant.priceOverride !== '' && variant.priceOverride !== null && (!Number.isFinite(Number(variant.priceOverride)) || Number(variant.priceOverride) < 0)) return `Enter a valid price for ${variant.colorNameEn}.`;
  }
  if (images.length > 100) return 'A product can have up to 100 media files.';
  if (images.some((image) => image.colorVariantId && !variants.some((variant) => variant.id === image.colorVariantId))) return 'One photo is linked to a removed colour. Assign it to an available colour or the general gallery.';
  return null;
}
