import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

dotenv.config({ quiet: true });

const prisma = new PrismaClient();

try {
  const sql = await readFile(
    new URL('../prisma/migrations/20261110190500_add_payment_sender_details/migration.sql', import.meta.url),
    'utf8',
  );

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
    await tx.$executeRawUnsafe(sql);
  }, { timeout: 15_000 });

  console.log('Payment transfer sender details are ready.');
} catch (error) {
  console.error('Payment sender details upgrade failed. Check DATABASE_URL and database permissions.');
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
