import { describe, it, vi, expect } from 'vitest';
import { publicContactSettings, getStoreSettings } from '@/lib/store-settings';
import { runWithCloudflareDatabase } from '@/cloudflare/database-context.mjs';
import { createPublicCache } from '@/cloudflare/public-cache.mjs';
const query = vi.hoisted(() => vi.fn(async () => []));
vi.mock('@/lib/prisma', () => ({ prisma: { siteSetting: { findMany: query } } }));
describe('store configuration', () => {
  it('projects the public allowlist even if unrelated settings are returned', () => {
    const settings = publicContactSettings([{ key: 'wallet_number', value: 'private' }, { key: 'social_whatsapp_enabled', value: 'false' }]);
    expect(settings.social_whatsapp_enabled).toBe('false');
    expect(settings).not.toHaveProperty('wallet_number');
  });
  it('loads both policies and contact once, then reloads on a policy or contact edit', async () => {
    const cache = createPublicCache();
    const load = () => runWithCloudflareDatabase(getStoreSettings, cache);
    await Promise.all([load(), load()]);
    expect(query).toHaveBeenCalledTimes(1);
    for (const tag of ['store-public-settings', 'shipping-policy', 'returns-policy']) {
      cache.invalidate([tag]);
      await load();
    }
    expect(query).toHaveBeenCalledTimes(4);
  });
});
