'use client';

import { Suspense, useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { isTrackablePath, isValidPixelId, pageViewKey } from '@/lib/analytics/meta-config';
import {
  CONSENT_CHANGE_EVENT,
  OPEN_CONSENT_PREFERENCES_EVENT,
  isMarketingAllowed,
  readConsentCookie,
  writeConsentCookie,
  type ConsentState,
} from '@/lib/analytics/consent';
import { loadMetaPixel, revokeMetaPixel, sendPixelEvent, isMetaPixelReady } from '@/lib/analytics/meta-pixel';
import { isMetaTrackingEnabled, setMetaTrackingRuntime } from '@/lib/analytics/meta-events';
import { TrackingConsentBanner } from './TrackingConsentBanner';

/**
 * PageView policy: exactly one PageView per committed URL (path + query string).
 * - first load, client navigation, Back, Forward: the URL changes, so one PageView is sent;
 * - React Strict Mode re-running effects, re-renders, hash-only changes: same URL, nothing sent;
 * - refresh: a new document starts with an empty key, so one PageView is sent;
 * - untracked pages (admin, order confirmation, tracking, receipt) send nothing, but still update
 *   the key so returning to the previous page counts as a new view.
 */
let lastPageViewKey: string | null = null;

function sendPageView(pathname: string, search: string, requireRuntime = true): void {
  if ((requireRuntime && !isMetaTrackingEnabled()) || !isMetaPixelReady()) return;
  const key = pageViewKey(pathname, search);
  if (key === lastPageViewKey) return;
  lastPageViewKey = key;
  if (isTrackablePath(pathname)) sendPixelEvent('PageView', undefined, undefined);
}

export function resetPageViewTrackingForTests(): void {
  lastPageViewKey = null;
}

// The consent cookie is an external store: read it directly, re-read when the choice changes.
function subscribeToConsent(onChange: () => void): () => void {
  window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
}
// null on the server and during hydration, so the server HTML and the first client render match.
const consentOnServer = (): ConsentState | null => null;

function RouteChangePageViews({ active }: { active: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? '';
  // Layout effect: runs before the new page's own effects, so PageView precedes ViewContent.
  useLayoutEffect(() => {
    if (!pathname) return;
    // Leaving for a private page means the next public page is a new view, even the same URL.
    if (!isTrackablePath(pathname)) lastPageViewKey = null;
    else if (active) sendPageView(pathname, search);
  }, [active, pathname, search]);
  return null;
}

interface MetaPixelProviderProps {
  pixelId: string;
  consentRequired: boolean;
  /** True when the server has Conversions API credentials; only a boolean reaches the browser. */
  relayEnabled: boolean;
}

export function MetaPixelProvider({ pixelId, consentRequired, relayEnabled }: MetaPixelProviderProps) {
  const pathname = usePathname() ?? '/';
  const consent = useSyncExternalStore<ConsentState | null>(subscribeToConsent, readConsentCookie, consentOnServer);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  // No consent prompt where nothing is ever tracked and the page must stay clear: admin and Access Denied.
  const isAdminRoute = pathname.startsWith('/admin') || pathname === '/access-denied';
  const pixelConfigured = isValidPixelId(pixelId);
  const allowed = consent !== null && pixelConfigured && isMarketingAllowed(consent, consentRequired);
  // Private pages (admin, order confirmation, tracking, receipt) never load or talk to Meta,
  // even with consent; the Pixel starts once the visitor reaches a public page.
  const active = allowed && isTrackablePath(pathname);

  useEffect(() => {
    const onOpen = () => setPreferencesOpen(true);
    window.addEventListener(OPEN_CONSENT_PREFERENCES_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CONSENT_PREFERENCES_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (consent === null) return; // Cookie not read yet: keep early events queued.
    if (active && loadMetaPixel(pixelId)) {
      // Initial PageView first, then any events queued during the first render (e.g. ViewContent).
      sendPageView(window.location.pathname, window.location.search, false);
      setMetaTrackingRuntime({ enabled: true, relayEnabled });
      return;
    }
    if (!allowed) revokeMetaPixel();
    setMetaTrackingRuntime({ enabled: false, relayEnabled });
  }, [consent, active, allowed, pixelId, relayEnabled]);

  const choose = useCallback((choice: 'granted' | 'denied') => {
    writeConsentCookie(choice); // notifies the consent store above
    setPreferencesOpen(false);
  }, []);

  const showBanner = pixelConfigured && !isAdminRoute && consent !== null
    && (preferencesOpen || (consentRequired && consent === 'unset'));

  return (
    <>
      <Suspense fallback={null}>
        <RouteChangePageViews active={active} />
      </Suspense>
      {showBanner && (
        <TrackingConsentBanner
          current={consent}
          onAccept={() => choose('granted')}
          onDecline={() => choose('denied')}
          onClose={preferencesOpen && consent !== 'unset' ? () => setPreferencesOpen(false) : undefined}
        />
      )}
    </>
  );
}
