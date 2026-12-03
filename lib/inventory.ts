import { prisma } from './prisma';
import type { DbTransaction } from './prisma';

export type DbClient = DbTransaction;

export interface OrderItemStockRequest {
  productId: string;
  colorVariantId: string;
  quantity: number;
}

/**
 * Validates availability and decrements stock atomically within a database transaction.
 * Throws an informative error if any variant does not have sufficient inventory.
 */
export async function decrementStockForOrder(
  items: OrderItemStockRequest[],
  tx: DbClient
): Promise<void> {
  if (!items.length) return;

  for (const item of items) {
    if (item.quantity <= 0) {
      throw new Error('Invalid item quantity.');
    }
  }

  // Aggregate requested quantities per unique variant ID
  const quantityMap = new Map<string, number>();
  for (const item of items) {
    quantityMap.set(item.colorVariantId, (quantityMap.get(item.colorVariantId) || 0) + item.quantity);
  }

  // Batch-fetch all required variants in a single query instead of N sequential findUnique queries
  const variantIds = Array.from(quantityMap.keys());
  const variants = await tx.productColorVariant.findMany({
    where: { id: { in: variantIds } },
    include: { product: true },
  });

  const variantMap = new Map(variants.map((v) => [v.id, v]));

  // Validate each item using the in-memory map
  for (const item of items) {
    const variant = variantMap.get(item.colorVariantId);

    if (!variant) {
      throw new Error(`Color variant not found.`);
    }

    if (!variant.isAvailable || !variant.product.isPublished || variant.product.isArchived) {
      throw new Error(`The product "${variant.product.nameEn}" in color "${variant.colorNameEn}" is currently unavailable.`);
    }

    const totalRequired = quantityMap.get(item.colorVariantId) ?? item.quantity;
    if (variant.stock < totalRequired) {
      throw new Error(
        `Insufficient inventory for "${variant.product.nameEn}" (${variant.colorNameEn}). Available: ${variant.stock}, requested: ${totalRequired}.`
      );
    }
  }

  // Atomic decrement per unique variant with row-level stock guard
  for (const [variantId, quantity] of quantityMap.entries()) {
    const result = await tx.productColorVariant.updateMany({
      where: {
        id: variantId,
        stock: { gte: quantity },
      },
      data: {
        stock: {
          decrement: quantity,
        },
      },
    });

    if (result.count === 0) {
      const variant = variantMap.get(variantId);
      throw new Error(
        `Insufficient inventory for "${variant?.product.nameEn ?? 'Product'}" (${variant?.colorNameEn ?? 'Color'}). Available stock has changed.`
      );
    }
  }
}

/**
 * Idempotently restores inventory when an order is cancelled or rejected.
 * Protects against double-restoration by checking whether the order has already been marked cancelled.
 */
export async function restoreStockForOrder(
  orderId: string,
  reason: string,
  tx: DbClient = prisma
): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order) {
    throw new Error(`Order ${orderId} not found.`);
  }

  // Idempotency check: if order was already cancelled, do NOT restore stock again
  if (order.orderStatus === 'CANCELLED' && order.cancelledAt) {
    return false; // Already restored
  }

  // Aggregate increments per unique variant ID
  const incrementMap = new Map<string, number>();
  for (const item of order.items) {
    incrementMap.set(item.colorVariantId, (incrementMap.get(item.colorVariantId) || 0) + item.quantity);
  }

  // Restore inventory for each unique variant
  for (const [variantId, quantity] of incrementMap.entries()) {
    await tx.productColorVariant.update({
      where: { id: variantId },
      data: {
        stock: {
          increment: quantity,
        },
      },
    });
  }

  // Mark order as cancelled with timestamp and reason
  await tx.order.update({
    where: { id: orderId },
    data: {
      orderStatus: 'CANCELLED',
      cancelledAt: new Date(),
      cancellationReason: reason,
    },
  });

  return true;
}
