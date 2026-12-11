import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { NO_STORE, requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireRestrictionAdmin(request);
  if ('error' in auth) return auth.error;

  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) return NextResponse.json({ orders: [] }, { headers: NO_STORE });
  if (query.length > 80) return NextResponse.json({ error: 'Order number search is too long.' }, { status: 400, headers: NO_STORE });

  try {
    const orders = await prisma.order.findMany({
      where: { orderNumber: { contains: query, mode: 'insensitive' } },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        customerName: true,
        primaryPhone: true,
        secondaryPhone: true,
        clientDeviceHash: true,
        clientIpHash: true,
        createdAt: true,
        customer: { select: { ordersCount: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return NextResponse.json({
      orders: orders.map((order) => ({
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        name: order.customerName,
        primaryPhone: order.primaryPhone,
        secondaryPhone: order.secondaryPhone,
        ordersCount: order.customer?.ordersCount ?? null,
        hasDevice: Boolean(order.clientDeviceHash),
        hasIp: Boolean(order.clientIpHash),
        createdAt: order.createdAt.toISOString(),
      })),
    }, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
