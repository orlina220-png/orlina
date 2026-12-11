import { getCloudflareContext } from '@opennextjs/cloudflare';
import {
  contentHash, LARGEST_VARIANT, validateMedia, variantWidths, WEBP_QUALITY,
  type MediaObject, type PreparedMedia,
} from './media-processing';

type ImageFormat = 'image/jpeg' | 'image/webp';

export interface CatalogMediaBindings {
  CATALOG_MEDIA: {
    put(key: string, body: Uint8Array, options: {
      httpMetadata: { contentType: string; cacheControl: string };
      onlyIf: { etagDoesNotMatch: '*' };
    }): Promise<unknown>;
  };
  CATALOG_IMAGES: {
    info(input: ReadableStream<Uint8Array>): Promise<{ width?: number; height?: number }>;
    input(input: ReadableStream<Uint8Array>): {
      transform(options: { width: number; fit: 'scale-down' }): {
        output(options: { format: ImageFormat; quality: number; anim?: boolean }): Promise<{ response(): Response }>;
      };
    };
  };
}

export function getCatalogMediaBindings(): CatalogMediaBindings | undefined {
  if (process.env.ORLINA_CLOUDFLARE !== '1' || process.env.MEDIA_UPLOAD_PROVIDER !== 'r2') return;
  const { env } = getCloudflareContext();
  const bindings = env as CloudflareEnv & Partial<CatalogMediaBindings>;
  if (bindings.CATALOG_MEDIA && bindings.CATALOG_IMAGES) {
    return { CATALOG_MEDIA: bindings.CATALOG_MEDIA, CATALOG_IMAGES: bindings.CATALOG_IMAGES };
  }
}

function imageStream(bytes: Uint8Array) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

export async function prepareCloudflareMedia(
  bytes: Uint8Array,
  declaredType: string,
  env: Record<string, string | undefined>,
  images: CatalogMediaBindings['CATALOG_IMAGES'],
): Promise<PreparedMedia> {
  const { type, kind, extension } = validateMedia(bytes, declaredType, env);
  const hash = contentHash(bytes);
  const prefix = `catalog/${hash}`;
  const original: MediaObject = { key: `${prefix}/original.${extension}`, body: bytes, contentType: type };
  const objects = [original];
  let primaryKey = original.key;

  if (kind === 'image') {
    const { width, height } = await images.info(imageStream(bytes));
    if (!width || !height || width * height > 80_000_000) {
      throw new Error('The image is invalid or exceeds 80 megapixels.');
    }

    const transform = async (width: number, format: ImageFormat) => {
      const output = await images.input(imageStream(bytes)).transform({ width, fit: 'scale-down' })
        .output({ format, quality: WEBP_QUALITY, ...(format === 'image/jpeg' && { anim: false }) });
      const response = output.response();
      if (!response.ok || response.headers.get('Content-Type') !== format) {
        throw new Error('The image could not be optimized.');
      }
      return new Uint8Array(await response.arrayBuffer());
    };

    // Resized dimensions reflect EXIF orientation. Keep GIFs at their original URL so they animate.
    if (type !== 'image/gif' && Math.max(width, height) >= 100) {
      const largest = await transform(LARGEST_VARIANT, 'image/webp');
      const { width: displayWidth } = await images.info(imageStream(largest));
      const widths = variantWidths(displayWidth ?? 0);
      for (const width of widths) {
        const key = `${prefix}/${width}.webp`;
        const body = width === widths.at(-1) ? largest : await transform(width, 'image/webp');
        objects.push({ key, body, contentType: 'image/webp' });
        primaryKey = key;
      }
    }

    // The media Worker resolves /original to JPEG or PNG first for Meta and social previews.
    if (type !== 'image/jpeg' && type !== 'image/png') {
      const jpeg = await transform(LARGEST_VARIANT, 'image/jpeg');
      objects.push({ key: `${prefix}/original.jpg`, body: jpeg, contentType: 'image/jpeg' });
    }
  }

  return {
    hash, kind, primaryKey, objects, originalBytes: bytes.byteLength,
    storedBytes: objects.reduce((total, object) => total + object.body.byteLength, 0),
  };
}
