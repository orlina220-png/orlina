import { notFound, redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ProductForm } from '@/components/admin/ProductForm';

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamic = 'force-dynamic';

export default async function AdminEditProductPage({ params }: Props) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const { id } = await params;

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      colorVariants: { where: { isAvailable: true }, orderBy: { displayOrder: 'asc' } },
      images: { orderBy: { displayOrder: 'asc' } },
      cost: { select: { costPrice: true } },
    },
  });

  if (!product) notFound();

  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: 'asc' },
  });

  const { cost, ...productData } = product;
  return <ProductForm initialProduct={{ ...productData, costPrice: cost?.costPrice ?? null }} categories={categories} />;
}
