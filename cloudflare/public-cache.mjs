// Per runtime object. Entries are disposable and contain public storefront projections only.
/** @param {number} [maxEntries] @param {ReturnType<typeof import('./public-snapshots.mjs').publicSnapshots>} [snapshots] */
export function createPublicCache(maxEntries = 256, snapshots) {
  const entries = new Map();

  return {
    /** @template T @param {string} key @param {string[]} tags @param {number} ttl @param {() => Promise<T>} load @param {(status: string) => void} [record] @returns {Promise<T>} */
    async read(key, tags, ttl, load, record) {
      const existing = entries.get(key);
      if (existing && existing.expires > Date.now()) {
        entries.delete(key);
        entries.set(key, existing);
        record?.(existing.loading ? 'coalesced' : 'hit');
        return existing.value;
      }

      if (existing) entries.delete(key);
      if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
      // Read synchronously before starting the load so concurrent requests see one promise.
      const saved = snapshots?.get(key, tags);
      if (saved) {
        record?.('snapshot');
        entries.set(key, { tags, expires: saved.expires, loading: false, value: saved.value });
        return saved.value;
      }
      record?.('miss');
      const entry = { tags, expires: Date.now() + Math.max(ttl, 30_000), loading: true, value: null };
      entry.value = Promise.resolve().then(load).then((value) => {
        entry.expires = Date.now() + (value === null ? Math.min(ttl, 30_000) : ttl);
        entry.loading = false;
        // An invalidation while the query was running must not repopulate either layer.
        if (entries.get(key) === entry) snapshots?.put(key, tags, value, entry.expires);
        return value;
      }, (error) => {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      });
      entries.set(key, entry);
      return entry.value;
    },

    invalidate(tags) {
      const changed = new Set(tags);
      snapshots?.invalidate(changed);
      for (const [key, entry] of entries) {
        if (entry.tags.some((tag) => changed.has(tag))) entries.delete(key);
      }
    },
  };
}

export const PUBLIC_CACHE_INVALIDATION = 'X-Orlina-Public-Invalidation';
