/** Optional public GETs share the Pages deadline. Owners retain cancellation and retry control. */
export function readSignal(owner?: AbortSignal): AbortSignal | undefined {
  if (typeof AbortSignal.timeout !== 'function') return owner;
  if (!owner) return AbortSignal.timeout(25_000);
  if (typeof AbortSignal.any !== 'function') return owner;
  return AbortSignal.any([owner, AbortSignal.timeout(25_000)]);
}
