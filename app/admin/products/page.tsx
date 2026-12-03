import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { STOCK_RELEASED_STATUSES } from '@/lib/order-stock-status';
import { AdminCatalog } from '@/components/admin/AdminCatalog';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const [products, categories] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true, slug: true, nameEn: true, nameAr: true, basePrice: true, discountPrice: true,
        isPublished: true, isArchived: true, isNewArrival: true, isBestSeller: true,
        category: { select: { id: true, nameEn: true, nameAr: true, slug: true } },
        images: { select: { url: true, isMain: true }, orderBy: { displayOrder: 'asc' } },
        colorVariants: {
          where: { isAvailable: true },
          orderBy: { displayOrder: 'asc' },
          select: { id: true, sku: true, colorHex: true, colorNameEn: true, colorNameAr: true, stock: true, restockedAt: true, priceOverride: true },
        },
        orderItems: { where: { stockRestocked: false, stockReserved: true, order: { orderStatus: { in: [...STOCK_RELEASED_STATUSES] } } }, select: { quantity: true } },
        _count: { select: { orderItems: true } },
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, nameEn: true, nameAr: true },
      orderBy: { displayOrder: 'asc' },
    }),
  ]);

  const activeCount = products.filter((product) => product.isPublished && !product.isArchived).length;
  const configuredLimit = Number(process.env.MAX_ACTIVE_PRODUCTS);
  const maxProducts = Number.isFinite(configuredLimit) && configuredLimit > 0 ? configuredLimit : null;

  return (
    <AdminCatalog
      products={products}
      activeCount={activeCount}
      maxProducts={maxProducts}
      categories={categories}
    />
  );
}
