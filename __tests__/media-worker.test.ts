import { describe, expect, it, vi } from 'vitest';
import worker from '../cloudflare/media-worker.mjs';
import { candidateKeys, catalogKey, IMMUTABLE } from '../cloudflare/media-keys.mjs';
import { shareImageUrl } from '@/lib/media';

const HASH = 'a'.repeat(32);
const VARIANT = `catalog/${HASH}/960.webp`;
const VIDEO = `catalog/${HASH}/original.mp4`;
const PNG_HASH = 'c'.repeat(32);
const PNG = `catalog/${PNG_HASH}/original.png`;
const BASE = 'https://orlina-media.example.workers.dev';
const ETAG = '"abc123"';
const UPLOADED = new Date('2026-12-07T10:00:00Z');

type Stored = { body: Uint8Array<ArrayBuffer>; contentType: string };

/** Minimal R2 binding with the get() semantics the Worker relies on (onlyIf, range, metadata). */
function fakeBucket(objects: Record<string, Stored>, options: { fail?: boolean } = {}) {
  const get = vi.fn(async (key: string, opts: { onlyIf?: Headers; range?: Headers } = {}) => {
    if (options.fail) throw new Error('R2 down');
    const stored = objects[key];
    if (!stored) return null;
    const meta = {
      key,
      size: stored.body.byteLength,
      httpEtag: ETAG,
      uploaded: UPLOADED,
      writeHttpMetadata(headers: Headers) {
        headers.set('Content-Type', stored.contentType);
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      },
    };
    if (opts.onlyIf?.get('If-None-Match') === ETAG) return meta;
    const rangeHeader = opts.range?.get('Range');
    if (rangeHeader) {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(rangeHeader)!;
      const offset = Number(start);
      const length = Number(end) - offset + 1;
      return { ...meta, range: { offset, length }, body: new Blob([stored.body.slice(offset, offset + length)]).stream() };
    }
    return { ...meta, body: new Blob([stored.body]).stream() };
  });
  return { get, put: vi.fn(), delete: vi.fn(), list: vi.fn(), head: vi.fn() };
}

const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const video = new Uint8Array(Array.from({ length: 100 }, (_, index) => index));
const env = () => ({ MEDIA: fakeBucket({ [VARIANT]: { body: webp, contentType: 'image/webp' }, [VIDEO]: { body: video, contentType: 'video/mp4' }, [PNG]: { body: webp, contentType: 'image/png' } }) });
const call = (path: string, init?: RequestInit, bindings = env()) => worker.fetch(new Request(BASE + path, init), bindings);

describe('media worker key allowlist', () => {
  it('accepts only catalog variants and originals', () => {
    expect(catalogKey(`/${VARIANT}`)).toBe(VARIANT);
    expect(catalogKey(`/catalog/${HASH}/original.jpg`)).toBe(`catalog/${HASH}/original.jpg`);
    for (const path of [
      '/', '/catalog/', `/catalog/${HASH}/`, `/catalog/${'g'.repeat(32)}/960.webp`, `/catalog/${HASH}/960.png`,
      `/catalog/${HASH}/original.html`, `/catalog/${HASH}/original.svg`, `/proofs/${HASH}/original.jpg`,
      `/catalog/${HASH}/../secret.webp`, `/catalog/${HASH}/960.webp/extra`, `//catalog/${HASH}/960.webp`,
    ]) {
      expect(catalogKey(path), path).toBeNull();
    }
  });
});

describe('media worker responses', () => {
  it('serves an approved image with immutable caching, the stored ETag and a type from the key', async () => {
    const response = await call(`/${VARIANT}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect(response.headers.get('ETag')).toBe(ETAG);
    expect(response.headers.get('Last-Modified')).toBe(UPLOADED.toUTCString());
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Content-Length')).toBe(String(webp.byteLength));
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(webp);
  });

  it('answers a matching If-None-Match with 304 and no body', async () => {
    const response = await call(`/${VARIANT}`, { headers: { 'If-None-Match': ETAG } });
    expect(response.status).toBe(304);
    expect(response.headers.get('ETag')).toBe(ETAG);
    expect(response.body).toBeNull();
  });

  it('refuses writes, deletes and listings without touching R2', async () => {
    const bindings = env();
    for (const method of ['PUT', 'POST', 'DELETE', 'PATCH']) {
      const response = await call(`/${VARIANT}`, { method, body: method === 'DELETE' ? undefined : 'x' }, bindings);
      expect(response.status, method).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, HEAD');
    }
    for (const path of ['/', '/catalog/', `/catalog/${HASH}/`, '/?list-type=2', '/proofs/x.jpg']) {
      expect((await call(path, undefined, bindings)).status, path).toBe(404);
    }
    expect(bindings.MEDIA.get).not.toHaveBeenCalled();
    expect(bindings.MEDIA.put).not.toHaveBeenCalled();
    expect(bindings.MEDIA.delete).not.toHaveBeenCalled();
    expect(bindings.MEDIA.list).not.toHaveBeenCalled();
  });

  it('refuses query strings so the cache cannot be bypassed', async () => {
    const bindings = env();
    const response = await call(`/${VARIANT}?v=1`, undefined, bindings);
    expect(response.status).toBe(404);
    expect(bindings.MEDIA.get).not.toHaveBeenCalled();
  });

  it('returns a short-lived 404 for an approved key that is not stored', async () => {
    const response = await call(`/catalog/${'b'.repeat(32)}/480.webp`);
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
  });

  it('returns 503 without caching when R2 fails', async () => {
    const response = await call(`/${VARIANT}`, undefined, { MEDIA: fakeBucket({}, { fail: true }) });
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('serves byte ranges for video only', async () => {
    const response = await call(`/${VIDEO}`, { headers: { Range: 'bytes=10-19' } });
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 10-19/100');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(Array.from(video.slice(10, 20)));

    const image = await call(`/${VARIANT}`, { headers: { Range: 'bytes=0-3' } });
    expect(image.status).toBe(200);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(webp);
  });

  it('publishes robots.txt that allows only the catalog', async () => {
    const response = await call('/robots.txt');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Allow: /catalog/');
  });
});

describe('original photo path for the feed and link previews', () => {
  it('tries the photo formats in order and never videos', () => {
    expect(candidateKeys(`/catalog/${HASH}/original`)).toEqual(['jpg', 'png', 'webp', 'avif', 'gif'].map((ext) => `catalog/${HASH}/original.${ext}`));
    expect(candidateKeys(`/catalog/${HASH}/originals`)).toEqual([]);
  });

  it('serves the stored original whatever its format, typed from its real key', async () => {
    const response = await call(`/catalog/${PNG_HASH}/original`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect((await call(`/catalog/${'d'.repeat(32)}/original`)).status).toBe(404);
  });

  it('maps only R2 WebP variants to the original path', () => {
    const base = `https://orlina-media.example.workers.dev/catalog/${HASH}`;
    expect(shareImageUrl(`${base}/1600.webp`)).toBe(`${base}/original`);
    expect(shareImageUrl(`${base}/original.jpg`)).toBe(`${base}/original.jpg`);
    expect(shareImageUrl('https://res.cloudinary.com/demo/image/upload/a.jpg')).toBe('https://res.cloudinary.com/demo/image/upload/a.jpg');
    expect(shareImageUrl('/brand/a.webp')).toBe('/brand/a.webp');
  });
});
