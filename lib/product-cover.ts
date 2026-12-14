import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Photo = { url: string; isMain: boolean };

// Prisma's nested take: 1 reads every image for all parents before slicing in the client.
export async function productCovers(ids: string[]): Promise<Map<string, Photo[]>> {
  if (!ids.length) return new Map();
  const images = await prisma.$queryRaw<(Photo & { productId: string })[]>`
    SELECT DISTINCT ON ("productId") "productId", url, "isMain" FROM "ProductImage"
    WHERE "productId" IN (${Prisma.join(ids)})
    ORDER BY "productId", "isMain" DESC, "displayOrder", id`;
  return new Map(images.map(({ productId, url, isMain }) => [productId, [{ url, isMain }]]));
}
