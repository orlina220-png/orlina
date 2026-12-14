import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { roundEgp } from '@/lib/money';
import { DELIVERY_TIME_AR, DELIVERY_TIME_EN } from '@/lib/delivery-time';
import { CHECKOUT_SHIPPING_TAG, invalidatePublicData } from '@/lib/public-cache';

const governorateSchema = z.object({
  id: z.string().min(1),
  shippingFee: z.number().finite().min(0).max(100000),
  isActive: z.boolean(),
  requiresShippingPrepayment: z.boolean().optional(),
}).strict();

const createGovernorateSchema = z.object({
  code: z.string().trim().toLowerCase().min(2).max(50).regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/),
  nameEn: z.string().trim().min(2).max(100),
  nameAr: z.string().trim().min(2).max(100),
  shippingFee: z.number().finite().min(0).max(100000),
}).strict();

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const governorates = await prisma.shippingGovernorate.findMany({
      orderBy: { displayOrder: 'asc' },
    });
    return NextResponse.json({
      governorates: governorates.map((governorate) => ({
        ...governorate,
        estimatedDaysEn: governorate.estimatedDaysEn || DELIVERY_TIME_EN,
        estimatedDaysAr: governorate.estimatedDaysAr || DELIVERY_TIME_AR,
      })),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Shipping governorates fetch failed:', error);
    return NextResponse.json({ error: 'Could not load shipping settings.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }
    const parsed = z.object({ governorates: z.array(governorateSchema) }).strict().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Shipping changes are invalid. Check the fee and delivery estimates.' }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      for (const governorate of parsed.data.governorates) {
        await tx.shippingGovernorate.update({
          where: { id: governorate.id },
          data: {
            shippingFee: roundEgp(governorate.shippingFee),
            isActive: governorate.isActive,
            ...(governorate.requiresShippingPrepayment === undefined ? {} : { requiresShippingPrepayment: governorate.requiresShippingPrepayment }),
            estimatedDaysEn: DELIVERY_TIME_EN,
            estimatedDaysAr: DELIVERY_TIME_AR,
          },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'SHIPPING_FEES_UPDATED',
          entityType: 'ShippingGovernorate',
          detailsJson: JSON.stringify({
            count: parsed.data.governorates.length,
            shippingPrepaymentIds: parsed.data.governorates.filter((governorate) => governorate.requiresShippingPrepayment).map((governorate) => governorate.id),
          }),
        },
      });
    });

    invalidatePublicData(CHECKOUT_SHIPPING_TAG);
    return NextResponse.json({ success: true, message: 'Shipping settings updated' });
  } catch (error) {
    console.error('Shipping update error:', error);
    return NextResponse.json({ error: 'Failed to save shipping changes.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }
    const parsed = createGovernorateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter a valid unique code, both names, and a non-negative delivery fee.' }, { status: 400 });
    }

    const governorate = await prisma.$transaction(async (tx) => {
      const last = await tx.shippingGovernorate.findFirst({ orderBy: { displayOrder: 'desc' } });
      const created = await tx.shippingGovernorate.create({
        data: {
          ...parsed.data,
          shippingFee: roundEgp(parsed.data.shippingFee),
          estimatedDaysEn: DELIVERY_TIME_EN,
          estimatedDaysAr: DELIVERY_TIME_AR,
          isActive: true,
          displayOrder: (last?.displayOrder ?? 0) + 1,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'SHIPPING_GOVERNORATE_CREATED',
          entityType: 'ShippingGovernorate',
          entityId: created.id,
          detailsJson: JSON.stringify({ code: created.code, nameEn: created.nameEn, nameAr: created.nameAr }),
        },
      });
      return created;
    });

    invalidatePublicData(CHECKOUT_SHIPPING_TAG);
    return NextResponse.json({ success: true, governorate }, { status: 201 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'A governorate with this code already exists.' }, { status: 409 });
    }
    console.error('Shipping governorate creation failed:', error);
    return NextResponse.json({ error: 'Could not add the governorate.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const id = request.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Governorate id is required.' }, { status: 400 });

    const deleted = await prisma.$transaction(async (tx) => {
      const governorate = await tx.shippingGovernorate.findUnique({ where: { id } });
      if (!governorate) return false;

      await tx.shippingGovernorate.delete({ where: { id } });
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'SHIPPING_GOVERNORATE_DELETED',
          entityType: 'ShippingGovernorate',
          entityId: id,
          detailsJson: JSON.stringify({ code: governorate.code, nameEn: governorate.nameEn, nameAr: governorate.nameAr }),
        },
      });
      return true;
    });

    if (!deleted) return NextResponse.json({ error: 'Governorate not found.' }, { status: 404 });
    invalidatePublicData(CHECKOUT_SHIPPING_TAG);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Shipping governorate deletion failed:', error);
    return NextResponse.json({ error: 'Could not remove the governorate.' }, { status: 500 });
  }
}
