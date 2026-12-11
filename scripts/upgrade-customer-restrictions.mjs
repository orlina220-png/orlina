import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

dotenv.config({ quiet: true });

// Same driver adapter as lib/prisma.ts: the generated client may require one (engine type `client`).
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const sql = await readFile(
    new URL('../prisma/migrations/20261207120000_add_customer_restrictions/migration.sql', import.meta.url),
    'utf8',
  );
  const statements = sql.split(/^-- statement$/m).map((part) => part.trim()).filter(Boolean);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SET LOCAL statement_timeout = '15s'`;
    for (const statement of statements) await tx.$executeRawUnsafe(statement);
  }, { timeout: 30_000 });

  console.log('Customer restriction tables are ready.');
} catch (error) {
  console.error('Customer restriction upgrade failed. Check DATABASE_URL and database permissions.');
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
