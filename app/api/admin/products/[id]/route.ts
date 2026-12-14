import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseProductMedia, ProductMediaError, syncProductMedia } from '@/lib/product-media-server';
import { revalidatePath } from 'next/cache';
import { revalidateStoreCatalog } from '@/lib/catalog-cache';
import { parseCostPrice, saveProductCost } from '@/lib/product-cost';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.product.findUnique({
      where: { id },
      include: { colorVariants: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const {
      nameEn,
      nameAr,
      descriptionEn,
      descriptionAr,
      detailsEn,
      detailsAr,
      basePrice,
      discountPrice,
      offerQuantity,
      offerPrice,
      categoryId,
      isNewArrival,
      isBestSeller,
      isPublished,
      colorVariants,
      images,
      costPrice,
    } = body;

    const parsedCost = parseCostPrice(costPrice);
    if (!parsedCost.ok) {
      return NextResponse.json({ error: 'Enter a valid purchase cost in EGP, or leave it blank.' }, { status: 400 });
    }
    const nextOfferQuantity = offerQuantity === undefined
      ? existing.offerQuantity
      : offerQuantity == null ? null : Number(offerQuantity);
    const nextOfferPrice = offerPrice === undefined
      ? existing.offerPrice
      : offerPrice == null ? null : Number(offerPrice);
    if ((nextOfferQuantity === null) !== (nextOfferPrice === null) ||
      (nextOfferQuantity !== null && (nextOfferPrice === null || !Number.isInteger(nextOfferQuantity) || nextOfferQuantity < 2 || !Number.isFinite(nextOfferPrice) || nextOfferPrice < 0))) {
      return NextResponse.json({ error: 'Enter a bundle quantity of at least 2 and a valid total price, or leave both offer fields blank.' }, { status: 400 });
    }

    const media = parseProductMedia({ colorVariants, images });

    // Check active products limit if explicitly configured (unlimited by default)
    const maxLimitEnv = process.env.MAX_ACTIVE_PRODUCTS;
    if (isPublished === true && !existing.isPublished && maxLimitEnv && maxLimitEnv !== 'unlimited') {
      const maxLimit = parseInt(maxLimitEnv, 10);
      if (!isNaN(maxLimit) && maxLimit > 0) {
        const activeCount = await prisma.product.count({
          where: { isPublished: true, isArchived: false, id: { not: id } },
        });
        if (activeCount >= maxLimit) {
          return NextResponse.json(
            { error: `Cannot publish: Active catalog limit of ${maxLimit} products reached.` },
            { status: 400 }
          );
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await saveProductCost(tx, id, parsedCost.cost);
      await tx.product.update({
        where: { id },
        data: {
          nameEn: nameEn?.trim() || existing.nameEn,
          nameAr: nameAr?.trim() || existing.nameAr,
          descriptionEn: descriptionEn !== undefined ? descriptionEn.trim() : existing.descriptionEn,
          descriptionAr: descriptionAr !== undefined ? descriptionAr.trim() : existing.descriptionAr,
          detailsEn: detailsEn !== undefined ? detailsEn?.trim() : existing.detailsEn,
          detailsAr: detailsAr !== undefined ? detailsAr?.trim() : existing.detailsAr,
          basePrice: basePrice !== undefined ? Number(basePrice) : existing.basePrice,
          discountPrice: discountPrice !== undefined ? (discountPrice ? Number(discountPrice) : null) : existing.discountPrice,
          offerQuantity: nextOfferQuantity,
          offerPrice: nextOfferPrice,
          categoryId: categoryId !== undefined ? categoryId : existing.categoryId,
          isNewArrival: isNewArrival !== undefined ? Boolean(isNewArrival) : existing.isNewArrival,
          isBestSeller: isBestSeller !== undefined ? Boolean(isBestSeller) : existing.isBestSeller,
          isPublished: isPublished !== undefined ? Boolean(isPublished) : existing.isPublished,
        },
      });

      await syncProductMedia(tx, { id, slug: existing.slug, nameEn: nameEn?.trim() || existing.nameEn, nameAr: nameAr?.trim() || existing.nameAr }, media);

      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'PRODUCT_UPDATED',
          entityType: 'Product',
          entityId: id,
          detailsJson: JSON.stringify({ nameEn, basePrice, isPublished }),
        },
      });
    });

    revalidatePath('/'); revalidatePath('/shop'); revalidatePath('/product/' + existing.slug); revalidateStoreCatalog([existing.slug]);
    return NextResponse.json({ success: true, message: 'Product updated successfully' });
  } catch (err: unknown) {
    if (err instanceof ProductMediaError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('Product update error:', err);
    const message = err instanceof Error ? err.message : 'Failed to update product';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// Archiving or deleting must take the product off the storefront right away, not when the ISR window ends.
function revalidateRemovedProduct(slug: string) {
  revalidatePath('/');
  revalidatePath('/shop');
  revalidatePath('/wishlist');
  revalidatePath(`/product/${slug}`);
  revalidateStoreCatalog([slug]);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;

    const product = await prisma.product.findUnique({
      where: { id },
      include: { orderItems: true },
    });

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Safety rule: if product has been purchased in any order, never hard delete; archive it instead!
    if (product.orderItems.length > 0) {
      await prisma.product.update({
        where: { id },
        data: {
          isArchived: true,
          isPublished: false,
        },
      });

      await prisma.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'PRODUCT_ARCHIVED',
          entityType: 'Product',
          entityId: id,
          detailsJson: JSON.stringify({ reason: 'Preserved order history' }),
        },
      });

      revalidateRemovedProduct(product.slug);
      return NextResponse.json({
        success: true,
        message: 'Product has historical orders and was safely archived rather than deleted.',
      });
    }

    // Hard delete only if zero orders reference it
    await prisma.product.delete({ where: { id } });

    await prisma.adminAuditLog.create({
      data: {
        adminEmail: session.email,
        action: 'PRODUCT_DELETED',
        entityType: 'Product',
        entityId: id,
      },
    });

    revalidateRemovedProduct(product.slug);
    return NextResponse.json({ success: true, message: 'Product deleted successfully' });
  } catch (err: unknown) {
    console.error('Product delete error:', err);
    const message = err instanceof Error ? err.message : 'Failed to delete product';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
