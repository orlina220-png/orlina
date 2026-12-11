#!/usr/bin/env node
/**
 * Deployment safety guard (runs inside `npm run build`).
 *
 * On Vercel (VERCEL=1) the build fails if the uploaded source contains secrets, backups or
 * customers' payment screenshots, so a broken .vercelignore can never put them live again.
 * Prints file names only, never contents. Locally it does nothing: .env is expected there.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set(['node_modules', '.next', '.open-next', '.wrangler', '.git', '.vercel']);

const FORBIDDEN = [
  { reason: 'environment file', test: (rel, name) => /^(\.env|\.dev\.vars)(\..+)?$/i.test(name) || name === '.npmrc' },
  { reason: 'private key or certificate', test: (rel, name) => /\.(pem|key|p12|pfx)$/i.test(name) },
  { reason: 'credentials file', test: (rel, name) => /^(credentials|service-account).*\.json$/i.test(name) },
  { reason: 'customer payment screenshot', test: (rel) => /^(uploads|temp_proofs)\//i.test(rel) },
  { reason: 'backup or dump', test: (rel, name) => /\.(bak|orig|backup|dump)$/i.test(name) },
  { reason: 'local database', test: (rel, name) => /\.(sqlite3?|db)$/i.test(name) },
];

/** Relative paths (with the reason) of every forbidden file under `root`. */
export function findSensitiveFiles(root) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
        continue;
      }
      const rel = path.relative(root, path.join(dir, entry.name)).split(path.sep).join('/');
      const rule = FORBIDDEN.find((candidate) => candidate.test(rel, entry.name));
      if (rule) found.push({ file: rel, reason: rule.reason });
    }
  };
  walk(root);
  return found;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cloudflareArtifact = process.argv.includes('--cloudflare-artifact');
  if (!cloudflareArtifact && process.env.VERCEL !== '1' && process.env.WORKERS_CI !== '1' && !process.argv.includes('--check')) {
    process.exit(0);
  }
  const root = cloudflareArtifact ? path.resolve('.open-next/assets') : process.cwd();
  const found = findSensitiveFiles(root);
  if (cloudflareArtifact) {
    // Files traced into the server bundle ship inside the Worker, so they get the same scan.
    const server = path.resolve('.open-next/server-functions/default');
    found.push(...findSensitiveFiles(server).map(({ file, reason }) => ({ file: `server-functions/default/${file}`, reason })));
  }
  if (cloudflareArtifact) {
    const file = '.open-next/cloudflare/next-env.mjs';
    const generated = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
    if (generated !== 'export const production = {};\nexport const development = {};\nexport const test = {};') {
      found.push({ file, reason: 'embedded runtime environment' });
    }
  }
  if (found.length) {
    console.error('\n[deploy-safety] Build stopped: sensitive files were uploaded with this deployment.');
    for (const { file, reason } of found) console.error(`  - ${file} (${reason})`);
    console.error('[deploy-safety] Use a clean source checkout that excludes these files.\n');
    process.exit(1);
  }
  console.log('[deploy-safety] OK: no environment files, keys, backups or customer uploads in this deployment.');
}
