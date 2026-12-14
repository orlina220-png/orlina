import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  if (!await getAdminSession()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  // The editor supports selecting every filtered product and shift ranges. Load its compact
  // option list only on demand, preserving the first non-video among the original eight images.
  const products = await prisma.$queryRaw`
    SELECT p.id, p."nameEn", p."nameAr", p."basePrice", p."discountPrice", p."isPublished", p."createdAt",
      CASE WHEN c.id IS NOT NULL THEN json_build_object('nameEn',c."nameEn") END AS category,
      (SELECT url FROM (
        SELECT url, "isMain", "displayOrder", id FROM "ProductImage" WHERE "productId" = p.id
        ORDER BY "isMain" DESC, "displayOrder", id LIMIT 8
      ) images WHERE regexp_replace(url, '[?#].*$', '') !~* '\\.(mp4|webm|mov|m4v)$'
      ORDER BY "isMain" DESC, "displayOrder", id LIMIT 1) AS "imageUrl"
    FROM "Product" p LEFT JOIN "Category" c ON c.id = p."categoryId"
    WHERE NOT p."isArchived" ORDER BY p."nameEn", p.id`;
  return Response.json({ products }, { headers });
}
