import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getCloudflareDatabase, getCloudflareRequest } from '@/cloudflare/database-context.mjs';
import { recordPrismaOperation } from './database-diagnostics';

type QueryAdapter = Pick<Awaited<ReturnType<PrismaPg['connect']>>, 'queryRaw' | 'executeRaw'>;

function valueBytes(value: unknown): number {
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (typeof value === 'number' || typeof value === 'bigint') return 8;
  if (typeof value === 'boolean') return 1;
  if (value instanceof Uint8Array) return value.byteLength;
  if (Array.isArray(value)) return value.reduce<number>((total, item) => total + valueBytes(item), 0);
  if (value == null) return 0;
  try { return Buffer.byteLength(JSON.stringify(value) ?? ''); } catch { return 0; }
}

function observeQueries(adapter: QueryAdapter) {
  for (const method of ['queryRaw', 'executeRaw'] as const) {
    const original = adapter[method].bind(adapter);
    const monitor = async (query: Parameters<QueryAdapter['queryRaw']>[0]) => {
      const metrics = getCloudflareRequest()?.metrics;
      if (!metrics) return original(query);
      metrics.queries++;
      if (metrics.shapes.has(query.sql)) metrics.repeatedShapes++;
      metrics.shapes.add(query.sql);
      const start = performance.now();
      try {
        const result = await original(query);
        if (typeof result !== 'number') {
          metrics.resultRows += result.rows.length;
          for (const row of result.rows) {
            for (const value of row) metrics.estimatedDatabaseValueBytes += valueBytes(value);
          }
        }
        return result;
      } catch (error) {
        metrics.errors++;
        throw error;
      } finally {
        if (performance.now() - start >= 250) metrics.slow++;
      }
    };
    if (method === 'queryRaw') adapter.queryRaw = monitor as QueryAdapter['queryRaw'];
    else adapter.executeRaw = monitor as QueryAdapter['executeRaw'];
  }
}

class ObservedPrismaPg extends PrismaPg {
  override async connect() {
    const adapter = await super.connect();
    observeQueries(adapter);
    const startTransaction = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (...args) => {
      const tx = await startTransaction(...args);
      observeQueries(tx);
      return tx;
    };
    return adapter;
  }
}

function createPrismaClient() {
  const cloudflare = process.env.ORLINA_CLOUDFLARE === '1';
  const client = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    adapter: new ObservedPrismaPg({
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
