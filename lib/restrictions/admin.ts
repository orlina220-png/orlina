import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, type DbTransaction } from '@/lib/prisma';
import { buildIdentifier, deviceHash, identifierHash, normalizeEmail, normalizeIp, normalizePhone, prehashedIdentifier, toEgyptianLocalPhone, type NormalizedIdentifier } from './identifiers';
import { lockRestrictionSubject } from './enforcement';
import {
  activeRestrictionWhere,
  displayStatus,
  DURATION_PRESET_KEYS,
  IDENTIFIER_KINDS,
  resolveExpiry,
  RESTRICTION_REASON_CODES,
  RESTRICTION_SCOPES,
  RestrictionInputError,
  type DurationPreset,
  type IdentifierKind,
  type RestrictionEventType,
} from './policy';

/** Server-side blacklist management used by the admin API routes and pages. */

const MAX_IDENTIFIERS = 20;
const MAX_BULK = 100;

const trimmed = (max: number) => z.string().trim().max(max);
const stringList = (max: number) => z.array(trimmed(254)).max(max).default([]);

export const createRestrictionSchema = z.object({
  scope: z.enum(RESTRICTION_SCOPES),
  reasonCode: z.enum(RESTRICTION_REASON_CODES as [string, ...string[]]),
  reasonDetail: trimmed(300).optional().nullable(),
  internalNotes: trimmed(2000).optional().nullable(),
  duration: z.enum(DURATION_PRESET_KEYS as [DurationPreset, ...DurationPreset[]]),
  customExpiresAt: z.string().max(40).optional().nullable(),
  subjectName: trimmed(120).optional().nullable(),
  customerId: z.string().max(40).optional().nullable(),
  orderId: z.string().max(40).optional().nullable(),
  includeCustomer: z.boolean().default(true),
  includeOrderPhones: z.boolean().default(true),
  // Checkout does not verify phone numbers, so a fraudster can type someone else's number as the
  // second phone. It is blocked only when the admin explicitly ticks it.
  includeSecondaryPhone: z.boolean().default(false),
  includeOrderDevice: z.boolean().default(false),
  includeOrderIp: z.boolean().default(false),
  phones: stringList(MAX_IDENTIFIERS),
  emails: stringList(MAX_IDENTIFIERS),
  ips: stringList(MAX_IDENTIFIERS),
  confirmHighImpact: z.boolean().default(false),
}).strict();
export type CreateRestrictionInput = z.input<typeof createRestrictionSchema>;

export const updateRestrictionSchema = z.object({
  scope: z.enum(RESTRICTION_SCOPES).optional(),
  reasonCode: z.enum(RESTRICTION_REASON_CODES as [string, ...string[]]).optional(),
  reasonDetail: trimmed(300).optional().nullable(),
  internalNotes: trimmed(2000).optional().nullable(),
  duration: z.enum(['keep', ...DURATION_PRESET_KEYS] as [string, ...string[]]).default('keep'),
  customExpiresAt: z.string().max(40).optional().nullable(),
  addPhones: stringList(MAX_IDENTIFIERS),
  addEmails: stringList(MAX_IDENTIFIERS),
  addIps: stringList(MAX_IDENTIFIERS),
  removeIdentifierIds: z.array(z.string().max(40)).max(MAX_IDENTIFIERS).default([]),
  confirmHighImpact: z.boolean().default(false),
}).strict();

export const bulkSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('lift'),
    ids: z.array(z.string().max(40)).min(1).max(MAX_BULK),
    reason: trimmed(300).optional().nullable(),
    confirm: z.literal(true),
  }).strict(),
  z.object({
    action: z.literal('block'),
    phones: z.array(trimmed(40)).min(1).max(MAX_BULK),
    scope: z.enum(RESTRICTION_SCOPES),
    reasonCode: z.enum(RESTRICTION_REASON_CODES as [string, ...string[]]),
    reasonDetail: trimmed(300).optional().nullable(),
    duration: z.enum(DURATION_PRESET_KEYS as [DurationPreset, ...DurationPreset[]]),
    customExpiresAt: z.string().max(40).optional().nullable(),
    confirm: z.literal(true),
  }).strict(),
]);

export interface AdminActor {
  email: string;
  /** Identifier hashes that belong to the acting admin (their IP, device, email). */
  selfHashes: string[];
}

export function adminSelfHashes(input: { email: string; ip: string | null; deviceId: string | null }): string[] {
  const hashes: string[] = [];
  const email = normalizeEmail(input.email);
  if (email) hashes.push(identifierHash('EMAIL', email));
  if (input.ip) hashes.push(identifierHash('IP', input.ip));
  if (input.deviceId) hashes.push(deviceHash(input.deviceId));
  return hashes;
}

function parseList<T>(values: string[], normalize: (value: string) => T | null, label: string): T[] {
  const out: T[] = [];
  for (const value of values) {
    if (!value) continue;
    const normalized = normalize(value);
    if (normalized === null) throw new RestrictionInputError(`${label} "${value.slice(0, 40)}" is not valid.`);
    out.push(normalized);
  }
  return out;
}

function phoneIdentifiers(values: string[]): NormalizedIdentifier[] {
  return parseList(values, normalizePhone, 'Phone number').map((phone) => buildIdentifier('PHONE', phone));
}

function dedupe(identifiers: NormalizedIdentifier[]) {
  return [...new Map(identifiers.map((identifier) => [`${identifier.kind}:${identifier.hash}`, identifier])).values()];
}

function isHighImpact(scope: string, expiresAt: Date | null, identifiers: Array<{ kind: string }>) {
  return scope === 'SITE' || expiresAt === null || identifiers.some((identifier) => identifier.kind === 'IP' || identifier.kind === 'DEVICE');
}

function assertNotSelf(actor: AdminActor, identifiers: NormalizedIdentifier[]) {
  if (identifiers.some((identifier) => actor.selfHashes.includes(identifier.hash))) {
    throw new RestrictionInputError('This restriction would match your own administrator device, network or email. It was not saved.');
  }
}

function snapshot(row: { scope: string; reasonCode: string; reasonDetail: string | null; expiresAt: Date | null; status: string }) {
  return { scope: row.scope, reasonCode: row.reasonCode, reasonDetail: row.reasonDetail, expiresAt: row.expiresAt?.toISOString() ?? null, status: row.status };
}

async function writeEvent(
  tx: DbTransaction,
  type: RestrictionEventType,
  actorEmail: string,
  restrictionId: string | null,
  details?: Record<string, unknown>,
) {
  await tx.customerRestrictionEvent.create({
    data: { type, actorEmail, restrictionId, detailsJson: details ? JSON.stringify(details).slice(0, 4000) : null },
  });
}

/** Resolves every identifier for a new restriction from the admin's input. */
export async function resolveCreateIdentifiers(input: z.output<typeof createRestrictionSchema>) {
  const identifiers: NormalizedIdentifier[] = [];
  let customerId: string | null = null;
  let subjectName = input.subjectName || null;

  if (input.orderId) {
    const order = await prisma.order.findUnique({
      where: { id: input.orderId },
      select: { orderNumber: true, customerId: true, customerName: true, primaryPhone: true, secondaryPhone: true, clientDeviceHash: true, clientIpHash: true },
    });
    if (!order) throw new RestrictionInputError('That order no longer exists.');
    subjectName ??= order.customerName;
    if (input.includeOrderPhones) identifiers.push(...phoneIdentifiers([order.primaryPhone]));
    if (input.includeSecondaryPhone && order.secondaryPhone) identifiers.push(...phoneIdentifiers([order.secondaryPhone]));
    if (input.includeOrderDevice) {
      if (!order.clientDeviceHash) throw new RestrictionInputError('This order was placed before checkout devices were recorded.');
      identifiers.push(prehashedIdentifier('DEVICE', order.clientDeviceHash, `Device from order #${order.orderNumber}`));
    }
    if (input.includeOrderIp) {
      if (!order.clientIpHash) throw new RestrictionInputError('This order has no recorded checkout IP address.');
      identifiers.push(prehashedIdentifier('IP', order.clientIpHash, `IP from order #${order.orderNumber}`));
    }
    if (order.customerId && input.includeCustomer) customerId = order.customerId;
  }

  if (input.customerId) customerId = input.customerId;
  if (customerId) {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, fullName: true, primaryPhone: true, secondaryPhone: true },
    });
    if (!customer) throw new RestrictionInputError('That customer no longer exists.');
    subjectName ??= customer.fullName;
    identifiers.push(buildIdentifier('CUSTOMER', customer.id, `${customer.fullName.slice(0, 50)} (customer record)`));
    identifiers.push(...phoneIdentifiers([customer.primaryPhone]));
    if (input.includeSecondaryPhone && customer.secondaryPhone) identifiers.push(...phoneIdentifiers([customer.secondaryPhone]));
  }

  identifiers.push(...phoneIdentifiers(input.phones));
  identifiers.push(...parseList(input.emails, normalizeEmail, 'Email').map((email) => buildIdentifier('EMAIL', email)));
  identifiers.push(...parseList(input.ips, normalizeIp, 'IP address').map((ip) => buildIdentifier('IP', ip)));

  // A phone that belongs to a customer record links the restriction to that customer for display.
  if (!customerId) {
    const localPhones = input.phones
      .map((value) => normalizePhone(value))
      .map((phone) => (phone ? toEgyptianLocalPhone(phone) : null))
      .filter((phone): phone is string => Boolean(phone));
    if (localPhones.length) {
      const customer = await prisma.customer.findFirst({ where: { primaryPhone: { in: localPhones } }, select: { id: true, fullName: true } });
      if (customer) {
        customerId = customer.id;
        subjectName ??= customer.fullName;
        identifiers.push(buildIdentifier('CUSTOMER', customer.id, `${customer.fullName.slice(0, 50)} (customer record)`));
      }
    }
  }

  const unique = dedupe(identifiers);
  if (!unique.length) throw new RestrictionInputError('Add at least one phone number, email, IP address, customer or order to match.');
  if (unique.length > MAX_IDENTIFIERS) throw new RestrictionInputError(`A restriction can match at most ${MAX_IDENTIFIERS} identifiers.`);
  // Checkout does not collect email addresses, so an email on its own would never match anyone.
  if (unique.every((identifier) => identifier.kind === 'EMAIL')) {
    throw new RestrictionInputError('Checkout does not collect email addresses, so an email alone would never match. Add a phone number, customer, order or IP address.');
  }
  return { identifiers: unique, customerId, subjectName };
}

export async function createRestriction(raw: unknown, actor: AdminActor) {
  const input = createRestrictionSchema.parse(raw);
  const expiresAt = resolveExpiry(input.duration, input.customExpiresAt);
  const { identifiers, customerId, subjectName } = await resolveCreateIdentifiers(input);
  assertNotSelf(actor, identifiers);
  if (isHighImpact(input.scope, expiresAt, identifiers) && !input.confirmHighImpact) {
    throw new RestrictionInputError('Confirm the high-impact restriction before saving.');
  }
  if (input.reasonCode === 'CUSTOM' && !input.reasonDetail) throw new RestrictionInputError('Describe the custom reason.');

  return prisma.$transaction(async (tx) => {
    // Same advisory lock as order creation: an order for this phone either committed before the
    // block, or will see it.
    await lockRestrictionSubject(tx, identifiers.filter((identifier) => identifier.kind === 'PHONE').map((identifier) => identifier.hash));
    const restriction = await tx.customerRestriction.create({
      data: {
        scope: input.scope,
        reasonCode: input.reasonCode,
        reasonDetail: input.reasonDetail || null,
        internalNotes: input.internalNotes || null,
        customerId,
        subjectName,
        expiresAt,
        createdByEmail: actor.email,
        identifiers: { create: identifiers.map((identifier) => ({ kind: identifier.kind, valueHash: identifier.hash, valueHint: identifier.hint })) },
      },
      select: { id: true },
    });
    await writeEvent(tx, 'CREATED', actor.email, restriction.id, {
      scope: input.scope,
      reasonCode: input.reasonCode,
      expiresAt: expiresAt?.toISOString() ?? null,
      identifiers: identifiers.map((identifier) => ({ kind: identifier.kind, hint: identifier.hint })),
      ...(input.orderId && { fromOrder: true }),
    });
    return restriction;
  }, { timeout: 15_000 });
}

export async function updateRestriction(id: string, raw: unknown, actor: AdminActor) {
  const input = updateRestrictionSchema.parse(raw);
  const existing = await prisma.customerRestriction.findUnique({
    where: { id },
    include: { identifiers: { select: { id: true, kind: true, valueHash: true } } },
  });
  if (!existing) throw new RestrictionInputError('Restriction not found.');
  if (existing.status === 'LIFTED') throw new RestrictionInputError('Lifted restrictions cannot be edited. Create a new restriction instead.');

  const additions = dedupe([
    ...phoneIdentifiers(input.addPhones),
    ...parseList(input.addEmails, normalizeEmail, 'Email').map((email) => buildIdentifier('EMAIL', email)),
    ...parseList(input.addIps, normalizeIp, 'IP address').map((ip) => buildIdentifier('IP', ip)),
  ]).filter((identifier) => !existing.identifiers.some((current) => current.kind === identifier.kind && current.valueHash === identifier.hash));
  assertNotSelf(actor, additions);

  const removing = new Set(input.removeIdentifierIds.filter((removeId) => existing.identifiers.some((identifier) => identifier.id === removeId)));
  const remaining = existing.identifiers.length - removing.size + additions.length;
  if (remaining < 1) throw new RestrictionInputError('A restriction must keep at least one identifier.');
  if (remaining > MAX_IDENTIFIERS) throw new RestrictionInputError(`A restriction can match at most ${MAX_IDENTIFIERS} identifiers.`);

  const scope = input.scope ?? existing.scope;
  const expiresAt = input.duration === 'keep' ? existing.expiresAt : resolveExpiry(input.duration as DurationPreset, input.customExpiresAt);
  const reasonCode = input.reasonCode ?? existing.reasonCode;
  const reasonDetail = input.reasonDetail !== undefined ? input.reasonDetail || null : existing.reasonDetail;
  if (reasonCode === 'CUSTOM' && !reasonDetail) throw new RestrictionInputError('Describe the custom reason.');

  const escalates = (scope === 'SITE' && existing.scope !== 'SITE')
    || (expiresAt === null && existing.expiresAt !== null)
    || additions.some((identifier) => identifier.kind === 'IP' || identifier.kind === 'DEVICE');
  if (escalates && !input.confirmHighImpact) throw new RestrictionInputError('Confirm the high-impact change before saving.');

  return prisma.$transaction(async (tx) => {
    const phoneLocks = [...existing.identifiers.filter((identifier) => identifier.kind === 'PHONE').map((identifier) => identifier.valueHash), ...additions.filter((identifier) => identifier.kind === 'PHONE').map((identifier) => identifier.hash)];
    await lockRestrictionSubject(tx, phoneLocks);
    if (removing.size) await tx.customerRestrictionIdentifier.deleteMany({ where: { restrictionId: id, id: { in: [...removing] } } });
    if (additions.length) {
      await tx.customerRestrictionIdentifier.createMany({
        data: additions.map((identifier) => ({ restrictionId: id, kind: identifier.kind, valueHash: identifier.hash, valueHint: identifier.hint })),
        skipDuplicates: true,
      });
    }
    const updated = await tx.customerRestriction.update({
      where: { id },
      data: {
        scope,
        reasonCode,
        reasonDetail,
        ...(input.internalNotes !== undefined && { internalNotes: input.internalNotes || null }),
        expiresAt,
        updatedByEmail: actor.email,
      },
    });
    await writeEvent(tx, 'UPDATED', actor.email, id, {
      before: snapshot(existing),
      after: snapshot(updated),
      ...(input.internalNotes !== undefined && input.internalNotes !== existing.internalNotes && { notesChanged: true }),
      ...(additions.length && { added: additions.map((identifier) => ({ kind: identifier.kind, hint: identifier.hint })) }),
      ...(removing.size && { removedCount: removing.size }),
    });
    return updated;
  }, { timeout: 15_000 });
}

/** Lifts only the given restrictions; other restrictions on the same customer stay in force. */
export async function liftRestrictions(ids: string[], actor: AdminActor, reason: string | null, bulk = false) {
  const unique = [...new Set(ids)].slice(0, MAX_BULK);
  return prisma.$transaction(async (tx) => {
    const targets = await tx.customerRestriction.findMany({ where: { id: { in: unique }, status: 'ACTIVE' }, select: { id: true, scope: true, reasonCode: true, reasonDetail: true, expiresAt: true, status: true } });
    if (!targets.length) return { lifted: 0 };
    const now = new Date();
    await tx.customerRestriction.updateMany({
      where: { id: { in: targets.map((target) => target.id) }, status: 'ACTIVE' },
      data: { status: 'LIFTED', liftedAt: now, liftedByEmail: actor.email, liftReason: reason || null, updatedByEmail: actor.email },
    });
    await tx.customerRestrictionEvent.createMany({
      data: targets.map((target) => ({
        type: 'LIFTED',
        actorEmail: actor.email,
        restrictionId: target.id,
        detailsJson: JSON.stringify({ before: snapshot(target), reason: reason || null, ...(bulk && { bulk: true }) }),
      })),
    });
    if (bulk) await writeEvent(tx, 'BULK_LIFTED', actor.email, null, { count: targets.length });
    return { lifted: targets.length };
  }, { timeout: 15_000 });
}

export async function bulkBlockPhones(input: Extract<z.output<typeof bulkSchema>, { action: 'block' }>, actor: AdminActor) {
  if (input.reasonCode === 'CUSTOM' && !input.reasonDetail) throw new RestrictionInputError('Describe the custom reason.');
  const expiresAt = resolveExpiry(input.duration, input.customExpiresAt);
  const phones = dedupe(phoneIdentifiers(input.phones));
  assertNotSelf(actor, phones);
  return prisma.$transaction(async (tx) => {
    await lockRestrictionSubject(tx, phones.map((phone) => phone.hash));
    for (const phone of phones) {
      const created = await tx.customerRestriction.create({
        data: {
          scope: input.scope,
          reasonCode: input.reasonCode,
          reasonDetail: input.reasonDetail || null,
          expiresAt,
          createdByEmail: actor.email,
          identifiers: { create: [{ kind: 'PHONE', valueHash: phone.hash, valueHint: phone.hint }] },
        },
        select: { id: true },
      });
      await writeEvent(tx, 'CREATED', actor.email, created.id, { scope: input.scope, reasonCode: input.reasonCode, expiresAt: expiresAt?.toISOString() ?? null, identifiers: [{ kind: 'PHONE', hint: phone.hint }], bulk: true });
    }
    await writeEvent(tx, 'BULK_CREATED', actor.email, null, { count: phones.length, scope: input.scope });
    return { created: phones.length };
  }, { timeout: 30_000 });
}

export const listFiltersSchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['ALL', 'ACTIVE', 'EXPIRED', 'LIFTED']).default('ALL'),
  scope: z.enum(['ALL', ...RESTRICTION_SCOPES]).default('ALL'),
  reason: z.enum(['ALL', ...RESTRICTION_REASON_CODES] as [string, ...string[]]).default('ALL'),
  duration: z.enum(['ALL', 'TEMPORARY', 'PERMANENT']).default('ALL'),
  method: z.enum(['ALL', ...IDENTIFIER_KINDS]).default('ALL'),
  admin: z.string().trim().max(254).optional(),
  createdFrom: z.string().max(40).optional(),
  createdTo: z.string().max(40).optional(),
  expiresFrom: z.string().max(40).optional(),
  expiresTo: z.string().max(40).optional(),
  sort: z.enum(['createdAt', 'expiresAt', 'blockedAttempts']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});
export type RestrictionListFilters = z.output<typeof listFiltersSchema>;

function dateOrNull(value: string | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function buildListWhere(filters: RestrictionListFilters, now = new Date()): Prisma.CustomerRestrictionWhereInput {
  const and: Prisma.CustomerRestrictionWhereInput[] = [];
  if (filters.status === 'ACTIVE') and.push(activeRestrictionWhere(now));
  if (filters.status === 'EXPIRED') and.push({ status: 'ACTIVE', expiresAt: { lte: now } });
  if (filters.status === 'LIFTED') and.push({ status: 'LIFTED' });
  if (filters.scope !== 'ALL') and.push({ scope: filters.scope });
  if (filters.reason !== 'ALL') and.push({ reasonCode: filters.reason });
  if (filters.duration === 'PERMANENT') and.push({ expiresAt: null });
  if (filters.duration === 'TEMPORARY') and.push({ expiresAt: { not: null } });
  if (filters.method !== 'ALL') and.push({ identifiers: { some: { kind: filters.method } } });
  if (filters.admin) and.push({ createdByEmail: { equals: filters.admin, mode: 'insensitive' } });
  const createdFrom = dateOrNull(filters.createdFrom);
  const createdTo = dateOrNull(filters.createdTo);
  if (createdFrom || createdTo) and.push({ createdAt: { ...(createdFrom && { gte: createdFrom }), ...(createdTo && { lte: createdTo }) } });
  const expiresFrom = dateOrNull(filters.expiresFrom);
  const expiresTo = dateOrNull(filters.expiresTo);
  if (expiresFrom || expiresTo) and.push({ expiresAt: { ...(expiresFrom && { gte: expiresFrom }), ...(expiresTo && { lte: expiresTo }) } });

  if (filters.q) {
    const q = filters.q;
    const hashes: string[] = [];
    const phone = normalizePhone(q);
    if (phone) hashes.push(identifierHash('PHONE', phone));
    const email = normalizeEmail(q);
    if (email) hashes.push(identifierHash('EMAIL', email));
    const ip = normalizeIp(q);
    if (ip) hashes.push(identifierHash('IP', ip));
    and.push({
      OR: [
        ...(hashes.length ? [{ identifiers: { some: { valueHash: { in: hashes } } } }] : []),
        { subjectName: { contains: q, mode: 'insensitive' } },
        { customer: { fullName: { contains: q, mode: 'insensitive' } } },
        { reasonDetail: { contains: q, mode: 'insensitive' } },
        { id: q },
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

const listSelect = {
  id: true,
  scope: true,
  status: true,
  reasonCode: true,
  reasonDetail: true,
  subjectName: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  createdByEmail: true,
  liftedAt: true,
  liftedByEmail: true,
  blockedAttempts: true,
  lastAttemptAt: true,
  customer: { select: { id: true, fullName: true, primaryPhone: true, ordersCount: true } },
  identifiers: { select: { id: true, kind: true, valueHint: true }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.CustomerRestrictionSelect;

export type RestrictionListRow = Prisma.CustomerRestrictionGetPayload<{ select: typeof listSelect }> & { displayStatus: ReturnType<typeof displayStatus> };

export async function listRestrictions(filters: RestrictionListFilters) {
  const now = new Date();
  const where = buildListWhere(filters, now);
  const orderBy: Prisma.CustomerRestrictionOrderByWithRelationInput[] = filters.sort === 'expiresAt'
    ? [{ expiresAt: { sort: filters.dir, nulls: 'last' } }, { createdAt: 'desc' }]
    : [{ [filters.sort]: filters.dir }, { id: 'desc' }];
  const [rows, total] = await prisma.$transaction([
    prisma.customerRestriction.findMany({ where, select: listSelect, orderBy, skip: (filters.page - 1) * filters.pageSize, take: filters.pageSize }),
    prisma.customerRestriction.count({ where }),
  ]);
  return {
    rows: rows.map((row) => ({ ...row, displayStatus: displayStatus(row, now) })),
    total,
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export interface RestrictionMetrics {
  total: number;
  active: number;
  blockedCustomers: number;
  temporary: number;
  permanent: number;
  orderBlocks: number;
  siteBlocks: number;
  expired: number;
  lifted: number;
  recent: number;
  preventedOrders: number;
  preventedPayments: number;
  preventedAccess: number;
}

/** All dashboard figures in one round trip (two aggregate scans of small tables). */
export async function restrictionMetrics(now = new Date()): Promise<RestrictionMetrics> {
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [row] = await prisma.$queryRaw<Array<Record<string, bigint | number | null>>>`
    SELECT
      COUNT(*) AS total,
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND (r."expiresAt" IS NULL OR r."expiresAt" > ${now})) AS active,
      COUNT(DISTINCT COALESCE(r."customerId", r."id")) FILTER (WHERE r."status" = 'ACTIVE' AND (r."expiresAt" IS NULL OR r."expiresAt" > ${now})) AS "blockedCustomers",
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND r."expiresAt" > ${now}) AS temporary,
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND r."expiresAt" IS NULL) AS permanent,
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND r."scope" = 'ORDER' AND (r."expiresAt" IS NULL OR r."expiresAt" > ${now})) AS "orderBlocks",
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND r."scope" = 'SITE' AND (r."expiresAt" IS NULL OR r."expiresAt" > ${now})) AS "siteBlocks",
      COUNT(*) FILTER (WHERE r."status" = 'ACTIVE' AND r."expiresAt" <= ${now}) AS expired,
      COUNT(*) FILTER (WHERE r."status" = 'LIFTED') AS lifted,
      COUNT(*) FILTER (WHERE r."createdAt" >= ${weekAgo}) AS recent,
      (SELECT COALESCE(SUM(e."count"), 0) FROM "CustomerRestrictionEvent" e WHERE e."type" = 'BLOCKED_ORDER') AS "preventedOrders",
      (SELECT COALESCE(SUM(e."count"), 0) FROM "CustomerRestrictionEvent" e WHERE e."type" = 'BLOCKED_PAYMENT') AS "preventedPayments",
      (SELECT COALESCE(SUM(e."count"), 0) FROM "CustomerRestrictionEvent" e WHERE e."type" = 'BLOCKED_ACCESS') AS "preventedAccess"
    FROM "CustomerRestriction" r`;
  const n = (key: string) => Number(row?.[key] ?? 0);
  return {
    total: n('total'),
    active: n('active'),
    blockedCustomers: n('blockedCustomers'),
    temporary: n('temporary'),
    permanent: n('permanent'),
    orderBlocks: n('orderBlocks'),
    siteBlocks: n('siteBlocks'),
    expired: n('expired'),
    lifted: n('lifted'),
    recent: n('recent'),
    preventedOrders: n('preventedOrders'),
    preventedPayments: n('preventedPayments'),
    preventedAccess: n('preventedAccess'),
  };
}

export async function getRestrictionDetail(id: string) {
  const restriction = await prisma.customerRestriction.findUnique({
    where: { id },
    select: {
      ...listSelect,
      internalNotes: true,
      liftReason: true,
      updatedByEmail: true,
      events: { orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, type: true, actorEmail: true, detailsJson: true, count: true, createdAt: true, lastSeenAt: true } },
    },
  });
  if (!restriction) return null;
  return { ...restriction, displayStatus: displayStatus(restriction) };
}

/** Active restrictions that match an order's phones, customer or device (for the order page badge). */
export async function activeRestrictionsForOrder(order: { primaryPhone: string; secondaryPhone: string | null; customerId: string | null; clientDeviceHash: string | null; clientIpHash: string | null }) {
  const hashes: string[] = [];
  for (const raw of [order.primaryPhone, order.secondaryPhone]) {
    const phone = raw ? normalizePhone(raw) : null;
    if (phone) hashes.push(identifierHash('PHONE', phone));
  }
  if (order.customerId) hashes.push(identifierHash('CUSTOMER', order.customerId));
  if (order.clientDeviceHash) hashes.push(order.clientDeviceHash);
  if (order.clientIpHash) hashes.push(order.clientIpHash);
  try {
    return await prisma.customerRestriction.findMany({
      where: { ...activeRestrictionWhere(), identifiers: { some: { valueHash: { in: hashes } } } },
      select: { id: true, scope: true, expiresAt: true, reasonCode: true },
      take: 5,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') return [];
    throw error;
  }
}

/** Prevents spreadsheet formula injection in exported cells. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportRestrictionsCsv(filters: RestrictionListFilters, actor: AdminActor) {
  const now = new Date();
  const rows = await prisma.customerRestriction.findMany({
    where: buildListWhere(filters, now),
    select: listSelect,
    orderBy: { createdAt: 'desc' },
    take: 5000,
  });
  await prisma.customerRestrictionEvent.create({
    data: { type: 'EXPORTED', actorEmail: actor.email, detailsJson: JSON.stringify({ rows: rows.length, filters: { ...filters, q: filters.q ? '[search]' : undefined } }) },
  });
  const header = ['Created (UTC)', 'Status', 'Restriction', 'Duration', 'Expires (UTC)', 'Reason', 'Reason detail', 'Customer', 'Identifiers', 'Blocked attempts', 'Created by', 'Lifted at (UTC)', 'Lifted by'];
  const lines = rows.map((row) => [
    row.createdAt,
    displayStatus(row, now),
    row.scope === 'SITE' ? 'Full website block' : 'Order block',
    row.expiresAt ? 'Temporary' : 'Permanent',
    row.expiresAt,
    row.reasonCode,
    row.reasonDetail,
    row.customer?.fullName ?? row.subjectName,
    row.identifiers.map((identifier) => `${identifier.kind}: ${identifier.valueHint}`).join(' | '),
    row.blockedAttempts,
    row.createdByEmail,
    row.liftedAt,
    row.liftedByEmail,
  ].map(csvCell).join(','));
  return `﻿${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}

export type { IdentifierKind };
