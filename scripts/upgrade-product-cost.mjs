import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';

dotenv.config({ quiet: true });

const prisma = new PrismaClient();

try {
  const sql = await readFile(
    new URL('../prisma/migrations/20261202120000_add_product_cost/migration.sql', import.meta.url),
    'utf8',
  );
  const statements = sql.split(/^-- statement$/m).map((part) => part.trim()).filter(Boolean);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
    for (const statement of statements) await tx.$executeRawUnsafe(statement);
  }, { timeout: 15_000 });

  console.log('Product purchase cost storage is ready.');
} catch (error) {
  console.error('Product cost upgrade failed. Check DATABASE_URL and database permissions.');
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
