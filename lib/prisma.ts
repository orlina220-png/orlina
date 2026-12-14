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
    if (process.env.ORLINA_CLOUDFLARE === '1') {
      const pool = adapter.underlyingDriver();
      const created = new WeakMap<object, number>();
      const released = new WeakMap<object, number>();
      const stats = { connects: 0, acquires: 0, removes: 0, idleErrors: 0, peakBusy: 0,
        oldestMs: 0, reuseWithin5s: 0, openedAfter5to10s: 0, openedAfter10to15s: 0, openedAfter15to30s: 0 };
      let lastRelease = 0;
      pool.on('connect', (client: object) => {
        stats.connects++;
        created.set(client, Date.now());
        const gap = Date.now() - lastRelease;
        if (gap > 5000 && gap <= 10000) stats.openedAfter5to10s++;
        if (gap > 10000 && gap <= 15000) stats.openedAfter10to15s++;
        if (gap > 15000 && gap <= 30000) stats.openedAfter15to30s++;
      });
      pool.on('release', (_error: unknown, client: object) => { lastRelease = Date.now(); released.set(client, lastRelease); });
      pool.on('remove', () => { stats.removes++; });
      pool.on('error', () => { stats.idleErrors++; });
      pool.on('acquire', (client: object) => {
        stats.acquires++;
        const now = Date.now();
        stats.peakBusy = Math.max(stats.peakBusy, pool.totalCount - pool.idleCount);
        stats.oldestMs = Math.max(stats.oldestMs, now - (created.get(client) ?? now));
        if (now - (released.get(client) ?? 0) <= 5000) stats.reuseWithin5s++;
        const metrics = getCloudflareRequest()?.metrics;
        // Cumulative for this pool instance. No host, connection string, SQL or identifiers.
        if (metrics) metrics.pool = { ...stats, size: pool.totalCount, waiting: pool.waitingCount };
      });
    }
    const startTransaction = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (...args) => {
      const tx = await startTransaction(...args);
      observeQueries(tx);
      return tx;
    };
    return adapter;
  }
}

// Each new Supabase pooler connection sends about 4.2 KB of TLS and authentication data, which
// counts as egress and is more than most storefront queries return.
const cloudflarePool = {
  // A Durable Object's sockets stay usable by its later requests: keep a few open while it is busy
  // and close them soon after, so an idle object is not kept in memory by its connections.
  durableObject: { max: 4, idleTimeoutMillis: 5000, maxLifetimeSeconds: 300 },
  // A plain Worker request owns its sockets: close each one after use.
  request: { max: 4, maxUses: 1 },
};

function createPrismaClient(sharedByDurableObject = false) {
  const cloudflare = process.env.ORLINA_CLOUDFLARE === '1';
  const client = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    adapter: new ObservedPrismaPg({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
      ...(cloudflare && (sharedByDurableObject ? cloudflarePool.durableObject : cloudflarePool.request)),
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

// On Cloudflare the client comes from the request context: one per Durable Object, or one per
// request when rendering in a plain Worker, whose sockets cannot be handed to another request.
export const prisma = process.env.ORLINA_PAGES_PRODUCTION === '1'
  ? new Proxy(sharedPrisma, {
    get(target, property) {
      const client = getCloudflareDatabase(createPrismaClient) ?? target;
      const value = Reflect.get(client, property);
      return typeof value === 'function' ? value.bind(client) : value;
    },
  })
  : sharedPrisma;
