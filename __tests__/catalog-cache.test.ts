import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, revalidateTag: mocks.revalidateTag }));
vi.mock('@/lib/prisma', () => ({ prisma: { productColorVariant: { findMany: mocks.findMany } } }));

import { revalidateStorefrontStock, STORE_CATALOG_TAG } from '../lib/catalog-cache';

describe('revalidateStorefrontStock', () => {
  beforeEach(() => {
    mocks.revalidatePath.mockReset();
    mocks.revalidateTag.mockReset();
    mocks.findMany.mockReset();
  });

  it('leaves the storefront cache alone when no stock moved', async () => {
    await revalidateStorefrontStock([]);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });

  it('refreshes only the affected product pages plus the listings', async () => {
    mocks.findMany.mockResolvedValue([
      { product: { slug: 'pin-bag' } },
      { product: { slug: 'pin-bag' } },
      { product: { slug: 'rose-tote' } },
    ]);
    await revalidateStorefrontStock(['v1', 'v2', 'v1', 'v3']);

    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['v1', 'v2', 'v3'] } } }));
    const paths = mocks.revalidatePath.mock.calls.map((call) => call[0]);
    expect(paths).toEqual(['/product/pin-bag', '/product/rose-tote', '/', '/shop']);
    expect(paths).not.toContain('/product/[slug]');
    expect(mocks.revalidateTag).toHaveBeenCalledWith(STORE_CATALOG_TAG, { expire: 0 });
    expect(mocks.revalidateTag).toHaveBeenCalledWith('product:pin-bag', { expire: 0 });
    expect(mocks.revalidateTag).toHaveBeenCalledWith('product:rose-tote', { expire: 0 });
  });

  it('falls back to every product page when the slug lookup fails', async () => {
    mocks.findMany.mockRejectedValue(new Error('db down'));
    await revalidateStorefrontStock(['v1']);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/product/[slug]', 'page');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/shop');
  });
});
