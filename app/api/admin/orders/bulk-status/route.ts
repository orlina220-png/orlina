import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { autoConfirmDepositOnOrderConfirmation, orderStockDeltas, ORDER_STATUSES, restockedStockDeltas } from '@/lib/order-editor';
import { releasesStock } from '@/lib/order-stock-status';
import { guardShippingTransition, syncAdminOrderConfirmation, WhatsAppOrderError } from '@/lib/whatsapp-orders';

const requestSchema = z.object({
  orderIds: z.array(z.string().min(1)).min(1).max(100),
  orderStatus: z.enum(ORDER_STATUSES),
  restockCancelledItems: z.boolean().optional(),
}).strict().refine((value) => new Set(value.orderIds).size === value.orderIds.length, {
  message: 'Selected orders must be unique.',
});

class BulkStatusError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdminSession();
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid bulk status update.' }, { status: 400 });
    }

    const { orderIds, orderStatus, restockCancelledItems } = parsed.data;
    const stockChangedVariantIds = new Set<string>();
    await prisma.$transaction(async (tx) => {
      const orders = await tx.order.findMany({
        where: { id: { in: orderIds } },
        include: { items: true, payment: true, whatsAppConfirmation: true },
      });
      const orderMap = new Map(orders.map((o) => [o.id, o]));

      for (const id of [...orderIds].sort()) {
        const order = orderMap.get(id);
        if (!order) throw new BulkStatusError('One of the selected orders no longer exists.', 404);
        const autoConfirmation = autoConfirmDepositOnOrderConfirmation({
          previousOrderStatus: order.orderStatus,
          nextOrderStatus: orderStatus,
          paymentStatus: order.payment?.status ?? order.paymentStatus,
          amountClaimed: order.payment?.amountClaimed ?? 0,
          finalTotal: order.finalTotal,
        });

        if (order.orderStatus !== orderStatus) {
          const claim = await tx.order.updateMany({
            where: { id, updatedAt: order.updatedAt },
            data: { updatedAt: new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1)) },
          });
          if (!claim.count) throw new BulkStatusError(`Order ${order.orderNumber} changed while you were updating it. Reload and try again.`, 409);

          // Cancelled, returned and refunded orders no longer hold their pieces (see order-stock-status).
          const wasReleased = releasesStock(order.orderStatus);
          const willRelease = releasesStock(orderStatus);
          await guardShippingTransition(tx, order, orderStatus);
          if (wasReleased && !willRelease && ['WHATSAPP', 'EXPIRATION'].includes(order.whatsAppConfirmation?.responseSource ?? '')) {
            throw new BulkStatusError(`Review and reactivate order ${order.orderNumber} individually.`, 409);
          }
          if (wasReleased && !willRelease) {
            const variants = await tx.productColorVariant.findMany({
              where: { id: { in: [...new Set(order.items.map((item) => item.colorVariantId))] } },
              include: { product: true },
            });
            for (const variant of variants) {
              if (!variant.isAvailable || !variant.product.isPublished || variant.product.isArchived) {
                throw new BulkStatusError(`${variant.product.nameEn} (${variant.colorNameEn}) is no longer available.`);
              }
            }
          }

          // Re-reserve pieces when reactivating; put them back only when the order is newly released
          // and the admin chose to restock. Moving between released statuses moves no stock.
          const inventoryDeltas = wasReleased && !willRelease
            ? orderStockDeltas(order.items.filter(item => item.stockReserved && !item.stockRestocked), order.items, false, false)
            : willRelease && !wasReleased
              ? restockedStockDeltas([], (restockCancelledItems ?? true) ? order.items : [])
              : [];
          for (const [variantId, delta] of inventoryDeltas) {
            stockChangedVariantIds.add(variantId);
            if (delta > 0) {
              const result = await tx.productColorVariant.updateMany({
                where: { id: variantId, stock: { gte: delta } },
                data: { stock: { decrement: delta } },
              });
              if (!result.count) throw new BulkStatusError(`Insufficient stock to reactivate order ${order.orderNumber}.`, 409);
            } else {
              await tx.productColorVariant.update({
                where: { id: variantId },
                data: { stock: { increment: -delta }, restockedAt: new Date() },
              });
            }
          }
          if (!(wasReleased && willRelease)) {
            await tx.orderItem.updateMany({
              where: { orderId: id },
              data: {
                stockRestocked: willRelease ? restockCancelledItems ?? true : false,
                stockReserved: willRelease ? !(restockCancelledItems ?? true) : true,
              },
            });
          }
          await syncAdminOrderConfirmation(tx, order, orderStatus);
        }

        await tx.order.update({
          where: { id },
          data: {
            orderStatus,
            ...(autoConfirmation
              ? {
                  paymentStatus: autoConfirmation.paymentStatus,
                  verifiedDeposit: autoConfirmation.verifiedDeposit,
                  remainingDue: autoConfirmation.remainingDue,
                }
              : {}),
            ...(orderStatus === 'CANCELLED'
              ? { cancelledAt: order.cancelledAt ?? new Date(), cancellationReason: order.cancellationReason || 'Cancelled by administrator' }
              : { cancelledAt: null, cancellationReason: null }),
          },
        });
        if (autoConfirmation && order.payment) {
          await tx.payment.update({
            where: { id: order.payment.id },
            data: {
              status: autoConfirmation.paymentStatus,
              amountVerified: autoConfirmation.verifiedDeposit,
              reviewerName: session.name,
              reviewerNotes: 'Automatically confirmed when order status changed to confirmed.',
              reviewedAt: new Date(),
            },
          });
          if (order.payment.status !== 'VERIFIED') {
            await tx.paymentVerificationEvent.create({
              data: {
                paymentId: order.payment.id,
                previousStatus: order.payment.status,
                newStatus: autoConfirmation.paymentStatus,
                adminEmail: session.email,
                reason: 'Automatically confirmed when order status changed to confirmed.',
              },
            });
          }
        }

        await tx.adminAuditLog.create({
          data: {
            adminEmail: session.email,
            action: 'ORDER_STATUS_BULK_UPDATED',
            entityType: 'Order',
            entityId: id,
            detailsJson: JSON.stringify({
              orderNumber: order.orderNumber,
              previousStatus: order.orderStatus,
              newStatus: orderStatus,
            }),
          },
        });
      }
    });

    revalidatePath('/admin/orders');
    revalidatePath('/admin');
    // Storefront pages only change when stock moved; other edits leave them as they are.
    await revalidateStorefrontStock(stockChangedVariantIds);
    return NextResponse.json({ success: true, updatedCount: orderIds.length, orderIds, orderStatus, restockCancelledItems: releasesStock(orderStatus) ? restockCancelledItems ?? true : false });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update selected orders.';
    const status = error instanceof BulkStatusError ? error.status : error instanceof WhatsAppOrderError ? 409 : message.startsWith('UNAUTHORIZED') ? 401 : error instanceof SyntaxError ? 400 : 500;
    if (status === 500) console.error('Bulk order status update failed:', error);
    return NextResponse.json({ error: status === 500 ? 'Could not update selected orders. Please try again.' : message }, { status });
  }
}
