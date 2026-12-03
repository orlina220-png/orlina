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

let cachedSettings: PublicSettings | null = null;
let inflightPromise: Promise<PublicSettings> | null = null;

/**
 * Clears the client-side settings cache and any active inflight promise,
 * allowing subsequent fetches to retrieve fresh configuration.
 */
export function invalidatePublicSettingsCache(): void {
  cachedSettings = null;
  inflightPromise = null;
}

/**
 * Deduplicates and caches client-side fetches to /api/settings.
 * When multiple layout components mount concurrently (e.g. Footer and WhatsAppFloat),
 * this ensures only 1 HTTP request is made and shared.
 */
export async function fetchPublicSettings(options?: { forceRefresh?: boolean }): Promise<PublicSettings> {
  if (options?.forceRefresh) {
    invalidatePublicSettingsCache();
  }

  if (cachedSettings) return cachedSettings;
  if (!inflightPromise) {
    inflightPromise = (async (): Promise<PublicSettings> => {
      try {
        const res = await fetch('/api/settings');
        if (res.ok) {
          const data = await res.json();
          const resolved: PublicSettings = { ...DEFAULT_PUBLIC_SETTINGS, ...data };
          cachedSettings = resolved;
          return resolved;
        }
      } catch {
        // Return defaults on fetch error / aborted without permanently poisoning cachedSettings
      } finally {
        inflightPromise = null;
      }
      return cachedSettings ?? DEFAULT_PUBLIC_SETTINGS;
    })();
  }

  return inflightPromise;
}
