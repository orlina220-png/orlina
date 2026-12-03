import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const palette = new Map([
  ['#123658', '#532735'], ['#0B192C', '#48212E'], ['#1D4D7A', '#69404D'],
  ['#111827', '#48212E'], ['#2563eb', '#532735'],
  ['#C9A775', '#A56A78'], ['#DFB771', '#D0A3AE'], ['#8C6D3F', '#8A5264'],
  ['#F8F5EF', '#FCF7F8'], ['#FDF9F2', '#F8EDF2'], ['#E9DFD1', '#E9D9DE'],
]);

async function updateTree(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await updateTree(file);
    else if (/\.(tsx?|mjs|md)$/.test(entry.name)) {
      const original = await readFile(file, 'utf8');
      let updated = original;
      // Correct display text without changing URLs, credentials, stored sessions, or account identifiers.
      updated = updated.replaceAll('ORLIO', 'ORLINO').replaceAll('Orlio', 'Orlino').replaceAll('orlio', 'orlino').replaceAll('ORLINA', 'ORLINO').replaceAll('Orlina', 'Orlino').replaceAll('أورلينا', 'أورلينو').replaceAll('أورليو', 'أورلينو');
      if (file.split(path.sep).includes('admin')) {
        for (const [before, after] of palette) updated = updated.replaceAll(before, after);
        updated = updated.replaceAll('rounded-3xl', 'rounded-lg').replaceAll('rounded-2xl', 'rounded-lg');
      }
      if (updated !== original) await writeFile(file, updated);
    }
  }
}
await updateTree('app');
await updateTree('components');
for (const file of ['lib/i18n.ts', 'lib/email.ts', 'lib/excel.ts', 'scripts/refresh-storefront-theme.mjs', 'docs/design-refresh.md']) {
  const original = await readFile(file, 'utf8');
  const updated = original.replaceAll('ORLIO', 'ORLINO').replaceAll('Orlio', 'Orlino').replaceAll('orlio', 'orlino').replaceAll('ORLINA', 'ORLINO').replaceAll('أورلينا', 'أورلينو').replaceAll('أورليو', 'أورلينو');
  if (updated !== original) await writeFile(file, updated);
}
console.log('Orlino display name corrected; admin rose theme applied.');
