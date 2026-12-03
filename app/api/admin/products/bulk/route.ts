import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { revalidateStoreCatalog } from '@/lib/catalog-cache';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { roundEgp } from '@/lib/money';

const MAX_BULK_PRODUCTS = 100;
const MAX_OFFER_PERCENT = 99;

export type BulkAction = 'set-active' | 'apply-offer' | 'clear-offer';

class BulkProductActionError extends Error {}

export async function POST(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const { ids, action, isPublished, percentage } = body as Record<string, unknown>;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK_PRODUCTS
      || ids.some(id => typeof id !== 'string' || id.length === 0)
      || new Set(ids).size !== ids.length) {
      return NextResponse.json({ error: `Select between 1 and ${MAX_BULK_PRODUCTS} unique products.` }, { status: 400 });
    }
    const productIds = ids.filter((id): id is string => typeof id === 'string');
    if (action !== 'set-active' && action !== 'apply-offer' && action !== 'clear-offer') {
      return NextResponse.json({ error: 'Choose a valid product action.' }, { status: 400 });
    }
    if (action === 'set-active' && typeof isPublished !== 'boolean') {
      return NextResponse.json({ error: 'Choose whether these products should be active.' }, { status: 400 });
    }
    if (action === 'apply-offer' && (typeof percentage !== 'number'
      || !Number.isInteger(percentage) || percentage < 1 || percentage > MAX_OFFER_PERCENT)) {
      return NextResponse.json({ error: `Offer percentage must be between 1 and ${MAX_OFFER_PERCENT}.` }, { status: 400 });
    }
    const desiredPublished = isPublished === true;
    const offerPercent = typeof percentage === 'number' ? percentage : 0;

    const products = await prisma.$transaction(async tx => {
      const selected = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, slug: true, basePrice: true, isPublished: true, isArchived: true },
      });
      if (selected.length !== productIds.length) throw new BulkProductActionError('One or more selected products could not be found.');

      if (action === 'set-active' && desiredPublished) {
        const archivedProduct = selected.find(product => product.isArchived);
        if (archivedProduct) throw new BulkProductActionError('Archived products must be restored before they can be activated.');

        const activatingCount = selected.filter(product => !product.isPublished).length;
        const configuredLimit = Number(process.env.MAX_ACTIVE_PRODUCTS);
        if (activatingCount > 0 && Number.isInteger(configuredLimit) && configuredLimit > 0) {
          const activeCount = await tx.product.count({ where: { isPublished: true, isArchived: false } });
          if (activeCount + activatingCount > configuredLimit) {
            throw new BulkProductActionError(`Cannot activate products: the ${configuredLimit}-product publishing limit would be exceeded.`);
          }
        }
      }

      for (const product of selected) {
        let data: { isPublished?: boolean; discountPrice?: number | null };
        if (action === 'set-active') {
          data = { isPublished: desiredPublished };
        } else if (action === 'clear-offer') {
          data = { discountPrice: null };
        } else {
          const discountPrice = roundEgp(product.basePrice * (1 - offerPercent / 100));
          if (discountPrice <= 0) {
            throw new BulkProductActionError(`The offer would make "${product.slug}" free. Choose a smaller percentage.`);
          }
          data = { discountPrice };
        }

        await tx.product.update({ where: { id: product.id }, data });
        await tx.adminAuditLog.create({
          data: {
            adminEmail: session.email,
            action: action === 'set-active' ? 'PRODUCT_STATUS_UPDATED'
              : action === 'clear-offer' ? 'PRODUCT_OFFER_REMOVED' : 'PRODUCT_OFFER_APPLIED',
            entityType: 'Product',
            entityId: product.id,
            detailsJson: JSON.stringify(action === 'set-active'
              ? { isPublished: desiredPublished }
              : action === 'clear-offer' ? { discountPrice: null } : { percentage: offerPercent }),
          },
        });
      }
      return selected;
    });

    revalidatePath('/');
    revalidatePath('/shop'); revalidateStoreCatalog();
    for (const product of products) revalidatePath(`/product/${product.slug}`);
    return NextResponse.json({ success: true, updatedCount: products.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not update selected products.';
    if (error instanceof BulkProductActionError) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error('Bulk product update error:', error);
    return NextResponse.json({ error: 'Could not update selected products.' }, { status: 500 });
  }
}
