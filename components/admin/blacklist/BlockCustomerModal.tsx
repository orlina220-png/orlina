'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Ban, Check, Fingerprint, Globe2, Loader2, Mail, Phone, ShieldAlert, ShieldOff, User, Wifi, X } from 'lucide-react';
import { AdminSelect } from '@/components/admin/AdminSelect';
import {
  DURATION_PRESETS,
  DURATION_PRESET_KEYS,
  RESTRICTION_REASONS,
  RESTRICTION_REASON_CODES,
  RESTRICTION_SCOPE_LABELS,
  type DurationPreset,
  type RestrictionScope,
} from '@/lib/restrictions/policy';
import { formatDateTime, IDENTIFIER_KIND_LABELS, readError, timeZoneLabel, useAdminTimeZone, type RestrictionIdentifierView } from './shared';

export interface BlockSubjectContext {
  /** Prefill from an order: its phones, customer record and recorded checkout signals. */
  orderId?: string;
  orderNumber?: string;
  customerId?: string | null;
  name?: string | null;
  primaryPhone?: string | null;
  secondaryPhone?: string | null;
  ordersCount?: number | null;
  hasDevice?: boolean;
  hasIp?: boolean;
}

export interface EditableRestriction {
  id: string;
  scope: string;
  reasonCode: string;
  reasonDetail: string | null;
  internalNotes: string | null;
  expiresAt: string | null;
  subjectName: string | null;
  identifiers: RestrictionIdentifierView[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  subject?: BlockSubjectContext;
  editing?: EditableRestriction | null;
  initialScope?: RestrictionScope;
}

const splitList = (value: string) => value.split(/[\n,;]+/).map((part) => part.trim()).filter(Boolean);

function defaultCustomValue() {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  date.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function BlockCustomerModal({ open, onClose, onSaved, subject, editing, initialScope }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const timeZone = useAdminTimeZone();
  const isEdit = Boolean(editing);

  const [scope, setScope] = useState<RestrictionScope>(initialScope ?? (editing?.scope as RestrictionScope) ?? 'ORDER');
  const [duration, setDuration] = useState<DurationPreset | 'keep'>(isEdit ? 'keep' : '30d');
  const [customAt, setCustomAt] = useState(defaultCustomValue);
  const [reasonCode, setReasonCode] = useState(editing?.reasonCode ?? 'FAKE_ORDERS');
  const [reasonDetail, setReasonDetail] = useState(editing?.reasonDetail ?? '');
  const [notes, setNotes] = useState(editing?.internalNotes ?? '');
  const [phones, setPhones] = useState(!subject?.orderId && !isEdit ? subject?.primaryPhone ?? '' : '');
  const [emails, setEmails] = useState('');
  const [ips, setIps] = useState('');
  const [includeCustomer, setIncludeCustomer] = useState(true);
  const [includeSecondaryPhone, setIncludeSecondaryPhone] = useState(false);
  const [includeOrderDevice, setIncludeOrderDevice] = useState(false);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [subjectName, setSubjectName] = useState(subject?.name ?? editing?.subjectName ?? '');
  const [acknowledged, setAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Reference time for the expiry preview; the server computes the real expiry when saving.
  const [openedAt] = useState(() => Date.now());
  const activeSubject = subject;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [open, onClose, saving]);

  const customExpiresAt = useMemo(() => {
    const date = new Date(customAt);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }, [customAt]);

  const editingExpiresAt = editing?.expiresAt ?? null;
  const expiryPreview =
    duration === 'keep' ? (editingExpiresAt ? formatDateTime(editingExpiresAt, timeZone) : 'Permanent')
      : duration === 'permanent' ? 'Permanent — until an administrator unblocks'
        : duration === 'custom' ? (customExpiresAt ? formatDateTime(customExpiresAt, timeZone) : 'Choose a date')
          : formatDateTime(new Date(openedAt + (DURATION_PRESETS[duration].ms ?? 0)), timeZone);

  const manualPhones = splitList(phones);
  const manualEmails = splitList(emails);
  const manualIps = splitList(ips);
  const includeOrderPhones = Boolean(activeSubject?.orderId);
  const includeOrderIp = Boolean(activeSubject?.orderId && activeSubject.hasIp);
  const usesSupplementary = manualIps.length > 0 || includeOrderDevice || includeOrderIp;
  const permanent = duration === 'permanent' || (duration === 'keep' && !editing?.expiresAt);
  // When editing, only changes that widen the restriction need the extra confirmation.
  const highImpact = isEdit
    ? (scope === 'SITE' && editing!.scope !== 'SITE') || (duration === 'permanent' && Boolean(editing!.expiresAt)) || usesSupplementary
    : scope === 'SITE' || permanent || usesSupplementary;

  const matchSummary = [
    ...(activeSubject?.orderId && includeOrderPhones ? ['order primary phone'] : []),
    ...((activeSubject?.orderId || activeSubject?.customerId) && includeSecondaryPhone && activeSubject?.secondaryPhone && !isEdit ? ['second phone'] : []),
    ...(activeSubject?.customerId && includeCustomer && !isEdit ? ['customer record'] : []),
    ...(activeSubject?.orderId && includeOrderDevice ? ['checkout device'] : []),
    ...(activeSubject?.orderId && includeOrderIp ? ['checkout IP address'] : []),
    ...(manualPhones.length ? [`${manualPhones.length} phone${manualPhones.length > 1 ? 's' : ''}`] : []),
    ...(manualEmails.length ? [`${manualEmails.length} email${manualEmails.length > 1 ? 's' : ''}`] : []),
    ...(manualIps.length ? [`${manualIps.length} IP address${manualIps.length > 1 ? 'es' : ''}`] : []),
  ];

  if (!open) return null;

  const submit = async () => {
    setError(null);
    if (reasonCode === 'CUSTOM' && !reasonDetail.trim()) return setError('Describe the custom reason.');
    if (duration === 'custom' && !customExpiresAt) return setError('Choose a valid expiry date and time.');
    if (highImpact && !acknowledged) return setError('Please confirm you understand the impact of this restriction.');
    if (!isEdit && !matchSummary.length) return setError('Add at least one way to identify the customer.');
    setSaving(true);
    try {
      const common = {
        scope,
        reasonCode,
        reasonDetail: reasonDetail.trim() || null,
        internalNotes: notes.trim() || null,
        ...(duration === 'custom' && { customExpiresAt }),
        confirmHighImpact: highImpact && acknowledged,
      };
      const response = isEdit
        ? await fetch(`/api/admin/restrictions/${editing!.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...common, duration, addPhones: manualPhones, addEmails: manualEmails, addIps: manualIps, removeIdentifierIds: removeIds }),
        })
        : await fetch('/api/admin/restrictions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...common,
            duration,
            subjectName: subjectName.trim() || null,
            orderId: activeSubject?.orderId ?? null,
            customerId: activeSubject?.orderId ? null : activeSubject?.customerId ?? null,
            includeCustomer,
            includeOrderPhones,
            includeSecondaryPhone,
            includeOrderDevice,
            includeOrderIp,
            phones: manualPhones,
            emails: manualEmails,
            ips: manualIps,
          }),
        });
      if (!response.ok) throw new Error(await readError(response, 'The restriction could not be saved.'));
      onSaved(isEdit ? 'Restriction updated' : `${subjectName.trim() || 'Customer'} is now restricted`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The restriction could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const durationOptions = isEdit ? (['keep', ...DURATION_PRESET_KEYS] as const) : DURATION_PRESET_KEYS;
  const fieldClass = 'w-full rounded-2xl border border-[#E6D4DA] bg-white px-4 py-3 text-[13px] text-[#2D121C] placeholder:text-[#B59AA3] outline-none transition focus:border-[#A56A78] focus:ring-4 focus:ring-[#A56A78]/10';
  const labelClass = 'mb-2 block text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#8A5462]';

  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center sm:items-center sm:p-6" role="presentation">
      <div className="absolute inset-0 bg-[#2D121C]/60 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in" onClick={() => !saving && onClose()} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-[#E9D9DE] bg-[#FFFCFD] shadow-[0_40px_120px_-40px_rgba(45,18,28,0.7)] sm:rounded-[28px] motion-safe:animate-in motion-safe:zoom-in-95"
      >
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#A56A78] via-[#532735] to-[#A56A78]" />
        <header className="flex items-start gap-4 border-b border-[#F0E3E7] px-6 pb-5 pt-7 sm:px-8">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-700">
            <ShieldAlert size={22} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#A56A78]">Customer blacklist</p>
            <h2 id={titleId} className="font-serif text-2xl font-bold leading-tight text-[#532735]">{isEdit ? 'Edit restriction' : 'Block customer'}</h2>
            {(activeSubject?.name || activeSubject?.primaryPhone) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[#6B5960]">
                {activeSubject?.name && <span className="inline-flex items-center gap-1.5"><User size={13} aria-hidden="true" />{activeSubject.name}</span>}
                {activeSubject?.primaryPhone && <span className="inline-flex items-center gap-1.5" dir="ltr"><Phone size={13} aria-hidden="true" />{activeSubject.primaryPhone}</span>}
                {activeSubject?.secondaryPhone && <span className="inline-flex items-center gap-1.5" dir="ltr"><Phone size={13} aria-hidden="true" />{activeSubject.secondaryPhone}</span>}
                {typeof activeSubject?.ordersCount === 'number' && <span>{activeSubject.ordersCount} order{activeSubject.ordersCount === 1 ? '' : 's'}</span>}
                {activeSubject?.orderNumber && <span>From order #{activeSubject.orderNumber}</span>}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-full p-2 text-[#9C8790] transition hover:bg-[#F6ECEF] hover:text-[#532735]" aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6 sm:px-8">
          <fieldset>
            <legend className={labelClass}>Restriction type</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['ORDER', 'SITE'] as const).map((value, index) => {
                const selected = scope === value;
                const Icon = value === 'SITE' ? Globe2 : ShieldOff;
                return (
                  <label key={value} className={`relative flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${selected ? 'border-[#532735] bg-[#FBF3F5] shadow-[0_10px_30px_-20px_rgba(83,39,53,0.8)]' : 'border-[#EADBE0] bg-white hover:border-[#D3B5BE]'}`}>
                    <input type="radio" name="restriction-scope" value={value} checked={selected} onChange={() => setScope(value)} className="sr-only" {...(index === 0 && { 'data-autofocus': true })} />
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${selected ? 'bg-[#532735] text-white' : 'bg-[#F4E9EC] text-[#532735]'}`}><Icon size={17} aria-hidden="true" /></span>
                    <span>
                      <span className="block text-[13px] font-semibold text-[#2D121C]">{RESTRICTION_SCOPE_LABELS[value].label}</span>
                      <span className="mt-1 block text-[11.5px] leading-relaxed text-[#7A6670]">{RESTRICTION_SCOPE_LABELS[value].impact}</span>
                    </span>
                    {selected && <Check size={16} className="absolute right-3 top-3 text-[#532735]" aria-hidden="true" />}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className={labelClass}>{isEdit ? 'Matching identifiers' : 'Identify the customer by'}</legend>
            <div className="space-y-2.5">
              {isEdit && editing!.identifiers.map((identifier) => {
                const removing = removeIds.includes(identifier.id);
                return (
                  <label key={identifier.id} className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[12.5px] ${removing ? 'border-dashed border-[#E3CBD2] text-[#B59AA3] line-through' : 'border-[#EADBE0] bg-white text-[#2D121C]'}`}>
                    <span><span className="mr-2 text-[10px] font-bold uppercase tracking-wider text-[#A56A78]">{IDENTIFIER_KIND_LABELS[identifier.kind] ?? identifier.kind}</span><span dir="ltr">{identifier.valueHint}</span></span>
                    <span className="flex items-center gap-2 text-[11px] no-underline">
                      <input type="checkbox" checked={removing} onChange={(event) => setRemoveIds((ids) => event.target.checked ? [...ids, identifier.id] : ids.filter((id) => id !== identifier.id))} className="h-4 w-4 accent-[#532735]" />
                      Remove
                    </span>
                  </label>
                );
              })}
              {!isEdit && (activeSubject?.orderId || activeSubject?.customerId) && activeSubject?.secondaryPhone && (
                <label className="flex items-center gap-3 rounded-xl border border-dashed border-[#EADBE0] bg-white px-3.5 py-3 text-[12.5px]">
                  <input type="checkbox" checked={includeSecondaryPhone} onChange={(event) => setIncludeSecondaryPhone(event.target.checked)} className="h-4 w-4 accent-[#532735]" />
                  <Phone size={15} className="text-[#A56A78]" aria-hidden="true" />
                  <span className="flex-1">Second phone <span dir="ltr">{activeSubject.secondaryPhone}</span> <span className="text-[#9C8790]">— not verified at checkout; it may belong to someone else</span></span>
                </label>
              )}
              {!isEdit && activeSubject?.customerId && (
                <label className="flex items-center gap-3 rounded-xl border border-[#EADBE0] bg-white px-3.5 py-3 text-[12.5px]">
                  <input type="checkbox" checked={includeCustomer} onChange={(event) => setIncludeCustomer(event.target.checked)} className="h-4 w-4 accent-[#532735]" />
                  <User size={15} className="text-[#A56A78]" aria-hidden="true" />
                  <span className="flex-1">Customer record and its primary phone <span className="text-[#9C8790]">— high confidence</span></span>
                </label>
              )}
              {!isEdit && activeSubject?.orderId && (
                <>
                <div className="flex items-center gap-3 rounded-xl border border-[#EADBE0] bg-white px-3.5 py-3 text-[12.5px]">
                  <Phone size={15} className="text-[#A56A78]" aria-hidden="true" />
                  <span className="flex-1">Primary phone on this order is included automatically</span>
                </div>
                <label className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-[12.5px] ${activeSubject.hasDevice ? 'border-[#EADBE0] bg-white' : 'border-dashed border-[#EADBE0] text-[#B59AA3]'}`}>
                  <input type="checkbox" disabled={!activeSubject.hasDevice} checked={includeOrderDevice} onChange={(event) => setIncludeOrderDevice(event.target.checked)} className="h-4 w-4 accent-[#532735]" />
                  <Fingerprint size={15} className="text-[#A56A78]" aria-hidden="true" />
                  <span className="flex-1">{activeSubject.hasDevice ? 'Browser used for this checkout' : 'No checkout device recorded for this order'} <span className="text-[#9C8790]">— supplementary signal</span></span>
                </label>
                <div className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-[12.5px] ${activeSubject.hasIp ? 'border-[#EADBE0] bg-white' : 'border-dashed border-[#EADBE0] text-[#B59AA3]'}`}>
                  <Wifi size={15} className="text-[#A56A78]" aria-hidden="true" />
                  <span className="flex-1">{activeSubject.hasIp ? 'Detected checkout IP is included automatically' : 'No checkout IP was recorded for this order'} <span className="text-[#9C8790]">— shared network signal</span></span>
                </div>
                </>
              )}
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${titleId}-phones`} className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#532735]"><Phone size={13} aria-hidden="true" />{isEdit ? 'Add phone numbers' : 'Phone numbers'}</label>
                  <textarea id={`${titleId}-phones`} rows={2} value={phones} onChange={(event) => setPhones(event.target.value)} placeholder={'01012345678\n+971 50 123 4567'} className={`${fieldClass} resize-none`} dir="ltr" />
                </div>
                <div>
                  <label htmlFor={`${titleId}-emails`} className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#532735]"><Mail size={13} aria-hidden="true" />{isEdit ? 'Add emails' : 'Emails'}</label>
                  <textarea id={`${titleId}-emails`} rows={2} value={emails} onChange={(event) => setEmails(event.target.value)} placeholder="name@example.com" className={`${fieldClass} resize-none`} dir="ltr" />
                </div>
              </div>
              <div>
                <label htmlFor={`${titleId}-ips`} className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#532735]"><Wifi size={13} aria-hidden="true" />{isEdit ? 'Add IP addresses' : 'IP addresses'} <span className="font-normal text-[#9C8790]">(optional)</span></label>
                <input id={`${titleId}-ips`} value={ips} onChange={(event) => setIps(event.target.value)} placeholder="41.33.12.7" className={fieldClass} dir="ltr" />
              </div>
              {usesSupplementary && (
                <p className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11.5px] leading-relaxed text-amber-900" role="note">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  IP addresses and devices are shared signals. Mobile networks, offices and families often share one IP, and a device can belong to someone else. These may block innocent customers — prefer phone numbers where you can.
                </p>
              )}
              {!isEdit && (
                <div>
                  <label htmlFor={`${titleId}-name`} className="mb-1.5 block text-[11.5px] font-semibold text-[#532735]">Display name <span className="font-normal text-[#9C8790]">(shown in the blacklist)</span></label>
                  <input id={`${titleId}-name`} value={subjectName} onChange={(event) => setSubjectName(event.target.value)} maxLength={120} placeholder="Customer name" className={fieldClass} />
                </div>
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend className={labelClass}>Duration</legend>
            <div className="flex flex-wrap gap-2">
              {durationOptions.map((key) => {
                const selected = duration === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDuration(key)}
                    className={`rounded-full border px-3.5 py-2 text-[11.5px] font-semibold transition ${selected ? 'border-[#532735] bg-[#532735] text-[#FCF7F8] shadow-[0_8px_20px_-12px_rgba(83,39,53,0.9)]' : 'border-[#E6D4DA] bg-white text-[#532735] hover:border-[#C9A5B0]'}`}
                  >
                    {key === 'keep' ? 'Keep current' : DURATION_PRESETS[key].label}
                  </button>
                );
              })}
            </div>
            {duration === 'custom' && (
              <div className="mt-3">
                <label htmlFor={`${titleId}-custom`} className="mb-1.5 block text-[11.5px] font-semibold text-[#532735]">Expires at <span className="font-normal text-[#9C8790]">({timeZoneLabel(timeZone)})</span></label>
                <input id={`${titleId}-custom`} type="datetime-local" value={customAt} onChange={(event) => setCustomAt(event.target.value)} className={fieldClass} />
              </div>
            )}
            <p className="mt-2.5 text-[11.5px] text-[#7A6670]">Ends: <strong className="font-semibold text-[#532735]">{expiryPreview}</strong></p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className={labelClass}>Reason</span>
              <AdminSelect
                label="Reason for blocking"
                value={reasonCode}
                onChange={setReasonCode}
                options={RESTRICTION_REASON_CODES.map((code) => ({ value: code, label: RESTRICTION_REASONS[code] }))}
              />
            </div>
            <div>
              <label htmlFor={`${titleId}-detail`} className={labelClass}>{reasonCode === 'CUSTOM' ? 'Custom reason' : 'Detail (optional)'}</label>
              <input id={`${titleId}-detail`} value={reasonDetail} onChange={(event) => setReasonDetail(event.target.value)} maxLength={300} required={reasonCode === 'CUSTOM'} placeholder={reasonCode === 'CUSTOM' ? 'Describe the reason' : 'e.g. 3 refused deliveries in May'} className={fieldClass} />
            </div>
          </div>

          <div>
            <label htmlFor={`${titleId}-notes`} className={labelClass}>Internal notes</label>
            <textarea id={`${titleId}-notes`} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} placeholder="Visible to administrators only. Never shown to the customer." className={`${fieldClass} resize-none`} />
          </div>

          <section className="rounded-2xl border border-[#EADBE0] bg-gradient-to-br from-[#FBF3F5] to-white p-4" aria-live="polite">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#A56A78]">Summary</p>
            <p className="text-[12.5px] leading-relaxed text-[#4A3A40]">
              <strong className="text-[#532735]">{RESTRICTION_SCOPE_LABELS[scope].label}</strong> — {RESTRICTION_SCOPE_LABELS[scope].impact}{' '}
              Ends: <strong className="text-[#532735]">{expiryPreview}</strong>.
              {!isEdit && <> Matches {matchSummary.length ? matchSummary.join(', ') : <em>nothing yet</em>}.</>}
              {' '}Existing orders are not changed or cancelled. The customer only sees a neutral message.
            </p>
          </section>

          {highImpact && (
            <label className="flex cursor-pointer gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-[12px] leading-relaxed text-rose-900">
              <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-rose-700" />
              <span>
                I understand this is a high-impact restriction
                {scope === 'SITE' ? ' that removes access to the whole storefront' : ''}
                {permanent ? ', stays until it is manually removed' : ''}
                {usesSupplementary ? ', and may affect other people who share this network or device' : ''}.
              </span>
            </label>
          )}

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-white px-4 py-3 text-[12.5px] font-medium text-rose-700">{error}</p>}
        </div>

        <footer className="flex flex-col-reverse gap-3 border-t border-[#F0E3E7] bg-white/80 px-6 py-4 sm:flex-row sm:justify-end sm:px-8">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-[#E1CDD3] bg-white px-6 py-3 text-[12px] font-semibold text-[#532735] transition hover:bg-[#FBF3F5] disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#7A2E3F] to-[#532735] px-7 py-3 text-[12px] font-bold text-white shadow-[0_14px_30px_-16px_rgba(83,39,53,0.95)] transition hover:brightness-110 disabled:opacity-60">
            {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />}
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Block customer'}
          </button>
        </footer>
      </div>
    </div>
  );
}
