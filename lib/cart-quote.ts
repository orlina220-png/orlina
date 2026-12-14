import { z } from 'zod';
import { prisma, type DbTransaction } from './prisma';
import { getProductPrice } from './product-pricing';
import { readOffers } from './offers-server';
import { priceOffers } from './offers';
import { isVideoMediaUrl } from './media';

export const cartItemsSchema = z.array(z.object({
  colorVariantId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(100),
}).strip()).min(1).max(100).refine(items => items.reduce((sum, item) => sum + item.quantity, 0) <= 1000, 'A cart cannot exceed 1,000 pieces.');

export class CartQuoteError extends Error {
  constructor(message: string, public status = 400, public code?: 'OUT_OF_STOCK' | 'PRICE_CHANGED') { super(message); }
}

export async function quoteCart(items: z.infer<typeof cartItemsSchema>, db: Pick<DbTransaction, 'productColorVariant' | 'siteSetting'> = prisma, includeImages = true) {
  const quantities = new Map<string, number>();
  items.forEach(item => quantities.set(item.colorVariantId, (quantities.get(item.colorVariantId) ?? 0) + item.quantity));
  if ([...quantities.values()].some(quantity => quantity > 100)) throw new CartQuoteError('Maximum 100 pieces of each colour.');
  const [variants, offers] = await Promise.all([
    db.productColorVariant.findMany({
      where: { id: { in: [...quantities.keys()] } },
      select: {
        id: true,
        productId: true,
        colorNameEn: true,
        colorNameAr: true,
        colorHex: true,
        sku: true,
        stock: true,
        priceOverride: true,
        isAvailable: true,
        product: {
          select: {
            slug: true,
            nameEn: true,
            nameAr: true,
            basePrice: true,
            discountPrice: true,
            offerQuantity: true,
            offerPrice: true,
            isPublished: true,
            isArchived: true,
            images: includeImages ? { select: { url: true, colorVariantId: true, isMain: true } } : false,
          },
        },
      },
    }),
    readOffers(db),
  ]);
  const variantsById = new Map(variants.map(variant => [variant.id, variant]));
  const lines = [...quantities].map(([colorVariantId, quantity]) => {
    const variant = variantsById.get(colorVariantId);
    if (!variant || !variant.isAvailable || !variant.product.isPublished || variant.product.isArchived) throw new CartQuoteError('A product in your bag is no longer available.', 400, 'OUT_OF_STOCK');
    if (variant.stock < quantity) throw new CartQuoteError(`Only ${variant.stock} pieces of ${variant.product.nameEn} (${variant.colorNameEn}) are available.`, 409, 'OUT_OF_STOCK');
    const { price: unitPrice } = getProductPrice(variant.product.basePrice, variant.product.discountPrice, variant.priceOverride);
    const photos = (variant.product.images ?? []).filter(image => !isVideoMediaUrl(image.url));
    return {
      id: variant.id, productId: variant.productId, colorVariantId: variant.id,
      productNameEn: variant.product.nameEn, productNameAr: variant.product.nameAr,
      colorNameEn: variant.colorNameEn, colorNameAr: variant.colorNameAr, colorHex: variant.colorHex, sku: variant.sku,
      unitPrice, quantity, offerQuantity: variant.product.offerQuantity, offerPrice: variant.product.offerPrice,
      imageUrl: photos.find(image => image.colorVariantId === variant.id)?.url || photos.find(image => image.isMain)?.url || photos[0]?.url || '/brand/campaign-crafted-detail.jpeg',
    };
  });
  const pricing = priceOffers(lines, offers);
  return {
    ...pricing,
    lines: lines.map(line => ({ ...line, subtotal: pricing.lineSubtotals[line.id] })),
    productSlugs: [...new Set(variants.map(variant => variant.product.slug).filter(Boolean))],
  };
}
