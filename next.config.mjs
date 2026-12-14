/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(process.env.ORLINA_CLOUDFLARE === '1' && {
    ...(process.env.ORLINA_BUILD_ID && { generateBuildId: () => process.env.ORLINA_BUILD_ID }),
    serverExternalPackages: ['@prisma/client', '.prisma/client'],
    outputFileTracingIncludes: {
      '/*': ['./node_modules/pg-cloudflare/dist/index.js'],
    },
    // Never trace local secrets or customers' payment screenshots into the Worker build.
    outputFileTracingExcludes: {
      '/*': ['./.env*', './.dev.vars*', './uploads/**', './temp_proofs/**', './backup/**'],
    },
  }),
  // Browsers keep prefetched/visited static pages (home, product pages) for the default 5 minutes.
  // A 30s override used to make every product card on screen fetch its page again every 30s, and
  // each of those counts as a Vercel request. Stock is still checked when an order is placed.
  images: {
    loader: 'custom',
    loaderFile: './lib/image-loader.ts',
    // The custom loader never uses /_next/image, but Vercel still serves (and bills) that
    // endpoint for anything allowed below. Allow nothing, so direct hits from crawlers or
    // old cached HTML get rejected instead of eating the image-optimization quota.
    localPatterns: [{ pathname: '/__vercel-image-optimization-disabled__/**', search: '' }],
    remotePatterns: [],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // Brand art and payment icons are versioned by filename (…-v2.webp) and only change on deploy.
        // Files in /public default to max-age=0, so every page view re-requested each one from the CDN.
        // Browsers now reuse them for a day and revalidate in the background for a week.
        source: '/brand/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        // Restriction responses are per visitor: never stored by a browser or shared cache.
        source: '/:path(access-denied|api/access/check)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/:path(track|receipt|order-confirmation)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
};

export default nextConfig;
