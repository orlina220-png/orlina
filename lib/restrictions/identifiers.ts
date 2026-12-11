import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { IdentifierKind } from './policy';

/**
 * Normalization and keyed hashing for restriction identifiers.
 *
 * Raw phone numbers, emails, IP addresses and device ids are never stored in the restriction
 * tables: only an HMAC of the normalized value (for matching) and a masked hint (for admins).
 */

/** Egyptian mobile in E.164 form, e.g. +201012345678. */
const EGYPT_MOBILE = /^\+201[0125]\d{8}$/;

/**
 * Normalizes a phone number to E.164.
 * Egyptian numbers match in every common form: 01012345678, +20 101 234 5678, 00201012345678,
 * 201012345678 and 1012345678. Other countries need an explicit +CC or 00CC prefix.
 */
export function normalizePhone(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 32) return null;
  if (/[^\d\s()+.\-]/.test(trimmed)) return null;
  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.indexOf('+') > 0 || (digits.match(/\+/g)?.length ?? 0) > 1) return null;

  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^01[0125]\d{8}$/.test(digits)) digits = `20${digits.slice(1)}`;
  else if (/^1[0125]\d{8}$/.test(digits)) digits = `20${digits}`;
  else if (!/^201[0125]\d{8}$/.test(digits)) return null; // bare local numbers of other countries are ambiguous

  // Egyptian numbers written with the trunk zero after the country code: +20 010...
  if (/^2001[0125]\d{8}$/.test(digits)) digits = `20${digits.slice(3)}`;

  const e164 = `+${digits}`;
  if (digits.startsWith('20')) return EGYPT_MOBILE.test(e164) ? e164 : null;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null;
}

/** The local 01XXXXXXXXX form the Customer and Order tables use, or null for non-Egyptian numbers. */
export function toEgyptianLocalPhone(e164: string): string | null {
  return EGYPT_MOBILE.test(e164) ? `0${e164.slice(3)}` : null;
}

/**
 * Lower-cases and trims. Provider-specific rewrites (Gmail dots, plus tags) are deliberately not
 * applied: they are not universal and would merge different people's addresses.
 */
export function normalizeEmail(input: string): string | null {
  if (typeof input !== 'string') return null;
  const value = input.trim().toLowerCase();
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return value;
}

export function normalizeIp(input: string): string | null {
  if (typeof input !== 'string') return null;
  let value = input.trim().toLowerCase();
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped) value = mapped[1];
  const version = isIP(value);
  if (version === 4) return value.split('.').map((part) => String(Number(part))).join('.');
  if (version === 6) return value;
  return null;
}

/** The first-party device cookie: 32 lowercase hex characters from a CSPRNG. */
export function normalizeDeviceId(input: string | null | undefined): string | null {
  return typeof input === 'string' && /^[a-f0-9]{32}$/.test(input) ? input : null;
}

export function normalizeCustomerId(input: string): string | null {
  return typeof input === 'string' && /^[a-z0-9]{10,40}$/i.test(input) ? input : null;
}

let cachedKey: Buffer | null = null;

/**
 * The HMAC key. RESTRICTION_HASH_KEY may be set explicitly; otherwise a key is derived from the
 * existing session secret with a fixed label, so no new secret is required. Changing either value
 * makes existing restrictions stop matching, so neither should be rotated casually.
 */
function hashKey(): Buffer {
  if (cachedKey) return cachedKey;
  const explicit = process.env.RESTRICTION_HASH_KEY;
  const base = explicit && explicit.length >= 32 ? explicit : process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!base || base.length < 32) throw new Error('AUTH_SECRET, NEXTAUTH_SECRET or RESTRICTION_HASH_KEY must contain at least 32 characters.');
  cachedKey = createHash('sha256').update(`orlina-customer-restrictions-v1\0${base}`).digest();
  return cachedKey;
}

/** Test hook: forget the derived key after changing the environment. */
export function resetIdentifierKeyForTests() {
  cachedKey = null;
}

export function identifierHash(kind: IdentifierKind, normalizedValue: string): string {
  return createHmac('sha256', hashKey()).update(`${kind}:${normalizedValue}`).digest('hex');
}

export function deviceHash(deviceId: string): string {
  return identifierHash('DEVICE', deviceId);
}

function maskMiddle(value: string, keepStart: number, keepEnd: number): string {
  if (value.length <= keepStart + keepEnd) return '•'.repeat(value.length);
  return `${value.slice(0, keepStart)}${'•'.repeat(Math.min(6, value.length - keepStart - keepEnd))}${value.slice(value.length - keepEnd)}`;
}

/** A masked label admins can recognise without the table holding the full value. */
export function identifierHint(kind: IdentifierKind, normalizedValue: string, label?: string): string {
  switch (kind) {
    case 'PHONE': {
      const local = toEgyptianLocalPhone(normalizedValue);
      return local ? maskMiddle(local, 3, 3) : maskMiddle(normalizedValue, 4, 3);
    }
    case 'EMAIL': {
      const [user, domain] = normalizedValue.split('@');
      return `${user.slice(0, 1)}•••@${domain}`;
    }
    case 'IP': {
      if (normalizedValue.includes('.')) {
        const parts = normalizedValue.split('.');
        return `${parts[0]}.${parts[1]}.•.•`;
      }
      return `${normalizedValue.split(':').slice(0, 2).join(':')}:•••`;
    }
    case 'DEVICE':
      return (label ?? 'Checkout device').slice(0, 80);
    case 'CUSTOMER':
      return (label ?? 'Customer record').slice(0, 80);
  }
}

export interface NormalizedIdentifier {
  kind: IdentifierKind;
  hash: string;
  hint: string;
}

export function buildIdentifier(kind: IdentifierKind, normalizedValue: string, label?: string): NormalizedIdentifier {
  return { kind, hash: identifierHash(kind, normalizedValue), hint: identifierHint(kind, normalizedValue, label) };
}

/** An identifier whose hash was computed elsewhere (for example the device hash stored on an order). */
export function prehashedIdentifier(kind: IdentifierKind, hash: string, hint: string): NormalizedIdentifier {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid identifier hash.');
  return { kind, hash, hint: hint.slice(0, 80) };
}
