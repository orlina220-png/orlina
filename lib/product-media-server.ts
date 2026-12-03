import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isVideoMediaUrl } from './media';
import type { DbTransaction } from './prisma';

const optionalPrice = z.preprocess((value) => value === '' || value == null ? null : Number(value), z.number().finite().nonnegative().nullable());
const variantSchema = z.object({
  id: z.string().max(150).optional(),
  colorNameEn: z.string().trim().min(1, 'Enter an English colour name.').max(150),
  colorNameAr: z.string().trim().max(150).default(''),
  colorHex: z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a swatch for each colour, or type a recognised colour name.'),
  stock: z.coerce.number().int().min(0).max(1000000),
  priceOverride: optionalPrice,
  sku: z.string().trim().max(200).optional(),
  isAvailable: z.boolean().optional(),
});

export const productMediaSchema = z.object({
  colorVariants: z.array(variantSchema).min(1, 'Keep at least one colour.').max(100).refine((variants) => {
    const ids = variants.map((variant) => variant.id).filter(Boolean);
    return new Set(ids).size === ids.length;
  }, 'Colour identifiers must be unique.').optional(),
  images: z.array(z.object({
    url: z.string().trim().min(1).max(2048).refine((url) => url.startsWith('/') && !url.startsWith('//') || /^https:\/\//i.test(url), 'Use an uploaded media file or a secure media URL.'),
    colorVariantId: z.string().max(150).nullable().optional(),
    altEn: z.string().max(300).optional(), altAr: z.string().max(300).optional(),
  })).max(100).optional(),
});

export class ProductMediaError extends Error {}

export function parseProductMedia(input: unknown) {
  const result = productMediaSchema.safeParse(input);
  if (!result.success) throw new ProductMediaError(result.error.issues[0].message);
  return result.data;
}

/** Save ordering and temporary colour IDs together, inside the product transaction. */
export async function syncProductMedia(tx: Pick<DbTransaction, 'productColorVariant' | 'productImage'>, product: { id: string; slug: string; nameEn: string; nameAr: string }, media: z.infer<typeof productMediaSchema>) {
  const existing = await tx.productColorVariant.findMany({ where: { productId: product.id }, include: { _count: { select: { orderItems: true } } }, orderBy: { displayOrder: 'asc' } });
  let saved = existing.map((variant, index) => ({ id: variant.id, originalId: variant.id, index, name: variant.colorNameEn }));
  if (media.colorVariants) {
    saved = [];
    for (const [index, variant] of media.colorVariants.entries()) {
      const ownVariant = existing.find((item) => item.id === variant.id);
      const data = { colorNameEn: variant.colorNameEn, colorNameAr: variant.colorNameAr || variant.colorNameEn, colorHex: variant.colorHex, stock: variant.stock, priceOverride: variant.priceOverride, isAvailable: variant.isAvailable !== false, displayOrder: index };
      const record = ownVariant
        ? await tx.productColorVariant.update({ where: { id: ownVariant.id, productId: product.id }, data })
        : await tx.productColorVariant.create({ data: { ...data, productId: product.id, sku: variant.sku || `${product.slug}-${index + 1}-${randomUUID().slice(0, 8)}` } });
      saved.push({ id: record.id, originalId: variant.id || '', index, name: record.colorNameEn });
    }
    const removed = existing.filter((variant) => !saved.some((item) => item.id === variant.id));
    for (const variant of removed) {
      await tx.productImage.updateMany({ where: { productId: product.id, colorVariantId: variant.id }, data: { colorVariantId: null } });
      if (variant._count.orderItems > 0) await tx.productColorVariant.update({ where: { id: variant.id }, data: { isAvailable: false } });
      else await tx.productColorVariant.delete({ where: { id: variant.id } });
    }
  }
  if (media.images !== undefined) {
    // An empty gallery is a deliberate removal of every photo.
    await tx.productImage.deleteMany({ where: { productId: product.id } });
    const coverIndex = media.images.findIndex((image) => !isVideoMediaUrl(image.url));
    for (const [index, image] of media.images.entries()) {
      const ref = image.colorVariantId;
      const match = ref ? saved.find((variant) => variant.id === ref || variant.originalId === ref || String(variant.index) === ref || variant.name.toLowerCase() === ref.toLowerCase()) : undefined;
      if (ref && !match) throw new ProductMediaError('One media file is linked to a colour that no longer exists. Choose its colour again.');
      await tx.productImage.create({ data: { productId: product.id, colorVariantId: match?.id ?? null, url: image.url, altEn: image.altEn || product.nameEn, altAr: image.altAr || product.nameAr, displayOrder: index, isMain: index === coverIndex } });
    }
  }
}
