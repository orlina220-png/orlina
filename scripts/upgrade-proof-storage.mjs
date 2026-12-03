import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

dotenv.config({ quiet: true });

const prisma = new PrismaClient();

try {
  const sql = await readFile(
    new URL('../prisma/migrations/20261110154900_add_payment_proof_file_data/migration.sql', import.meta.url),
    'utf8',
  );

  // Use the application connection, including support for pooled database URLs.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
    await tx.$executeRawUnsafe(sql);
  }, { timeout: 15_000 });

  console.log('PaymentProof.fileData is ready for database-backed screenshot storage.');
} catch (error) {
  console.error('Payment proof storage upgrade failed. Check DATABASE_URL and database permissions.');
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
