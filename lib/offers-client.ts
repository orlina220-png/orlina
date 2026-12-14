import { readSignal } from './read-signal';
import type { Offer } from './offers';

// The hero and popup share a single public read. Checkout recomputes eligibility.
const SHARE_MS = 60_000;
let shared: { at: number; promise: Promise<Offer[] | null> } | null = null;

export function fetchActiveOffers(): Promise<Offer[] | null> {
  const now = Date.now();
  if (shared && now - shared.at < SHARE_MS) return shared.promise;
  const promise = fetch('/api/offers', { signal: readSignal() })
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { offers?: Offer[] } | null) => data?.offers ?? null)
    .catch(() => null);
  shared = { at: now, promise };
  return promise;
}

export function resetOffersRequestForTests() {
  shared = null;
}
