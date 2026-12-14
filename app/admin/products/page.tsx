import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getAdminCatalog } from '@/lib/admin-catalog';
import { AdminCatalog } from '@/components/admin/AdminCatalog';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const [catalog, categories] = await Promise.all([
    getAdminCatalog(),
    prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, nameEn: true, nameAr: true },
      orderBy: { displayOrder: 'asc' },
    }),
  ]);

  const configuredLimit = Number(process.env.MAX_ACTIVE_PRODUCTS);
  const maxProducts = Number.isFinite(configuredLimit) && configuredLimit > 0 ? configuredLimit : null;

  return (
    <AdminCatalog
      initialCatalog={catalog}
      maxProducts={maxProducts}
      categories={categories}
    />
  );
}
