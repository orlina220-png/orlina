import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { productCardSelect, visibleProduct } from '@/lib/store-catalog';

const idsSchema = z.array(z.string().min(1).max(100)).max(50);
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 6000) return NextResponse.json({ error: 'Too many product IDs.' }, { status: 413, headers });
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid product IDs.' }, { status: 400, headers });
  }
  const ids = idsSchema.safeParse(input);
  if (!ids.success) return NextResponse.json({ error: 'Invalid product IDs.' }, { status: 400, headers });

  const products = ids.data.length ? await prisma.product.findMany({
    where: { ...visibleProduct, id: { in: [...new Set(ids.data)] } }, select: productCardSelect,
  }) : [];
  return NextResponse.json({ products }, { headers });
}
