import type { Offer } from './offers';

/**
 * One /api/offers request shared by everything on the page (the home hero banner and the offer
 * popup both need it), reused for a minute. Each request is a billed Vercel request, so loading the
 * home page now makes one offers request instead of two.
 */
const SHARE_MS = 60_000;
let shared: { at: number; promise: Promise<Offer[] | null> } | null = null;

export function fetchActiveOffers(): Promise<Offer[] | null> {
  const now = Date.now();
  if (shared && now - shared.at < SHARE_MS) return shared.promise;
  const promise = fetch('/api/offers')
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { offers?: Offer[] } | null) => data?.offers ?? null)
    .catch(() => null);
  shared = { at: now, promise };
  return promise;
}

export function resetOffersRequestForTests() {
  shared = null;
}
