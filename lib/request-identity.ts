import { randomBytes } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { normalizeDeviceId, normalizeIp } from './restrictions/identifiers';

/** First-party checkout device cookie. Random, HTTP-only, set only by checkout endpoints. */
export const DEVICE_COOKIE = 'orlina_did';
const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/**
 * The client address from a header only the hosting platform can set.
 * - Cloudflare Workers: CF-Connecting-IP.
 * - Vercel: x-vercel-forwarded-for / x-forwarded-for, which Vercel overwrites at its edge.
 * Anywhere else (local development, unknown proxies) the headers are client-controlled, so no
 * address is returned and IP restrictions simply do not apply.
 */
export function trustedClientIp(headers: Headers): string | null {
  const first = (value: string | null) => (value ? normalizeIp(value.split(',')[0] ?? '') : null);
  if (process.env.ORLINA_CLOUDFLARE === '1') return first(headers.get('cf-connecting-ip'));
  if (process.env.VERCEL === '1') return first(headers.get('x-vercel-forwarded-for')) ?? first(headers.get('x-forwarded-for'));
  return null;
}

export function readDeviceId(request: Pick<NextRequest, 'cookies'>): string | null {
  return normalizeDeviceId(request.cookies.get(DEVICE_COOKIE)?.value);
}

export function newDeviceId(): string {
  return randomBytes(16).toString('hex');
}

/** Gives the browser a device id if it has none. Returns the id that applies to this request. */
export function ensureDeviceCookie(request: Pick<NextRequest, 'cookies'>, response: NextResponse, deviceId?: string | null): string {
  const existing = readDeviceId(request);
  const id = existing ?? deviceId ?? newDeviceId();
  if (!existing) {
    response.cookies.set(DEVICE_COOKIE, id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: DEVICE_COOKIE_MAX_AGE,
    });
  }
  return id;
}
