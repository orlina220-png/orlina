import { describe, expect, it, vi } from 'vitest';
import { publicSnapshots } from '../cloudflare/public-snapshots.mjs';
import { createPublicCache } from '../cloudflare/public-cache.mjs';

function fixture() {
  const data = new Map();
  const kv = { get: (key: string) => structuredClone(data.get(key)), put: (key: string, v: unknown) => data.set(key, structuredClone(v)) };
  const boot = (id = 'build1') => createPublicCache(256, publicSnapshots(kv, id));
  return { data, boot };
}

describe('public projections across runtime eviction', () => {
  it('preserves Dates and absolute TTLs across restarts and isolates builds', async () => {
    const { boot } = fixture();
    const load = vi.fn(async () => ({ createdAt: new Date(0) }));
    const read = (version?: string) => boot(version).read('shop-index', ['store-catalog'], 5000, load);
    vi.useFakeTimers();
    try {
      await read();
      vi.advanceTimersByTime(4900);
      expect((await read()).createdAt.toISOString()).toBe(new Date(0).toISOString());
      expect(load).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(101);
      await read();
      await read('build2');
      expect(load).toHaveBeenCalledTimes(3);
    } finally { vi.useRealTimers(); }
  });

  it('invalidates an evicted product selectively, including a load racing an edit', async () => {
    const { boot } = fixture();
    const runtime = boot();
    const read = (slug: string) => boot().read('detail:' + slug, ['product:' + slug], 30000, async () => 'fresh');
    for (const slug of ['a', 'b']) await runtime.read('detail:' + slug, ['product:' + slug], 30000, async () => 'first');
    boot().invalidate(['product:a']);
    expect(await read('a')).toBe('fresh');
    expect(await read('b')).toBe('first');
    const race = runtime.read('detail:c', ['product:c'], 30000, async () => 'old');
    runtime.invalidate(['product:c']);
    await race;
    expect(await read('c')).toBe('fresh');
  });

  it('never saves private or unbounded user keys, empty detail misses or oversized projections', async () => {
    const { data, boot } = fixture();
    for (const key of ['checkout', 'cart', 'admin', 'search:a', 'orders', 'offers']) {
      await boot().read(key, [], 5000, async () => 'not allowed');
    }
    await boot().read('detail:a', [], 5000, async () => null);
    await boot().read('home', [], 5000, async () => 'x'.repeat(190000));
    expect(data.size).toBe(0);
  });
});
