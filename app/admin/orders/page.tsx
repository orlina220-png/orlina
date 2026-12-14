import React from 'react';
import { getAdminSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { OrdersManagerClient } from '@/components/admin/OrdersManagerClient';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { whatsappResendUnavailable } from '@/lib/whatsapp-orders';
import { getWhatsAppSettings } from '@/lib/whatsapp-settings';

interface Props {
  searchParams: Promise<{
    search?: string;
    status?: string;
    gov?: string;
    productId?: string;
    sort?: string;
    page?: string;
  }>;
}

export const dynamic = 'force-dynamic';

async function AdminOrdersPage({ searchParams }: Props) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const { search, status, gov, productId, sort, page } = await searchParams;

  const pageSize = 100; // 100 orders per page as requested by user
  const currentPage = Math.min(5000, Math.max(1, Number.parseInt(page || '1', 10) || 1));
  const skip = (currentPage - 1) * pageSize;

  const where: Prisma.OrderWhereInput = {};

  // 1. Text Search Filter
  if (search && search.trim()) {
    const q = search.trim().slice(0, 120);
    where.OR = [
      { orderNumber: { contains: q } },
      { customerName: { contains: q } },
      { primaryPhone: { contains: q } },
      { email: { contains: q } },
      { city: { contains: q } },
      { streetAddress: { contains: q } },
    ];
  }

  // 2. Order Status Filter
  if (status && status !== 'ALL') {
    where.orderStatus = status;
  }

  // 3. Governorate Filter
  if (gov && gov !== 'ALL') {
    where.governorateCode = gov.toLowerCase().trim();
  }

  // 4. Product Filter
  if (productId && productId !== 'ALL') {
    where.items = {
      some: {
        productId: productId,
      },
    };
  }

  // 5. Sorting order
  let orderBy: Prisma.OrderOrderByWithRelationInput = { createdAt: 'desc' };
  if (sort === 'date-asc') {
    orderBy = { createdAt: 'asc' };
  } else if (sort === 'total-desc') {
    orderBy = { finalTotal: 'desc' };
  } else if (sort === 'total-asc') {
    orderBy = { finalTotal: 'asc' };
  } else if (sort === 'customer-asc') {
    orderBy = { customerName: 'asc' };
  }

  // Run database queries in parallel
  const [
    filteredCount,
    orders,
    statusGroups,
    rawGovernorates,
    productsList,
    whatsAppSettings,
  ] = await Promise.all([
    // Total count for current filter
    Object.keys(where).length ? prisma.order.count({ where }) : null,

    // Paginated orders (100 per page)
    prisma.order.findMany({
      where,
      select: {
        id: true, orderNumber: true, customerName: true, primaryPhone: true, secondaryPhone: true, email: true,
        governorateCode: true, governorateNameEn: true, governorateNameAr: true, city: true, streetAddress: true,
        buildingDetails: true, deliveryNotes: true, orderStatus: true, paymentStatus: true, paymentMethod: true,
        subtotal: true, discountTotal: true, shippingFee: true, finalTotal: true,
        requiredDeposit: true, verifiedDeposit: true, remainingDue: true, createdAt: true, updatedAt: true,
        whatsAppConfirmation: {
          select: { consentAt: true, consentRevokedAt: true, consentPhone: true, responseStatus: true },
        },
        items: {
          select: {
            id: true, productNameEn: true, productNameAr: true, colorNameEn: true, colorNameAr: true,
            colorHex: true, sku: true, unitPrice: true, quantity: true, subtotal: true, productImage: true,
            product: {
              select: {
                id: true,
                nameEn: true,
                slug: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
            amountClaimed: true,
            amountVerified: true,
            proof: { select: { id: true } },
          },
        },
      },
      orderBy: [orderBy, { id: 'asc' }],
      take: pageSize,
      skip,
    }),

    // Order counts per status
    prisma.order.groupBy({
      by: ['orderStatus'],
      _count: { id: true },
    }),

    // All active governorates for horizontal scroll bar
    prisma.shippingGovernorate.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      select: {
        code: true,
        nameEn: true,
        nameAr: true,
      },
    }),

    // Only the selected option is needed until the product filter opens.
    productId && productId !== 'ALL' ? prisma.product.findMany({
      where: { id: productId, isArchived: false }, take: 1,
      select: { id: true, nameEn: true, nameAr: true },
    }) : [],
    getWhatsAppSettings(),
  ]);

  // Build status count map
  const statusCounts: Record<string, number> = {};
  statusGroups.forEach((g) => {
    statusCounts[g.orderStatus] = g._count.id;
  });

  const totalOrdersCount = filteredCount ?? statusGroups.reduce((sum, group) => sum + group._count.id, 0);
  const totalPages = Math.ceil(totalOrdersCount / pageSize) || 1;

  // Format orders data for client
  const serializedOrders = orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    primaryPhone: o.primaryPhone,
    secondaryPhone: o.secondaryPhone,
    email: o.email,
    governorateCode: o.governorateCode,
    governorateNameEn: o.governorateNameEn,
    governorateNameAr: o.governorateNameAr,
    city: o.city,
    streetAddress: o.streetAddress,
    buildingDetails: o.buildingDetails,
    deliveryNotes: o.deliveryNotes,
    orderStatus: o.orderStatus,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    subtotal: o.subtotal,
    discountTotal: o.discountTotal,
    shippingFee: o.shippingFee,
    finalTotal: o.finalTotal,
    requiredDeposit: o.requiredDeposit,
    verifiedDeposit: o.verifiedDeposit,
    remainingDue: o.remainingDue,
    createdAt: o.createdAt.toISOString(),
    whatsappResend: { updatedAt: o.updatedAt.toISOString(), unavailable: whatsappResendUnavailable(o, whatsAppSettings.enabled) },
    items: o.items.map((it) => ({
      id: it.id,
      productNameEn: it.productNameEn,
      productNameAr: it.productNameAr,
      colorNameEn: it.colorNameEn,
      colorNameAr: it.colorNameAr,
      colorHex: it.colorHex,
      sku: it.sku,
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      subtotal: it.subtotal,
      productImage: it.productImage,
      product: it.product,
    })),
    payment: o.payment ? {
      ...o.payment,
      proof: o.payment.proof ? { id: o.payment.proof.id } : null,
    } : null,
  }));

  return (
    <OrdersManagerClient
      key={JSON.stringify([search, status, gov, productId, sort, page, orders.map((order) => [order.id, order.updatedAt.toISOString()])])}
      orders={serializedOrders}
      totalOrdersCount={totalOrdersCount}
      statusCounts={statusCounts}
      governorates={rawGovernorates}
      products={productsList}
      currentPage={currentPage}
      totalPages={totalPages}
      currentStatus={status || 'ALL'}
      currentGov={gov || 'ALL'}
      currentSearch={search || ''}
      currentProductId={productId || 'ALL'}
    />
  );
}

export default withDatabaseDiagnostics('admin.orders', AdminOrdersPage);
