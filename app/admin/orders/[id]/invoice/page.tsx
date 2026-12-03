import { notFound, redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { InvoicePrintView } from '@/components/admin/InvoicePrintView';

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamic = 'force-dynamic';

export default async function AdminOrderInvoicePage({ params }: Props) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      payment: { include: { proof: { select: { id: true } } } },
    },
  });

  if (!order) notFound();

  return <InvoicePrintView
    order={{ ...order, hasPaymentProof: Boolean(order.payment?.proof), amountClaimed: order.payment?.amountClaimed ?? 0 }}
  />;
}
