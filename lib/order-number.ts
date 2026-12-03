import { Prisma } from '@prisma/client';
import type { DbTransaction } from './prisma';

export function formatOrderNumber(sequence: number): string {
  return `ORL-${String(sequence).padStart(3, '0')}`;
}

export async function createNextOrderNumber(tx: Pick<DbTransaction, '$queryRaw'>): Promise<string> {
  const [sequence] = await tx.$queryRaw<Array<{ value: number }>>(Prisma.sql`
    INSERT INTO "OrderNumberSequence" ("id", "value")
    VALUES ('orders', 1)
    ON CONFLICT ("id") DO UPDATE SET "value" = "OrderNumberSequence"."value" + 1
    RETURNING "value"
  `);

  if (!sequence) throw new Error('Failed to generate the next order number.');
  return formatOrderNumber(sequence.value);
}
