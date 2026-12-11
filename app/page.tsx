import type { Prisma } from '@prisma/client';
import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { HomeClient } from '@/components/home/HomeClient';
import { isVideoMediaUrl } from '@/lib/media';
import { getProductPrice, getQuantityOfferSubtotal } from '@/lib/product-pricing';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

// Cached for a day; admin edits and orders that move stock refresh it at once (see lib/catalog-cache.ts).
export const revalidate = 86400;

const homeProductSelect = {
  id: true,
  slug: true,
  nameEn: true,
  nameAr: true,
  basePrice: true,
  discountPrice: true,
  offerQuantity: true,
  offerPrice: true,
  isNewArrival: true,
  isBestSeller: true,
  colorVariants: {
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true,
      colorNameEn: true,
      colorNameAr: true,
      colorHex: true,
      sku: true,
      stock: true,
      priceOverride: true,
      isAvailable: true,
      restockedAt: true,
    },
  },
  images: {
    orderBy: { displayOrder: 'asc' },
    select: { id: true, url: true, colorVariantId: true, isMain: true },
  },
} satisfies Prisma.ProductSelect;

async function HomePage() {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const [slides, newArrivals, bestSellers, rawSaleProducts, rawCategories] = await prisma.$transaction([
    prisma.heroSlide.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      select: {
        id: true,
        titleEn: true,
        titleAr: true,
        subtitleEn: true,
        subtitleAr: true,
        desktopImageUrl: true,
        ctaTextEn: true,
        ctaTextAr: true,
        ctaLink: true,
      },
    }),
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false, isNewArrival: true },
      select: homeProductSelect,
      take: 8,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false, isBestSeller: true },
      select: homeProductSelect,
      take: 8,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.findMany({
      where: {
        isPublished: true,
        isArchived: false,
        OR: [
          { discountPrice: { not: null } },
          { offerQuantity: { not: null }, offerPrice: { not: null } },
        ],
      },
      select: homeProductSelect,
      orderBy: { updatedAt: 'desc' },
      // Only 8 are shown. A bounded candidate list keeps memory flat as the catalogue grows; the
      // filter below drops only mispriced candidates, so 48 leaves ample room.
      take: 48,
    }),
    prisma.category.findMany({
      where: {
        isActive: true,
        products: { some: { isPublished: true, isArchived: false } },
      },
      select: {
        id: true,
        slug: true,
        nameEn: true,
        nameAr: true,
        imageUrl: true,
        products: {
          where: { isPublished: true, isArchived: false },
          select: {
            images: {
              orderBy: [{ isMain: 'desc' }, { displayOrder: 'asc' }],
              take: 4,
              select: { url: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 8,
        },
      },
      orderBy: { displayOrder: 'asc' },
    }),
  ] as const);

  const saleProducts = rawSaleProducts.filter((product) => {
    const hasSalePrice = getProductPrice(product.basePrice, product.discountPrice).hasDiscount;
    const hasQuantityDeal = product.offerQuantity !== null && product.offerPrice !== null &&
      getQuantityOfferSubtotal(product.basePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) < product.basePrice * product.offerQuantity;
    return hasSalePrice || hasQuantityDeal;
  }).slice(0, 8);

  // Only display categories that actually exist in the database AND have their own product photo or image
  const categories = rawCategories
    .map((c) => {
      const categoryProductImage =
        c.products.flatMap((product) => product.images).find((image) => !isVideoMediaUrl(image.url))?.url || null;
      const imageUrl = c.imageUrl || categoryProductImage;

      return {
        id: c.id,
        slug: c.slug,
        nameEn: c.nameEn,
        nameAr: c.nameAr,
        imageUrl,
      };
    })
    .filter((c): c is { id: string; slug: string; nameEn: string; nameAr: string; imageUrl: string } =>
      Boolean(c.imageUrl && c.imageUrl.trim().length > 0)
    );

  return (
    <HomeClient
      slides={slides}
      newArrivals={newArrivals}
      bestSellers={bestSellers}
      saleProducts={saleProducts}
      categories={categories}
    />
  );
}

export default withDatabaseDiagnostics('store.home', HomePage);
