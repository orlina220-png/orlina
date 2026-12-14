// Per runtime object. Entries are disposable and contain public storefront projections only.
export function createPublicCache(maxEntries = 256) {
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

      record?.('miss');
      if (existing) entries.delete(key);
      if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
      const entry = { tags, expires: Date.now() + Math.max(ttl, 30_000), loading: true, value: null };
      entry.value = Promise.resolve().then(load).then((value) => {
        entry.expires = Date.now() + (value === null ? Math.min(ttl, 30_000) : ttl);
        entry.loading = false;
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
      for (const [key, entry] of entries) {
        if (entry.tags.some((tag) => changed.has(tag))) entries.delete(key);
      }
    },
  };
}

export const PUBLIC_CACHE_INVALIDATION = 'X-Orlina-Public-Invalidation';
