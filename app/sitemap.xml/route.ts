import { connection, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { STORE_CATALOG_TAG } from '@/lib/catalog-cache';
import { readPublicData } from '@/lib/public-cache';

export async function GET() {
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

  const products = await readPublicData('sitemap', [STORE_CATALOG_TAG], 900, () => prisma.product.findMany({
    where: { isPublished: true, isArchived: false },
    select: { slug: true, updatedAt: true },
  }));

  const staticPages = [
    '',
    '/shop',
    '/contact',
    '/shipping-policy',
    '/returns',
    '/privacy-policy',
    '/terms',
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  ${staticPages
    .map(
      (path) => `
    <url>
      <loc>${baseUrl}${path}</loc>
      <changefreq>daily</changefreq>
      <priority>${path === '' ? '1.0' : '0.8'}</priority>
      <xhtml:link rel="alternate" hreflang="en" href="${baseUrl}${path}?lang=en" />
      <xhtml:link rel="alternate" hreflang="ar" href="${baseUrl}${path}?lang=ar" />
    </url>
  `
    )
    .join('')}
  ${products
    .map(
      (p) => `
    <url>
      <loc>${baseUrl}/product/${p.slug}</loc>
      <lastmod>${p.updatedAt.toISOString().slice(0, 10)}</lastmod>
      <changefreq>weekly</changefreq>
      <priority>0.9</priority>
      <xhtml:link rel="alternate" hreflang="en" href="${baseUrl}/product/${p.slug}?lang=en" />
      <xhtml:link rel="alternate" hreflang="ar" href="${baseUrl}/product/${p.slug}?lang=ar" />
    </url>
  `
    )
    .join('')}
</urlset>`;

  return new NextResponse(sitemapXml, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
