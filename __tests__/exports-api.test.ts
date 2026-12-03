import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ session: vi.fn(), orders: vi.fn(), generate: vi.fn() }));
vi.mock('@/lib/auth', () => ({ getAdminSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { order: { findMany: mocks.orders } } }));
vi.mock('@/lib/excel', () => ({ generateOrdersExcelWorkbook: mocks.generate }));
import { GET } from '../app/api/orders/export/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ email: 'admin' });
  mocks.orders.mockResolvedValue([]);
  mocks.generate.mockResolvedValue(Buffer.from('xlsx'));
});

describe('order report filters', () => {
  it('includes the entire selected Cairo end date', async () => {
    const response = await GET(new NextRequest('http://localhost/api/orders/export?status=SHIPPED&from=2025-07-15&to=2025-07-15'));
    expect(response.status).toBe(200);
    expect(mocks.orders).toHaveBeenCalledWith(expect.objectContaining({ where: { orderStatus: 'SHIPPED', createdAt: { gte: new Date('2025-07-14T21:00:00Z'), lt: new Date('2025-07-15T21:00:00Z') } } }));
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
  it('rejects invalid and reversed date ranges before querying orders', async () => {
    for (const query of ['from=2025-02-30', 'from=2025-07-16&to=2025-07-15', 'status=UNKNOWN']) {
      expect((await GET(new NextRequest(`http://localhost/api/orders/export?${query}`))).status).toBe(400);
    }
    expect(mocks.orders).not.toHaveBeenCalled();
  });
  it('does not expose order data without authentication', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await GET(new NextRequest('http://localhost/api/orders/export'))).status).toBe(401);
    expect(mocks.orders).not.toHaveBeenCalled();
  });

  it('iterates through multiple batches via cursor pagination until all orders are gathered', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: `ord-${i}`, createdAt: new Date() }));
    const page2 = [{ id: 'ord-1000', createdAt: new Date() }];

    mocks.orders
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    const response = await GET(new NextRequest('http://localhost/api/orders/export'));
    expect(response.status).toBe(200);
    expect(mocks.orders).toHaveBeenCalledTimes(2);
    expect(mocks.orders).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        cursor: { id: 'ord-999' },
        skip: 1,
        take: 1000,
      })
    );
    expect(mocks.generate).toHaveBeenCalledWith(expect.arrayContaining([...page1, ...page2]), expect.objectContaining({ scope: 'All statuses · All dates' }));
  });

  it('exports only the orders ticked in the admin', async () => {
    const response = await GET(new NextRequest('http://localhost/api/orders/export?ids=ord-2,ord-1,ord-2,bad%20id'));
    expect(response.status).toBe(200);
    expect(mocks.orders).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['ord-2', 'ord-1'] } } }));
    expect(mocks.generate).toHaveBeenCalledWith([], expect.objectContaining({ scope: '2 selected orders', siteUrl: 'http://localhost' }));
    expect(response.headers.get('Content-Disposition')).toMatch(/filename="ORLINA-Orders-2-selected-\d{4}-\d{2}-\d{2}\.xlsx"/);
  });

  it('rejects an empty selection', async () => {
    expect((await GET(new NextRequest('http://localhost/api/orders/export?ids=,'))).status).toBe(400);
    expect(mocks.orders).not.toHaveBeenCalled();
  });

  it('rejects safely with HTTP 400 when matching orders exceed MAX_EXPORT_ORDERS limit', async () => {
    // 11 batches of 1000 orders = 11,000 orders (> 10,000)
    const batch = Array.from({ length: 1000 }, (_, i) => ({ id: `ord-${i}`, createdAt: new Date() }));
    mocks.orders.mockResolvedValue(batch);

    const response = await GET(new NextRequest('http://localhost/api/orders/export'));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('Export exceeds the safe limit of 10,000 orders');
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
