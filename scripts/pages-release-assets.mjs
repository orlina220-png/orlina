import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const manifestName = 'orlina-release.json';
const prefix = '/_next/static/';
const validAsset = /^\/_next\/static\/(?:[\w.@+-]+\/)*[\w.@+-]+$/;
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function pagesWorkerSource(entry, buildId) {
  if (!entry.includes('__ORLINA_BUILD_ID__')) throw new Error('Pages source lost its build ID placeholder.');
  // The single-file workerd entry takes exported handlers and classes.
  return entry.replace(/^export const (RELEASE_STATE_PATH|BACKEND_BUILD_HEADER) /gm, 'const $1 ')
    .replace('__ORLINA_BUILD_ID__', buildId);
}

export function inventory(root) {
  const staticDir = path.join(root, '_next/static');
  const files = {};
  function visit(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) {
        const asset = prefix + path.relative(staticDir, file).split(path.sep).join('/');
        files[asset] = digest(readFileSync(file));
      } else {
        throw new Error('Unexpected static asset type: ' + entry.name);
      }
    }
  }
  visit(staticDir);
  return files;
}

export function assetsFor(builds) {
  const files = {};
  for (const { buildId, files: buildFiles } of builds) {
    if (!/^[\w-]{1,80}$/.test(buildId) || !buildFiles || !Object.keys(buildFiles).length) {
      throw new Error('Invalid release asset inventory.');
    }
    for (const [asset, hash] of Object.entries(buildFiles)) {
      if (!validAsset.test(asset) || asset.split('/').some(part => part === '.' || part === '..') || !/^[0-9a-f]{64}$/.test(hash)) {
        throw new Error('Invalid asset path or digest in release inventory.');
      }
      if (files[asset] && files[asset] !== hash) throw new Error('Different assets share an immutable URL: ' + asset);
      files[asset] = hash;
    }
  }
  return files;
}

export function manifestAt(root) {
  const manifest = JSON.parse(readFileSync(path.join(root, manifestName), 'utf8'));
  if (manifest.version !== 1 || !manifest.builds?.length || manifest.builds.length > 3) {
    throw new Error('Invalid Pages release manifest.');
  }
  assetsFor(manifest.builds);
  return manifest;
}

export async function verifyAssets(origin, builds, { destination, request = fetch } = {}) {
  const entries = Object.entries(assetsFor(builds));
  async function verify([asset, hash]) {
    const response = await request(new URL(asset, origin), {
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new Error(asset + ' returned HTTP ' + response.status);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== hash) throw new Error('Unexpected contents for ' + asset);
    if (destination) {
      const file = path.join(destination, asset.slice(1));
      if (existsSync(file)) {
        if (digest(readFileSync(file)) !== hash) throw new Error('Asset collision for ' + asset);
      } else {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, bytes, { flag: 'wx' });
      }
    }
  }
  for (let offset = 0; offset < entries.length; offset += 8) {
    await Promise.all(entries.slice(offset, offset + 8).map(verify));
  }
  return entries.length;
}
