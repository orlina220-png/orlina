// Per runtime object. Entries are disposable and contain public storefront projections only.
/** @param {number} [maxEntries] @param {ReturnType<typeof import('./public-snapshots.mjs').publicSnapshots>} [snapshots] */
export function createPublicCache(maxEntries = 256, snapshots) {
  const entries = new Map();

  // A storage exception must never poison an in-flight promise or block a committed edit.
  // Quarantine this object's snapshots on failure. Still attempt every future invalidation.
  let degraded = false;
  function storageFailure(operation) {
    if (!degraded || operation === 'invalidate') {
      console.error(JSON.stringify({ event: 'orlina_snapshot_failure', operation }));
    }
    degraded = true;
  }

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
      let saved;
      try { if (!degraded) saved = snapshots?.get(key, tags); }
      catch { storageFailure('read'); }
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
        if (!degraded && entries.get(key) === entry) {
          try { snapshots?.put(key, tags, value, entry.expires); }
          catch { storageFailure('write'); }
        }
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
      try { snapshots?.invalidate(changed); }
      catch { storageFailure('invalidate'); }
    },
  };
}

export const PUBLIC_CACHE_INVALIDATION = 'X-Orlina-Public-Invalidation';
