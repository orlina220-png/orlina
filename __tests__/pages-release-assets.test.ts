import { describe, expect, it, vi } from 'vitest';
import { assetsFor, digest, verifyAssets } from '../scripts/pages-release-assets.mjs';

const oldFile = '/_next/static/chunks/old.js';
const newFile = '/_next/static/chunks/new.css';
const prior = { buildId: 'prior', files: { [oldFile]: digest('old') } };
const candidate = { buildId: 'candidate', files: { [newFile]: digest('new') } };

describe('Pages static release inventory', () => {
  it('verifies both builds against the live hostname before backend cutover', async () => {
    const fetchAsset = vi.fn<typeof fetch>(async url => new Response(new URL(String(url)).pathname === oldFile ? 'old' : 'new'));
    expect(await verifyAssets('https://orlina-store.pages.dev', [candidate, prior], { request: fetchAsset })).toBe(2);
    expect(fetchAsset.mock.calls.map(([url]) => String(url))).toEqual([
      'https://orlina-store.pages.dev' + newFile,
      'https://orlina-store.pages.dev' + oldFile,
    ]);
  });

  it('rejects a 404, incorrect content, and any path shared by different immutable files', async () => {
    await expect(verifyAssets('https://orlina-store.pages.dev', [prior], {
      request: async () => new Response(null, { status: 404 }),
    })).rejects.toThrow('HTTP 404');
    await expect(verifyAssets('https://orlina-store.pages.dev', [prior], {
      request: async () => new Response('different'),
    })).rejects.toThrow('Unexpected contents');
    expect(() => assetsFor([prior, { ...candidate, files: { [oldFile]: digest('new') } }])).toThrow('immutable URL');
    expect(() => assetsFor([{ ...candidate, files: { '/_next/static/../secret.js': digest('new') } }])).toThrow('Invalid asset path');
  });
});
