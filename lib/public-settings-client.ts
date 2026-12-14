import { readSignal } from './read-signal';

export interface PublicSettings {
  social_whatsapp_number: string;
  social_whatsapp_enabled: string;
  social_instagram_url: string;
  social_instagram_enabled: string;
  social_facebook_url: string;
  social_facebook_enabled: string;
  social_tiktok_url: string;
  social_tiktok_enabled: string;
  concierge_phone: string;
}

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  social_whatsapp_number: '01271188308',
  social_whatsapp_enabled: 'true',
  social_instagram_url: '',
  social_instagram_enabled: 'true',
  social_facebook_url: '',
  social_facebook_enabled: 'true',
  social_tiktok_url: '',
  social_tiktok_enabled: 'true',
  concierge_phone: '01271188308',
};

let cached: { expires: number; value: PublicSettings } | undefined;
let pending: { controller: AbortController; promise: Promise<PublicSettings> } | undefined;

export function invalidatePublicSettingsCache(): void {
  cached = undefined;
  pending?.controller.abort();
  pending = undefined;
}

export async function fetchPublicSettings(options?: { forceRefresh?: boolean }): Promise<PublicSettings> {
  if (options?.forceRefresh) invalidatePublicSettingsCache();
  if (cached && cached.expires > Date.now()) return cached.value;
  if (pending) return pending.promise;
  const controller = new AbortController();
  const promise = fetch('/api/settings', { signal: readSignal(controller.signal) })
    .then(async response => {
      if (!response.ok) return DEFAULT_PUBLIC_SETTINGS;
      const value: PublicSettings = { ...DEFAULT_PUBLIC_SETTINGS, ...await response.json() };
      if (controller.signal.aborted) return cached?.value ?? DEFAULT_PUBLIC_SETTINGS;
      if (!response.headers?.get('cache-control')?.includes('no-store')) {
        cached = { value, expires: Date.now() + 60_000 };
      }
      return value;
    })
    .catch(() => cached?.value ?? DEFAULT_PUBLIC_SETTINGS)
    .finally(() => { if (pending?.controller === controller) pending = undefined; });
  pending = { controller, promise };
  return promise;
}
