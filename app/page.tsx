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
  // Keep the ordered shelves independent, but hydrate a product and its media only once.
  return prisma.$transaction(async tx => {
    const slides = await tx.heroSlide.findMany({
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
    });
    const rows = await tx.$queryRaw<Array<{
      shelf: string; id: string; basePrice: number; discountPrice: number | null;
      offerQuantity: number | null; offerPrice: number | null;
    }>>`
      WITH visible AS (
        SELECT id, "basePrice", "discountPrice", "offerQuantity", "offerPrice",
          "isNewArrival", "isBestSeller", "createdAt", "updatedAt"
        FROM "Product" WHERE "isPublished" AND NOT "isArchived"
      ), shelves AS (
        (SELECT 'new' AS shelf, id, "createdAt" AS date FROM visible
          WHERE "isNewArrival" ORDER BY date DESC, id LIMIT 8)
        UNION ALL
        (SELECT 'best', id, "createdAt" AS date FROM visible
          WHERE "isBestSeller" ORDER BY date DESC, id LIMIT 8)
        UNION ALL
        (SELECT 'sale', id, "updatedAt" AS date FROM visible
          WHERE "discountPrice" IS NOT NULL OR ("offerQuantity" IS NOT NULL AND "offerPrice" IS NOT NULL)
          ORDER BY date DESC, id LIMIT 48)
      )
      SELECT s.shelf, v.id, v."basePrice", v."discountPrice", v."offerQuantity", v."offerPrice"
      FROM shelves s JOIN visible v ON v.id = s.id ORDER BY s.date DESC, v.id`;
    const sale = rows.filter(product => product.shelf === 'sale' && (
      getProductPrice(product.basePrice, product.discountPrice).hasDiscount ||
      (product.offerQuantity !== null && product.offerPrice !== null &&
        getQuantityOfferSubtotal(product.basePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) < product.basePrice * product.offerQuantity)
    )).slice(0, 8);
    const active = [...rows.filter(row => row.shelf !== 'sale'), ...sale];
    const ids = [...new Set(active.map(row => row.id))];
    const products = ids.length ? await tx.product.findMany({
      where: { id: { in: ids }, isPublished: true, isArchived: false }, select: productCardSelect,
    }) : [];
    const cards = new Map(products.map(product => [product.id, product]));
    const shelf = (name: string) => active.filter(row => row.shelf === name).flatMap(row => cards.get(row.id) ?? []);
    return { slides, newArrivals: shelf('new'), bestSellers: shelf('best'), saleProducts: shelf('sale') };
  }, { isolationLevel: 'RepeatableRead' });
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
