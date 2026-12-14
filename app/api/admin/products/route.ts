import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseProductMedia, ProductMediaError, syncProductMedia } from '@/lib/product-media-server';
import { revalidatePath } from 'next/cache';
import { revalidateStoreCatalog } from '@/lib/catalog-cache';
import { parseCostPrice, saveProductCost } from '@/lib/product-cost';

export async function GET() {
  try {
    await requireAdminSession();
    const products = await prisma.product.findMany({
      include: {
        category: true,
        colorVariants: true,
        images: { orderBy: { displayOrder: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ products });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized';
    return NextResponse.json({ error: message }, { status: 401 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();

    const {
      nameEn,
      nameAr,
      slug,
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
      seoTitleEn,
      seoTitleAr,
      seoDescEn,
      seoDescAr,
      colorVariants,
      images,
      costPrice,
    } = body;

    const parsedCost = parseCostPrice(costPrice);
    if (!parsedCost.ok) {
      return NextResponse.json({ error: 'Enter a valid purchase cost in EGP, or leave it blank.' }, { status: 400 });
    }
    if (!nameEn || !nameAr || !basePrice) {
      return NextResponse.json({ error: 'Name (EN & AR) and Base Price are required.' }, { status: 400 });
    }
    if ((offerQuantity == null) !== (offerPrice == null) ||
      (offerQuantity != null && (!Number.isInteger(Number(offerQuantity)) || Number(offerQuantity) < 2 || !Number.isFinite(Number(offerPrice)) || Number(offerPrice) < 0))) {
      return NextResponse.json({ error: 'Enter a bundle quantity of at least 2 and a valid total price, or leave both offer fields blank.' }, { status: 400 });
    }

    if (!Array.isArray(colorVariants) || colorVariants.length === 0) {
      return NextResponse.json({ error: 'At least one color variant is required. (Color variants only).' }, { status: 400 });
    }

    const media = parseProductMedia({ colorVariants, images });

    // Check active products limit if explicitly configured (unlimited by default)
    const shouldPublish = isPublished !== false;
    const maxLimitEnv = process.env.MAX_ACTIVE_PRODUCTS;
    if (shouldPublish && maxLimitEnv && maxLimitEnv !== 'unlimited') {
      const maxLimit = parseInt(maxLimitEnv, 10);
      if (!isNaN(maxLimit) && maxLimit > 0) {
        const activeCount = await prisma.product.count({
          where: { isPublished: true, isArchived: false },
        });
        if (activeCount >= maxLimit) {
          return NextResponse.json(
            { error: `Maximum active catalog limit reached (${maxLimit} products). Unpublish or archive an existing product first.` },
            { status: 400 }
          );
        }
      }
    }

    const cleanSlug = (slug || nameEn)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `bag-${Date.now()}`;

    // Verify slug uniqueness
    const existing = await prisma.product.findUnique({ where: { slug: cleanSlug } });
    const finalSlug = existing ? `${cleanSlug}-${Date.now().toString().slice(-4)}` : cleanSlug;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          slug: finalSlug,
          nameEn: nameEn.trim(),
          nameAr: nameAr.trim(),
          descriptionEn: descriptionEn?.trim() || '',
          descriptionAr: descriptionAr?.trim() || '',
          detailsEn: detailsEn?.trim() || null,
          detailsAr: detailsAr?.trim() || null,
          basePrice: Number(basePrice),
          discountPrice: discountPrice ? Number(discountPrice) : null,
          offerQuantity: offerQuantity == null ? null : Number(offerQuantity),
          offerPrice: offerPrice == null ? null : Number(offerPrice),
          categoryId: categoryId || null,
          isNewArrival: Boolean(isNewArrival),
          isBestSeller: Boolean(isBestSeller),
          isPublished: shouldPublish,
          isArchived: false,
          seoTitleEn: seoTitleEn?.trim() || null,
          seoTitleAr: seoTitleAr?.trim() || null,
          seoDescEn: seoDescEn?.trim() || null,
          seoDescAr: seoDescAr?.trim() || null,
        },
      });

      await syncProductMedia(tx, created, media);

      // Audit log
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: 'PRODUCT_CREATED',
          entityType: 'Product',
          entityId: created.id,
          detailsJson: JSON.stringify({ slug: finalSlug, nameEn, basePrice }),
        },
      });

      await saveProductCost(tx, created.id, parsedCost.cost);
      return created;
    });

    revalidatePath('/'); revalidatePath('/shop'); revalidateStoreCatalog([finalSlug]);
    return NextResponse.json({ success: true, product });
  } catch (err: unknown) {
    if (err instanceof ProductMediaError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('Product creation error:', err);
    const message = err instanceof Error ? err.message : 'Failed to create product';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
