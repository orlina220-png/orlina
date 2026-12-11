import { notFound, redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { OrderReviewClient } from '@/components/admin/OrderReviewClient';
import { OrderRestrictionBar } from '@/components/admin/blacklist/OrderRestrictionBar';
import { activeRestrictionsForOrder } from '@/lib/restrictions/admin';
import { WhatsAppOrderPanel } from '@/components/admin/WhatsAppOrderPanel';
import { getWhatsAppSettings } from '@/lib/whatsapp-settings';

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
      whatsAppConfirmation: true,
      payment: {
        include: { proof: true },
      },
    },
  });

  if (!order) {
    notFound();
  }

  const [catalog, governorates, restrictions, customer, messages, whatsAppSettings] = await Promise.all([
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
    activeRestrictionsForOrder(order),
    order.customerId ? prisma.customer.findUnique({ where: { id: order.customerId }, select: { ordersCount: true } }) : null,
    order.whatsAppConfirmation ? prisma.whatsAppMessage.findMany({ where: { orderId: id }, take: 30, orderBy: { createdAt: 'desc' },
      select: { id: true, kind: true, status: true, templateName: true, category: true, pricingType: true, createdAt: true,
        sentAt: true, deliveredAt: true, readAt: true, failedAt: true, lastError: true, errorCode: true } }) : [],
    order.whatsAppConfirmation?.consentAt ? getWhatsAppSettings() : null,
  ]);
  // Identifier hashes only drive restriction matching; they never reach the client.
  const { clientDeviceHash, clientIpHash, whatsAppConfirmation, ...editorOrder } = order;
  return <>
    <OrderRestrictionBar
      subject={{
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        name: order.customerName,
        primaryPhone: order.primaryPhone,
        secondaryPhone: order.secondaryPhone,
        ordersCount: customer?.ordersCount ?? null,
        hasDevice: Boolean(clientDeviceHash),
        hasIp: Boolean(clientIpHash),
      }}
      active={restrictions.map((restriction) => ({ id: restriction.id, scope: restriction.scope, expiresAt: restriction.expiresAt?.toISOString() ?? null }))}
    />
    <WhatsAppOrderPanel order={order} confirmation={whatsAppConfirmation} messages={messages} enabled={Boolean(whatsAppSettings?.enabled)} />
    <OrderReviewClient key={`${order.id}-${order.updatedAt.toISOString()}`} order={{ ...editorOrder, clientDeviceHash: null, clientIpHash: null }} catalog={catalog} governorates={governorates} />
  </>;
}
