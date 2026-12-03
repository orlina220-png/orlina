import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { createNextOrderNumber, formatOrderNumber } from '../lib/order-number';

describe('order numbers', () => {
  it('formats sequential order numbers with a three-digit minimum', () => {
    expect(formatOrderNumber(1)).toBe('ORL-001');
    expect(formatOrderNumber(42)).toBe('ORL-042');
    expect(formatOrderNumber(1000)).toBe('ORL-1000');
  });

  it('increments the stored sequence atomically to create each order number', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ value: 2 }]);
    const tx = {
      $queryRaw: queryRaw,
    } as unknown as Prisma.TransactionClient;

    await expect(createNextOrderNumber(tx)).resolves.toBe('ORL-002');
    const [query] = queryRaw.mock.calls[0];
    expect(query.sql).toContain('INSERT INTO "OrderNumberSequence"');
    expect(query.sql).toContain('ON CONFLICT ("id") DO UPDATE');
    expect(query.sql).toContain('RETURNING "value"');
    expect(query.sql).toContain("'orders'");
  });

  it('surfaces an error if the database returns no sequence value', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
    } as unknown as Prisma.TransactionClient;

    await expect(createNextOrderNumber(tx)).rejects.toThrow('Failed to generate the next order number.');
  });
});
