import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { CategoriesClient } from '@/components/admin/CategoriesClient';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const categories = await prisma.category.findMany({ orderBy: [{ displayOrder: 'asc' }, { nameEn: 'asc' }], select: { id: true, slug: true, nameEn: true, nameAr: true, isActive: true, _count: { select: { products: true } } } });
  return <CategoriesClient initialCategories={categories} />;
}
