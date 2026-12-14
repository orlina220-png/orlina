import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { revalidateStoreCatalog } from '@/lib/catalog-cache';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const categorySchema = z.object({
  nameEn: z.string().trim().min(2).max(100),
  nameAr: z.string().trim().min(1).max(100),
}).strict();

function slugFromName(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'category';
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Enter valid English and Arabic category names.' }, { status: 400 });
  try {
    const category = await prisma.$transaction(async tx => {
      const last = await tx.category.findFirst({ orderBy: { displayOrder: 'desc' }, select: { displayOrder: true } });
      const baseSlug = slugFromName(parsed.data.nameEn);
      let slug = baseSlug;
      let suffix = 2;
      while (await tx.category.findUnique({ where: { slug }, select: { id: true } })) {
        const suffixText = `-${suffix++}`;
        slug = `${baseSlug.slice(0, 100 - suffixText.length)}${suffixText}`;
      }
      const created = await tx.category.create({ data: { ...parsed.data, slug, displayOrder: (last?.displayOrder ?? -1) + 1, isActive: true }, include: { _count: { select: { products: true } } } });
      await tx.adminAuditLog.create({ data: { adminEmail: session.email, action: 'CATEGORY_CREATED', entityType: 'Category', entityId: created.id, detailsJson: JSON.stringify(parsed.data) } });
      return created;
    });
    for (const path of ['/admin/categories', '/admin/products/new', '/', '/shop']) revalidatePath(path);
    revalidateStoreCatalog([], true);
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return NextResponse.json({ error: 'This category URL is already in use. Choose another slug.' }, { status: 409 });
    console.error('Category creation failed:', error);
    return NextResponse.json({ error: 'Could not add the category. Please try again.' }, { status: 500 });
  }
}
