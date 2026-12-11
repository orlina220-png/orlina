import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findSensitiveFiles } from './check-deploy-safety.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const assets = path.join(root, '.open-next', 'assets');
const destination = path.join(root, '.pages-dist');
const buildTarget = path.join(root, '.open-next', 'orlina-build-target');

if (!existsSync(buildTarget) || readFileSync(buildTarget, 'utf8').trim() !== 'pages-backend'
  || !existsSync(path.join(assets, '_next', 'static'))) {
  throw new Error('Run npm run build:pages:backend before staging Pages assets.');
}

if (existsSync(destination)) {
  if (!lstatSync(destination).isDirectory() || realpathSync(destination) !== destination) {
    throw new Error('Pages output must be a directory inside the project.');
  }
  rmSync(destination, { recursive: true });
}
mkdirSync(destination, { recursive: true });

const publicNames = new Set(readdirSync(path.join(root, 'public')));
// Local product uploads are not deployment inputs. Cloudflare uses Cloudinary.
publicNames.delete('uploads');
const exclude = ['/_next/static/*'];
cpSync(path.join(assets, '_next', 'static'), path.join(destination, '_next', 'static'), { recursive: true });

for (const file of readdirSync(assets, { withFileTypes: true })) {
  if (!publicNames.has(file.name)) continue;
  cpSync(path.join(assets, file.name), path.join(destination, file.name), { recursive: true });
  if (file.name.startsWith('_')) continue;
  exclude.push(`/${file.name}${file.isDirectory() ? '/*' : ''}`);
}

// The edge cache key carries the build, so HTML cached before a deploy is never served after it.
const buildId = readFileSync(path.join(assets, 'BUILD_ID'), 'utf8').trim();
if (!/^[\w-]+$/.test(buildId)) throw new Error('Unexpected Next.js BUILD_ID.');
const entry = readFileSync(path.join(root, 'cloudflare-pages.mjs'), 'utf8');
if (!entry.includes('__ORLINA_BUILD_ID__')) throw new Error('cloudflare-pages.mjs lost its BUILD_ID placeholder.');
writeFileSync(path.join(destination, '_worker.js'), entry.replace('__ORLINA_BUILD_ID__', buildId));
writeFileSync(path.join(destination, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude }, null, 2));
cpSync(path.join(root, 'cloudflare', 'pages', '_redirects'), path.join(destination, '_redirects'));

const found = findSensitiveFiles(destination);
if (found.length) throw new Error(`Pages staging blocked by ${found.map(({ file }) => file).join(', ')}`);
console.log(`Pages output staged with ${exclude.length} static route exclusions.`);
