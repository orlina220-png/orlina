import { describe, expect, it, vi } from 'vitest';
import { getCloudflareDatabase, runWithCloudflareDatabase } from '@/cloudflare/database-context.mjs';

describe('Cloudflare database context', () => {
  it('shares one client across the requests of a Durable Object', async () => {
    const createClient = vi.fn((shared: boolean) => ({ shared }));
    const database = {};
    const first = await runWithCloudflareDatabase(() => getCloudflareDatabase(createClient), undefined, new Set(), undefined, database);
    const second = await runWithCloudflareDatabase(() => getCloudflareDatabase(createClient), undefined, new Set(), undefined, database);

    expect(first).toBe(second);
    expect(first).toEqual({ shared: true });
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it('gives each plain Worker request a client of its own', async () => {
    const createClient = vi.fn((shared: boolean) => ({ shared }));
    const first = await runWithCloudflareDatabase(() => {
      const client = getCloudflareDatabase(createClient);
      expect(getCloudflareDatabase(createClient)).toBe(client);
      return client;
    });
    const second = await runWithCloudflareDatabase(() => getCloudflareDatabase(createClient));

    expect(first).not.toBe(second);
    expect(first).toEqual({ shared: false });
    expect(createClient).toHaveBeenCalledTimes(2);
  });

  it('returns nothing outside a Cloudflare request', () => {
    expect(getCloudflareDatabase(() => ({}))).toBeUndefined();
  });
});
