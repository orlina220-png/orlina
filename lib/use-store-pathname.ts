import { usePathname } from 'next/navigation';

/**
 * When Vercel regenerates the homepage in the background (ISR), Next.js renders the root route
 * with usePathname() === '/index', while the browser hydrates that HTML at '/'. Anything that
 * renders differently on the homepage (the active Home tab) then mismatches and React throws
 * hydration error #418. Map '/index' back to '/' so server and client agree.
 */
export function normalizeStorePathname(pathname: string | null | undefined): string {
  if (!pathname || pathname === '/index') return '/';
  return pathname;
}

/** usePathname() for storefront UI: identical on the server render and in the browser. */
export function useStorePathname(): string {
  return normalizeStorePathname(usePathname());
}
