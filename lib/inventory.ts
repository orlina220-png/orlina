import { prisma } from './prisma';
import type { DbTransaction } from './prisma';
import { restockedStockDeltas } from './order-editor';

export type DbClient = DbTransaction;

/** A requested colour is sold out or unavailable; the customer should review the cart (HTTP 409). */
export class InventoryUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryUnavailableError';
  }
}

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
  tx: DbClient,
  source?: 'validated-quote',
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

  // Checkout quotes already validate the same rows before passing them to this function.
  const variants = source === 'validated-quote' ? [] : await tx.productColorVariant.findMany({
    where: { id: { in: [...quantityMap.keys()] } },
    select: { id: true, colorNameEn: true, stock: true, isAvailable: true,
      product: { select: { nameEn: true, isPublished: true, isArchived: true } } },
  });

  const variantMap = new Map(variants.map((v) => [v.id, v]));

  // Validate each item using the in-memory map
  for (const item of source === 'validated-quote' ? [] : items) {
    const variant = variantMap.get(item.colorVariantId);

    if (!variant) {
      throw new Error(`Color variant not found.`);
    }

    if (!variant.isAvailable || !variant.product.isPublished || variant.product.isArchived) {
      throw new InventoryUnavailableError(`The product "${variant.product.nameEn}" in color "${variant.colorNameEn}" is currently unavailable.`);
    }

    const totalRequired = quantityMap.get(item.colorVariantId) ?? item.quantity;
    if (variant.stock < totalRequired) {
      throw new InventoryUnavailableError(
        `Insufficient inventory for "${variant.product.nameEn}" (${variant.colorNameEn}). Available: ${variant.stock}, requested: ${totalRequired}.`
      );
    }
  }

  // Atomic decrement per unique variant with row-level stock guard
  for (const variantId of [...quantityMap.keys()].sort()) {
    const quantity = quantityMap.get(variantId)!;
    const result = await tx.productColorVariant.updateMany({
      where: {
        id: variantId,
        stock: { gte: quantity },
        isAvailable: true,
        product: { isPublished: true, isArchived: false },
      },
      data: {
        stock: {
          decrement: quantity,
        },
      },
    });

    if (result.count === 0) {
      const variant = variantMap.get(variantId);
      throw new InventoryUnavailableError(
        `Insufficient inventory for "${variant?.product.nameEn ?? 'Product'}" (${variant?.colorNameEn ?? 'Color'}). Available stock has changed.`
      );
    }
  }
}

export async function restoreStockForOrder(
  orderId: string,
  reason: string,
  tx?: DbClient,
): Promise<string[] | false> {
  if (!tx) return prisma.$transaction(transaction => restoreStockForOrder(orderId, reason, transaction));
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order) {
    throw new Error(`Order ${orderId} not found.`);
  }

  if (!['PENDING', 'CONFIRMED'].includes(order.orderStatus)) return false;
  const now = new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1));
  const claim = await tx.order.updateMany({
    where: { id: orderId, updatedAt: order.updatedAt, orderStatus: order.orderStatus },
    data: {
      orderStatus: 'CANCELLED',
      cancelledAt: now,
      cancellationReason: reason,
      updatedAt: now,
    },
  });
  if (claim.count !== 1) return false;

  const held = order.items.filter(item => item.stockReserved);
  const deltas = restockedStockDeltas([], held).sort(([a], [b]) => a.localeCompare(b));
  for (const [variantId, delta] of deltas) {
    await tx.productColorVariant.update({ where: { id: variantId }, data: { stock: { increment: -delta }, restockedAt: now } });
  }
  if (held.length) {
    await tx.orderItem.updateMany({
      where: { orderId, id: { in: held.map(item => item.id) } },
      data: { stockReserved: false, stockRestocked: true },
    });
  }

  return deltas.map(([variantId]) => variantId);
}
