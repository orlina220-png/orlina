import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { orderCatalogSelect } from '@/lib/order-editor';
import { prisma } from '@/lib/prisma';
import { visibleProduct } from '@/lib/store-catalog';

const pageSize = 20;
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const q = request.nextUrl.searchParams.get('q')?.trim().slice(0, 100) ?? '';
  const page = Math.min(500, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get('page') ?? '', 10) || 1));
  if (request.nextUrl.searchParams.get('mode') === 'filter') {
    const options = await prisma.product.findMany({
      where: {
        isArchived: false,
        ...(q && { OR: [
          { nameEn: { contains: q, mode: 'insensitive' } }, { nameAr: { contains: q } }, { id: { contains: q } },
        ] }),
      },
      orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
      select: { id: true, nameEn: true, nameAr: true },
      skip: (page - 1) * pageSize, take: pageSize + 1,
    });
    return NextResponse.json({ products: options.slice(0, pageSize), hasMore: options.length > pageSize }, { headers });
  }
  const products = await prisma.product.findMany({
    where: {
      ...visibleProduct,
      ...(q && { OR: [
        { nameEn: { contains: q, mode: 'insensitive' } }, { nameAr: { contains: q } },
        { colorVariants: { some: { sku: { contains: q, mode: 'insensitive' } } } },
      ] }),
    },
    select: orderCatalogSelect,
    orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
  });
  return NextResponse.json({ products: products.slice(0, pageSize), hasMore: products.length > pageSize }, { headers });
}
