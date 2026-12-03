import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateOrdersExcelWorkbook } from '@/lib/excel';
import { ORDER_STATUSES } from '@/lib/order-editor';
import { cairoDateKey, cairoDayStart, nextReportDate, validReportDate } from '@/lib/report-dates';
import type { Prisma } from '@prisma/client';

const MAX_SELECTED_ORDERS = 1000;

const orderInclude = {
  items: true,
  payment: { include: { proof: { select: { id: true } } } },
} satisfies Prisma.OrderInclude;
type ExportOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** Order ids from `?ids=a,b,c` (orders ticked in the admin), without duplicates. */
function parseOrderIds(raw: string | null): string[] {
  if (!raw) return [];
  const ids = raw.split(',').map((value) => value.trim()).filter((value) => /^[A-Za-z0-9_-]{1,64}$/.test(value));
  return [...new Set(ids)];
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

export async function GET(req: NextRequest) {
  try {
    if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get('orderId');
    const ids = parseOrderIds(searchParams.get('ids'));
    const status = searchParams.get('status');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (status && status !== 'ALL' && !ORDER_STATUSES.some(value => value === status)) {
      return NextResponse.json({ error: 'Choose a valid order status.' }, { status: 400 });
    }
    if ((from && !validReportDate(from)) || (to && !validReportDate(to)) || (from && to && from > to)) {
      return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400 });
    }
    if (searchParams.has('ids') && ids.length === 0) {
      return NextResponse.json({ error: 'Select at least one order to export.' }, { status: 400 });
    }
    if (ids.length > MAX_SELECTED_ORDERS) {
      return NextResponse.json({ error: `Select up to ${MAX_SELECTED_ORDERS.toLocaleString()} orders per export.` }, { status: 400 });
    }
    const where: Prisma.OrderWhereInput = {};

    if (orderId) {
      where.id = orderId;
    } else if (ids.length) {
      where.id = { in: ids };
    }

    if (status && status !== 'ALL') {
      where.orderStatus = status;
    }

    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = cairoDayStart(from);
      if (to) where.createdAt.lt = cairoDayStart(nextReportDate(to));
    }

    // Fetch orders in safe bounded batches via cursor pagination to avoid memory blowout without truncating valid records
    const batchSize = 1000;
    const MAX_EXPORT_ORDERS = 10000;
    let cursorId: string | undefined = undefined;
    const orders: ExportOrder[] = [];

    while (true) {
      const batch: ExportOrder[] = await prisma.order.findMany({
        where,
        include: orderInclude,
        take: batchSize,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });

      if (batch.length === 0) break;
      orders.push(...batch);

      if (orders.length > MAX_EXPORT_ORDERS) {
        return NextResponse.json(
          {
            error: `Export exceeds the safe limit of ${MAX_EXPORT_ORDERS.toLocaleString()} orders (${orders.length}+ found). To ensure complete exports without memory errors, please filter by a narrower date range or order status.`,
          },
          { status: 400 }
        );
      }

      if (batch.length < batchSize) break;
      cursorId = batch[batch.length - 1].id;
    }

    // One line on every sheet saying what this file contains.
    const statusLabel = status && status !== 'ALL' ? `${status[0]}${status.slice(1).toLowerCase()} orders` : 'All statuses';
    const periodLabel = from && to ? `${dateLabel(from)} – ${dateLabel(to)}` : from ? `From ${dateLabel(from)}` : to ? `Until ${dateLabel(to)}` : 'All dates';
    const scope = orderId
      ? 'Single order'
      : ids.length
        ? `${ids.length} selected ${ids.length === 1 ? 'order' : 'orders'}`
        : `${statusLabel} · ${periodLabel}`;

    const buffer = await generateOrdersExcelWorkbook(orders, { scope, siteUrl: req.nextUrl.origin });
    const dateStr = cairoDateKey(new Date());
    const fileName = ids.length
      ? `ORLINA-Orders-${ids.length}-selected-${dateStr}.xlsx`
      : `ORLINA-Orders-${dateStr}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    console.error('Excel export error:', err);
    return NextResponse.json({ error: 'Could not generate the report. Please try again.' }, { status: 500 });
  }
}
