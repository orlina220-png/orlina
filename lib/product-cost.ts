import type { DbTransaction } from './prisma';
import { roundEgp } from './money';

/**
 * What the shop paid for a product (admin-only). Stored in ProductCost, never on Product, so the
 * storefront cannot leak it.
 *
 * Request values: undefined = leave as is, null or '' = clear it, otherwise a price in EGP.
 */
export function parseCostPrice(value: unknown): { ok: true; cost: number | null | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, cost: undefined };
  if (value === null || value === '') return { ok: true, cost: null };
  const cost = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000) return { ok: false };
  return { ok: true, cost: roundEgp(cost) };
}

export async function saveProductCost(tx: Pick<DbTransaction, 'productCost'>, productId: string, cost: number | null | undefined) {
  if (cost === undefined) return;
  if (cost === null) {
    await tx.productCost.deleteMany({ where: { productId } });
    return;
  }
  await tx.productCost.upsert({ where: { productId }, create: { productId, costPrice: cost }, update: { costPrice: cost } });
}

/** Profit per piece and margin (share of the selling price) for the admin's pricing panel. */
export function productProfit(cost: number | null, sellingPrice: number) {
  if (cost === null || !Number.isFinite(cost) || !Number.isFinite(sellingPrice) || sellingPrice <= 0) return null;
  const profit = roundEgp(sellingPrice - cost);
  return { profit, margin: Math.round((profit / sellingPrice) * 1000) / 10 };
}
