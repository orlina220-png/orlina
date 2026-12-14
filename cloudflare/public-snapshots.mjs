// SQLite-backed DO storage preserves selected public projections across idle eviction.
// Fixed slots bound storage even when arbitrary product URLs and filters are requested.
// Hash collisions can only evict another entry. Every read checks the full key and tags.
const fixed = new Set(['home', 'shop-index', 'categories', 'public-settings', 'returns-policy',
  'shipping-policy', 'store-layout', 'checkout-active-governorates-v1', 'sitemap']);

function slot(text) {
  let hash = 0;
  for (const char of text) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return hash & 511;
}

function snapshotKey(key) {
  if (fixed.has(key)) return 'catalog:' + key;
  if (key.startsWith('detail:') || key.startsWith('related:')) return 'catalog:item:' + slot(key);
  if (key.startsWith('shop-cards:')) return 'catalog:grid:' + (slot(key) % 24);
}

function revisionKey(tag) {
  return 'catalog:rev:' + (tag.startsWith('product:') ? 'product:' + slot(tag) : tag);
}

export function publicSnapshots(kv, build) {
  return {
    get(key, tags) {
      const id = snapshotKey(key);
      if (!id) return;
      const saved = kv.get(id);
      if (!saved || saved.key !== key || saved.build !== build || saved.expires <= Date.now()) return;
      if (saved.tags.length !== tags.length || tags.some((tag, i) =>
        saved.tags[i] !== tag || saved.versions[i] !== kv.get(revisionKey(tag)))) return;
      return saved;
    },
    put(key, tags, value, expires) {
      const id = snapshotKey(key);
      // Never persist speculative misses or an oversized record. Date fields use structured clone.
      if (!id || value == null || JSON.stringify(value).length > 180_000) return;
      kv.put(id, { key, build, expires, tags, versions: tags.map(tag => kv.get(revisionKey(tag))), value });
    },
    invalidate(tags) {
      for (const tag of tags) kv.put(revisionKey(tag), crypto.randomUUID());
    },
  };
}
