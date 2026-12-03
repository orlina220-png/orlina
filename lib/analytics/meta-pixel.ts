/**
 * Browser Meta Pixel loader. Client-only: every export is a no-op on the server.
 *
 * This is Meta's official base code, with one deliberate change: it does not send its own
 * PageView. MetaPixelProvider sends PageView for the first load and for every client-side
 * navigation, so a page is never counted twice.
 */
import { isValidPixelId, type MetaCustomData, type MetaEventName } from './meta-config';

type FbqFunction = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: FbqFunction;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
  allowDuplicatePageViews?: boolean;
};

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
  }
}

const SDK_URL = 'https://connect.facebook.net/en_US/fbevents.js';
const SDK_ELEMENT_ID = 'meta-pixel-sdk';

let initializedPixelId: string | null = null;
let consentRevoked = false;

function installBaseCode(): void {
  if (window.fbq) return;
  // Equivalent of: !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){...}}(window, document, 'script', SDK_URL)
  const fbq = function (this: unknown) {
    // eslint-disable-next-line prefer-rest-params
    const args = arguments;
    if (fbq.callMethod) fbq.callMethod(...Array.from(args));
    else fbq.queue.push(args);
  } as unknown as FbqFunction;
  window.fbq = fbq;
  if (!window._fbq) window._fbq = fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.queue = [];

  if (!document.getElementById(SDK_ELEMENT_ID)) {
    const script = document.createElement('script');
    script.id = SDK_ELEMENT_ID;
    script.async = true;
    script.src = SDK_URL;
    const first = document.getElementsByTagName('script')[0];
    if (first?.parentNode) first.parentNode.insertBefore(script, first);
    else document.head.appendChild(script);
  }
}

/** Load the library and initialise the Pixel exactly once per page load. Returns true when ready. */
export function loadMetaPixel(pixelId: string): boolean {
  if (typeof window === 'undefined' || !isValidPixelId(pixelId)) return false;
  if (initializedPixelId === pixelId) {
    if (consentRevoked) {
      window.fbq?.('consent', 'grant');
      consentRevoked = false;
    }
    return true;
  }
  installBaseCode();
  const fbq = window.fbq!;
  // The library otherwise sends its own PageView on every History API change. That would double
  // count client-side navigations and, worse, report private pages (/track?token=...) to Meta.
  // MetaPixelProvider sends every PageView itself and already skips repeats of the same URL,
  // so the library must not drop a genuine revisit (A -> B -> A) as a duplicate either.
  fbq.disablePushState = true;
  fbq.allowDuplicatePageViews = true;
  // Automatic events (button clicks, page metadata) would report clicks on pages that carry
  // private order tokens in their URL. Every event this store needs is sent explicitly instead.
  fbq('set', 'autoConfig', false, pixelId);
  fbq('init', pixelId);
  initializedPixelId = pixelId;
  return true;
}

export function isMetaPixelReady(): boolean {
  return typeof window !== 'undefined' && initializedPixelId !== null && typeof window.fbq === 'function' && !consentRevoked;
}

/** Stop the Pixel sending anything after the visitor withdraws consent (the library cannot be unloaded). */
export function revokeMetaPixel(): void {
  if (typeof window === 'undefined' || !window.fbq || initializedPixelId === null) return;
  window.fbq('consent', 'revoke');
  consentRevoked = true;
}

export function sendPixelEvent(eventName: MetaEventName, customData: MetaCustomData | undefined, eventId: string | undefined): void {
  if (!isMetaPixelReady()) return;
  const options = eventId ? { eventID: eventId } : undefined;
  if (customData && Object.keys(customData).length) window.fbq!('track', eventName, customData, options);
  else window.fbq!('track', eventName, {}, options);
}

/** Test helper: forget the loaded Pixel so each test starts clean. */
export function resetMetaPixelForTests(): void {
  initializedPixelId = null;
  consentRevoked = false;
}
