import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '@/lib/phone';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { readDeviceId, trustedClientIp } from '@/lib/request-identity';
import { CUSTOMER_RESTRICTED_MESSAGE } from '@/lib/restrictions/policy';
import { buildSubject, checkRestrictions, RestrictionCheckUnavailableError } from '@/lib/restrictions/enforcement';

export const dynamic = 'force-dynamic';

const reviewInputSchema = z.object({
  reviewerName: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().min(1).max(40),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(8).max(1200),
}).strict();

interface ReviewRouteContext {
  params: Promise<{ slug: string }>;
}

function getErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';
}

export const GET = withDatabaseDiagnostics(
  'api.products.reviews.GET',
  async function GET(_request: NextRequest, { params }: ReviewRouteContext) {
    const { slug } = await params;
    const productWhere = {
      product: { is: { slug, isPublished: true, isArchived: false } },
    };

    try {
      const [reviews, stats] = await Promise.all([
        prisma.review.findMany({
          where: productWhere,
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: { id: true, reviewerName: true, rating: true, comment: true, createdAt: true },
        }),
        prisma.review.aggregate({
          where: productWhere,
          _avg: { rating: true },
          _count: { _all: true },
        }),
      ]);

      return NextResponse.json(
        {
          reviews,
          averageRating: stats._avg.rating ?? 0,
          reviewCount: stats._count._all,
        },
        // Public data, same for every visitor: let Vercel's CDN serve it instead of a function run per page view.
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
      );
    } catch (error) {
      console.error('Product reviews could not be loaded.', { code: getErrorCode(error) });
      return NextResponse.json(
        { error: 'Reviews are temporarily unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
  },
);

export const POST = withDatabaseDiagnostics(
  'api.products.reviews.POST',
  async function POST(request: NextRequest, { params }: ReviewRouteContext) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid review.' }, { status: 400 });
    }

    const parsed = reviewInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Enter your name, a valid Egyptian mobile number, a 1–5 star rating, and a review of at least 8 characters.' },
        { status: 400 },
      );
    }

    if (!isValidEgyptianPhone(parsed.data.phone)) {
      return NextResponse.json(
        { error: 'Enter your name, a valid Egyptian mobile number, a 1–5 star rating, and a review of at least 8 characters.' },
        { status: 400 },
      );
    }

    const { slug } = await params;
    const phone = normalizeEgyptianPhone(parsed.data.phone);

    // A visitor blocked from the whole website cannot post reviews either (an order-only block can).
    try {
      const restriction = await checkRestrictions(buildSubject({ phones: [phone], deviceId: readDeviceId(request), ip: trustedClientIp(request.headers) }), ['SITE']);
      if (restriction.matches.length) {
        return NextResponse.json({ error: CUSTOMER_RESTRICTED_MESSAGE }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
      }
    } catch (error) {
      if (error instanceof RestrictionCheckUnavailableError) {
        return NextResponse.json({ error: 'Reviews are temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
      }
      throw error;
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const product = await tx.product.findFirst({
          where: { slug, isPublished: true, isArchived: false },
          select: { id: true },
        });

        if (!product) return 'product_not_found' as const;

        const order = await tx.order.findFirst({
          where: {
            primaryPhone: phone,
            orderStatus: 'DELIVERED',
            items: { some: { productId: product.id } },
            reviews: { none: { productId: product.id } },
          },
          select: { id: true, customerName: true },
        });

        if (!order) return 'delivered_order_required' as const;

        await tx.review.create({
          data: {
            productId: product.id,
            orderId: order.id,
            reviewerName: parsed.data.reviewerName?.trim() || order.customerName?.trim() || 'Verified Customer',
            rating: parsed.data.rating,
            comment: parsed.data.comment,
          },
          select: { id: true },
        });

        return 'created' as const;
      });

      if (result === 'product_not_found') {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }

      if (result === 'delivered_order_required') {
        return NextResponse.json(
          { error: 'A delivered order for this product and phone number is required before reviewing.' },
          { status: 403 },
        );
      }

      return NextResponse.json({ success: true }, { status: 201 });
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'P2002') {
        return NextResponse.json(
          { error: 'This delivered order has already reviewed this product.' },
          { status: 409 },
        );
      }

      console.error('Product review could not be submitted.', { code });
      return NextResponse.json(
        { error: 'Your review could not be submitted. Please try again.' },
        { status: 500 },
      );
    }
  },
);
