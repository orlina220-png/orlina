import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  productFindFirst: vi.fn(),
  orderFindFirst: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    product: { findFirst: mocks.productFindFirst },
    order: { findFirst: mocks.orderFindFirst },
  },
}));

import { POST } from '../app/api/products/[slug]/reviews/eligibility/route';

const context = { params: Promise.resolve({ slug: 'everyday-tote' }) };

function request(body: string) {
  return new NextRequest('http://localhost/api/products/everyday-tote/reviews/eligibility', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.productFindFirst.mockResolvedValue({ id: 'product-1' });
  mocks.orderFindFirst.mockResolvedValue({ id: 'delivered-order-1' });
});

describe('product review eligibility API', () => {
  it('requires a valid name and phone before querying the database', async () => {
    const malformed = await POST(request('{"phone":'), context);
    const invalid = await POST(request(JSON.stringify({ name: 'N', phone: '555' })), context);

    expect(malformed.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(mocks.productFindFirst).not.toHaveBeenCalled();
    expect(mocks.orderFindFirst).not.toHaveBeenCalled();
  });

  it('opens eligibility only for an unreviewed delivered order containing the product', async () => {
    const response = await POST(request(JSON.stringify({
      name: 'Nour',
      phone: '+20 10 1234 5678',
    })), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ eligible: true });
    expect(mocks.orderFindFirst).toHaveBeenCalledWith({
      where: {
        primaryPhone: '01012345678',
        orderStatus: 'DELIVERED',
        items: { some: { productId: 'product-1' } },
        reviews: { none: { productId: 'product-1' } },
      },
      select: { id: true },
    });
  });

  it('keeps the review form closed when no delivered order matches', async () => {
    mocks.orderFindFirst.mockResolvedValue(null);

    const response = await POST(request(JSON.stringify({
      name: 'Nour',
      phone: '01012345678',
    })), context);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'A delivered order for this product and phone number is required before reviewing.',
    });
  });

  it('returns a server error when the database check fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.productFindFirst.mockRejectedValue({ code: 'P1001' });

    const response = await POST(request(JSON.stringify({
      name: 'Nour',
      phone: '01012345678',
    })), context);

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith(
      'Product review eligibility could not be checked.',
      { code: 'P1001' },
    );
    log.mockRestore();
  });
});
