import { describe, expect, it, vi } from 'vitest';
import { decrementStockForOrder, InventoryUnavailableError, restoreStockForOrder } from '../lib/inventory';
import type { DbClient } from '../lib/inventory';

describe('decrementStockForOrder', () => {
  it('rejects non-positive quantities', async () => {
    const tx = {} as DbClient;
    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 0 }], tx)
    ).rejects.toThrow('Invalid item quantity.');
    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: -2 }], tx)
    ).rejects.toThrow('Invalid item quantity.');
  });

  it('handles empty items array gracefully without querying database', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn(),
        update: vi.fn(),
      },
    } as unknown as DbClient;
    await decrementStockForOrder([], tx);
    expect(tx.productColorVariant.findMany).not.toHaveBeenCalled();
    expect(tx.productColorVariant.update).not.toHaveBeenCalled();
  });

  it('throws an error if a variant is not found in database', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as DbClient;

    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 1 }], tx)
    ).rejects.toThrow('Color variant not found.');
  });

  it('throws an error if a variant or product is unavailable or archived', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'v1',
            colorNameEn: 'Burgundy',
            isAvailable: false,
            stock: 10,
            product: { nameEn: 'Clara Bag', isPublished: true, isArchived: false },
          },
        ]),
      },
    } as unknown as DbClient;

    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 1 }], tx)
    ).rejects.toThrow('The product "Clara Bag" in color "Burgundy" is currently unavailable.');
  });

  it('throws an error if requested stock exceeds available stock', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'v1',
            colorNameEn: 'Burgundy',
            isAvailable: true,
            stock: 3,
            product: { nameEn: 'Clara Bag', isPublished: true, isArchived: false },
          },
        ]),
      },
    } as unknown as DbClient;

    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 5 }], tx)
    ).rejects.toThrow('Insufficient inventory for "Clara Bag" (Burgundy). Available: 3, requested: 5.');
    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 5 }], tx)
    ).rejects.toBeInstanceOf(InventoryUnavailableError);
  });

  it('correctly aggregates duplicate line items for the same variant and checks total quantity', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'v1',
            colorNameEn: 'Burgundy',
            isAvailable: true,
            stock: 3,
            product: { nameEn: 'Clara Bag', isPublished: true, isArchived: false },
          },
        ]),
      },
    } as unknown as DbClient;

    // Line 1 asks for 2, Line 2 asks for 2. Total 4 > stock 3.
    await expect(
      decrementStockForOrder(
        [
          { productId: 'p1', colorVariantId: 'v1', quantity: 2 },
          { productId: 'p1', colorVariantId: 'v1', quantity: 2 },
        ],
        tx
      )
    ).rejects.toThrow('Insufficient inventory for "Clara Bag" (Burgundy). Available: 3, requested: 4.');
  });

  it('batch fetches all variants in 1 findMany query and decrements atomically with stock guard', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'v1',
            colorNameEn: 'Burgundy',
            isAvailable: true,
            stock: 10,
            product: { nameEn: 'Clara Bag', isPublished: true, isArchived: false },
          },
          {
            id: 'v2',
            colorNameEn: 'Noir',
            isAvailable: true,
            stock: 8,
            product: { nameEn: 'Lumi Tote', isPublished: true, isArchived: false },
          },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    } as unknown as DbClient;

    await decrementStockForOrder(
      [
        { productId: 'p1', colorVariantId: 'v1', quantity: 2 },
        { productId: 'p2', colorVariantId: 'v2', quantity: 3 },
      ],
      tx
    );

    // Exactly 1 batch findMany query
    expect(tx.productColorVariant.findMany).toHaveBeenCalledTimes(1);
    expect(tx.productColorVariant.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['v1', 'v2'] } },
      select: { id: true, colorNameEn: true, stock: true, isAvailable: true,
        product: { select: { nameEn: true, isPublished: true, isArchived: true } } },
    });

    // Exactly 2 guarded atomic updates
    expect(tx.productColorVariant.updateMany).toHaveBeenCalledTimes(2);
    expect(tx.productColorVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', stock: { gte: 2 }, isAvailable: true, product: { isPublished: true, isArchived: false } },
      data: { stock: { decrement: 2 } },
    });
    expect(tx.productColorVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v2', stock: { gte: 3 }, isAvailable: true, product: { isPublished: true, isArchived: false } },
      data: { stock: { decrement: 3 } },
    });
  });

  it('uses the transactional quote without reading the inventory again', async () => {
    const findMany = vi.fn();
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const tx = { productColorVariant: { findMany, updateMany } } as unknown as DbClient;

    await expect(decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 1 }], tx, 'validated-quote'))
      .rejects.toBeInstanceOf(InventoryUnavailableError);
    expect(findMany).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', stock: { gte: 1 }, isAvailable: true, product: { isPublished: true, isArchived: false } },
      data: { stock: { decrement: 1 } },
    });
  });

  it('detects concurrent stock depletion during decrement and rejects with error', async () => {
    const tx = {
      productColorVariant: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'v1',
            colorNameEn: 'Burgundy',
            isAvailable: true,
            stock: 5,
            product: { nameEn: 'Clara Bag', isPublished: true, isArchived: false },
          },
        ]),
        // Simulate concurrent update claiming the stock
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    } as unknown as DbClient;

    await expect(
      decrementStockForOrder([{ productId: 'p1', colorVariantId: 'v1', quantity: 3 }], tx)
    ).rejects.toThrow('Insufficient inventory for "Clara Bag" (Burgundy). Available stock has changed.');
  });
});

describe('restoreStockForOrder', () => {
  it('throws error if order does not exist', async () => {
    const tx = {
      order: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as unknown as DbClient;

    await expect(restoreStockForOrder('order-1', 'Cancelled by admin', tx)).rejects.toThrow(
      'Order order-1 not found.'
    );
  });

  it('is idempotent: returns false if order was already cancelled', async () => {
    const tx = {
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'order-1',
          orderStatus: 'CANCELLED',
          cancelledAt: new Date(),
          items: [{ colorVariantId: 'v1', quantity: 2 }],
        }),
      },
      productColorVariant: {
        update: vi.fn(),
      },
    } as unknown as DbClient;

    const restored = await restoreStockForOrder('order-1', 'Cancelled again', tx);
    expect(restored).toBe(false);
    expect(tx.productColorVariant.update).not.toHaveBeenCalled();
  });

  it('consolidates duplicate items and restores stock for active order', async () => {
    const tx = {
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'order-1',
          orderStatus: 'CONFIRMED',
          cancelledAt: null,
          updatedAt: new Date(),
          items: [
            { id: 'i1', colorVariantId: 'v1', quantity: 2, stockReserved: true, stockRestocked: false },
            { id: 'i2', colorVariantId: 'v1', quantity: 1, stockReserved: true, stockRestocked: false },
            { id: 'i3', colorVariantId: 'v2', quantity: 3, stockReserved: true, stockRestocked: false },
            { id: 'i4', colorVariantId: 'v3', quantity: 4, stockReserved: false, stockRestocked: true },
          ],
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      orderItem: { updateMany: vi.fn() },
      productColorVariant: {
        update: vi.fn().mockResolvedValue({}),
      },
    } as unknown as DbClient;

    const restored = await restoreStockForOrder('order-1', 'Customer requested cancellation', tx);
    expect(restored).toEqual(['v1', 'v2']);

    // Consolidated: v1 has 2 + 1 = 3, v2 has 3
    expect(tx.productColorVariant.update).toHaveBeenCalledTimes(2);
    expect(tx.productColorVariant.update).toHaveBeenCalledWith({
      where: { id: 'v1' },
      data: { stock: { increment: 3 }, restockedAt: expect.any(Date) },
    });
    expect(tx.productColorVariant.update).toHaveBeenCalledWith({
      where: { id: 'v2' },
      data: { stock: { increment: 3 }, restockedAt: expect.any(Date) },
    });

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', updatedAt: expect.any(Date), orderStatus: 'CONFIRMED' },
      data: {
        orderStatus: 'CANCELLED',
        updatedAt: expect.any(Date),
        cancelledAt: expect.any(Date),
        cancellationReason: 'Customer requested cancellation',
      },
    });
    expect(tx.orderItem.updateMany).toHaveBeenCalledWith({
      where: { orderId: 'order-1', id: { in: ['i1', 'i2', 'i3'] } }, data: { stockReserved: false, stockRestocked: true },
    });
  });
});
