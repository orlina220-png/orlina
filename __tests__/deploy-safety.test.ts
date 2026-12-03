import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findSensitiveFiles } from '../scripts/check-deploy-safety.mjs';

let root: string;
const touch = (rel: string) => {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, 'x');
};

beforeEach(() => { root = mkdtempSync(path.join(os.tmpdir(), 'deploy-safety-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('deployment safety guard', () => {
  it('passes a clean application tree', () => {
    ['app/page.tsx', 'lib/auth.ts', 'public/uploads/products/bag.webp', 'public/brand/logo.png', 'prisma/schema.prisma', 'package.json'].forEach(touch);
    expect(findSensitiveFiles(root)).toEqual([]);
  });

  it('flags environment files, keys, backups, databases and customer payment screenshots', () => {
    ['.env', '.env.example', '.env.before-pool-fix.bak', 'certs/server.pem', 'service-account-prod.json', 'uploads/proofs/receipt.jpg', 'temp_proofs/a.png', 'dev.db', 'package.before-lint-fix.bak'].forEach(touch);
    const found = (findSensitiveFiles(root) as Array<{ file: string; reason: string }>).map((entry) => entry.file).sort();
    expect(found).toEqual(['.env', '.env.before-pool-fix.bak', '.env.example', 'certs/server.pem', 'dev.db', 'package.before-lint-fix.bak', 'service-account-prod.json', 'temp_proofs/a.png', 'uploads/proofs/receipt.jpg']);
  });

  it('ignores dependencies and build output, where packages ship their own sample files', () => {
    ['node_modules/some-pkg/.env', 'node_modules/some-pkg/test/key.pem', '.next/cache/x.db'].forEach(touch);
    expect(findSensitiveFiles(root)).toEqual([]);
  });
});
