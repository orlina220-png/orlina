import { CONSENT_COOKIE, CONSENT_MAX_AGE_SECONDS, META_CONSENT_REQUIRED } from './meta-config';

export type ConsentState = 'granted' | 'denied' | 'unset';

/** Fired on window when the visitor changes their choice (detail: ConsentState). */
export const CONSENT_CHANGE_EVENT = 'orlina:ad-consent-change';
/** Fired on window to reopen the consent banner (privacy policy and footer links). */
export const OPEN_CONSENT_PREFERENCES_EVENT = 'orlina:open-ad-consent';

export function parseConsent(value: string | null | undefined): ConsentState {
  return value === 'granted' || value === 'denied' ? value : 'unset';
}

/**
 * The one rule both the browser and the server apply, so they always agree.
 * With consent required (default) only an explicit "granted" allows tracking.
 * With consent not required, tracking runs unless the visitor declined.
 */
export function isMarketingAllowed(state: ConsentState, consentRequired: boolean = META_CONSENT_REQUIRED): boolean {
  return state === 'granted' || (!consentRequired && state !== 'denied');
}

export function readConsentCookie(): ConsentState {
  if (typeof document === 'undefined') return 'unset';
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  return parseConsent(match ? decodeURIComponent(match.slice(CONSENT_COOKIE.length + 1)) : null);
}

export function writeConsentCookie(state: Exclude<ConsentState, 'unset'>): void {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${CONSENT_COOKIE}=${state}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
  window.dispatchEvent(new CustomEvent<ConsentState>(CONSENT_CHANGE_EVENT, { detail: state }));
}

export function openConsentPreferences(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_CONSENT_PREFERENCES_EVENT));
}
