import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getCloudflareDatabase } from '@/cloudflare/database-context.mjs';
import { recordPrismaOperation } from './database-diagnostics';

function createPrismaClient() {
  const cloudflare = process.env.ORLINA_CLOUDFLARE === '1';
  const client = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
      // workerd sockets belong to the request that opened them.
      ...(cloudflare && { max: 4, maxUses: 1 }),
    }),
  });

  return client.$extends({ query: { $allModels: {
    async $allOperations({ model, operation, args, query }) {
      if (process.env.NODE_ENV !== 'development') return query(args);
      const startedAt = Date.now();
      let errorCode: string | undefined;
      try {
        return await query(args);
      } catch (error) {
        errorCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code
          : undefined;
        throw error;
      } finally {
        recordPrismaOperation(model, operation, Date.now() - startedAt, errorCode);
      }
    },
  } } });
}

type PrismaWithDiagnostics = ReturnType<typeof createPrismaClient>;
export type DbTransaction = Parameters<Parameters<PrismaWithDiagnostics['$transaction']>[0]>[0];
const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaWithDiagnostics };
const processForPrisma = process as NodeJS.Process & { __orlinaPrisma?: PrismaWithDiagnostics };

const sharedPrisma = processForPrisma.__orlinaPrisma ?? globalForPrisma.prisma ?? createPrismaClient();

// Always attach to process and globalThis so warm serverless lambdas or separate bundles never instantiate multiple clients
processForPrisma.__orlinaPrisma = sharedPrisma;
globalForPrisma.prisma = sharedPrisma;

// A pg pool may hand a new connection to another waiting request in the same isolate.
// Keep its wait queue inside the Pages request and let maxUses close each released socket.
export const prisma = process.env.ORLINA_PAGES_PRODUCTION === '1'
  ? new Proxy(sharedPrisma, {
    get(target, property) {
      const client = getCloudflareDatabase(createPrismaClient) ?? target;
      const value = Reflect.get(client, property);
      return typeof value === 'function' ? value.bind(client) : value;
    },
  })
  : sharedPrisma;
