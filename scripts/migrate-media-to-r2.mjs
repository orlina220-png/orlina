/**
 * Cloudinary → Cloudflare R2 media migration.
 *
 *   npm run media:r2 -- plan                  Dry run (default): what would move, nothing changes.
 *   npm run media:r2 -- copy [--limit 50]     Download, validate, optimise and upload. Resumable.
 *   npm run media:r2 -- verify                Read every stored object back and compare its SHA-256;
 *                                             also checks MEDIA_PUBLIC_BASE_URL (the media Worker) when set.
 *   npm run media:r2 -- report                Totals from the saved state (no network, no database).
 *   npm run media:r2 -- apply-db --confirm-production
 *                                             Back up the affected rows, then switch them to R2 URLs.
 *   npm run media:r2 -- rollback-db --backup <file> --confirm-production
 *                                             Restore the Cloudinary URLs from a backup file.
 *
 * Storage access, in order of preference:
 * - R2 S3 API credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) when present.
 * - Otherwise the logged-in Wrangler CLI (`npx wrangler login`), so no new API key is needed.
 *   Force it with --via-wrangler.
 *
 * Safety:
 * - Nothing is ever deleted, in Cloudinary or in R2. Cloudinary stays the rollback until cleanup is approved.
 * - Keys are content-addressed (SHA-256), so re-running never duplicates objects. Progress is saved
 *   after every file in migration-state/r2-media-map.json.
 * - apply-db only rewrites rows whose value is still exactly the old Cloudinary URL, inside one transaction,
 *   after writing a JSON backup. rollback-db only restores rows that still hold the R2 URL it wrote.
 */
import dotenv from 'dotenv';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

dotenv.config({ quiet: true });

const { prepareMedia, sniffMediaType } = await import('../lib/media-processing.ts');
const { IMMUTABLE_CACHE_CONTROL, r2ConfigFromEnv, r2HeadObject, r2PutObject, publicMediaUrl } = await import('../lib/r2-client.ts');

// MEDIA_MIGRATION_STATE_DIR points a rehearsal (e.g. against a restored copy of the database) at a
// copy of the state, so it can never mark or unmark anything in the real migration-state/ files.
const STATE_DIR = process.env.MEDIA_MIGRATION_STATE_DIR
  ? pathToFileURL(`${resolve(process.env.MEDIA_MIGRATION_STATE_DIR)}/`)
  : new URL('../migration-state/', import.meta.url);
const MAP_FILE = new URL('r2-media-map.json', STATE_DIR);
const WRANGLER = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const CLOUDINARY_URL = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\//;
const DOWNLOAD_TIMEOUT_MS = 90_000;

/** Every column that stores a media URL. OrderItem.productImage is the order snapshot; it moves too. */
const COLUMNS = [
  { table: 'ProductImage', model: 'productImage', field: 'url' },
  { table: 'Category', model: 'category', field: 'imageUrl' },
  { table: 'HeroSlide', model: 'heroSlide', field: 'desktopImageUrl' },
  { table: 'HeroSlide', model: 'heroSlide', field: 'mobileImageUrl' },
  { table: 'OrderItem', model: 'orderItem', field: 'productImage' },
];

function parseArgs(argv) {
  const [mode = 'plan', ...rest] = argv;
  const flags = { mode, limit: Infinity, concurrency: 0, confirm: false, backup: null, viaWrangler: false };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--confirm-production') flags.confirm = true;
    else if (arg === '--via-wrangler') flags.viaWrangler = true;
    else if (arg === '--limit') flags.limit = Math.max(1, Number(rest[++i]) || 1);
    else if (arg === '--concurrency') flags.concurrency = Math.min(12, Math.max(1, Number(rest[++i]) || 1));
    else if (arg === '--backup') flags.backup = rest[++i];
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!['plan', 'copy', 'verify', 'report', 'apply-db', 'rollback-db'].includes(flags.mode)) throw new Error(`Unknown mode: ${flags.mode}`);
  return flags;
}

function mediaBaseUrl() {
  const value = process.env.MEDIA_PUBLIC_BASE_URL?.trim();
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname.endsWith('.r2.dev')) {
    throw new Error('MEDIA_PUBLIC_BASE_URL must be the https custom media domain, not an r2.dev URL.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const formatBytes = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`);

/** Retries transient network failures (Cloudinary resets, Wrangler hiccups) with exponential backoff. */
async function withRetry(label, task, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (/HTTP (400|401|403|404|410)/.test(String(error?.message))) break; // permanent: do not retry
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500)));
    }
  }
  const cause = lastError?.cause?.code || lastError?.cause?.message;
  throw new Error(`${label}: ${lastError?.message ?? lastError}${cause ? ` (${cause})` : ''}`);
}

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WRANGLER, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
    const out = [];
    let err = '';
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`wrangler ${args[0]} ${args[1]} ${args[2]} failed: ${err.trim().split('\n').slice(-3).join(' ')}`));
    });
  });
}

/** Where objects go and how they are read back. */
function storageBackend(flags) {
  const config = flags.viaWrangler ? null : r2ConfigFromEnv();
  const bucket = config?.bucket ?? (process.env.R2_BUCKET?.trim() || 'orlina-media');
  if (config) {
    return {
      name: `R2 S3 API, bucket ${bucket}`,
      concurrency: 6,
      async put(object) {
        const existing = await r2HeadObject(config, object.key);
        if (existing && existing.size === object.body.byteLength) return false;
        await r2PutObject(config, object.key, object.body, { contentType: object.contentType });
        return true;
      },
      async check(key) {
        const head = await r2HeadObject(config, key.key);
        if (!head) throw new Error(`missing ${key.key}`);
        if (head.size !== key.bytes) throw new Error(`size ${head.size} != ${key.bytes} for ${key.key}`);
      },
    };
  }
  return {
    name: `Wrangler CLI, bucket ${bucket}`,
    concurrency: 8,
    async put(object) {
      const file = join(tmpdir(), `orlina-r2-${randomBytes(8).toString('hex')}`);
      await writeFile(file, object.body);
      try {
        await withRetry('upload', () => runWrangler(['r2', 'object', 'put', `${bucket}/${object.key}`, '--file', file, '--content-type', object.contentType, '--cache-control', IMMUTABLE_CACHE_CONTROL, '--remote']));
      } finally {
        await rm(file, { force: true });
      }
      return true;
    },
    async check(key) {
      const body = await withRetry('read-back', () => runWrangler(['r2', 'object', 'get', `${bucket}/${key.key}`, '--pipe', '--remote']));
      if (body.byteLength !== key.bytes) throw new Error(`size ${body.byteLength} != ${key.bytes} for ${key.key}`);
      if (key.sha256 && sha256(body) !== key.sha256) throw new Error(`checksum mismatch for ${key.key}`);
    },
  };
}

async function readMap() {
  if (!existsSync(MAP_FILE)) return { version: 2, entries: {} };
  return JSON.parse(await readFile(MAP_FILE, 'utf8'));
}

/** Atomic write: a crash never leaves a half-written state file. */
async function writeJson(fileUrl, value) {
  await mkdir(STATE_DIR, { recursive: true });
  const temp = new URL(`${fileUrl.pathname.split('/').pop()}.tmp`, STATE_DIR);
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temp, fileUrl);
}

async function collectUsage(prisma) {
  const usage = new Map();
  const perColumn = [];
  for (const column of COLUMNS) {
    const rows = await prisma[column.model].findMany({
      where: { [column.field]: { startsWith: 'https://res.cloudinary.com/' } },
      select: { id: true, [column.field]: true },
    });
    perColumn.push({ column: `${column.table}.${column.field}`, rows: rows.length });
    for (const row of rows) {
      const url = row[column.field];
      if (!CLOUDINARY_URL.test(url)) continue;
      if (!usage.has(url)) usage.set(url, []);
      usage.get(url).push({ column: `${column.table}.${column.field}`, id: row.id });
    }
  }
  return { usage, perColumn };
}

async function download(url) {
  return withRetry('download', async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const declared = (response.headers.get('content-type') || '').split(';')[0].trim();
    return { bytes, declared: declared || sniffMediaType(bytes) || '' };
  });
}

async function copyOne(backend, url) {
  const { bytes, declared } = await download(url);
  const prepared = await prepareMedia(bytes, declared);
  let uploaded = 0;
  for (const object of prepared.objects) {
    if (await backend.put(object)) uploaded += 1;
  }
  return {
    primaryKey: prepared.primaryKey,
    hash: prepared.hash,
    kind: prepared.kind,
    keys: prepared.objects.map((object) => ({ key: object.key, bytes: object.body.byteLength, sha256: sha256(object.body), contentType: object.contentType })),
    originalBytes: prepared.originalBytes,
    storedBytes: prepared.storedBytes,
    uploadedObjects: uploaded,
    copiedAt: new Date().toISOString(),
  };
}

async function runPool(items, concurrency, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

async function plan(prisma) {
  const { usage, perColumn } = await collectUsage(prisma);
  const map = await readMap();
  const copied = [...usage.keys()].filter((url) => map.entries[url]?.copiedAt).length;
  console.log('Cloudinary media still referenced by the database:');
  for (const row of perColumn) console.log(`  ${row.column.padEnd(28)} ${row.rows} rows`);
  console.log(`  Distinct URLs: ${usage.size}`);
  console.log(`  Already copied to R2: ${copied}`);
  console.log(`  Still to copy: ${usage.size - copied}`);
  console.log(`R2 access: ${r2ConfigFromEnv() ? 'S3 API credentials' : 'Wrangler CLI login'}; public media domain: ${mediaBaseUrl() ?? 'not set yet'}`);
  console.log('Dry run only: nothing was downloaded, uploaded or changed.');
}

async function copy(prisma, flags) {
  const backend = storageBackend(flags);
  const { usage } = await collectUsage(prisma);
  const map = await readMap();
  const pending = [...usage.keys()].filter((url) => !map.entries[url]?.copiedAt).slice(0, flags.limit);
  const concurrency = flags.concurrency || backend.concurrency;
  console.log(`Copying ${pending.length} of ${usage.size} files via ${backend.name} (concurrency ${concurrency}).`);
  const totals = { ok: 0, failed: 0, objects: 0, originalBytes: 0, storedBytes: 0 };
  const started = Date.now();
  let saving = Promise.resolve();
  await runPool(pending, concurrency, async (url, index) => {
    try {
      const entry = await copyOne(backend, url);
      map.entries[url] = entry;
      totals.ok += 1;
      totals.objects += entry.uploadedObjects;
      totals.originalBytes += entry.originalBytes;
      totals.storedBytes += entry.storedBytes;
      console.log(`  [${index + 1}/${pending.length}] ok ${entry.kind} ${formatBytes(entry.originalBytes)} -> ${entry.keys.length} objects`);
    } catch (error) {
      map.entries[url] = { ...(map.entries[url] ?? {}), error: error instanceof Error ? error.message : String(error), failedAt: new Date().toISOString() };
      totals.failed += 1;
      console.log(`  [${index + 1}/${pending.length}] FAILED ${error instanceof Error ? error.message : error}`);
    }
    saving = saving.then(() => writeJson(MAP_FILE, map));
    await saving;
  });
  console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s: ${totals.ok} copied, ${totals.failed} failed, ${totals.objects} objects uploaded.`);
  console.log(`Originals ${formatBytes(totals.originalBytes)}; stored in R2 ${formatBytes(totals.storedBytes)} (variants + originals).`);
  if (totals.failed) process.exitCode = 1;
}

async function verify(flags) {
  const backend = storageBackend(flags);
  const baseUrl = mediaBaseUrl();
  const map = await readMap();
  const entries = Object.entries(map.entries).filter(([, entry]) => entry.copiedAt);
  const objects = entries.flatMap(([oldUrl, entry]) => entry.keys.map((key) => ({ oldUrl, entry, key })));
  const failed = new Map();
  console.log(`Verifying ${objects.length} objects of ${entries.length} files via ${backend.name}${baseUrl ? ` and ${baseUrl}` : ''}.`);
  await runPool(objects, flags.concurrency || backend.concurrency, async ({ oldUrl, key }) => {
    try {
      await backend.check(key);
    } catch (error) {
      failed.set(oldUrl, error instanceof Error ? error.message : String(error));
    }
  });
  if (baseUrl) {
    await runPool(entries, 8, async ([oldUrl, entry]) => {
      if (failed.has(oldUrl)) return;
      const primary = entry.keys.find((key) => key.key === entry.primaryKey);
      try {
        const response = await fetch(publicMediaUrl(baseUrl, entry.primaryKey), { signal: AbortSignal.timeout(30_000) });
        const body = new Uint8Array(await response.arrayBuffer());
        if (!response.ok) throw new Error(`public URL answered HTTP ${response.status}`);
        if (sha256(body) !== primary.sha256) throw new Error('public URL served different bytes');
      } catch (error) {
        failed.set(oldUrl, error instanceof Error ? error.message : String(error));
      }
    });
  }
  const now = new Date().toISOString();
  for (const [oldUrl, entry] of entries) {
    if (failed.has(oldUrl)) {
      delete entry.storageVerifiedAt;
      delete entry.publicVerifiedAt;
      entry.verifyError = failed.get(oldUrl);
    } else {
      entry.storageVerifiedAt = now;
      if (baseUrl) entry.publicVerifiedAt = now;
      delete entry.verifyError;
    }
  }
  await writeJson(MAP_FILE, map);
  console.log(`Verified ${entries.length - failed.size} of ${entries.length} files (${objects.length} objects, byte-for-byte).`);
  for (const [oldUrl, error] of [...failed].slice(0, 20)) console.log(`  FAILED ${oldUrl}: ${error}`);
  if (failed.size) process.exitCode = 1;
}

async function report() {
  const map = await readMap();
  const entries = Object.values(map.entries);
  const copied = entries.filter((entry) => entry.copiedAt);
  const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
  const kinds = copied.reduce((acc, entry) => ({ ...acc, [entry.kind]: (acc[entry.kind] ?? 0) + 1 }), {});
  const variantBytes = (width) => sum(copied, (entry) => entry.keys.find((key) => key.key.endsWith(`/${width}.webp`))?.bytes ?? 0);
  const withVariant = (width) => copied.filter((entry) => entry.keys.some((key) => key.key.endsWith(`/${width}.webp`))).length;
  console.log(JSON.stringify({
    files: entries.length,
    copied: copied.length,
    failed: entries.filter((entry) => entry.error && !entry.copiedAt).length,
    storageVerified: copied.filter((entry) => entry.storageVerifiedAt).length,
    publicVerified: copied.filter((entry) => entry.publicVerifiedAt).length,
    kinds,
    objects: sum(copied, (entry) => entry.keys.length),
    originalBytes: sum(copied, (entry) => entry.originalBytes),
    storedBytes: sum(copied, (entry) => entry.storedBytes),
    averageOriginalKB: Math.round(sum(copied, (entry) => entry.originalBytes) / Math.max(1, copied.length) / 1024),
    average480KB: Math.round(variantBytes(480) / Math.max(1, withVariant(480)) / 1024),
    average960KB: Math.round(variantBytes(960) / Math.max(1, withVariant(960)) / 1024),
    averagePrimaryKB: Math.round(sum(copied, (entry) => entry.keys.find((key) => key.key === entry.primaryKey)?.bytes ?? 0) / Math.max(1, copied.length) / 1024),
  }, null, 2));
}

async function applyDb(prisma, flags) {
  if (!flags.confirm) throw new Error('apply-db changes live rows. Re-run with --confirm-production after verify passes.');
  const baseUrl = mediaBaseUrl();
  if (!baseUrl) throw new Error('Set MEDIA_PUBLIC_BASE_URL to the media Worker URL (https://orlina-media.<account>.workers.dev), then run verify again.');
  const map = await readMap();
  const { usage } = await collectUsage(prisma);
  const ready = [...usage.entries()].filter(([url]) => map.entries[url]?.storageVerifiedAt && map.entries[url]?.publicVerifiedAt);
  const notReady = usage.size - ready.length;
  if (!ready.length) throw new Error('No verified R2 copies to apply. Run copy, then verify with MEDIA_PUBLIC_BASE_URL set.');

  const backup = { createdAt: new Date().toISOString(), rows: [] };
  for (const [oldUrl, refs] of ready) {
    const newUrl = publicMediaUrl(baseUrl, map.entries[oldUrl].primaryKey);
    for (const ref of refs) backup.rows.push({ ...ref, oldUrl, newUrl });
  }
  const backupFile = new URL(`db-backup-${backup.createdAt.replace(/[:.]/g, '-')}.json`, STATE_DIR);
  await writeJson(backupFile, backup);

  const updated = await prisma.$transaction(async (tx) => {
    let count = 0;
    for (const row of backup.rows) {
      const column = COLUMNS.find((c) => `${c.table}.${c.field}` === row.column);
      const result = await tx[column.model].updateMany({
        where: { id: row.id, [column.field]: row.oldUrl },
        data: { [column.field]: row.newUrl },
      });
      count += result.count;
    }
    return count;
  }, { timeout: 120_000, maxWait: 10_000 });

  console.log(`Switched ${updated} rows to R2 URLs. Backup: migration-state/${backupFile.pathname.split('/').pop()}`);
  if (notReady) console.log(`${notReady} URLs were left on Cloudinary because they are not copied and verified yet.`);
  console.log('Storefront caches refresh within one day, or immediately after any admin catalog save.');
}

async function rollbackDb(prisma, flags) {
  if (!flags.confirm) throw new Error('rollback-db changes live rows. Re-run with --confirm-production.');
  if (!flags.backup) throw new Error('Pass --backup migration-state/db-backup-<time>.json');
  const backup = JSON.parse(await readFile(flags.backup, 'utf8'));
  const restored = await prisma.$transaction(async (tx) => {
    let count = 0;
    for (const row of backup.rows) {
      const column = COLUMNS.find((c) => `${c.table}.${c.field}` === row.column);
      if (!column) continue;
      const result = await tx[column.model].updateMany({
        where: { id: row.id, [column.field]: row.newUrl },
        data: { [column.field]: row.oldUrl },
      });
      count += result.count;
    }
    return count;
  }, { timeout: 120_000, maxWait: 10_000 });
  console.log(`Restored ${restored} of ${backup.rows.length} rows to their Cloudinary URLs (rows edited since were left alone).`);
}

const flags = parseArgs(process.argv.slice(2));
const needsDatabase = ['plan', 'copy', 'apply-db', 'rollback-db'].includes(flags.mode);
// Same driver adapter as lib/prisma.ts: the generated client may require one (engine type `client`).
const prisma = needsDatabase ? new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) }) : null;
try {
  if (flags.mode === 'plan') await plan(prisma);
  else if (flags.mode === 'copy') await copy(prisma, flags);
  else if (flags.mode === 'verify') await verify(flags);
  else if (flags.mode === 'report') await report();
  else if (flags.mode === 'apply-db') await applyDb(prisma, flags);
  else await rollbackDb(prisma, flags);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma?.$disconnect();
}
