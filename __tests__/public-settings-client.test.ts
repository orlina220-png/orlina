import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchPublicSettings,
  invalidatePublicSettingsCache,
  DEFAULT_PUBLIC_SETTINGS,
} from '../lib/public-settings-client';

describe('fetchPublicSettings', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    invalidatePublicSettingsCache();
  });

  it('provides sensible default settings', () => {
    expect(DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number).toBe('01271188308');
    expect(DEFAULT_PUBLIC_SETTINGS.social_whatsapp_enabled).toBe('true');
    expect(DEFAULT_PUBLIC_SETTINGS.social_instagram_url).toBe('');
    expect(DEFAULT_PUBLIC_SETTINGS.social_facebook_url).toBe('');
    expect(DEFAULT_PUBLIC_SETTINGS.social_tiktok_url).toBe('');
  });

  it('deduplicates simultaneous calls into a single network fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        ok: true,
        json: async () => ({
          social_whatsapp_number: '01299999999',
          concierge_phone: '01299999999',
        }),
      } as Response;
    });

    const [res1, res2] = await Promise.all([
      fetchPublicSettings(),
      fetchPublicSettings(),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res1.social_whatsapp_number).toBe('01299999999');
    expect(res2.social_whatsapp_number).toBe('01299999999');
  });

  it('allows cache invalidation and force refresh', async () => {
    let callCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount += 1;
      return {
        ok: true,
        json: async () => ({
          social_whatsapp_number: `0120000000${callCount}`,
        }),
      } as Response;
    });

    const first = await fetchPublicSettings();
    expect(first.social_whatsapp_number).toBe('01200000001');

    // Cached call: no extra fetch
    const cached = await fetchPublicSettings();
    expect(cached.social_whatsapp_number).toBe('01200000001');
    expect(callCount).toBe(1);

    // Force refresh: triggers fetch
    const refreshed = await fetchPublicSettings({ forceRefresh: true });
    expect(refreshed.social_whatsapp_number).toBe('01200000002');
    expect(callCount).toBe(2);

    // Invalidate manually
    invalidatePublicSettingsCache();
    const afterInvalidation = await fetchPublicSettings();
    expect(afterInvalidation.social_whatsapp_number).toBe('01200000003');
    expect(callCount).toBe(3);
  });

  it('does not permanently poison cache on network failure and allows retry', async () => {
    let failFirst = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      if (failFirst) {
        failFirst = false;
        throw new Error('Network error');
      }
      return {
        ok: true,
        json: async () => ({
          social_whatsapp_number: '01233333333',
        }),
      } as Response;
    });

    // First call fails, returns defaults
    const failed = await fetchPublicSettings();
    expect(failed.social_whatsapp_number).toBe(DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number);

    // Second call retries because cache was not poisoned
    const retried = await fetchPublicSettings();
    expect(retried.social_whatsapp_number).toBe('01233333333');
  });

  it('cannot restore an invalidated value when responses arrive out of order', async () => {
    const slow = Promise.withResolvers<Response>();
    const spy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(Response.json({ concierge_phone: 'new' }));
    const old = fetchPublicSettings();
    await fetchPublicSettings({ forceRefresh: true });
    slow.resolve(Response.json({ concierge_phone: 'old' }));
    await old;
    expect((await fetchPublicSettings()).concierge_phone).toBe('new');
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
