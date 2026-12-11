import { createHash } from 'node:crypto';

/**
 * Media validation and optimization shared by the admin upload route and the R2 migration.
 *
 * Objects are content-addressed: the key contains a SHA-256 of the original bytes, so the same
 * file is never stored twice and every key is immutable (cacheable for a year).
 *
 * Image layout: catalog/<hash>/<width>.webp for width in IMAGE_VARIANT_WIDTHS (never upscaled),
 * plus catalog/<hash>/original.<ext> as an untouched archive copy. The database stores the
 * largest variant URL; lib/image-loader.ts swaps the width for responsive sizes. No on-demand
 * image transformation service is involved.
 */

export const IMAGE_VARIANT_WIDTHS = [480, 960, 1600] as const;
export const LARGEST_VARIANT = IMAGE_VARIANT_WIDTHS[IMAGE_VARIANT_WIDTHS.length - 1];
export const WEBP_QUALITY = 78;

export type MediaKind = 'image' | 'video';

export const SUPPORTED_MEDIA: Record<string, { extension: string; kind: MediaKind }> = {
  'image/jpeg': { extension: 'jpg', kind: 'image' },
  'image/png': { extension: 'png', kind: 'image' },
  'image/webp': { extension: 'webp', kind: 'image' },
  'image/gif': { extension: 'gif', kind: 'image' },
  'image/avif': { extension: 'avif', kind: 'image' },
  'video/mp4': { extension: 'mp4', kind: 'video' },
  'video/webm': { extension: 'webm', kind: 'video' },
  'video/quicktime': { extension: 'mov', kind: 'video' },
};

export function mediaLimits(env: Record<string, string | undefined> = process.env) {
  const mb = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 500 ? parsed : fallback;
  };
  return {
    imageBytes: mb(env.MEDIA_MAX_IMAGE_MB, 20) * 1024 * 1024,
    videoBytes: mb(env.MEDIA_MAX_VIDEO_MB, 100) * 1024 * 1024,
  };
}

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** Detects the real type from the file signature (magic bytes), ignoring the declared type. */
export function sniffMediaType(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'image/png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (ascii(bytes, 0, 4) === 'GIF8') return 'image/gif';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  if (ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    // HEIC/HEIF photos share the container; they are not supported, never mistaken for video.
    if (/^(?:hei[cfsx]|hevc|hevx|mif1|msf1|avci)$/.test(brand)) return null;
    return 'video/mp4';
  }
  return null;
}

/** Declared and detected types must agree (MP4/MOV share a container, so they are interchangeable). */
export function validateMedia(bytes: Uint8Array, declaredType: string, env?: Record<string, string | undefined>) {
  const detected = sniffMediaType(bytes);
  const declared = SUPPORTED_MEDIA[declaredType] ? declaredType : null;
  if (!detected || !SUPPORTED_MEDIA[detected]) throw new Error('Unsupported or unrecognised file. Use JPEG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV.');
  const container = (type: string) => (type === 'video/quicktime' ? 'video/mp4' : type);
  if (declared && container(declared) !== container(detected)) throw new Error('The file content does not match its file type.');
  const type = declared && container(declared) === container(detected) ? declared : detected;
  const { kind, extension } = SUPPORTED_MEDIA[type];
  const limits = mediaLimits(env);
  const limit = kind === 'image' ? limits.imageBytes : limits.videoBytes;
  if (bytes.byteLength === 0 || bytes.byteLength > limit) throw new Error(`Files of this type must be smaller than ${Math.round(limit / 1024 / 1024)} MB.`);
  return { type, kind, extension };
}

export function contentHash(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 32);
}

export interface MediaObject {
  key: string;
  body: Uint8Array;
  contentType: string;
}

export interface PreparedMedia {
  hash: string;
  kind: MediaKind;
  /** The key whose URL is stored in the database. */
  primaryKey: string;
  objects: MediaObject[];
  originalBytes: number;
  storedBytes: number;
}

type SharpFactory = (input: Uint8Array, options?: Record<string, unknown>) => {
  rotate(): ReturnType<SharpFactory>;
  resize(options: Record<string, unknown>): ReturnType<SharpFactory>;
  webp(options: Record<string, unknown>): ReturnType<SharpFactory>;
  toBuffer(): Promise<Buffer>;
  metadata(): Promise<{ width?: number; height?: number; orientation?: number; pages?: number }>;
};

async function loadSharp(): Promise<SharpFactory | null> {
  try {
    const sharpModule = await import('sharp');
    return (sharpModule.default ?? sharpModule) as unknown as SharpFactory;
  } catch {
    return null;
  }
}

/**
 * Prepares the objects to store for one upload. When sharp is unavailable (Workers runtime) or the
 * image is animated, the original is stored as-is and used directly.
 */
export async function prepareMedia(bytes: Uint8Array, declaredType: string, env?: Record<string, string | undefined>): Promise<PreparedMedia> {
  const { type, kind, extension } = validateMedia(bytes, declaredType, env);
  const hash = contentHash(bytes);
  const originalKey = `catalog/${hash}/original.${extension}`;
  const original: MediaObject = { key: originalKey, body: bytes, contentType: type };

  if (kind === 'video') {
    return { hash, kind, primaryKey: originalKey, objects: [original], originalBytes: bytes.byteLength, storedBytes: bytes.byteLength };
  }

  const sharp = await loadSharp();
  if (!sharp || type === 'image/gif') {
    return { hash, kind, primaryKey: originalKey, objects: [original], originalBytes: bytes.byteLength, storedBytes: bytes.byteLength };
  }
  const metadata = await sharp(bytes, { animated: true }).metadata();
  if ((metadata.pages ?? 1) > 1) {
    return { hash, kind, primaryKey: originalKey, objects: [original], originalBytes: bytes.byteLength, storedBytes: bytes.byteLength };
  }

  // EXIF orientations 5-8 rotate the photo by 90°, so the displayed width is the stored height.
  const displayWidth = (metadata.orientation ?? 1) >= 5 ? metadata.height : metadata.width;
  const widths = variantWidths(displayWidth ?? 0);
  if (!widths.length) {
    return { hash, kind, primaryKey: originalKey, objects: [original], originalBytes: bytes.byteLength, storedBytes: bytes.byteLength };
  }

  const variants: MediaObject[] = [];
  for (const width of widths) {
    const body = await sharp(bytes, { limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY, effort: 5, smartSubsample: true })
      .toBuffer();
    variants.push({ key: `catalog/${hash}/${width}.webp`, body: new Uint8Array(body), contentType: 'image/webp' });
  }
  const objects = [...variants, original];
  return {
    hash,
    kind,
    primaryKey: variants[variants.length - 1].key,
    objects,
    originalBytes: bytes.byteLength,
    storedBytes: objects.reduce((sum, object) => sum + object.body.byteLength, 0),
  };
}

/**
 * Widths to generate for a photo of the given displayed width: each standard width below it, plus
 * the photo's own width (capped at the largest standard width) as the top variant. Never upscales
 * and never stores two identical files. Photos narrower than 100px keep their original only.
 */
export function variantWidths(sourceWidth: number): number[] {
  if (!Number.isFinite(sourceWidth) || sourceWidth < 100) return [];
  const top = Math.min(Math.round(sourceWidth), LARGEST_VARIANT);
  return [...IMAGE_VARIANT_WIDTHS.filter((width) => width < top), top];
}

/** Matches URLs of optimized variants, for the image loader. */
export const VARIANT_URL_PATTERN = /\/catalog\/[a-f0-9]{32}\/(\d{3,4})\.webp$/;
