import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { revalidateStoreCatalog } from '@/lib/catalog-cache';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const categorySchema = z.object({
  nameEn: z.string().trim().min(2).max(100).optional(),
  nameAr: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
}).strict().refine((data) => (
  Object.keys(data).length > 0
  && ((data.nameEn === undefined && data.nameAr === undefined)
    || (data.nameEn !== undefined && data.nameAr !== undefined))
));

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter valid English and Arabic category names.' }, { status: 400 });
  }

  const { id } = await params;
  try {
    const category = await prisma.$transaction(async (tx) => {
      const existing = await tx.category.findUnique({ where: { id } });
      if (!existing) return null;

      const updated = await tx.category.update({ where: { id }, data: parsed.data });
      const action = parsed.data.isActive !== undefined && parsed.data.nameEn === undefined
        ? 'CATEGORY_STATUS_UPDATED'
        : 'CATEGORY_UPDATED';
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action,
          entityType: 'Category',
          entityId: id,
          detailsJson: JSON.stringify({
            previous: { nameEn: existing.nameEn, nameAr: existing.nameAr, isActive: existing.isActive },
            updated: parsed.data,
          }),
        },
      });
      return updated;
    });

    if (!category) return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    for (const path of ['/', '/shop', '/admin/categories', '/admin/products/new']) revalidatePath(path);
    revalidateStoreCatalog([], true); revalidatePath('/product/[slug]', 'page'); // product pages show the category name
    return NextResponse.json({ category });
  } catch (error) {
    console.error('Category update failed:', error);
    return NextResponse.json({ error: 'Could not update the category. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  try {
    const deleted = await prisma.$transaction(async (tx) => {
      const category = await tx.category.findUnique({
        where: { id },
        include: { _count: { select: { products: true } } },
      });
      if (!category) return null;

      await tx.category.delete({ where: { id } });
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'CATEGORY_DELETED',
          entityType: 'Category',
          entityId: id,
          detailsJson: JSON.stringify({
            nameEn: category.nameEn,
            nameAr: category.nameAr,
            unassignedProductCount: category._count.products,
          }),
        },
      });
      return category;
    });

    if (!deleted) return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    for (const path of ['/', '/shop', '/admin/categories', '/admin/products/new']) revalidatePath(path);
    revalidateStoreCatalog([], true); revalidatePath('/product/[slug]', 'page'); // product pages show the category name
    return NextResponse.json({ success: true, unassignedProductCount: deleted._count.products });
  } catch (error) {
    console.error('Category deletion failed:', error);
    return NextResponse.json({ error: 'Could not delete the category. Please try again.' }, { status: 500 });
  }
}
