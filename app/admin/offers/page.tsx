import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isVideoMediaUrl } from '@/lib/media';
import { readOffers } from '@/lib/offers-server';
import { OffersClient } from '@/components/admin/OffersClient';

export const dynamic = 'force-dynamic';
export default async function AdminOffersPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const [offers, products] = await Promise.all([
    readOffers(),
    prisma.product.findMany({
      where: { isArchived: false }, orderBy: { nameEn: 'asc' },
      select: { id: true, nameEn: true, nameAr: true, basePrice: true, discountPrice: true, isPublished: true, createdAt: true, images: { select: { url: true }, orderBy: [{ isMain: 'desc' }, { displayOrder: 'asc' }], take: 8 }, category: { select: { nameEn: true } } },
    }),
  ]);
  return <OffersClient initialOffers={offers} products={products.map(({ images, createdAt, ...product }) => ({ ...product, createdAt: createdAt.toISOString(), imageUrl: images.find(image => !isVideoMediaUrl(image.url))?.url ?? null }))} />;
}
