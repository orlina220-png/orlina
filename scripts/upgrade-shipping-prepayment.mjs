import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

dotenv.config({ quiet: true });

const prisma = new PrismaClient();

try {
  const sql = await readFile(
    new URL('../prisma/migrations/20261128120000_add_governorate_shipping_prepayment/migration.sql', import.meta.url),
    'utf8',
  );

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
    await tx.$executeRawUnsafe(sql);
  }, { timeout: 15_000 });

  console.log('Governorate delivery-fee prepayment setting is ready.');
} catch (error) {
  console.error('Shipping prepayment upgrade failed. Check DATABASE_URL and database permissions.');
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
