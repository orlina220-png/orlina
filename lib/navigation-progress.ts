/**
 * Starts the top navigation progress bar for navigations that do not come from a link click,
 * such as `router.push` after a filter change. Link clicks are detected automatically.
 * Pass the destination so pushing the URL that is already open does not start the bar.
 */
export const NAVIGATION_START_EVENT = 'orlina:navigation-start';

export function startNavigationProgress(href?: string) {
  if (typeof window === 'undefined') return;
  if (href) {
    try {
      const target = new URL(href, window.location.href);
      if (target.origin !== window.location.origin) return;
      if (target.pathname === window.location.pathname && target.search === window.location.search) return;
    } catch {
      return;
    }
  }
  window.dispatchEvent(new Event(NAVIGATION_START_EVENT));
}
