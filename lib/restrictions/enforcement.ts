import { Prisma } from '@prisma/client';
import type { NextResponse } from 'next/server';
import { prisma, type DbTransaction } from '@/lib/prisma';
import { buildIdentifier, normalizeCustomerId, normalizeDeviceId, normalizeIp, normalizePhone, prehashedIdentifier, type NormalizedIdentifier } from './identifiers';
import { activeRestrictionWhere, type BlockedAttemptType, type RestrictionScope } from './policy';
import { ACCESS_MARKER_COOKIE, accessMarkerCookieOptions, createAccessMarker, markerLifetimeSeconds } from './access-marker';

/**
 * Centralized customer restriction enforcement.
 *
 * Every decision that allows a purchase reads the database: there is no cache between an order
 * and the restriction tables, so a lifted or newly created restriction applies to the very next
 * request on every instance. Order creation additionally takes a transaction-scoped advisory lock
 * per phone number, shared with restriction creation, so a block and an order for the same phone
 * are strictly ordered: whichever commits first wins.
 */

export interface RestrictionMatch {
  id: string;
  scope: RestrictionScope;
  expiresAt: Date | null;
  /**
   * False when this visitor matched the restriction only by IP address. Many Egyptian mobile and
   * home connections share one IP (CGNAT), so an IP match may refuse the request at hand but must
   * never hand out the site-wide access marker, which would follow an innocent visitor everywhere.
   */
  markerEligible?: boolean;
}

export interface RestrictionSubject {
  identifiers: NormalizedIdentifier[];
  /** Hashes used for the advisory lock (phones only: they are what restriction creation locks too). */
  lockKeys: string[];
}

export class CustomerRestrictedError extends Error {
  constructor(public matches: RestrictionMatch[]) {
    super('Customer is restricted.');
    this.name = 'CustomerRestrictedError';
  }
}

/** The restriction check itself could not run. Protected writes must fail closed. */
export class RestrictionCheckUnavailableError extends Error {
  constructor() {
    super('Restriction check unavailable.');
    this.name = 'RestrictionCheckUnavailableError';
  }
}

export function buildSubject(input: {
  phones?: Array<string | null | undefined>;
  emails?: Array<string | null | undefined>;
  customerId?: string | null;
  deviceId?: string | null;
  ip?: string | null;
}): RestrictionSubject {
  const identifiers = new Map<string, NormalizedIdentifier>();
  const lockKeys: string[] = [];
  const add = (identifier: NormalizedIdentifier) => identifiers.set(identifier.hash, identifier);
  for (const raw of input.phones ?? []) {
    const phone = raw ? normalizePhone(raw) : null;
    if (!phone) continue;
    const identifier = buildIdentifier('PHONE', phone);
    add(identifier);
    lockKeys.push(identifier.hash);
  }
  for (const raw of input.emails ?? []) {
    const email = raw ? raw.trim().toLowerCase() : '';
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) add(buildIdentifier('EMAIL', email));
  }
  const customerId = input.customerId ? normalizeCustomerId(input.customerId) : null;
  if (customerId) add(buildIdentifier('CUSTOMER', customerId));
  const deviceId = normalizeDeviceId(input.deviceId);
  if (deviceId) add(buildIdentifier('DEVICE', deviceId));
  const ip = input.ip ? normalizeIp(input.ip) : null;
  if (ip) add(buildIdentifier('IP', ip));
  return { identifiers: [...identifiers.values()], lockKeys: [...new Set(lockKeys)].sort() };
}

export function subjectWithDeviceHash(subject: RestrictionSubject, hash: string | null): RestrictionSubject {
  if (!hash || subject.identifiers.some((identifier) => identifier.hash === hash)) return subject;
  return { ...subject, identifiers: [...subject.identifiers, prehashedIdentifier('DEVICE', hash, 'Checkout device')] };
}

type RestrictionReader = Pick<DbTransaction, 'customerRestriction'>;

export async function findActiveMatches(
  db: RestrictionReader,
  subject: RestrictionSubject,
  scopes: readonly RestrictionScope[],
  now = new Date(),
): Promise<RestrictionMatch[]> {
  if (!subject.identifiers.length) return [];
  const hashes = subject.identifiers.map((identifier) => identifier.hash);
  const rows = await db.customerRestriction.findMany({
    where: {
      ...activeRestrictionWhere(now),
      scope: { in: [...scopes] },
      identifiers: { some: { valueHash: { in: hashes } } },
    },
    select: { id: true, scope: true, expiresAt: true, identifiers: { where: { valueHash: { in: hashes } }, select: { kind: true } } },
    take: 10,
  });
  return rows.map((row) => ({
    id: row.id,
    scope: row.scope as RestrictionScope,
    expiresAt: row.expiresAt,
    markerEligible: row.identifiers ? row.identifiers.some((identifier) => identifier.kind !== 'IP') : true,
  }));
}

function tableMissing(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021';
}

export interface RestrictionCheck {
  /** False only when the restriction tables do not exist yet (upgrade not applied). */
  installed: boolean;
  matches: RestrictionMatch[];
}

/**
 * Authoritative check outside a transaction. A database failure throws
 * RestrictionCheckUnavailableError so protected writes fail closed; only a database that has not
 * received the restriction upgrade yet is treated as "no restrictions".
 */
export async function checkRestrictions(subject: RestrictionSubject, scopes: readonly RestrictionScope[]): Promise<RestrictionCheck> {
  if (!subject.identifiers.length) return { installed: true, matches: [] };
  try {
    return { installed: true, matches: await findActiveMatches(prisma, subject, scopes) };
  } catch (error) {
    if (tableMissing(error)) {
      console.error('[restrictions] CustomerRestriction table is missing; run npm run prisma:upgrade:customer-restrictions');
      return { installed: false, matches: [] };
    }
    console.error('[restrictions] check failed', error instanceof Error ? error.name : 'UnknownError');
    throw new RestrictionCheckUnavailableError();
  }
}

const SITE_PRESENCE_TTL_MS = 5_000;
let sitePresence: { at: number; value: Promise<boolean> } | null = null;

/**
 * Whether any full-website restriction is active at all, remembered for 5 seconds per server
 * instance. Only for opportunistic checks (the cart quote handing out the access marker), so the
 * common case of no website blocks costs at most one tiny indexed query per instance every 5
 * seconds, and only while cart traffic arrives, instead of one per request. The instance that saves
 * a restriction forgets the memo at once; other instances notice within 5 seconds. A stale "yes"
 * after a lift only costs one extra authoritative check. Never used for orders, payments or the
 * access check, which always read the database. Errors count as "yes" so the caller still runs
 * its own check.
 */
export function anyActiveSiteRestriction(now = Date.now()): Promise<boolean> {
  if (sitePresence && now - sitePresence.at < SITE_PRESENCE_TTL_MS) return sitePresence.value;
  const value = prisma.customerRestriction
    .findFirst({ where: { scope: 'SITE', ...activeRestrictionWhere(new Date(now)) }, select: { id: true } })
    .then((row) => Boolean(row))
    .catch((error) => !tableMissing(error));
  sitePresence = { at: now, value };
  return value;
}

/** Called after an admin creates or changes a restriction, so this instance notices at once. */
export function forgetSiteRestrictionPresence() {
  sitePresence = null;
}

/** Serializes this transaction with restriction changes for the same phone numbers. */
export async function lockRestrictionSubject(tx: Pick<DbTransaction, '$executeRaw'>, lockKeys: string[]) {
  for (const key of [...lockKeys].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(4242, hashtext(${key}))`;
  }
}

/** Re-check inside the order transaction after taking the lock. Throws CustomerRestrictedError. */
export async function assertNotRestrictedInTransaction(
  tx: Pick<DbTransaction, 'customerRestriction' | '$executeRaw'>,
  subject: RestrictionSubject,
  scopes: readonly RestrictionScope[],
) {
  if (!subject.identifiers.length) return;
  await lockRestrictionSubject(tx, subject.lockKeys);
  const matches = await findActiveMatches(tx, subject, scopes);
  if (matches.length) throw new CustomerRestrictedError(matches);
}

function hourBucket(now: Date) {
  return now.toISOString().slice(0, 13);
}

/**
 * Counts a blocked attempt. Repeats fold into one event row per restriction, type and hour, so a
 * script retrying checkout cannot grow the table. Never throws: logging must not change the outcome.
 */
export async function recordBlockedAttempt(matches: RestrictionMatch[], type: BlockedAttemptType, now = new Date()) {
  const ids = [...new Set(matches.map((match) => match.id))].slice(0, 5);
  if (!ids.length) return;
  try {
    await prisma.$transaction([
      prisma.customerRestriction.updateMany({
        where: { id: { in: ids } },
        data: { blockedAttempts: { increment: 1 }, lastAttemptAt: now },
      }),
      ...ids.map((id) => prisma.customerRestrictionEvent.upsert({
        where: { bucketKey: `${id}:${type}:${hourBucket(now)}` },
        create: { restrictionId: id, type, bucketKey: `${id}:${type}:${hourBucket(now)}`, createdAt: now, lastSeenAt: now },
        update: { count: { increment: 1 }, lastSeenAt: now },
      })),
    ]);
  } catch (error) {
    console.error('[restrictions] could not record blocked attempt', error instanceof Error ? error.name : 'UnknownError');
  }
}

/** Sets the encrypted storefront access marker when any match is a full-website restriction. */
export async function applyAccessMarker(response: NextResponse, matches: RestrictionMatch[]) {
  const site = matches.filter((match) => match.scope === 'SITE' && match.markerEligible !== false);
  if (!site.length) return;
  const lifetime = markerLifetimeSeconds(site.map((match) => match.expiresAt));
  response.cookies.set(ACCESS_MARKER_COOKIE, await createAccessMarker(site.map((match) => match.id), lifetime), accessMarkerCookieOptions(lifetime));
}

export function clearAccessMarker(response: NextResponse) {
  response.cookies.set(ACCESS_MARKER_COOKIE, '', accessMarkerCookieOptions(0));
}
