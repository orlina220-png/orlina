import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const adapterRoot = dirname(require.resolve('@opennextjs/cloudflare/package.json'));
const preload = process.platform === 'win32'
  ? ['--require', fileURLToPath(new URL('./open-next-windows.cjs', import.meta.url))]
  : [];
const flags = process.argv.slice(2);
const productionBackend = flags.includes('--production-backend');
const buildId = randomUUID();
const source = productionBackend
  ? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  : null;
const clean = source && !execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
const argumentsForAdapter = flags.filter((flag) => flag !== '--production-backend');
if (!argumentsForAdapter.some((flag) => /^--config(?:=|$)|^-c$/.test(flag))) {
  argumentsForAdapter.unshift('--config', productionBackend ? 'wrangler.backend.jsonc' : 'wrangler.preview.jsonc');
}

execFileSync(process.execPath, [...preload, join(adapterRoot, 'dist/cli/index.js'), 'build', ...argumentsForAdapter], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ORLINA_CLOUDFLARE: '1',
    PRISMA_CLIENT_ENGINE_TYPE: 'client',
    ORLINA_BUILD_ID: buildId,
    NEXT_DEPLOYMENT_ID: buildId,
    ...(productionBackend && { ORLINA_PAGES_PRODUCTION: '1', NEXT_PUBLIC_SITE_URL: 'https://orlina-store.pages.dev' }),
  },
});

// OpenNext serializes local dotenv values as runtime fallbacks. On Cloudflare,
// keep the runtime bindings as the sole source of environment configuration.
writeFileSync(new URL('../.open-next/cloudflare/next-env.mjs', import.meta.url),
  'export const production = {};\nexport const development = {};\nexport const test = {};\n');

// OpenNext also copies local dotenv files beside the server bundle. Nothing imports them on
// Cloudflare, so remove them rather than leave secrets in a deployable folder.
const serverBundle = new URL('../.open-next/server-functions/default/', import.meta.url);
for (const name of readdirSync(serverBundle)) {
  if (/^(\.env|\.dev\.vars)(\..+)?$/i.test(name)) rmSync(new URL(name, serverBundle), { force: true });
}

writeFileSync(new URL('../.open-next/orlina-build-target', import.meta.url),
  productionBackend ? 'pages-backend\n' : 'workers-preview\n');
writeFileSync(new URL('../.open-next/cloudflare/orlina-build.mjs', import.meta.url),
  `export const buildId = ${JSON.stringify(buildId)};\n`);
if (source) writeFileSync(new URL('../.open-next/orlina-source-commit', import.meta.url), source + '\n');
if (source) writeFileSync(new URL('../.open-next/orlina-build-status', import.meta.url), clean ? 'clean\n' : 'dirty\n');
