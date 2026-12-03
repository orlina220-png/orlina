import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const adapterRoot = dirname(require.resolve('@opennextjs/cloudflare/package.json'));
const preload = process.platform === 'win32'
  ? ['--require', fileURLToPath(new URL('./open-next-windows.cjs', import.meta.url))]
  : [];

execFileSync(process.execPath, [...preload, join(adapterRoot, 'dist/cli/index.js'), 'build', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ORLINA_CLOUDFLARE: '1', PRISMA_CLIENT_ENGINE_TYPE: 'client' },
});

// OpenNext serializes local dotenv values as runtime fallbacks. On Cloudflare,
// keep the runtime bindings as the sole source of environment configuration.
writeFileSync(new URL('../.open-next/cloudflare/next-env.mjs', import.meta.url),
  'export const production = {};\nexport const development = {};\nexport const test = {};\n');
