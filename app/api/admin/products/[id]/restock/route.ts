import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { STOCK_RELEASED_STATUSES } from '@/lib/order-stock-status';

class RestockError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;
    const stockChangedVariantIds = new Set<string>();
    const result = await prisma.$transaction(async tx => {
      const product = await tx.product.findUnique({ where: { id }, select: { id: true, nameEn: true } });
      if (!product) throw new RestockError('Product not found.', 404);

      const items = await tx.orderItem.findMany({
        where: { productId: id, stockRestocked: false, stockReserved: true, order: { orderStatus: { in: [...STOCK_RELEASED_STATUSES] } } },
        select: { id: true, colorVariantId: true, quantity: true, orderId: true },
      });
      if (!items.length) throw new RestockError('There are no cancelled or returned items waiting to be restocked.', 409);

      const quantities = new Map<string, number>();
      for (const item of items) quantities.set(item.colorVariantId, (quantities.get(item.colorVariantId) ?? 0) + item.quantity);
      for (const [variantId, quantity] of quantities) {
        stockChangedVariantIds.add(variantId);
        await tx.productColorVariant.update({
          where: { id: variantId, productId: id },
          data: { stock: { increment: quantity }, restockedAt: new Date() },
        });
      }

      const updated = await tx.orderItem.updateMany({
        where: { id: { in: items.map(item => item.id) }, stockRestocked: false, stockReserved: true, order: { orderStatus: { in: [...STOCK_RELEASED_STATUSES] } } },
        data: { stockRestocked: true, stockReserved: false },
      });
      if (updated.count !== items.length) throw new RestockError('Order items changed during restocking. Reload and try again.', 409);

      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'CANCELLED_ITEMS_RESTOCKED',
          entityType: 'Product',
          entityId: id,
          detailsJson: JSON.stringify({ productName: product.nameEn, itemCount: items.length, unitCount: items.reduce((sum, item) => sum + item.quantity, 0), orderIds: [...new Set(items.map(item => item.orderId))] }),
        },
      });
      return { itemCount: items.length, unitCount: items.reduce((sum, item) => sum + item.quantity, 0) };
    });

    revalidatePath('/admin/products');
    revalidatePath('/admin/orders');
    // Storefront pages only change when stock moved; other edits leave them as they are.
    await revalidateStorefrontStock(stockChangedVariantIds);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not restock cancelled items.';
    const status = error instanceof RestockError ? error.status : message.startsWith('UNAUTHORIZED') ? 401 : 500;
    if (status === 500) console.error('Cancelled order item restock failed:', error);
    return NextResponse.json({ error: status === 500 ? 'Could not restock cancelled items. Please try again.' : message }, { status });
  }
}
