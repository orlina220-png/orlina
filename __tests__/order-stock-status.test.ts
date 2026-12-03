import { describe, expect, it } from 'vitest';
import { releasesStock, restockCopy, STOCK_RELEASED_STATUSES } from '@/lib/order-stock-status';

describe('order statuses that release stock', () => {
  it('treats cancelled, returned and refunded orders as no longer holding their pieces', () => {
    expect(STOCK_RELEASED_STATUSES).toEqual(['CANCELLED', 'RETURNED', 'REFUNDED']);
    for (const status of ['CANCELLED', 'RETURNED', 'REFUNDED']) expect(releasesStock(status)).toBe(true);
    for (const status of ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', undefined, null]) expect(releasesStock(status)).toBe(false);
  });

  it('asks the returned-order question in plain words', () => {
    const copy = restockCopy('RETURNED');
    expect(copy.title).toBe('Return Items to Stock?');
    expect(copy.message).toContain('marked returned');
    expect(copy.done(true)).toBe('marked returned and items returned to stock');
    expect(copy.done(false)).toContain('can be restocked from Products');
    expect(restockCopy('RETURNED', 3)).toMatchObject({ title: 'Return Items to Stock?', message: expect.stringContaining('orders are marked returned') });
    expect(restockCopy('CANCELLED').title).toBe('Restock Order Items?');
  });
});
