import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  reviewFindMany: vi.fn(),
  reviewAggregate: vi.fn(),
  productFindFirst: vi.fn(),
  orderFindFirst: vi.fn(),
  reviewCreate: vi.fn(),
  transaction: vi.fn(),
  restrictionFindMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    review: {
      findMany: mocks.reviewFindMany,
      aggregate: mocks.reviewAggregate,
    },
    $transaction: mocks.transaction,
    customerRestriction: { findMany: mocks.restrictionFindMany },
  },
}));

import { GET, POST } from '../app/api/products/[slug]/reviews/route';

const context = { params: Promise.resolve({ slug: 'everyday-tote' }) };

function request(body: string) {
  return new NextRequest('http://localhost/api/products/everyday-tote/reviews', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET ||= 'test-secret-with-at-least-thirty-two-characters';
  mocks.reviewFindMany.mockResolvedValue([]);
  mocks.restrictionFindMany.mockResolvedValue([]);
  mocks.reviewAggregate.mockResolvedValue({ _avg: { rating: null }, _count: { _all: 0 } });
  mocks.productFindFirst.mockResolvedValue({ id: 'product-1' });
  mocks.orderFindFirst.mockResolvedValue({ id: 'delivered-order-1' });
  mocks.reviewCreate.mockResolvedValue({ id: 'review-1' });
  mocks.transaction.mockImplementation((callback: (tx: unknown) => unknown) => callback({
    product: { findFirst: mocks.productFindFirst },
    order: { findFirst: mocks.orderFindFirst },
    review: { create: mocks.reviewCreate },
  }));
});

describe('product reviews API', () => {
  it('returns only actual public reviews and their aggregate', async () => {
    mocks.reviewFindMany.mockResolvedValue([{
      id: 'review-1',
      reviewerName: 'Nour',
      rating: 4,
      comment: 'Lovely quality.',
      createdAt: new Date('2026-11-14T10:00:00.000Z'),
    }]);
    mocks.reviewAggregate.mockResolvedValue({ _avg: { rating: 4 }, _count: { _all: 1 } });

    const response = await GET(
      new NextRequest('http://localhost/api/products/everyday-tote/reviews'),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, s-maxage=60, stale-while-revalidate=300');
    expect(await response.json()).toMatchObject({
      reviews: [{ id: 'review-1', reviewerName: 'Nour', rating: 4, comment: 'Lovely quality.' }],
      averageRating: 4,
      reviewCount: 1,
    });
    expect(mocks.reviewFindMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 30,
      where: { product: { is: { slug: 'everyday-tote', isPublished: true, isArchived: false } } },
    }));
  });

  it('rejects malformed or invalid submissions before querying orders', async () => {
    const malformed = await POST(request('{"rating":'), context);
    const invalid = await POST(request(JSON.stringify({
      reviewerName: 'Nour',
      phone: '555',
      rating: 6,
      comment: 'short',
    })), context);

    expect(malformed.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('requires a delivered order for this exact product and phone', async () => {
    mocks.orderFindFirst.mockResolvedValue(null);

    const response = await POST(request(JSON.stringify({
      reviewerName: 'Nour',
      phone: '01012345678',
      rating: 5,
      comment: 'A lovely everyday bag.',
    })), context);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'A delivered order for this product and phone number is required before reviewing.',
    });
    expect(mocks.orderFindFirst).toHaveBeenCalledWith({
      where: {
        primaryPhone: '01012345678',
        orderStatus: 'DELIVERED',
        items: { some: { productId: 'product-1' } },
        reviews: { none: { productId: 'product-1' } },
      },
      select: { id: true, customerName: true },
    });
    expect(mocks.reviewCreate).not.toHaveBeenCalled();
  });

  it('refuses a reviewer blocked from the whole website', async () => {
    mocks.restrictionFindMany.mockResolvedValue([{ id: 'cmi8x1k2p0000abcd1234efgh', scope: 'SITE', expiresAt: null, identifiers: [{ kind: 'PHONE' }] }]);
    const response = await POST(request(JSON.stringify({ reviewerName: 'Nour', phone: '01012345678', rating: 5, comment: 'A lovely everyday bag.' })), context);
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('normalizes the phone and creates a review without returning order details', async () => {
    const response = await POST(request(JSON.stringify({
      reviewerName: 'Nour',
      phone: '+20 10 1234 5678',
      rating: 5,
      comment: 'A lovely everyday bag.',
    })), context);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true });
    expect(mocks.orderFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ primaryPhone: '01012345678' }),
    }));
    expect(mocks.reviewCreate).toHaveBeenCalledWith({
      data: {
        productId: 'product-1',
        orderId: 'delivered-order-1',
        reviewerName: 'Nour',
        rating: 5,
        comment: 'A lovely everyday bag.',
      },
      select: { id: true },
    });
  });

  it('returns conflict when a delivered order has already reviewed the product', async () => {
    mocks.reviewCreate.mockRejectedValue({ code: 'P2002' });

    const response = await POST(request(JSON.stringify({
      reviewerName: 'Nour',
      phone: '01012345678',
      rating: 5,
      comment: 'A lovely everyday bag.',
    })), context);

    expect(response.status).toBe(409);
  });

  it('keeps database failures as server errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.productFindFirst.mockRejectedValue({ code: 'P1001' });

    const response = await POST(request(JSON.stringify({
      reviewerName: 'Nour',
      phone: '01012345678',
      rating: 5,
      comment: 'A lovely everyday bag.',
    })), context);

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith('Product review could not be submitted.', { code: 'P1001' });
  });
});
