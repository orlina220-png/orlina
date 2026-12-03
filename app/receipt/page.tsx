import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { InvoicePrintView } from '@/components/admin/InvoicePrintView';

interface Props {
  searchParams: Promise<{ order?: string; token?: string }>;
}

export const dynamic = 'force-dynamic';

export default async function CustomerReceiptPage({ searchParams }: Props) {
  const { order: orderNumber, token } = await searchParams;
  if (!orderNumber || !token) notFound();

  const order = await prisma.order.findFirst({
    where: { orderNumber: orderNumber.trim(), trackingToken: token.trim() },
    include: {
      items: true,
      payment: { include: { proof: { select: { id: true } } } },
    },
  });
  if (!order) notFound();

  const backHref = `/track?order=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`;
  return <InvoicePrintView
    order={{ ...order, hasPaymentProof: Boolean(order.payment?.proof), amountClaimed: order.payment?.amountClaimed ?? 0 }}
    backHref={backHref}
    backLabel="العودة إلى حالة الطلب"
  />;
}
