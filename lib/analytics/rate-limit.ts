/**
 * Small fixed-window rate limiter kept in memory.
 *
 * Best effort only: on Vercel each warm function instance keeps its own counters, so this slows
 * down a single noisy client but is not a global quota. Use it for low-value endpoints where an
 * occasional extra request is harmless (the Meta event relay), never for security decisions.
 */
export function createRateLimiter({ limit, windowMs, maxKeys = 5000 }: { limit: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return function allow(key: string, now: number = Date.now()): boolean {
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size >= maxKeys) {
        for (const [storedKey, stored] of hits) if (stored.resetAt <= now) hits.delete(storedKey);
        if (hits.size >= maxKeys) hits.delete(hits.keys().next().value as string);
      }
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}
