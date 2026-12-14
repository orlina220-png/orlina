import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { InvoicePrintView } from '@/components/admin/InvoicePrintView';

interface Props {
  searchParams: Promise<{ order?: string; token?: string }>;
}

export const dynamic = 'force-dynamic';

export default async function CustomerReceiptPage({ searchParams }: Props) {
  const { order: orderNumber, token } = await searchParams;
  if (typeof orderNumber !== 'string' || !orderNumber.trim() || orderNumber.length > 128 ||
      typeof token !== 'string' || !token.trim() || token.length > 256) notFound();

  const order = await prisma.order.findFirst({
    where: { orderNumber: orderNumber.trim(), trackingToken: token.trim() },
    select: {
      orderNumber: true, trackingToken: true, customerName: true, primaryPhone: true, city: true, streetAddress: true,
      deliveryNotes: true, subtotal: true, shippingFee: true, finalTotal: true, paymentMethod: true, paymentStatus: true,
      requiredDeposit: true, verifiedDeposit: true, remainingDue: true,
      id: true, createdAt: true, secondaryPhone: true, governorateNameAr: true, buildingDetails: true,
      orderStatus: true, discountTotal: true,
      items: { select: { id: true, productNameAr: true, colorNameAr: true, sku: true, quantity: true, unitPrice: true, subtotal: true } },
      payment: { select: { amountClaimed: true, proof: { select: { id: true } } } },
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
