'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { NAVIGATION_START_EVENT } from '@/lib/navigation-progress';

type Phase = 'idle' | 'loading' | 'done';

/** Never leave the bar on screen if a navigation is cancelled or fails silently. */
const SAFETY_TIMEOUT_MS = 15_000;
const TRICKLE_INTERVAL_MS = 280;
const FADE_OUT_MS = 420;

/**
 * Slim brand-coloured bar at the top of every page (store and admin). It starts the moment a
 * link is clicked (or `startNavigationProgress()` is called), keeps creeping forward while the
 * next page loads, and completes when the new URL renders. Quick navigations finish before the
 * bar fades in, so it only shows when a page is actually slow.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const phaseRef = useRef<Phase>('idle');
  const routeKeyRef = useRef(routeKey);
  const startKeyRef = useRef(routeKey);
  const finishRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let trickle: number | undefined;
    let safety: number | undefined;
    let hide: number | undefined;
    const clearTimers = () => {
      window.clearInterval(trickle);
      window.clearTimeout(safety);
      window.clearTimeout(hide);
    };

    const finish = () => {
      if (phaseRef.current !== 'loading') return;
      clearTimers();
      phaseRef.current = 'done';
      setPhase('done');
      setProgress(100);
      hide = window.setTimeout(() => {
        phaseRef.current = 'idle';
        setPhase('idle');
        setProgress(0);
      }, FADE_OUT_MS);
    };
    finishRef.current = finish;

    const start = () => {
      clearTimers();
      startKeyRef.current = routeKeyRef.current;
      phaseRef.current = 'loading';
      setPhase('loading');
      setProgress(8);
      // Creep towards 90% without reaching it, so a slow page still shows movement.
      trickle = window.setInterval(() => {
        setProgress((value) => Math.min(90, value + Math.max(0.6, (90 - value) * 0.09)));
      }, TRICKLE_INTERVAL_MS);
      safety = window.setTimeout(finish, SAFETY_TIMEOUT_MS);
    };

    const handleClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== '_self') return;
      if (link.hasAttribute('download') || link.getAttribute('aria-disabled') === 'true') return;
      try {
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        // Same page, or only a #section jump: nothing to load.
        if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      } catch {
        return;
      }
      start();
    };

    window.addEventListener(NAVIGATION_START_EVENT, start);
    // Capture phase: Next's <Link> cancels the browser's default navigation in its own handler.
    document.addEventListener('click', handleClick, { capture: true });
    return () => {
      window.removeEventListener(NAVIGATION_START_EVENT, start);
      document.removeEventListener('click', handleClick, { capture: true });
      clearTimers();
    };
  }, []);

  // The new URL (its page or its loading screen) has rendered: complete the bar.
  useEffect(() => {
    routeKeyRef.current = routeKey;
    if (phaseRef.current !== 'loading' || routeKey === startKeyRef.current) return;
    const frame = window.requestAnimationFrame(() => finishRef.current());
    return () => window.cancelAnimationFrame(frame);
  }, [routeKey]);

  if (phase === 'idle') return null;
  return (
    <div className={`route-progress is-${phase}`} aria-hidden="true">
      <div className="route-progress-bar" style={{ width: `${progress}%` }}>
        <span className="route-progress-glow" />
      </div>
    </div>
  );
}
