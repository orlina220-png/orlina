import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const palette = new Map([
  ['#123658', '#532735'], ['#0E2841', '#48212E'], ['#0B2238', '#48212E'], ['#0A2239', '#48212E'], ['#1D4D7A', '#69404D'], ['#265C90', '#80606B'],
  ['#C9A775', '#A56A78'], ['#E2CEAF', '#E4C5CF'], ['#A98652', '#8A5264'], ['#DFC9A8', '#DBB9C5'], ['#DFBE82', '#D0A3AE'],
  ['#F8F5EF', '#FCF7F8'], ['#FAF8F5', '#FCF7F8'], ['#FCFAF6', '#FFFAFB'], ['#EFECE5', '#F2E8EC'], ['#F7F4EE', '#F2E8EC'], ['#FAF7F2', '#FCF7F8'],
  ['#E9DFD1', '#E9D9DE'], ['#EDE8E0', '#E9D9DE'], ['#F3ECE2', '#F4E8EC'], ['#D8CCA', '#D8BCC6'],
]);
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'admin' || entry.name === 'api') continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (file.endsWith('.tsx')) {
      const original = await readFile(file, 'utf8');
      let updated = original;
      for (const [before, after] of palette) updated = updated.replaceAll(before, after);
      updated = updated.replaceAll('ORLINO', 'ORLINO');
      if (updated !== original) await writeFile(file, updated);
    }
  }
}
await walk('app');
await walk('components');
for (const file of ['tailwind.config.js', 'lib/i18n.ts']) {
  let content = await readFile(file, 'utf8');
  for (const [before, after] of palette) content = content.replaceAll(before, after);
  await writeFile(file, content.replaceAll('ORLINO', 'ORLINO'));
}
console.log('Storefront palette and display name refreshed.');
