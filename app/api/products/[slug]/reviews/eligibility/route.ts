import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '@/lib/phone';
import { prisma } from '@/lib/prisma';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

export const dynamic = 'force-dynamic';

const eligibilityInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(1).max(40),
}).strict();

interface ReviewRouteContext {
  params: Promise<{ slug: string }>;
}

function getErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';
}

export const POST = withDatabaseDiagnostics(
  'api.products.reviews.eligibility.POST',
  async function POST(request: NextRequest, { params }: ReviewRouteContext) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid review eligibility request.' }, { status: 400 });
    }

    const parsed = eligibilityInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Enter your name and a valid Egyptian mobile number.' },
        { status: 400 },
      );
    }

    if (!isValidEgyptianPhone(parsed.data.phone)) {
      return NextResponse.json(
        { error: 'Enter your name and a valid Egyptian mobile number.' },
        { status: 400 },
      );
    }

    const { slug } = await params;
    const phone = normalizeEgyptianPhone(parsed.data.phone);

    try {
      const product = await prisma.product.findFirst({
        where: { slug, isPublished: true, isArchived: false },
        select: { id: true },
      });

      if (!product) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }

      const order = await prisma.order.findFirst({
        where: {
          primaryPhone: phone,
          orderStatus: 'DELIVERED',
          items: { some: { productId: product.id } },
          reviews: { none: { productId: product.id } },
        },
        select: { id: true },
      });

      if (!order) {
        return NextResponse.json(
          { error: 'A delivered order for this product and phone number is required before reviewing.' },
          { status: 403 },
        );
      }

      return NextResponse.json({ eligible: true }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
      console.error('Product review eligibility could not be checked.', { code: getErrorCode(error) });
      return NextResponse.json(
        { error: 'Review eligibility could not be checked. Please try again.' },
        { status: 500, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
  },
);
