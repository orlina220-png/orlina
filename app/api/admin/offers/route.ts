import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { PUBLIC_OFFERS_TAG, invalidatePublicData } from '@/lib/public-cache';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { offerInputSchema, OFFER_KEY_PREFIX } from '@/lib/offers';
import { readOffers } from '@/lib/offers-server';

const requestSchema = z.object({
  id: z.string().uuid().optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
  offer: offerInputSchema,
}).strict();
class OfferError extends Error { constructor(message: string, public status: number) { super(message); } }

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try { return NextResponse.json({ offers: await readOffers() }); }
  catch { return NextResponse.json({ error: 'Could not load offers.' }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Check the offer details.' }, { status: 400 });
  const { id, expectedUpdatedAt, offer } = parsed.data;
  if (id && !expectedUpdatedAt) return NextResponse.json({ error: 'Reload this offer before editing.' }, { status: 409 });
  const offerId = id ?? randomUUID();
  const key = OFFER_KEY_PREFIX + offerId;
  const savedValues = {
    ...offer,
    productIds: offer.scope === 'ALL' ? [] : offer.productIds,
    excludedProductIds: offer.scope === 'ALL' ? offer.excludedProductIds ?? [] : [],
    ...(offer.rewardProductIds !== undefined ? {
      rewardProductIds: offer.kind === 'BUY_GET' && offer.rewardScope === 'SELECTED' ? offer.rewardProductIds : [],
    } : {}),
  };
  try {
    const saved = await prisma.$transaction(async tx => {
      const selectedIds = [...new Set([
        ...savedValues.productIds,
        ...(savedValues.kind === 'BUY_GET' && savedValues.rewardScope === 'SELECTED' ? savedValues.rewardProductIds ?? [] : []),
      ])];
      if (selectedIds.length && offer.status === 'ACTIVE') {
        const products = await tx.product.findMany({ where: { id: { in: selectedIds }, isArchived: false }, select: { id: true } });
        if (products.length !== selectedIds.length) throw new OfferError('Some selected purchase or reward products are unavailable. Review your selection.', 400);
      }
      const value = JSON.stringify(savedValues);
      if (id) {
        const result = await tx.siteSetting.updateMany({
          where: { key, updatedAt: new Date(expectedUpdatedAt!) },
          data: { value, updatedAt: new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt!) + 1)) },
        });
        if (!result.count) throw new OfferError('This offer changed in another window. Reload before saving.', 409);
      } else await tx.siteSetting.create({ data: { key, value } });
      const record = await tx.siteSetting.findUniqueOrThrow({ where: { key } });
      await tx.adminAuditLog.create({ data: { adminEmail: session.email, action: id ? 'OFFER_UPDATED' : 'OFFER_CREATED', entityType: 'Offer', entityId: offerId, detailsJson: value } });
      return { ...savedValues, id: offerId, updatedAt: record.updatedAt.toISOString() };
    });
    invalidatePublicData(PUBLIC_OFFERS_TAG);
    revalidatePath('/admin/offers');
    return NextResponse.json({ offer: saved }, { status: id ? 200 : 201 });
  } catch (error) {
    if (error instanceof OfferError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Offer save failed:', error);
    return NextResponse.json({ error: 'Could not save this offer. Please try again.' }, { status: 500 });
  }
}
