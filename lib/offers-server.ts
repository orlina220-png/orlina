import { prisma, type DbTransaction } from './prisma';
import { OFFER_KEY_PREFIX, offerInputSchema, type Offer } from './offers';

type Store = Pick<DbTransaction, 'siteSetting'>;

export async function readOffers(db: Store = prisma): Promise<Offer[]> {
  const records = await db.siteSetting.findMany({
    where: { key: { startsWith: OFFER_KEY_PREFIX } },
    orderBy: { updatedAt: 'desc' },
    select: { key: true, value: true, updatedAt: true },
  });
  return records.map(record => ({
    ...offerInputSchema.parse(JSON.parse(record.value)),
    id: record.key.slice(OFFER_KEY_PREFIX.length),
    updatedAt: record.updatedAt.toISOString(),
  }));
}
