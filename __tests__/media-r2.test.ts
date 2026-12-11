import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { contentHash, prepareMedia, sniffMediaType, validateMedia, variantWidths } from '@/lib/media-processing';
import { assertSafeObjectKey, publicMediaUrl, r2ConfigFromEnv, signR2Request } from '@/lib/r2-client';
import { mediaBaseUrl, selectUploadProvider, uploadToR2 } from '@/lib/media-storage';
import * as cloudflareMedia from '@/lib/media-cloudflare';
import { shareImageUrl } from '@/lib/media';
import imageLoader from '@/lib/image-loader';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/admin/media/upload/route';

vi.mock('@/lib/auth', () => ({ requireAdminSession: vi.fn(async () => ({})) }));

const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(16).fill(0)]);
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, ...ascii('PNG'));
const MP4 = bytes(0, 0, 0, 0x18, ...ascii('ftypisom'));
const HEIC = bytes(0, 0, 0, 0x18, ...ascii('ftypheic'));

const r2Env = {
  R2_ACCOUNT_ID: 'a'.repeat(32),
  R2_ACCESS_KEY_ID: 'test-access-key',
  R2_SECRET_ACCESS_KEY: 'test-secret-key',
  R2_BUCKET: 'orlina-media',
  MEDIA_PUBLIC_BASE_URL: 'https://media.orlina.test',
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('file signature validation', () => {
  it('detects the real type from magic bytes', () => {
    expect(sniffMediaType(JPEG)).toBe('image/jpeg');
    expect(sniffMediaType(PNG)).toBe('image/png');
    expect(sniffMediaType(MP4)).toBe('video/mp4');
    expect(sniffMediaType(HEIC)).toBeNull();
    expect(sniffMediaType(bytes(...ascii('<svg xmlns')))).toBeNull();
  });

  it('rejects a file whose content does not match its declared type', () => {
    expect(() => validateMedia(PNG, 'image/jpeg')).toThrow(/does not match/);
    expect(() => validateMedia(bytes(...ascii('<?php echo')), 'image/jpeg')).toThrow(/Unsupported/);
    expect(() => validateMedia(HEIC, 'image/heic')).toThrow(/Unsupported/);
  });

  it('accepts matching files and enforces size limits', () => {
    expect(validateMedia(JPEG, 'image/jpeg')).toEqual({ type: 'image/jpeg', kind: 'image', extension: 'jpg' });
    expect(validateMedia(MP4, 'video/quicktime').kind).toBe('video');
    const big = new Uint8Array(2 * 1024 * 1024);
    big.set(JPEG);
    expect(() => validateMedia(big, 'image/jpeg', { MEDIA_MAX_IMAGE_MB: '1' })).toThrow(/smaller than 1 MB/);
  });
});

describe('optimized variants', () => {
  it('never upscales and never stores two identical widths', () => {
    expect(variantWidths(3000)).toEqual([480, 960, 1600]);
    expect(variantWidths(1600)).toEqual([480, 960, 1600]);
    expect(variantWidths(1200)).toEqual([480, 960, 1200]);
    expect(variantWidths(960)).toEqual([480, 960]);
    expect(variantWidths(700)).toEqual([480, 700]);
    expect(variantWidths(300)).toEqual([300]);
    expect(variantWidths(50)).toEqual([]);
  });

  it('builds content-addressed WebP variants and keeps the original', async () => {
    const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#a56a78' } }).jpeg().toBuffer();
    const prepared = await prepareMedia(new Uint8Array(photo), 'image/jpeg');
    const hash = contentHash(new Uint8Array(photo));
    expect(prepared.objects.map((object) => object.key)).toEqual([
      `catalog/${hash}/480.webp`,
      `catalog/${hash}/960.webp`,
      `catalog/${hash}/1200.webp`,
      `catalog/${hash}/original.jpg`,
    ]);
    expect(prepared.primaryKey).toBe(`catalog/${hash}/1200.webp`);
    const widths = await Promise.all(prepared.objects.slice(0, 3).map(async (object) => (await sharp(object.body).metadata()).width));
    expect(widths).toEqual([480, 960, 1200]);
    // Same bytes, same keys: re-running a migration never creates duplicates.
    expect((await prepareMedia(new Uint8Array(photo), 'image/jpeg')).primaryKey).toBe(prepared.primaryKey);
  });

  it('stores videos as uploaded', async () => {
    const prepared = await prepareMedia(MP4, 'video/mp4');
    expect(prepared.objects).toHaveLength(1);
    expect(prepared.primaryKey).toMatch(/^catalog\/[a-f0-9]{32}\/original\.mp4$/);
  });
});

describe('image loader', () => {
  const base = 'https://media.orlina.test/catalog/0123456789abcdef0123456789abcdef';
  it('picks the smallest stored variant that covers the requested width', () => {
    expect(imageLoader({ src: `${base}/1600.webp`, width: 384 })).toBe(`${base}/480.webp`);
    expect(imageLoader({ src: `${base}/1600.webp`, width: 640 })).toBe(`${base}/960.webp`);
    expect(imageLoader({ src: `${base}/1600.webp`, width: 3840 })).toBe(`${base}/1600.webp`);
  });

  it('never asks for a variant wider than the photo', () => {
    expect(imageLoader({ src: `${base}/700.webp`, width: 640 })).toBe(`${base}/700.webp`);
    expect(imageLoader({ src: `${base}/700.webp`, width: 256 })).toBe(`${base}/480.webp`);
    expect(imageLoader({ src: `${base}/300.webp`, width: 640 })).toBe(`${base}/300.webp`);
  });

  it('keeps Cloudinary resizing for URLs not migrated yet, and leaves other files alone', () => {
    expect(imageLoader({ src: 'https://res.cloudinary.com/demo/image/upload/v1/orlina/a.jpg', width: 640 }))
      .toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v1/orlina/a.jpg');
    expect(imageLoader({ src: `${base}/original.gif`, width: 640 })).toBe(`${base}/original.gif`);
    expect(imageLoader({ src: '/brand/orlina-logo.jpeg', width: 640 })).toBe('/brand/orlina-logo.jpeg');
  });
});

describe('R2 configuration and signing', () => {
  it('only switches uploads to R2 when explicitly enabled and fully configured', () => {
    const cloudinary = { CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' };
    expect(selectUploadProvider({ ...r2Env, ...cloudinary })).toBe('cloudinary');
    expect(selectUploadProvider({ ...r2Env, ...cloudinary, MEDIA_UPLOAD_PROVIDER: 'r2' })).toBe('r2');
    expect(selectUploadProvider({ ...cloudinary, MEDIA_UPLOAD_PROVIDER: 'r2' })).toBe('unavailable');
    expect(selectUploadProvider({ ORLINA_PAGES_PRODUCTION: '1' })).toBe('unavailable');
  });

  it('refuses the r2.dev development URL and plain http as the public media domain', () => {
    expect(mediaBaseUrl({ MEDIA_PUBLIC_BASE_URL: 'https://media.orlina.test/' })).toBe('https://media.orlina.test');
    expect(mediaBaseUrl({ MEDIA_PUBLIC_BASE_URL: 'https://pub-123.r2.dev' })).toBeNull();
    expect(mediaBaseUrl({ MEDIA_PUBLIC_BASE_URL: 'http://media.orlina.test' })).toBeNull();
  });

  it('validates the account id and object keys', () => {
    expect(r2ConfigFromEnv({})).toBeNull();
    expect(() => r2ConfigFromEnv({ ...r2Env, R2_ACCOUNT_ID: 'not-an-id' })).toThrow(/32-character/);
    expect(() => assertSafeObjectKey('../secrets')).toThrow();
    expect(() => assertSafeObjectKey('catalog//x')).toThrow();
    expect(() => publicMediaUrl('https://media.orlina.test', 'Catalog/X')).toThrow();
  });

  it('produces a deterministic SigV4 signature bound to the key, body and secret', () => {
    const config = r2ConfigFromEnv(r2Env)!;
    const now = new Date('2026-12-07T10:00:00Z');
    const body = new Uint8Array([1, 2, 3]);
    const signed = signR2Request(config, { method: 'PUT', key: 'catalog/x/480.webp', body, headers: { 'Content-Type': 'image/webp' }, now });
    expect(signed.url).toBe(`https://${'a'.repeat(32)}.r2.cloudflarestorage.com/orlina-media/catalog/x/480.webp`);
    expect(signed.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=test-access-key\/20261207\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/);
    expect(signed.headers['x-amz-date']).toBe('20261207T100000Z');
    expect(signR2Request(config, { method: 'PUT', key: 'catalog/x/480.webp', body, headers: { 'Content-Type': 'image/webp' }, now }).headers.authorization).toBe(signed.headers.authorization);
    expect(signR2Request(config, { method: 'PUT', key: 'catalog/x/960.webp', body, headers: { 'Content-Type': 'image/webp' }, now }).headers.authorization).not.toBe(signed.headers.authorization);
    expect(signR2Request({ ...config, secretAccessKey: 'other' }, { method: 'PUT', key: 'catalog/x/480.webp', body, headers: { 'Content-Type': 'image/webp' }, now }).headers.authorization).not.toBe(signed.headers.authorization);
  });

  it('uploads every object with immutable caching and returns the custom-domain URL', async () => {
    const puts: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      puts.push({ url, headers: init.headers as Record<string, string> });
      return new Response(null, { status: 200 });
    }));
    const { url, prepared } = await uploadToR2(MP4, 'video/mp4', r2Env);
    expect(url).toBe(`https://media.orlina.test/${prepared.primaryKey}`);
    expect(puts).toHaveLength(1);
    expect(puts[0].headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(puts[0].headers['content-type']).toBe('video/mp4');
  });
});

describe('production media upload', () => {
  function nativeBindings() {
    const bindings = {
      CATALOG_MEDIA: { put: vi.fn(async (..._args: Parameters<cloudflareMedia.CatalogMediaBindings['CATALOG_MEDIA']['put']>) => null) },
      CATALOG_IMAGES: {
        async info(input) {
          return sharp(Buffer.from(await new Response(input).arrayBuffer())).metadata();
        },
        input(input) {
          return {
            transform({ width }) {
              return {
                async output({ format, quality }) {
                  const source = Buffer.from(await new Response(input).arrayBuffer());
                  const encoded = await sharp(source).rotate().resize({ width, withoutEnlargement: true })
                    .toFormat(format === 'image/webp' ? 'webp' : 'jpeg', { quality }).toBuffer();
                  return { response: () => new Response(new Uint8Array(encoded), { headers: { 'Content-Type': format } }) };
                },
              };
            },
          };
        },
      },
    } satisfies cloudflareMedia.CatalogMediaBindings;
    return bindings;
  }

  it('uses the native bucket from the admin endpoint, preserves the original, and sends no Cloudinary requests', async () => {
    const bindings = nativeBindings();
    vi.spyOn(cloudflareMedia, 'getCatalogMediaBindings').mockReturnValue(bindings);
    vi.stubEnv('ORLINA_CLOUDFLARE', '1');
    vi.stubEnv('MEDIA_UPLOAD_PROVIDER', 'r2');
    vi.stubEnv('MEDIA_PUBLIC_BASE_URL', r2Env.MEDIA_PUBLIC_BASE_URL);
    for (const name of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) vi.stubEnv(name, 'fixture');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#a56a78' } }).jpeg().toBuffer();
    const form = new FormData();
    form.append('file', new File([new Uint8Array(photo)], 'photo.jpg', { type: 'image/jpeg' }));
    const response = await POST(new NextRequest('https://orlina.test/api/admin/media/upload', { method: 'POST', body: form }));
    expect(response.status).toBe(200);
    const prefix = `catalog/${contentHash(photo)}`;
    const publicUrl = `${r2Env.MEDIA_PUBLIC_BASE_URL}/${prefix}`;
    expect(await response.json()).toMatchObject({ success: true, url: `${publicUrl}/1200.webp`, count: 1 });
    expect(bindings.CATALOG_MEDIA.put.mock.calls.map(([key]) => key)).toEqual([
      `${prefix}/original.jpg`, `${prefix}/480.webp`, `${prefix}/960.webp`, `${prefix}/1200.webp`,
    ]);
    for (const [, , options] of bindings.CATALOG_MEDIA.put.mock.calls) {
      expect(options).toMatchObject({ httpMetadata: { cacheControl: 'public, max-age=31536000, immutable' }, onlyIf: { etagDoesNotMatch: '*' } });
    }
    expect(Buffer.from(bindings.CATALOG_MEDIA.put.mock.calls[0][1])).toEqual(photo);
    expect(shareImageUrl(`${publicUrl}/1200.webp`)).toBe(`${publicUrl}/original`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns an unavailable provider on Cloudflare if native bindings are missing, even with Cloudinary configured', () => {
    expect(selectUploadProvider({
      ...r2Env, ORLINA_CLOUDFLARE: '1', MEDIA_UPLOAD_PROVIDER: 'r2',
      CLOUDINARY_CLOUD_NAME: 'fixture', CLOUDINARY_API_KEY: 'fixture', CLOUDINARY_API_SECRET: 'fixture',
    })).toBe('unavailable');
  });

  it('keeps a small non-JPEG original and writes a JPEG for Meta previews', async () => {
    const bindings = nativeBindings();
    const fixture = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#123' } }).webp().toBuffer();
    const { url } = await uploadToR2(fixture, 'image/webp', r2Env, bindings);
    expect(url).toMatch(/\/original\.webp$/);
    expect(shareImageUrl(url)).toMatch(/\/original$/);
    const [, [jpegKey, jpegBytes]] = bindings.CATALOG_MEDIA.put.mock.calls;
    expect(jpegKey).toMatch(/\/original\.jpg$/);
    expect((await sharp(jpegBytes).metadata()).format).toBe('jpeg');
  });
});
