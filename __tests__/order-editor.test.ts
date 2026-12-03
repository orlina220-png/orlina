import { describe, expect, it } from 'vitest';
import { autoConfirmDepositOnOrderConfirmation, orderEditSchema, orderStockDeltas, orderTotals, restockedStockDeltas } from '../lib/order-editor';

describe('order editing inventory', () => {
  const line = (colorVariantId: string, quantity: number) => ({ colorVariantId, quantity });
  it('aggregates repeated variants when adding, replacing and removing rows', () => {
    expect(orderStockDeltas([line('rose', 2), line('rose', 1), line('blue', 3)], [line('rose', 5), line('white', 2)], false, false)).toEqual([['rose', 2], ['blue', -3], ['white', 2]]);
  });
  it('returns only the original reserved quantities when cancelling edited items', () => {
    expect(orderStockDeltas([line('rose', 2)], [line('blue', 4)], false, true)).toEqual([['rose', -2]]);
  });
  it('does not restore cancelled stock twice or reserve stock for cancelled edits', () => {
    expect(orderStockDeltas([line('rose', 2)], [line('blue', 4)], true, true)).toEqual([]);
  });
  it('reserves the current lines when reactivating a cancelled order', () => {
    expect(orderStockDeltas([line('rose', 2)], [line('blue', 4)], true, false)).toEqual([['blue', 4]]);
  });
  it('calculates inventory changes for optional restocking', () => {
    expect(restockedStockDeltas([], [line('rose', 2)])).toEqual([['rose', -2]]);
    expect(restockedStockDeltas([line('rose', 2)], [])).toEqual([['rose', 2]]);
    expect(restockedStockDeltas([line('rose', 2)], [line('rose', 3)])).toEqual([['rose', -1]]);
  });
});
describe('order editing totals and validation', () => {
  it('calculates line totals, discount, shipping and verified deposits with currency precision', () => {
    expect(orderTotals([{ unitPrice: 19.95, quantity: 3 }, { unitPrice: 100, quantity: 2 }], 80, 25, 100)).toEqual({ subtotal: 259.85, finalTotal: 314.85, remainingDue: 214.85 });
  });
  it('does not produce negative balances when discounts or deposits exceed the order', () => {
    expect(orderTotals([{ unitPrice: 100, quantity: 1 }], 80, 120, 100)).toEqual({ subtotal: 100, finalTotal: 80, remainingDue: 0 });
  });
  it('confirms a submitted deposit when the order is confirmed and recalculates the balance', () => {
    expect(autoConfirmDepositOnOrderConfirmation({
      previousOrderStatus: 'PENDING',
      nextOrderStatus: 'CONFIRMED',
      paymentStatus: 'PENDING_REVIEW',
      amountClaimed: 65,
      finalTotal: 565,
    })).toEqual({ paymentStatus: 'VERIFIED', verifiedDeposit: 65, remainingDue: 500 });
  });
  it('does not confirm a deposit without a submitted amount or after a prior rejection', () => {
    const base = {
      previousOrderStatus: 'PENDING',
      nextOrderStatus: 'CONFIRMED',
      paymentStatus: 'PENDING',
      amountClaimed: 65,
      finalTotal: 565,
    };
    expect(autoConfirmDepositOnOrderConfirmation({ ...base, amountClaimed: 0 })).toBeNull();
    expect(autoConfirmDepositOnOrderConfirmation({ ...base, paymentStatus: 'REJECTED' })).toBeNull();
  });
  it('keeps partial status updates supported', () => {
    expect(orderEditSchema.parse({ orderStatus: 'CONFIRMED' })).toEqual({ orderStatus: 'CONFIRMED' });
  });
  it('rejects empty orders, fractional quantities, negative and non-finite prices', () => {
    expect(orderEditSchema.safeParse({ items: [] }).success).toBe(false);
    for (const change of [{ quantity: 1.5 }, { quantity: 0 }, { unitPrice: -1 }, { unitPrice: Infinity }, { unitPrice: NaN }]) {
      expect(orderEditSchema.safeParse({ items: [{ productId: 'product', colorVariantId: 'variant', quantity: 1, unitPrice: 200, ...change }] }).success).toBe(false);
    }
  });
});
