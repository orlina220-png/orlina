/**
 * Customer restriction vocabulary shared by the admin dashboard, the API and enforcement.
 *
 * Scope and duration are separate concepts:
 * - scope says what is blocked: ORDER (checkout, order creation and payment proof upload) or
 *   SITE (the whole storefront, which also implies ORDER);
 * - duration says until when: a UTC `expiresAt`, or null for a permanent restriction.
 *
 * ORLINA has no customer accounts (checkout is by phone), so there is no login, registration or
 * customer session to suspend. SITE is the strongest restriction the store can enforce.
 */

export const RESTRICTION_SCOPES = ['ORDER', 'SITE'] as const;
export type RestrictionScope = (typeof RESTRICTION_SCOPES)[number];

export const RESTRICTION_SCOPE_LABELS: Record<RestrictionScope, { label: string; impact: string }> = {
  ORDER: {
    label: 'Order block',
    impact: 'Can browse the boutique but cannot place orders or upload payment transfers.',
  },
  SITE: {
    label: 'Full website block',
    impact: 'Once identified, is sent to the Access Denied page on every storefront route. Ordering is blocked too.',
  },
};

/** The strongest scope wins when several restrictions match the same visitor. */
export function strongestScope(scopes: Iterable<string>): RestrictionScope | null {
  let strongest: RestrictionScope | null = null;
  for (const scope of scopes) {
    if (scope === 'SITE') return 'SITE';
    if (scope === 'ORDER') strongest = 'ORDER';
  }
  return strongest;
}

export const RESTRICTION_REASONS = {
  FAKE_ORDERS: 'Fake orders',
  REPEATED_CANCELLATIONS: 'Repeated order cancellations',
  REFUSED_DELIVERIES: 'Refused deliveries',
  FRAUD: 'Fraudulent activity',
  PAYMENT_ABUSE: 'Payment abuse',
  SPAM: 'Spam',
  SUSPICIOUS: 'Suspicious behaviour',
  POLICY_VIOLATION: 'Violation of store policies',
  CUSTOM: 'Custom reason',
} as const;
export type RestrictionReason = keyof typeof RESTRICTION_REASONS;
export const RESTRICTION_REASON_CODES = Object.keys(RESTRICTION_REASONS) as RestrictionReason[];

const HOUR = 60 * 60 * 1000;
export const DURATION_PRESETS = {
  '24h': { label: '24 hours', ms: 24 * HOUR },
  '3d': { label: '3 days', ms: 3 * 24 * HOUR },
  '7d': { label: '7 days', ms: 7 * 24 * HOUR },
  '14d': { label: '14 days', ms: 14 * 24 * HOUR },
  '30d': { label: '30 days', ms: 30 * 24 * HOUR },
  '90d': { label: '90 days', ms: 90 * 24 * HOUR },
  custom: { label: 'Custom date & time', ms: null },
  permanent: { label: 'Permanent', ms: null },
} as const;
export type DurationPreset = keyof typeof DURATION_PRESETS;
export const DURATION_PRESET_KEYS = Object.keys(DURATION_PRESETS) as DurationPreset[];

/** Longest custom restriction; anything longer should be permanent and reviewed by hand. */
export const MAX_CUSTOM_DURATION_MS = 5 * 365 * 24 * HOUR;

export class RestrictionInputError extends Error {}

/** Resolves a duration choice to a UTC expiry (null = permanent). */
export function resolveExpiry(preset: DurationPreset, customExpiresAt: string | null | undefined, now = new Date()): Date | null {
  if (preset === 'permanent') return null;
  if (preset === 'custom') {
    const at = customExpiresAt ? new Date(customExpiresAt) : null;
    if (!at || Number.isNaN(at.getTime())) throw new RestrictionInputError('Choose a valid expiry date and time.');
    if (at.getTime() <= now.getTime() + 60_000) throw new RestrictionInputError('The expiry must be at least a minute in the future.');
    if (at.getTime() - now.getTime() > MAX_CUSTOM_DURATION_MS) throw new RestrictionInputError('Custom restrictions can last up to 5 years. Choose Permanent for longer.');
    return at;
  }
  return new Date(now.getTime() + DURATION_PRESETS[preset].ms);
}

export type RestrictionDisplayStatus = 'ACTIVE' | 'EXPIRED' | 'LIFTED';

/** ACTIVE rows past their expiry are expired; no background job is needed to flip them. */
export function displayStatus(row: { status: string; expiresAt: Date | string | null }, now = new Date()): RestrictionDisplayStatus {
  if (row.status === 'LIFTED') return 'LIFTED';
  if (row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime()) return 'EXPIRED';
  return 'ACTIVE';
}

/** Prisma filter for restrictions that are in force right now. */
export function activeRestrictionWhere(now = new Date()) {
  return { status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

export const IDENTIFIER_KINDS = ['CUSTOMER', 'PHONE', 'EMAIL', 'IP', 'DEVICE'] as const;
export type IdentifierKind = (typeof IDENTIFIER_KINDS)[number];

export const IDENTIFIER_LABELS: Record<IdentifierKind, { label: string; confidence: 'high' | 'supplementary' }> = {
  CUSTOMER: { label: 'Customer record', confidence: 'high' },
  PHONE: { label: 'Phone number', confidence: 'high' },
  // Not collected at checkout today: kept for records and future sign-in, never enough on its own.
  EMAIL: { label: 'Email address', confidence: 'supplementary' },
  IP: { label: 'IP address', confidence: 'supplementary' },
  DEVICE: { label: 'Checkout device', confidence: 'supplementary' },
};

export const RESTRICTION_EVENT_TYPES = [
  'CREATED',
  'UPDATED',
  'LIFTED',
  'BULK_CREATED',
  'BULK_LIFTED',
  'EXPORTED',
  'BLOCKED_ORDER',
  'BLOCKED_PAYMENT',
  'BLOCKED_ACCESS',
] as const;
export type RestrictionEventType = (typeof RESTRICTION_EVENT_TYPES)[number];

export const BLOCKED_ATTEMPT_TYPES = ['BLOCKED_ORDER', 'BLOCKED_PAYMENT', 'BLOCKED_ACCESS'] as const;
export type BlockedAttemptType = (typeof BLOCKED_ATTEMPT_TYPES)[number];

/** Neutral customer-facing wording. Never mentions reasons, matching or internal ids. */
export const CUSTOMER_RESTRICTED_MESSAGE = 'We are unable to complete this request. If you believe this is an error, please contact our customer support team.';
export const ACCESS_DENIED_MESSAGE = 'Your access to ORLINA has been restricted. If you believe this is an error, please contact our customer support team.';
