import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import {
  identifierHash,
  identifierHint,
  normalizeDeviceId,
  normalizeEmail,
  normalizeIp,
  normalizePhone,
  resetIdentifierKeyForTests,
  toEgyptianLocalPhone,
} from '@/lib/restrictions/identifiers';
import { ACCESS_DENIED_MESSAGE, RestrictionInputError, displayStatus, resolveExpiry, strongestScope } from '@/lib/restrictions/policy';
import { createAccessMarker, markerLifetimeSeconds, readAccessMarker, safeReturnPath } from '@/lib/restrictions/access-marker';
import { csvCell } from '@/lib/restrictions/admin';
import { trustedClientIp } from '@/lib/request-identity';

const SECRET = 'test-secret-with-at-least-thirty-two-characters';

beforeEach(() => {
  process.env.AUTH_SECRET = SECRET;
  delete process.env.NEXTAUTH_SECRET;
  delete process.env.RESTRICTION_HASH_KEY;
  resetIdentifierKeyForTests();
});

describe('phone normalization', () => {
  it.each([
    '01012345678',
    '+201012345678',
    '00201012345678',
    '201012345678',
    '1012345678',
    '+20 101 234 5678',
    '+20 0101 234 5678',
    '(010) 1234-5678',
  ])('matches every common Egyptian form: %s', (input) => {
    expect(normalizePhone(input)).toBe('+201012345678');
  });

  it('keeps international numbers that carry a country code', () => {
    expect(normalizePhone('+44 7911 123456')).toBe('+447911123456');
    expect(normalizePhone('00966501234567')).toBe('+966501234567');
  });

  it.each(['', 'abc', '0101234567', '01312345678', '7911123456', '++201012345678', '0101234567x8', '1'.repeat(40)])('rejects ambiguous or invalid input: %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('converts back to the local form used by orders', () => {
    expect(toEgyptianLocalPhone('+201012345678')).toBe('01012345678');
    expect(toEgyptianLocalPhone('+447911123456')).toBeNull();
  });
});

describe('other identifiers', () => {
  it('normalizes email case and spacing only', () => {
    expect(normalizeEmail('  Sara.Ali@Example.COM ')).toBe('sara.ali@example.com');
    expect(normalizeEmail('not-an-email')).toBeNull();
  });

  it('accepts IPv4 and IPv6, unwraps IPv4-mapped IPv6, rejects junk', () => {
    expect(normalizeIp('197.32.10.4')).toBe('197.32.10.4');
    expect(normalizeIp('::ffff:197.32.10.4')).toBe('197.32.10.4');
    expect(normalizeIp('2001:DB8::1')).toBe('2001:db8::1');
    expect(normalizeIp('999.1.1.1')).toBeNull();
    expect(normalizeIp('example.com')).toBeNull();
  });

  it('accepts only the 32-hex device id format the server issues', () => {
    expect(normalizeDeviceId('a'.repeat(32))).toBe('a'.repeat(32));
    expect(normalizeDeviceId('A'.repeat(32))).toBeNull();
    expect(normalizeDeviceId('a'.repeat(31))).toBeNull();
    expect(normalizeDeviceId(null)).toBeNull();
  });
});

describe('identifier hashing', () => {
  it('is deterministic, separates kinds, and depends on the secret', () => {
    const first = identifierHash('PHONE', '+201012345678');
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(identifierHash('PHONE', '+201012345678')).toBe(first);
    expect(identifierHash('EMAIL', '+201012345678')).not.toBe(first);

    process.env.AUTH_SECRET = 'another-secret-with-at-least-thirty-two-chars';
    resetIdentifierKeyForTests();
    expect(identifierHash('PHONE', '+201012345678')).not.toBe(first);
  });

  it('prefers a dedicated RESTRICTION_HASH_KEY when it is long enough', () => {
    const derived = identifierHash('PHONE', '+201012345678');
    process.env.RESTRICTION_HASH_KEY = 'dedicated-restriction-key-of-32-characters';
    resetIdentifierKeyForTests();
    expect(identifierHash('PHONE', '+201012345678')).not.toBe(derived);
  });

  it('refuses to hash without a strong secret', () => {
    process.env.AUTH_SECRET = 'short';
    resetIdentifierKeyForTests();
    expect(() => identifierHash('PHONE', '+201012345678')).toThrow(/32 characters/);
  });

  it('stores only masked hints', () => {
    expect(identifierHint('PHONE', '+201012345678')).toBe('010••••••678'.replace('••••••', '•'.repeat(5)));
    expect(identifierHint('EMAIL', 'sara.ali@example.com')).toBe('s•••@example.com');
    expect(identifierHint('IP', '197.32.10.4')).toBe('197.32.•.•');
    expect(identifierHint('IP', '2001:db8::1')).toBe('2001:db8:•••');
  });
});

describe('restriction policy', () => {
  const now = new Date('2026-12-07T10:00:00Z');

  it('turns presets into expiry dates; permanent has none', () => {
    expect(resolveExpiry('24h', null, now)?.toISOString()).toBe('2026-12-08T10:00:00.000Z');
    expect(resolveExpiry('90d', null, now)?.toISOString()).toBe('2027-03-07T10:00:00.000Z');
    expect(resolveExpiry('permanent', null, now)).toBeNull();
  });

  it('validates custom expiry dates', () => {
    expect(resolveExpiry('custom', '2026-12-10T08:30:00.000Z', now)?.toISOString()).toBe('2026-12-10T08:30:00.000Z');
    expect(() => resolveExpiry('custom', null, now)).toThrow(RestrictionInputError);
    expect(() => resolveExpiry('custom', '2026-12-07T09:00:00.000Z', now)).toThrow(RestrictionInputError);
    expect(() => resolveExpiry('custom', '2040-01-01T00:00:00.000Z', now)).toThrow(RestrictionInputError);
    expect(() => resolveExpiry('custom', 'tomorrow', now)).toThrow(RestrictionInputError);
  });

  it('derives Active, Expired and Unblocked without a background job', () => {
    expect(displayStatus({ status: 'ACTIVE', expiresAt: null }, now)).toBe('ACTIVE');
    expect(displayStatus({ status: 'ACTIVE', expiresAt: '2026-12-08T00:00:00Z' }, now)).toBe('ACTIVE');
    expect(displayStatus({ status: 'ACTIVE', expiresAt: '2026-12-07T09:59:59Z' }, now)).toBe('EXPIRED');
    expect(displayStatus({ status: 'LIFTED', expiresAt: null }, now)).toBe('LIFTED');
  });

  it('treats a full-website block as stronger than an order block', () => {
    expect(strongestScope(['ORDER', 'SITE'])).toBe('SITE');
    expect(strongestScope(['ORDER'])).toBe('ORDER');
    expect(strongestScope([])).toBeNull();
  });

  it('uses the exact Access Denied wording', () => {
    expect(ACCESS_DENIED_MESSAGE).toBe('Your access to ORLINA has been restricted. If you believe this is an error, please contact our customer support team.');
  });
});

describe('access marker cookie', () => {
  it('round-trips restriction ids and rejects tampered or foreign tokens', async () => {
    const ids = ['cmi8x1k2p0000abcd1234efgh', 'cmi8x1k2p0001abcd1234efgh'];
    const token = await createAccessMarker(ids, 3600);
    expect(token.split('.')).toHaveLength(5); // compact JWE: the ids are encrypted, not readable
    expect(token).not.toContain(ids[0]);
    expect((await readAccessMarker(token))?.restrictionIds).toEqual(ids);
    expect(await readAccessMarker(await createAccessMarker(['not valid id!'], 3600))).toBeNull();

    const tampered = `${token.slice(0, -4)}AAAA`;
    expect(await readAccessMarker(tampered)).toBeNull();
    expect(await readAccessMarker('garbage')).toBeNull();
    expect(await readAccessMarker(undefined)).toBeNull();
  });

  it('lives until the restriction ends, at most 30 days', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    expect(markerLifetimeSeconds([new Date('2026-12-07T11:00:00Z')], now)).toBe(3600);
    expect(markerLifetimeSeconds([null], now)).toBe(30 * 24 * 3600);
    expect(markerLifetimeSeconds([new Date('2027-06-01T00:00:00Z')], now)).toBe(30 * 24 * 3600);
  });

  it('only returns to same-site paths', () => {
    expect(safeReturnPath('/shop?category=bags')).toBe('/shop?category=bags');
    expect(safeReturnPath('//evil.example/path')).toBe('/');
    expect(safeReturnPath('https://evil.example')).toBe('/');
    expect(safeReturnPath('/\\evil.example')).toBe('/');
    expect(safeReturnPath('/\t/evil.example')).toBe('/');
    expect(safeReturnPath('/\n/evil.example')).toBe('/');
    expect(safeReturnPath('/%2F%2Fevil.example')).toBe('/%2F%2Fevil.example'); // stays a same-site path
    expect(safeReturnPath('/./access-denied')).toBe('/');
    expect(safeReturnPath('/.//evil.example')).toBe('/');
    expect(safeReturnPath('/..//evil.example')).toBe('/');
    expect(safeReturnPath('/%2e//evil.example')).toBe('/');
    expect(safeReturnPath('/a/..//evil.example')).toBe('/');
    expect(safeReturnPath('/api/access/check?next=/')).toBe('/');
    expect(safeReturnPath('/access-denied')).toBe('/');
    expect(safeReturnPath(null)).toBe('/');
  });
});

describe('CSV export safety', () => {
  it('neutralizes spreadsheet formulas and quotes separators', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+201012345678')).toBe(`"'+201012345678"`);
    expect(csvCell('-5')).toBe(`"'-5"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell('a,b\nc')).toBe('"a,b\nc"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell('plain')).toBe('"plain"');
  });
});

describe('trusted client IP', () => {
  const original = { ...process.env };
  beforeEach(() => {
    delete process.env.VERCEL;
    delete process.env.CF_PAGES;
  });

  it('ignores spoofable forwarding headers outside a known platform', () => {
    process.env = { ...original };
    delete process.env.VERCEL;
    const headers = new Headers({ 'x-forwarded-for': '1.2.3.4' });
    expect(trustedClientIp(headers)).toBeNull();
  });

  it('uses the platform header on Vercel', () => {
    process.env.VERCEL = '1';
    expect(trustedClientIp(new Headers({ 'x-vercel-forwarded-for': '197.32.10.4' }))).toBe('197.32.10.4');
    delete process.env.VERCEL;
  });
});
