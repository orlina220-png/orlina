import { beforeEach, describe, expect, it, vi } from 'vitest';
import TrackOrderPage from '@/app/track/page';

const order = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { order } }));

const render = (query: Record<string, string>) => TrackOrderPage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  vi.resetAllMocks();
  order.findFirst.mockResolvedValue(null);
  order.findUnique.mockResolvedValue(null);
});

describe('order tracking privacy', () => {
  it('rejects incomplete phone numbers without accessing order data', async () => {
    await render({ order: 'ORL-TEST', phone: ' ' });
    expect(order.findFirst).not.toHaveBeenCalled();
    expect(order.findUnique).not.toHaveBeenCalled();
  });

  it('rejects oversized credentials and asks only for proof metadata on a token lookup', async () => {
    await render({ order: 'ORL-TEST', token: 'a'.repeat(500), phone: '01001234567' });
    expect(order.findFirst).not.toHaveBeenCalled();
    await render({ order: 'ORL-TEST', token: 'valid-format' });
    const { select } = order.findFirst.mock.calls[0][0];
    expect(select.payment.select).toEqual({ amountClaimed: true, proof: { select: { id: true } } });
    expect(select).not.toHaveProperty('email');
  });

  it('uses the full normalized number for the lookup', async () => {
    await render({ order: 'ORL-TEST', phone: '+20 100 123 4567' });
    expect(order.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { orderNumber: 'ORL-TEST', primaryPhone: '01001234567' },
    }));
  });

  it('checks a legacy formatted number by exact match before loading order details', async () => {
    order.findUnique.mockResolvedValue({ primaryPhone: '+20 100 123 4567' });
    await render({ order: 'ORL-TEST', phone: '01001234567' });
    expect(order.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { orderNumber: 'ORL-TEST', primaryPhone: '+20 100 123 4567' },
    }));
  });
});
