import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { HomeClient } from '@/components/home/HomeClient';
import { getStoreCategories, productCardSelect } from '@/lib/store-catalog';
import { HOME_TAG, readPublicData } from '@/lib/public-cache';
import { getProductPrice, getQuantityOfferSubtotal } from '@/lib/product-pricing';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

// Cached for a day; admin edits and orders that move stock refresh it at once (see lib/catalog-cache.ts).
export const revalidate = 86400;

async function loadHome() {
  const [slides, newArrivals, bestSellers, rawSaleProducts] = await prisma.$transaction([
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
      select: productCardSelect,
      take: 8,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false, isBestSeller: true },
      select: productCardSelect,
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
      select: productCardSelect,
      orderBy: { updatedAt: 'desc' },
      // Only 8 are shown. A bounded candidate list keeps memory flat as the catalogue grows; the
      // filter below drops only mispriced candidates, so 48 leaves ample room.
      take: 48,
    }),
  ] as const);

  const saleProducts = rawSaleProducts.filter((product) => {
    const hasSalePrice = getProductPrice(product.basePrice, product.discountPrice).hasDiscount;
    const hasQuantityDeal = product.offerQuantity !== null && product.offerPrice !== null &&
      getQuantityOfferSubtotal(product.basePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) < product.basePrice * product.offerQuantity;
    return hasSalePrice || hasQuantityDeal;
  }).slice(0, 8);

  return { slides, newArrivals, bestSellers, saleProducts };
}

async function HomePage() {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const [{ slides, newArrivals, bestSellers, saleProducts }, storeCategories] = await Promise.all([
    readPublicData('home', [HOME_TAG], 300, loadHome),
    getStoreCategories(),
  ]);
  const categories = storeCategories.filter((category): category is typeof category & { imageUrl: string } =>
    Boolean(category.imageUrl?.trim()));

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
