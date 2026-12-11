import { EncryptJWT, jwtDecrypt } from 'jose';

/**
 * The storefront access marker.
 *
 * When a server endpoint identifies a visitor who has an active full-website restriction, it sets
 * this encrypted, HTTP-only cookie. proxy.ts only runs for requests that carry it (a matcher `has`
 * condition), so ordinary shoppers never pay for the check and shared page caches stay intact.
 *
 * The payload is encrypted (A256GCM), so the restriction ids inside are not readable by the
 * visitor. The cookie is never trusted to *allow* anything: it can only send a visitor to the
 * authoritative check at /api/access/check, which re-reads the database and clears the cookie
 * when the restriction was lifted or has expired.
 */

export const ACCESS_MARKER_COOKIE = 'orlina_access';
export const ACCESS_CHECK_PATH = '/api/access/check';
export const ACCESS_DENIED_PATH = '/access-denied';
const MAX_MARKER_SECONDS = 30 * 24 * 60 * 60;
const AUDIENCE = 'orlina-access-marker';

let cachedKey: Uint8Array | null = null;

async function markerKey(): Promise<Uint8Array> {
  if (cachedKey) return cachedKey;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET or NEXTAUTH_SECRET must contain at least 32 characters.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`orlina-access-marker-v1\0${secret}`));
  cachedKey = new Uint8Array(digest);
  return cachedKey;
}

export interface AccessMarker {
  restrictionIds: string[];
  expiresAt: Date;
}

/** Seconds the marker should live: until the latest restriction ends, capped at 30 days. */
export function markerLifetimeSeconds(expiries: Array<Date | null>, now = new Date()): number {
  if (expiries.some((expiry) => expiry === null)) return MAX_MARKER_SECONDS;
  const latest = Math.max(...expiries.map((expiry) => (expiry as Date).getTime()));
  return Math.max(60, Math.min(MAX_MARKER_SECONDS, Math.ceil((latest - now.getTime()) / 1000)));
}

export async function createAccessMarker(restrictionIds: string[], lifetimeSeconds: number): Promise<string> {
  const ids = [...new Set(restrictionIds)].slice(0, 10);
  return new EncryptJWT({ r: ids })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setAudience(AUDIENCE)
    .setExpirationTime(`${Math.max(60, Math.min(MAX_MARKER_SECONDS, Math.floor(lifetimeSeconds)))}s`)
    .encrypt(await markerKey());
}

export async function readAccessMarker(token: string | undefined | null): Promise<AccessMarker | null> {
  if (!token || token.length > 2048) return null;
  try {
    const { payload } = await jwtDecrypt(token, await markerKey(), { audience: AUDIENCE });
    const ids = Array.isArray(payload.r) ? payload.r.filter((id): id is string => typeof id === 'string' && /^[a-z0-9]{10,40}$/i.test(id)) : [];
    if (!ids.length || typeof payload.exp !== 'number') return null;
    return { restrictionIds: ids, expiresAt: new Date(payload.exp * 1000) };
  } catch {
    return null;
  }
}

export function accessMarkerCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  };
}

/** Only same-site relative paths may be used as a post-check destination. */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || typeof value !== 'string' || value.length > 1024) return '/';
  // Browsers drop tabs/newlines and treat "\" like "/", so "/\t/evil.example" would become "//evil.example".
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  // Resolve against a fixed origin and keep only the same-origin path, so nothing can leave the site.
  const base = 'https://orlina.invalid';
  let resolved: URL;
  try {
    resolved = new URL(value, base);
  } catch {
    return '/';
  }
  // "/.//evil.example" normalizes to "//evil.example", which a browser reads as another host.
  if (resolved.origin !== base || resolved.pathname.startsWith('//')) return '/';
  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  if (path.startsWith(ACCESS_CHECK_PATH) || path.startsWith(ACCESS_DENIED_PATH)) return '/';
  return path;
}
