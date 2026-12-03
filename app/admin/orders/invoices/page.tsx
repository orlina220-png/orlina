import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { BulkInvoicesView } from '@/components/admin/InvoicePrintView';

interface Props {
  searchParams: Promise<{ ids?: string | string[] }>;
}

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Print invoices' };

const MAX_INVOICES = 200;

/** Order ids from `?ids=a,b,c`, in the order they were selected, without duplicates. */
function parseOrderIds(raw: string | string[] | undefined): string[] {
  const values = (Array.isArray(raw) ? raw : [raw ?? '']).flatMap((value) => value.split(','));
  const ids = values.map((value) => value.trim()).filter((value) => /^[A-Za-z0-9_-]{1,64}$/.test(value));
  return [...new Set(ids)].slice(0, MAX_INVOICES);
}

export default async function AdminBulkInvoicesPage({ searchParams }: Props) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const orderIds = parseOrderIds((await searchParams).ids);
  const orders = orderIds.length === 0 ? [] : await prisma.order.findMany({
    where: { id: { in: orderIds } },
    include: {
      items: true,
      payment: { select: { amountClaimed: true, proof: { select: { id: true } } } },
    },
  });
  const ordersById = new Map(orders.map((order) => [order.id, order]));

  const invoices = orderIds.flatMap((id) => {
    const order = ordersById.get(id);
    if (!order) return [];
    return [{
      id: order.id,
      orderNumber: order.orderNumber,
      createdAt: order.createdAt.toISOString(),
      customerName: order.customerName,
      primaryPhone: order.primaryPhone,
      secondaryPhone: order.secondaryPhone,
      governorateNameAr: order.governorateNameAr,
      city: order.city,
      streetAddress: order.streetAddress,
      buildingDetails: order.buildingDetails,
      deliveryNotes: order.deliveryNotes,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      shippingFee: order.shippingFee,
      finalTotal: order.finalTotal,
      requiredDeposit: order.requiredDeposit,
      verifiedDeposit: order.verifiedDeposit,
      remainingDue: order.remainingDue,
      hasPaymentProof: Boolean(order.payment?.proof),
      amountClaimed: order.payment?.amountClaimed ?? 0,
      items: order.items.map((item) => ({
        id: item.id,
        productNameAr: item.productNameAr,
        colorNameAr: item.colorNameAr,
        sku: item.sku,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        subtotal: item.subtotal,
      })),
    }];
  });

  return <BulkInvoicesView orders={invoices} />;
}
