import { notFound, redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { OrderReviewClient } from '@/components/admin/OrderReviewClient';

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamic = 'force-dynamic';

export default async function AdminOrderDetailPage({ params }: Props) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      payment: {
        include: { proof: true },
      },
    },
  });

  if (!order) {
    notFound();
  }

  const [catalog, governorates] = await Promise.all([
    prisma.product.findMany({
      where: { OR: [{ isPublished: true, isArchived: false }, { id: { in: order.items.map(item => item.productId) } }] },
      include: { colorVariants: { orderBy: { displayOrder: 'asc' } }, images: { orderBy: { displayOrder: 'asc' } } },
      orderBy: { nameEn: 'asc' },
    }),
    prisma.shippingGovernorate.findMany({
      where: { OR: [{ isActive: true }, { code: order.governorateCode }] },
      select: { code: true, nameEn: true, nameAr: true, shippingFee: true, isActive: true },
      orderBy: { displayOrder: 'asc' },
    }),
  ]);
  return <OrderReviewClient key={`${order.id}-${order.updatedAt.toISOString()}`} order={order} catalog={catalog} governorates={governorates} />;
}
