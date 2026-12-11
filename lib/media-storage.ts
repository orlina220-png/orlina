import { prepareMedia } from './media-processing';
import { publicMediaUrl, r2ConfigFromEnv, r2PutObject } from './r2-client';
import { IMMUTABLE } from '@/cloudflare/media-keys.mjs';
import { prepareCloudflareMedia, type CatalogMediaBindings } from './media-cloudflare';

/**
 * Chooses where new admin uploads go.
 *
 * MEDIA_UPLOAD_PROVIDER=r2 switches uploads to Cloudflare R2 (the approved cutover). Until then the
 * existing Cloudinary upload stays in place, so turning R2 off is a one-variable rollback.
 * MEDIA_PUBLIC_BASE_URL is the public media URL: the read-only media Worker
 * (https://orlina-media.<account>.workers.dev) or a custom media domain, never the r2.dev URL.
 */
export type UploadProvider = 'r2' | 'cloudinary' | 'local' | 'unavailable';

export function selectUploadProvider(
  env: Record<string, string | undefined> = process.env,
  bindings?: CatalogMediaBindings,
): UploadProvider {
  if (env.MEDIA_UPLOAD_PROVIDER === 'r2') {
    const storage = env.ORLINA_CLOUDFLARE === '1' ? bindings : bindings ?? r2ConfigFromEnv(env);
    return storage && mediaBaseUrl(env) ? 'r2' : 'unavailable';
  }
  if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) return 'cloudinary';
  return env.ORLINA_PAGES_PRODUCTION === '1' ? 'unavailable' : 'local';
}

export function mediaBaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const value = env.MEDIA_PUBLIC_BASE_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname.endsWith('.r2.dev')) return null;
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function uploadToR2(
  bytes: Uint8Array,
  declaredType: string,
  env: Record<string, string | undefined> = process.env,
  bindings?: CatalogMediaBindings,
) {
  const config = bindings || env.ORLINA_CLOUDFLARE === '1' ? null : r2ConfigFromEnv(env);
  const base = mediaBaseUrl(env);
  if ((!bindings && !config) || !base) throw new Error('R2 media storage is not configured.');
  const prepared = bindings
    ? await prepareCloudflareMedia(bytes, declaredType, env, bindings.CATALOG_IMAGES)
    : await prepareMedia(bytes, declaredType, env);
  for (const object of prepared.objects) {
    if (bindings) {
      // Keep existing immutable objects, including variants created by the earlier migration.
      await bindings.CATALOG_MEDIA.put(object.key, object.body, {
        httpMetadata: { contentType: object.contentType, cacheControl: IMMUTABLE },
        onlyIf: { etagDoesNotMatch: '*' },
      });
    } else if (config) {
      await r2PutObject(config, object.key, object.body, { contentType: object.contentType });
    }
  }
  return { url: publicMediaUrl(base, prepared.primaryKey), prepared };
}
