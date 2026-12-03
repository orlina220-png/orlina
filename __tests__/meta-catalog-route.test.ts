import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('next/cache', () => ({ unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn }));
vi.mock('@/lib/prisma', () => ({ prisma: { product: { findMany: mocks.findMany } } }));

import { GET } from '../app/feeds/meta-catalog.csv/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([{
    id: 'prod_tote', slug: 'everyday-tote', nameEn: 'Everyday Tote', nameAr: 'حقيبة', descriptionEn: 'Roomy.', descriptionAr: 'واسعة',
    basePrice: 1500, discountPrice: null, category: { nameEn: 'Totes', nameAr: 'توت' },
    colorVariants: [{ id: 'var_red', colorNameEn: 'Red', colorNameAr: 'أحمر', stock: 2, isAvailable: true, priceOverride: null }],
    images: [{ url: '/brand/tote.webp', colorVariantId: null, isMain: true }],
  }]);
});

afterEach(() => vi.unstubAllEnvs());

describe('Meta catalog feed route', () => {
  it('builds links and local image URLs on the public domain when NEXT_PUBLIC_SITE_URL still says localhost', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3000');
    const response = await GET(new NextRequest('https://orlina-store.vercel.app/feeds/meta-catalog.csv'));
    const csv = await response.text();
    expect(response.status).toBe(200);
    expect(csv).toContain('"https://orlina-store.vercel.app/product/everyday-tote"');
    expect(csv).toContain('"https://orlina-store.vercel.app/brand/tote.webp"');
    expect(csv).not.toContain('localhost');
  });

  it('keeps the configured production domain when it is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://orlina.eg');
    const csv = await (await GET(new NextRequest('https://orlina-store.vercel.app/feeds/meta-catalog.csv'))).text();
    expect(csv).toContain('"https://orlina.eg/product/everyday-tote"');
  });

  it('requires the feed key when one is configured', async () => {
    vi.stubEnv('META_CATALOG_FEED_TOKEN', 'secret-key-123');
    expect((await GET(new NextRequest('https://orlina-store.vercel.app/feeds/meta-catalog.csv'))).status).toBe(401);
    expect((await GET(new NextRequest('https://orlina-store.vercel.app/feeds/meta-catalog.csv?key=secret-key-123'))).status).toBe(200);
  });
});
