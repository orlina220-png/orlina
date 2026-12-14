import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { ProductViewClient } from '@/components/product/ProductViewClient';
import type { Metadata } from 'next';
import { isVideoMediaUrl, shareImageUrl } from '@/lib/media';
import { cache } from 'react';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { PRODUCT_DETAILS_TAG, RELATED_TAG, productTag, readPublicData } from '@/lib/public-cache';
import { productCardSelect, visibleProduct } from '@/lib/store-catalog';

// Cache rendered product pages (ISR). Admin product edits already call revalidatePath for this route.
// Cached for a day; admin edits and orders that move stock refresh it at once (see lib/catalog-cache.ts).
export const revalidate = 86400;

// An empty list turns on ISR for product pages. The Cloudflare Pages backend has no durable ISR
// store yet and renders every page per request (see app/layout.tsx), so it leaves ISR off; an
// ISR route that reads request-time data fails there with DYNAMIC_SERVER_USAGE.
export const generateStaticParams = process.env.ORLINA_PAGES_PRODUCTION === '1'
  ? undefined
  : async () => [];

interface Props {
  params: Promise<{ slug: string }>;
}

const getProductForPage = cache((slug: string) => readPublicData(`detail:${slug}`, [PRODUCT_DETAILS_TAG, productTag(slug)], 300, () =>
  prisma.product.findUnique({
    where: { slug, ...visibleProduct },
    select: {
      ...productCardSelect,
      descriptionEn: true, descriptionAr: true, detailsEn: true, detailsAr: true,
      seoTitleEn: true, seoDescEn: true, categoryId: true,
      category: { select: { id: true, slug: true, nameEn: true, nameAr: true } },
    images: {
      ...productCardSelect.images,
      select: { ...productCardSelect.images.select, altEn: true, altAr: true },
    },
    },
  })));

type RelatedProduct = { id: string; slug: string; nameEn: string; nameAr: string; basePrice: number; discountPrice: number | null; imageUrl: string | null };

function getRelatedProducts(id: string, categoryId: string | null) {
  return readPublicData(`related:${id}`, [RELATED_TAG], 300, () => prisma.$queryRaw<RelatedProduct[]>`
    SELECT p.id, p.slug, p."nameEn", p."nameAr", p."basePrice", p."discountPrice", photo.url AS "imageUrl"
    FROM (
      SELECT id, slug, "nameEn", "nameAr", "basePrice", "discountPrice", "displayOrder",
        CASE WHEN "categoryId" = ${categoryId} THEN 0 ELSE 1 END AS priority
      FROM "Product" WHERE "isPublished" AND NOT "isArchived" AND id <> ${id}
      ORDER BY priority, "displayOrder", id LIMIT 4
    ) p
    LEFT JOIN LATERAL (
      SELECT url FROM "ProductImage" i
      WHERE i."productId" = p.id AND regexp_replace(i.url, '[?#].*$', '') !~* '\\.(mp4|webm|mov|m4v)$'
      ORDER BY i."isMain" DESC, i."displayOrder", i.id LIMIT 1
    ) photo ON TRUE
    ORDER BY p.priority, p."displayOrder", p.id`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductForPage(slug);

  if (!product) return { title: 'Product Not Found' };

  const title = product.seoTitleEn || `${product.nameEn} — Luxury Handbag`;
  const description = product.seoDescEn || product.descriptionEn;
  const photo = product.images.find((image) => !isVideoMediaUrl(image.url))?.url;
  const img = photo ? shareImageUrl(photo) : '/brand/campaign-see-yourself.jpeg';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: img }],
    },
  };
}

async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductForPage(slug);

  if (!product) {
    notFound();
  }

  // Schema.org JSON-LD structured data for Google Rich Results (Q35)
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.nameEn,
    description: product.descriptionEn,
    image: product.images.filter((image) => !isVideoMediaUrl(image.url)).map((image) => image.url),
    brand: {
      '@type': 'Brand',
      name: 'ORLINO',
    },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'EGP',
      price: product.discountPrice ?? product.basePrice,
      availability:
        product.colorVariants.some((v) => v.stock > 0 && v.isAvailable)
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        name: 'ORLINO Egypt',
      },
    },
  };

  const relatedProducts = await getRelatedProducts(product.id, product.categoryId);

  return (
    <div className="mx-auto max-w-7xl bg-white px-4 py-4 sm:px-6 sm:py-6 md:py-12 lg:px-8">
      {/* JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      {/* Main Interactive Product Layout with Live Color Gallery & You Might Also Like */}
      <ProductViewClient product={product} relatedProducts={relatedProducts} />
    </div>
  );
}

export default withDatabaseDiagnostics('store.product', ProductPage);
