import type { Metadata } from 'next';
import { connection } from 'next/server';
import { WishlistPageClient } from '@/components/wishlist/WishlistPageClient';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { prisma } from '@/lib/prisma';

export const metadata: Metadata = {
  title: 'Wishlist',
  description: 'View your saved ORLINA handbags.',
};

// Cached for a day; admin edits and orders that move stock refresh it at once (see lib/catalog-cache.ts).
export const revalidate = 86400;

async function WishlistPage() {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const products = await prisma.product.findMany({
    where: { isPublished: true, isArchived: false },
    select: {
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
    },
    orderBy: { createdAt: 'desc' },
  });

  return <WishlistPageClient products={products} />;
}

export default withDatabaseDiagnostics('store.wishlist', WishlistPage);
