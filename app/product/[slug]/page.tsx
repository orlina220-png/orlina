import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { ProductViewClient } from '@/components/product/ProductViewClient';
import type { Metadata } from 'next';
import { isVideoMediaUrl, shareImageUrl } from '@/lib/media';
import { cache } from 'react';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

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

const getProductForPage = cache(async (slug: string) => prisma.product.findUnique({
  where: { slug },
  include: {
    category: true,
    colorVariants: {
      orderBy: { displayOrder: 'asc' },
    },
    images: {
      orderBy: { displayOrder: 'asc' },
    },
  },
}));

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

  if (!product || !product.isPublished || product.isArchived) {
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

  // Fetch up to 4 related products for the "You might also like" carousel
  // The same-category and fallback queries run concurrently (one round trip instead of two).
  const relatedInclude = {
    category: true,
    images: { orderBy: { displayOrder: 'asc' } },
    colorVariants: { orderBy: { displayOrder: 'asc' } },
  } as const;
  const [sameCategory, fallback] = await Promise.all([
    product.categoryId
      ? prisma.product.findMany({
          where: { isPublished: true, isArchived: false, id: { not: product.id }, categoryId: product.categoryId },
          take: 4,
          orderBy: { displayOrder: 'asc' },
          include: relatedInclude,
        })
      : Promise.resolve([]),
    prisma.product.findMany({
      where: { isPublished: true, isArchived: false, id: { not: product.id } },
      take: 4,
      orderBy: { displayOrder: 'asc' },
      include: relatedInclude,
    }),
  ]);
  const relatedProducts = [...(product.categoryId ? sameCategory : fallback)];
  for (const candidate of fallback) {
    if (relatedProducts.length >= 4) break;
    if (!relatedProducts.some((item) => item.id === candidate.id)) relatedProducts.push(candidate);
  }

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
