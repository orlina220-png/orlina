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

  it('rejects malformed records and measures the storage cap in UTF-8 bytes', async () => {
    const { data, boot } = fixture();
    data.set('catalog:home', { key: 'home', build: 'build1', expires: Date.now() + 10000, value: 'bad' });
    expect(await boot().read('home', [], 5000, async () => 'fresh')).toBe('fresh');
    await boot().read('categories', [], 5000, async () => 'ش'.repeat(100000));
    expect(data.has('catalog:categories')).toBe(false);
  });

  it.each(['read', 'write', 'invalidate'])('keeps public reads and eviction working on %s failure', async failure => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fail = () => { throw Error('private details'); };
    try {
      const cache = createPublicCache(5, {
        get: failure === 'read' ? fail : () => undefined,
        put: failure === 'write' ? fail : () => {},
        invalidate: failure === 'invalidate' ? fail : () => {},
      });
      const read = (v: number) => cache.read('home', ['tag'], 5000, async () => v);
      expect(await read(1)).toBe(1);
      cache.invalidate(['tag']);
      expect(await read(2)).toBe(2);
      expect(log).toHaveBeenCalledWith(JSON.stringify({event: 'orlina_snapshot_failure', operation: failure}));
    } finally { log.mockRestore(); }
  });
});
