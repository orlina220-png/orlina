import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ShippingClient } from '@/components/admin/ShippingClient';

export const dynamic = 'force-dynamic';

export default async function AdminShippingPage() {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const governorates = await prisma.shippingGovernorate.findMany({
    orderBy: { displayOrder: 'asc' },
  });

  return <ShippingClient governorates={governorates} />;
}
