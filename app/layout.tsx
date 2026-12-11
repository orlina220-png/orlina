import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { NavigationProgress } from '@/components/layout/NavigationProgress';
import { Manrope, Cormorant_Garamond, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';
import { LocaleProvider } from '@/lib/locale-context';
import { CartProvider } from '@/lib/cart-context';
import { StoreLayoutClient } from '@/components/layout/StoreLayoutClient';
import { getReturnsPolicy } from '@/lib/returns-policy-server';
import { ReturnsPolicyProvider } from '@/lib/returns-policy-context';
import { WishlistProvider } from '@/lib/wishlist-context';
import { getShippingPolicy } from '@/lib/shipping-policy-server';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { ShippingPolicyProvider } from '@/lib/shipping-policy-context';
import { prisma } from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
import { STORE_CACHE_SECONDS, STORE_CATALOG_TAG } from '@/lib/catalog-cache';
import type { CategoryItem } from '@/components/home/ShopByCategorySection';
import { isVideoMediaUrl } from '@/lib/media';
import { MetaPixelProvider } from '@/components/analytics/MetaPixelProvider';
import { META_CONSENT_REQUIRED, META_PIXEL_ID, isValidPixelId } from '@/lib/analytics/meta-config';
import { isMetaCapiConfigured } from '@/lib/analytics/meta-capi';

// Meta Business domain verification (meta-tag method). Set the code Business Manager shows;
// leave empty when the domain is verified by DNS TXT record or HTML file instead.
const metaDomainVerification = (process.env.META_DOMAIN_VERIFICATION_CODE || '').trim();
const outfit = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

const playfair = Cormorant_Garamond({
  subsets: ['latin'],
  variable: '--font-cormorant',
  weight: ['400', '500', '600'],
  display: 'swap',
});

const cairo = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  variable: '--font-ibm-arabic',
  weight: ['400', '500', '600'],
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#532735',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: {
    default: 'ORLINA — Affordable Luxury Women\'s Handbags | Egypt',
    template: '%s | ORLINA Egypt',
  },
  description:
    'Discover ORLINA: curated luxury women\'s handbags, crafted with signature gold detailing and timeless elegance. Fast delivery to all 27 Egyptian governorates with Cash on Delivery and inspection upon arrival.',
  keywords: [
    'ORLINA',
    'handbags Egypt',
    'luxury bags Cairo',
    'حقائب نسائية',
    'أورلينا',
    'tote bags Egypt',
    'women fashion Egypt',
  ],
  openGraph: {
    title: 'ORLINA — Affordable Luxury Handbags Egypt',
    description: 'Bags that reflect your style, your confidence, and the gold in you. Carry your style.',
    siteName: 'ORLINA',
    locale: 'en_EG',
    type: 'website',
    images: [
      {
        url: '/brand/rose-reverie-v2.webp',
        width: 1200,
        height: 630,
        alt: 'ORLINA Luxury Campaign',
      },
    ],
  },
  icons: {
    icon: [
      { url: '/brand/orlina-icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/orlina-icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/brand/orlina-icon-32.png',
    apple: { url: '/brand/orlina-apple-icon.png', sizes: '180x180', type: 'image/png' },
  },
  ...(/^[a-z0-9]{10,64}$/i.test(metaDomainVerification)
    ? { other: { 'facebook-domain-verification': metaDomainVerification } }
    : {}),
};

// The category menu renders on every page, including dynamic ones (/shop, checkout, tracking).
// Cache it across requests; admin product/category edits clear it via revalidateStoreCatalog().
const getStoreCategories = unstable_cache(async (): Promise<CategoryItem[]> => {
  const categories = await prisma.category.findMany({
    where: {
      isActive: true,
      products: { some: { isPublished: true, isArchived: false } },
    },
    select: {
      id: true,
      slug: true,
      nameEn: true,
      nameAr: true,
      imageUrl: true,
      products: {
        where: { isPublished: true, isArchived: false },
        select: {
          images: {
            orderBy: [{ isMain: 'desc' }, { displayOrder: 'asc' }],
            take: 4,
            select: { url: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      },
    },
    orderBy: { displayOrder: 'asc' },
  });
  return categories.map((category) => ({
    id: category.id,
    slug: category.slug,
    nameEn: category.nameEn,
    nameAr: category.nameAr,
    imageUrl: category.imageUrl || category.products
      .flatMap((product) => product.images)
      .find((image) => !isVideoMediaUrl(image.url))?.url || null,
  }));
}, ['store-categories-v1'], { revalidate: STORE_CACHE_SECONDS, tags: [STORE_CATALOG_TAG] });

async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Until durable invalidation is enabled, the Pages backend reads mutable store data live.
  if (process.env.ORLINA_PAGES_PRODUCTION === '1') await connection();
  const policyPromise = getReturnsPolicy();
  const shippingPolicyPromise = getShippingPolicy();
  const categoriesPromise = getStoreCategories();
  const [{ policy }, { policy: shippingPolicy }, storeCategories] = await Promise.all([
    policyPromise,
    shippingPolicyPromise,
    categoriesPromise,
  ]);
  const trackingEnabled = process.env.ORLINA_PAGES_PRODUCTION !== '1' || process.env.ORLINA_READ_ONLY !== '1';
  return (
    <html lang="en" dir="ltr" className={`${outfit.variable} ${playfair.variable} ${cairo.variable}`}>
      <body className="antialiased min-h-screen">
        {/* Official no-JavaScript fallback; only when consent is not required (it cannot ask first). */}
        {trackingEnabled && !META_CONSENT_REQUIRED && isValidPixelId(META_PIXEL_ID) && (
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img height="1" width="1" style={{ display: 'none' }} alt="" src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`} />
          </noscript>
        )}
        <LocaleProvider>
          {/* Reads the URL's search params, so it gets its own boundary and never blocks rendering. */}
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <MetaPixelProvider
            pixelId={trackingEnabled ? META_PIXEL_ID : ''}
            consentRequired={META_CONSENT_REQUIRED}
            relayEnabled={trackingEnabled && isMetaCapiConfigured()}
          />
          <ReturnsPolicyProvider policy={policy}>
          <ShippingPolicyProvider policy={shippingPolicy}>
          <CartProvider>
            <WishlistProvider>
            <StoreLayoutClient categories={storeCategories}>
              {children}
            </StoreLayoutClient>
            </WishlistProvider>
          </CartProvider>
          </ShippingPolicyProvider>
          </ReturnsPolicyProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}

export default withDatabaseDiagnostics('root.layout', RootLayout);
