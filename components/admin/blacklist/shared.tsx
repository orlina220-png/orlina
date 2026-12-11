'use client';

import { useSyncExternalStore } from 'react';
import { Ban, Clock3, Globe2, Infinity as InfinityIcon, ShieldOff, Undo2 } from 'lucide-react';
import { RESTRICTION_REASONS, type RestrictionDisplayStatus } from '@/lib/restrictions/policy';

export interface RestrictionIdentifierView {
  id: string;
  kind: string;
  valueHint: string;
}

export interface RestrictionRowView {
  id: string;
  scope: string;
  status: string;
  displayStatus: RestrictionDisplayStatus;
  reasonCode: string;
  reasonDetail: string | null;
  subjectName: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByEmail: string;
  liftedAt: string | null;
  liftedByEmail: string | null;
  blockedAttempts: number;
  lastAttemptAt: string | null;
  customer: { id: string; fullName: string; primaryPhone: string; ordersCount: number } | null;
  identifiers: RestrictionIdentifierView[];
}

const SERVER_TIME_ZONE = 'Africa/Cairo';
const subscribe = () => () => {};

/** The admin's own time zone after hydration; the store's zone during the server render. */
export function useAdminTimeZone(): string {
  return useSyncExternalStore(subscribe, () => Intl.DateTimeFormat().resolvedOptions().timeZone || SERVER_TIME_ZONE, () => SERVER_TIME_ZONE);
}

export function formatDateTime(value: string | Date | null, timeZone: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(date);
}

export function timeZoneLabel(timeZone: string): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName');
    return part ? `${timeZone.replace(/_/g, ' ')} (${part.value})` : timeZone;
  } catch {
    return timeZone;
  }
}

export function reasonLabel(code: string): string {
  return RESTRICTION_REASONS[code as keyof typeof RESTRICTION_REASONS] ?? code;
}

export function scopeLabel(scope: string): string {
  return scope === 'SITE' ? 'Full website block' : 'Order block';
}

const STATUS_STYLES: Record<RestrictionDisplayStatus, { label: string; className: string; icon: typeof Ban }> = {
  ACTIVE: { label: 'Active', className: 'bg-rose-50 text-rose-700 border-rose-200', icon: Ban },
  EXPIRED: { label: 'Expired', className: 'bg-stone-100 text-stone-600 border-stone-200', icon: Clock3 },
  LIFTED: { label: 'Unblocked', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: Undo2 },
};

export function StatusBadge({ status }: { status: RestrictionDisplayStatus }) {
  const style = STATUS_STYLES[status];
  const Icon = style.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold tracking-wide ${style.className}`}>
      <Icon size={12} strokeWidth={2} aria-hidden="true" />
      {style.label}
    </span>
  );
}

export function ScopeBadge({ scope }: { scope: string }) {
  const site = scope === 'SITE';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${site ? 'bg-[#532735] text-[#FCF7F8]' : 'bg-[#F4E9EC] text-[#532735]'}`}>
      {site ? <Globe2 size={12} aria-hidden="true" /> : <ShieldOff size={12} aria-hidden="true" />}
      {scopeLabel(scope)}
    </span>
  );
}

export function DurationBadge({ expiresAt }: { expiresAt: string | null }) {
  return expiresAt ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-semibold text-amber-800">
      <Clock3 size={12} aria-hidden="true" /> Temporary
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#D9BFC6] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#532735]">
      <InfinityIcon size={12} aria-hidden="true" /> Permanent
    </span>
  );
}

export const IDENTIFIER_KIND_LABELS: Record<string, string> = {
  CUSTOMER: 'Customer',
  PHONE: 'Phone',
  EMAIL: 'Email',
  IP: 'IP address',
  DEVICE: 'Device',
};

export async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    return typeof data?.error === 'string' ? data.error : fallback;
  } catch {
    return fallback;
  }
}
