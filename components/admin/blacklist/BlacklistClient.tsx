'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  Filter,
  Fingerprint,
  Globe2,
  History,
  Infinity as InfinityIcon,
  ListPlus,
  Loader2,
  Pencil,
  Search,
  ShieldCheck,
  ShieldOff,
  Undo2,
  UserX,
  Wifi,
  X,
} from 'lucide-react';
import { AdminSelect } from '@/components/admin/AdminSelect';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import type { RestrictionMetrics } from '@/lib/restrictions/admin';
import { DURATION_PRESETS, DURATION_PRESET_KEYS, RESTRICTION_REASONS, RESTRICTION_REASON_CODES, type DurationPreset, type RestrictionScope } from '@/lib/restrictions/policy';
import { BlockCustomerModal, type BlockSubjectContext, type EditableRestriction } from './BlockCustomerModal';
import {
  DurationBadge,
  formatDateTime,
  IDENTIFIER_KIND_LABELS,
  readError,
  reasonLabel,
  ScopeBadge,
  StatusBadge,
  useAdminTimeZone,
  type RestrictionRowView,
} from './shared';

interface ListState {
  rows: RestrictionRowView[];
  total: number;
  page: number;
  pageSize: number;
}

interface OrderSearchResult extends BlockSubjectContext {
  orderId: string;
  orderNumber: string;
  name: string;
  primaryPhone: string;
  createdAt: string;
}

interface Filters {
  q: string;
  status: string;
  scope: string;
  reason: string;
  duration: string;
  method: string;
  admin: string;
  createdFrom: string;
  createdTo: string;
  expiresFrom: string;
  expiresTo: string;
  sort: string;
  dir: string;
}

const DEFAULT_FILTERS: Filters = { q: '', status: 'ALL', scope: 'ALL', reason: 'ALL', duration: 'ALL', method: 'ALL', admin: '', createdFrom: '', createdTo: '', expiresFrom: '', expiresTo: '', sort: 'createdAt', dir: 'desc' };

interface RestrictionDetail extends RestrictionRowView {
  internalNotes: string | null;
  liftReason: string | null;
  updatedByEmail: string | null;
  events: Array<{ id: string; type: string; actorEmail: string | null; detailsJson: string | null; count: number; createdAt: string; lastSeenAt: string }>;
}

const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Customer blocked',
  UPDATED: 'Restriction modified',
  LIFTED: 'Customer unblocked',
  BLOCKED_ORDER: 'Order attempt prevented',
  BLOCKED_PAYMENT: 'Payment upload prevented',
  BLOCKED_ACCESS: 'Website visit blocked',
};

function toQuery(filters: Filters, page: number, extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  const dateParam = (value: string, endOfDay = false) => (value ? new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString() : '');
  const values: Record<string, string> = {
    ...filters,
    createdFrom: dateParam(filters.createdFrom),
    createdTo: dateParam(filters.createdTo, true),
    expiresFrom: dateParam(filters.expiresFrom),
    expiresTo: dateParam(filters.expiresTo, true),
    page: String(page),
    ...extra,
  };
  for (const [key, value] of Object.entries(values)) if (value && value !== 'ALL') params.set(key, value);
  return params.toString();
}

function MetricCard({ label, value, icon: Icon, tone = 'plum', hint }: { label: string; value: number; icon: typeof Ban; tone?: 'plum' | 'rose' | 'amber' | 'stone' | 'emerald'; hint?: string }) {
  const tones = {
    plum: 'bg-[#F4E9EC] text-[#532735]',
    rose: 'bg-rose-50 text-rose-700',
    amber: 'bg-amber-50 text-amber-700',
    stone: 'bg-stone-100 text-stone-600',
    emerald: 'bg-emerald-50 text-emerald-700',
  };
  return (
    <div className="rounded-[22px] border border-[#EFE2E6] bg-white p-4 shadow-[0_12px_32px_-28px_rgba(83,39,53,0.7)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9C7E88]">{label}</p>
        <span className={`grid h-8 w-8 place-items-center rounded-xl ${tones[tone]}`}><Icon size={15} strokeWidth={1.8} aria-hidden="true" /></span>
      </div>
      <p className="mt-2 font-serif text-[28px] font-bold leading-none text-[#2D121C]">{value.toLocaleString('en-US')}</p>
      {hint && <p className="mt-1.5 text-[10.5px] text-[#A08A92]">{hint}</p>}
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-2 p-4" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="h-14 animate-pulse rounded-2xl bg-gradient-to-r from-[#F7EEF1] via-[#FBF6F8] to-[#F7EEF1]" />
      ))}
    </div>
  );
}

export function BlacklistClient({ initialList, initialMetrics, unavailable }: { initialList: ListState | null; initialMetrics: RestrictionMetrics | null; unavailable: boolean }) {
  const { confirm, alert } = useConfirm();
  const timeZone = useAdminTimeZone();
  const [list, setList] = useState<ListState>(initialList ?? { rows: [], total: 0, page: 1, pageSize: 20 });
  const [metrics, setMetrics] = useState<RestrictionMetrics | null>(initialMetrics);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockSubject, setBlockSubject] = useState<BlockSubjectContext | undefined>();
  const [blockScope, setBlockScope] = useState<RestrictionScope>('ORDER');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderMatches, setOrderMatches] = useState<OrderSearchResult[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderSearchResult | null>(null);
  const [orderSearchLoading, setOrderSearchLoading] = useState(false);
  const [orderSearchError, setOrderSearchError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditableRestriction | null>(null);
  const [detail, setDetail] = useState<RestrictionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const firstLoad = useRef(true);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    const query = orderQuery.trim();
    if (query.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setOrderSearchLoading(true);
      setOrderSearchError(null);
      try {
        const response = await fetch(`/api/admin/restrictions/orders?q=${encodeURIComponent(query)}`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(await readError(response, 'Could not search orders.'));
        const data = await response.json();
        setOrderMatches(data.orders);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setOrderSearchError(error instanceof Error ? error.message : 'Could not search orders.');
      } finally {
        if (!controller.signal.aborted) setOrderSearchLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [orderQuery]);

  const load = useCallback(async (nextFilters: Filters, page: number, withMetrics = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setListError(null);
    try {
      const response = await fetch(`/api/admin/restrictions?${toQuery(nextFilters, page, withMetrics ? { metrics: '1' } : {})}`, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response, 'Could not load the blacklist.'));
      const data = await response.json();
      setList({ rows: data.rows, total: data.total, page: data.page, pageSize: data.pageSize });
      if (data.metrics) setMetrics(data.metrics);
      setSelected([]);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setListError(error instanceof Error ? error.message : 'Could not load the blacklist.');
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, []);

  // Debounced search; every other filter applies immediately. No polling: the list refreshes
  // only after the admin changes something.
  useEffect(() => {
    if (firstLoad.current) { firstLoad.current = false; return; }
    const timer = window.setTimeout(() => load(filters, 1), filters.q ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [filters, load]);

  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((current) => (current.q === searchText.trim() ? current : { ...current, q: searchText.trim() })), 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const refresh = useCallback(() => load(filters, list.page, true), [filters, list.page, load]);
  const setFilter = (key: keyof Filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const activeFilterCount = useMemo(() => (Object.keys(DEFAULT_FILTERS) as Array<keyof Filters>).filter((key) => key !== 'q' && key !== 'sort' && key !== 'dir' && filters[key] !== DEFAULT_FILTERS[key]).length, [filters]);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const activeSelectable = list.rows.filter((row) => row.displayStatus === 'ACTIVE').map((row) => row.id);

  const openDetail = async (id: string) => {
    setDetailLoading(id);
    try {
      const response = await fetch(`/api/admin/restrictions/${id}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response, 'Could not open this restriction.'));
      setDetail(await response.json());
    } catch (error) {
      await alert({ title: 'Unavailable', message: error instanceof Error ? error.message : 'Could not open this restriction.', type: 'warning' });
    } finally {
      setDetailLoading(null);
    }
  };

  const unblock = async (row: Pick<RestrictionRowView, 'id' | 'subjectName' | 'customer' | 'scope'>) => {
    const name = row.customer?.fullName ?? row.subjectName ?? 'this customer';
    const ok = await confirm({
      title: 'Unblock customer?',
      message: `Lift the ${row.scope === 'SITE' ? 'full website block' : 'order block'} for ${name}?\nOther restrictions on the same customer stay active.`,
      confirmText: 'Unblock',
      type: 'warning',
    });
    if (!ok) return;
    const response = await fetch(`/api/admin/restrictions/${row.id}/lift`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
    if (!response.ok) return alert({ title: 'Not unblocked', message: await readError(response, 'The restriction could not be lifted.'), type: 'danger' });
    showToast(`${name} unblocked`);
    setDetail(null);
    refresh();
  };

  const bulkUnblock = async () => {
    if (!selected.length) return;
    const ok = await confirm({
      title: `Unblock ${selected.length} restriction${selected.length > 1 ? 's' : ''}?`,
      message: 'Only the selected restrictions are lifted. This is recorded in each restriction’s history.',
      confirmText: `Unblock ${selected.length}`,
      type: 'warning',
    });
    if (!ok) return;
    const response = await fetch('/api/admin/restrictions/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'lift', ids: selected, confirm: true }) });
    if (!response.ok) return alert({ title: 'Not unblocked', message: await readError(response, 'The restrictions could not be lifted.'), type: 'danger' });
    const data = await response.json();
    showToast(`${data.lifted} restriction${data.lifted === 1 ? '' : 's'} lifted`);
    refresh();
  };

  const startEdit = (row: RestrictionDetail) => {
    setEditing({ id: row.id, scope: row.scope, reasonCode: row.reasonCode, reasonDetail: row.reasonDetail, internalNotes: row.internalNotes, expiresAt: row.expiresAt, subjectName: row.subjectName, identifiers: row.identifiers });
    setDetail(null);
  };

  const exportHref = `/api/admin/restrictions/export?${toQuery(filters, 1)}`;

  if (unavailable) {
    return (
      <div className="mx-auto max-w-3xl rounded-[28px] border border-amber-200 bg-amber-50 p-8 text-amber-900">
        <h1 className="font-serif text-2xl font-bold">Customer blacklist is not installed yet</h1>
        <p className="mt-3 text-sm leading-relaxed">The database upgrade for customer restrictions has not been applied to this environment. Run <code className="rounded bg-white px-1.5 py-0.5">npm run prisma:upgrade:customer-restrictions</code> against this database, then reload this page.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-14">
      {toast && (
        <div role="status" className="fixed right-6 top-20 z-[10000] flex items-center gap-3 rounded-xl border border-[#A56A78] bg-[#532735] px-5 py-3 text-xs font-semibold text-white shadow-2xl motion-safe:animate-in motion-safe:fade-in">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />{toast}
        </div>
      )}

      <header className="workspace-page-heading flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#A56A78]">Trust & safety</span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">Customer blacklist</h1>
          <p className="mt-1 text-xs text-gray-500">Block fake or abusive customers from ordering — or from the whole boutique. Every change is recorded; customers only ever see a neutral message.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={exportHref} className="inline-flex items-center gap-2 rounded-full border border-[#E1CDD3] bg-white px-4 py-2.5 text-[12px] font-semibold text-[#532735] transition hover:bg-[#FBF3F5]">
            <Download size={15} aria-hidden="true" /> Export CSV
          </a>
          <button type="button" onClick={() => setBulkOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-[#E1CDD3] bg-white px-4 py-2.5 text-[12px] font-semibold text-[#532735] transition hover:bg-[#FBF3F5]">
            <ListPlus size={15} aria-hidden="true" /> Bulk block
          </button>
          <button type="button" onClick={() => { setBlockSubject(undefined); setBlockScope('ORDER'); setBlockOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-[#7A2E3F] to-[#532735] px-5 py-2.5 text-[12px] font-bold text-white shadow-[0_12px_26px_-14px_rgba(83,39,53,0.95)] transition hover:brightness-110">
            <Ban size={15} aria-hidden="true" /> Manual block
          </button>
        </div>
      </header>

      <section aria-labelledby="order-block-search-title" className="overflow-hidden rounded-[28px] border border-[#E7D2D9] bg-gradient-to-br from-[#FFFCFD] via-white to-[#F8EEF1] p-5 shadow-[0_20px_50px_-40px_rgba(83,39,53,0.8)] sm:p-7">
        <div className="max-w-2xl">
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#A56A78]">Quick block</span>
          <h2 id="order-block-search-title" className="mt-1 font-serif text-2xl font-bold text-[#532735]">Search by order number</h2>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#7A6670]">Find the order, then choose whether to stop future orders or block the whole website. The order phone and detected checkout IP are included automatically when available.</p>
        </div>
        <label className="relative mt-5 block max-w-2xl">
          <span className="sr-only">Search orders by order number</span>
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#B59AA3]" aria-hidden="true" />
          <input
            value={orderQuery}
            onChange={(event) => {
              const query = event.target.value;
              setOrderQuery(query);
              setOrderMatches([]);
              setSelectedOrder(null);
              setOrderSearchLoading(query.trim().length >= 2);
              setOrderSearchError(null);
            }}
            placeholder="Enter an order number, e.g. ORL-2612-1001"
            className="w-full rounded-full border border-[#EADBE0] bg-white py-3 pl-11 pr-4 text-[13px] outline-none transition focus:border-[#A56A78] focus:ring-4 focus:ring-[#A56A78]/10"
            autoComplete="off"
          />
        </label>
        {orderSearchLoading && <p className="mt-2 max-w-2xl text-[12px] text-[#7A6670]" role="status">Searching orders…</p>}
        {orderSearchError && <p className="mt-2 max-w-2xl text-[12px] text-rose-700" role="alert">{orderSearchError}</p>}
        {!orderSearchLoading && !orderSearchError && orderQuery.trim().length >= 2 && !orderMatches.length && !selectedOrder && (
          <p className="mt-2 max-w-2xl text-[12px] text-[#7A6670]" role="status">No matching orders found.</p>
        )}
        {orderMatches.length > 0 && !selectedOrder && (
          <ul className="mt-3 max-h-64 max-w-2xl space-y-1.5 overflow-y-auto rounded-2xl border border-[#EADBE0] bg-white p-2">
            {orderMatches.map((order) => (
              <li key={order.orderId}>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(order)}
                  className="flex w-full flex-col gap-1 rounded-xl px-3 py-2.5 text-left text-[12px] transition hover:bg-[#FBF3F5] sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-semibold text-[#532735]">#{order.orderNumber} · {order.name} · <span dir="ltr">{order.primaryPhone}</span></span>
                  <span className="text-[10.5px] text-[#9C7E88]">{new Date(order.createdAt).toLocaleDateString('en-GB')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {selectedOrder && (
          <div className="mt-4 max-w-2xl rounded-2xl border border-[#EADBE0] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-[#532735]">Order #{selectedOrder.orderNumber} · {selectedOrder.name}</p>
                <p className="mt-1 text-[12px] text-[#7A6670]" dir="ltr">{selectedOrder.primaryPhone}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-[10.5px]">
                  <span className="rounded-full bg-[#F7EFF1] px-2.5 py-1 text-[#532735]">Phone will be blocked</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${selectedOrder.hasIp ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>
                    <Wifi size={12} aria-hidden="true" />{selectedOrder.hasIp ? 'Checkout IP detected · included automatically' : 'No checkout IP recorded'}
                  </span>
                  {selectedOrder.hasDevice && <span className="inline-flex items-center gap-1 rounded-full bg-[#F7EFF1] px-2.5 py-1 text-[#532735]"><Fingerprint size={12} aria-hidden="true" />Checkout device recorded</span>}
                </div>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="text-[11px] font-semibold text-[#8A5462] underline">Choose another order</button>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => { setBlockSubject(selectedOrder); setBlockScope('ORDER'); setBlockOpen(true); }}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#532735] px-4 py-3 text-[12px] font-bold text-white transition hover:bg-[#6D3445]"
              >
                <ShieldOff size={15} aria-hidden="true" /> Stop new orders
              </button>
              <button
                type="button"
                onClick={() => { setBlockSubject(selectedOrder); setBlockScope('SITE'); setBlockOpen(true); }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] font-bold text-rose-800 transition hover:bg-rose-100"
              >
                <Globe2 size={15} aria-hidden="true" /> Block entire website
              </button>
            </div>
          </div>
        )}
      </section>

      {metrics && (
        <section aria-label="Blacklist summary" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <MetricCard label="Blocked customers" value={metrics.blockedCustomers} icon={UserX} tone="rose" hint={`${metrics.total} restrictions in total`} />
          <MetricCard label="Active" value={metrics.active} icon={Ban} tone="rose" />
          <MetricCard label="Temporary" value={metrics.temporary} icon={Clock3} tone="amber" />
          <MetricCard label="Permanent" value={metrics.permanent} icon={InfinityIcon} />
          <MetricCard label="Order blocks" value={metrics.orderBlocks} icon={ShieldOff} />
          <MetricCard label="Website blocks" value={metrics.siteBlocks} icon={Globe2} />
          <MetricCard label="Orders prevented" value={metrics.preventedOrders} icon={ShieldCheck} tone="emerald" hint={`${metrics.preventedPayments} payment uploads`} />
          <MetricCard label="Visits blocked" value={metrics.preventedAccess} icon={Globe2} tone="emerald" />
          <MetricCard label="Blocked this week" value={metrics.recent} icon={History} />
          <MetricCard label="Expired" value={metrics.expired} icon={Clock3} tone="stone" />
          <MetricCard label="Unblocked" value={metrics.lifted} icon={Undo2} tone="emerald" />
        </section>
      )}

      <section className="overflow-hidden rounded-[28px] border border-[#EFE2E6] bg-white shadow-[0_20px_50px_-40px_rgba(83,39,53,0.8)]">
        <div className="flex flex-col gap-3 border-b border-[#F3E8EB] p-4 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search blacklist</span>
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#B59AA3]" aria-hidden="true" />
            <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search name, phone, email, IP or reason detail" className="w-full rounded-full border border-[#EADBE0] bg-[#FFFCFD] py-2.5 pl-11 pr-4 text-[13px] outline-none transition focus:border-[#A56A78] focus:ring-4 focus:ring-[#A56A78]/10" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'ACTIVE', 'EXPIRED', 'LIFTED'] as const).map((status) => (
              <button key={status} type="button" aria-pressed={filters.status === status} onClick={() => setFilter('status', status)} className={`rounded-full px-3.5 py-2 text-[11.5px] font-semibold transition ${filters.status === status ? 'bg-[#532735] text-white' : 'bg-[#F7EFF1] text-[#532735] hover:bg-[#F1E3E7]'}`}>
                {status === 'ALL' ? 'All' : status === 'LIFTED' ? 'Unblocked' : status[0] + status.slice(1).toLowerCase()}
              </button>
            ))}
            <button type="button" onClick={() => setShowFilters((open) => !open)} aria-expanded={showFilters} className="inline-flex items-center gap-1.5 rounded-full border border-[#EADBE0] px-3.5 py-2 text-[11.5px] font-semibold text-[#532735] hover:bg-[#FBF3F5]">
              <Filter size={13} aria-hidden="true" /> Filters{activeFilterCount ? ` · ${activeFilterCount}` : ''}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="grid gap-3 border-b border-[#F3E8EB] bg-[#FFFAFB] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <AdminSelect label="Restriction type" value={filters.scope} onChange={(value) => setFilter('scope', value)} options={[{ value: 'ALL', label: 'All types' }, { value: 'ORDER', label: 'Order block' }, { value: 'SITE', label: 'Full website block' }]} />
            <AdminSelect label="Reason" value={filters.reason} onChange={(value) => setFilter('reason', value)} options={[{ value: 'ALL', label: 'All reasons' }, ...RESTRICTION_REASON_CODES.map((code) => ({ value: code, label: RESTRICTION_REASONS[code] }))]} />
            <AdminSelect label="Duration" value={filters.duration} onChange={(value) => setFilter('duration', value)} options={[{ value: 'ALL', label: 'Temporary & permanent' }, { value: 'TEMPORARY', label: 'Temporary' }, { value: 'PERMANENT', label: 'Permanent' }]} />
            <AdminSelect label="Identified by" value={filters.method} onChange={(value) => setFilter('method', value)} options={[{ value: 'ALL', label: 'Any method' }, ...Object.entries(IDENTIFIER_KIND_LABELS).map(([value, label]) => ({ value, label }))]} />
            <label className="text-[11px] font-semibold text-[#8A5462]">Blocked by (admin)
              <input value={filters.admin} onChange={(event) => setFilter('admin', event.target.value)} placeholder="admin username" className="mt-1 w-full rounded-xl border border-[#EADBE0] bg-white px-3 py-2 text-[12.5px] font-normal text-[#2D121C] outline-none focus:border-[#A56A78]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-semibold text-[#8A5462]">Created from<input type="date" value={filters.createdFrom} onChange={(event) => setFilter('createdFrom', event.target.value)} className="mt-1 w-full rounded-xl border border-[#EADBE0] bg-white px-2 py-2 text-[12px] font-normal" /></label>
              <label className="text-[11px] font-semibold text-[#8A5462]">to<input type="date" value={filters.createdTo} onChange={(event) => setFilter('createdTo', event.target.value)} className="mt-1 w-full rounded-xl border border-[#EADBE0] bg-white px-2 py-2 text-[12px] font-normal" /></label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-semibold text-[#8A5462]">Expires from<input type="date" value={filters.expiresFrom} onChange={(event) => setFilter('expiresFrom', event.target.value)} className="mt-1 w-full rounded-xl border border-[#EADBE0] bg-white px-2 py-2 text-[12px] font-normal" /></label>
              <label className="text-[11px] font-semibold text-[#8A5462]">to<input type="date" value={filters.expiresTo} onChange={(event) => setFilter('expiresTo', event.target.value)} className="mt-1 w-full rounded-xl border border-[#EADBE0] bg-white px-2 py-2 text-[12px] font-normal" /></label>
            </div>
            <div className="flex items-end gap-2">
              <AdminSelect label="Sort by" value={`${filters.sort}:${filters.dir}`} onChange={(value) => { const [sort, dir] = value.split(':'); setFilters((current) => ({ ...current, sort, dir })); }} options={[{ value: 'createdAt:desc', label: 'Newest first' }, { value: 'createdAt:asc', label: 'Oldest first' }, { value: 'expiresAt:asc', label: 'Expiring soonest' }, { value: 'blockedAttempts:desc', label: 'Most blocked attempts' }]} />
              <button type="button" onClick={() => { setFilters({ ...DEFAULT_FILTERS, q: filters.q }); }} className="rounded-full px-3 py-2 text-[11.5px] font-semibold text-[#A56A78] hover:underline">Reset</button>
            </div>
          </div>
        )}

        {selected.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-[#F3E8EB] bg-[#FBF3F5] px-4 py-2.5 text-[12px] text-[#532735]">
            <span><strong>{selected.length}</strong> selected</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setSelected([])} className="rounded-full px-3 py-1.5 font-semibold hover:bg-white">Clear</button>
              <button type="button" onClick={bulkUnblock} className="inline-flex items-center gap-1.5 rounded-full bg-[#532735] px-4 py-1.5 font-semibold text-white"><Undo2 size={13} aria-hidden="true" /> Unblock selected</button>
            </div>
          </div>
        )}

        <div aria-busy={loading} className="relative">
          {listError && <p role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700">{listError} <button type="button" onClick={refresh} className="ml-2 font-semibold underline">Retry</button></p>}
          {loading && !list.rows.length ? <LoadingRows /> : list.rows.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#F4E9EC] text-[#532735]"><ShieldCheck size={26} strokeWidth={1.5} aria-hidden="true" /></span>
              <h2 className="mt-4 font-serif text-xl font-bold text-[#532735]">{filters.q || activeFilterCount || filters.status !== 'ALL' ? 'No matching restrictions' : 'No blocked customers'}</h2>
              <p className="mt-1.5 max-w-sm text-[12.5px] text-[#8E7780]">{filters.q || activeFilterCount || filters.status !== 'ALL' ? 'Try a different search or clear the filters.' : 'When you block a customer from an order or here, they appear in this list.'}</p>
            </div>
          ) : (
            <>
              {loading && <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-[#F4E9EC]"><div className="h-full w-1/3 animate-pulse bg-[#A56A78]" /></div>}
              <table className="hidden w-full text-left text-[12.5px] lg:table">
                <thead className="bg-[#FFFAFB] text-[10px] font-bold uppercase tracking-[0.14em] text-[#9C7E88]">
                  <tr>
                    <th scope="col" className="w-10 px-4 py-3">
                      <input type="checkbox" aria-label="Select all active restrictions on this page" checked={activeSelectable.length > 0 && activeSelectable.every((id) => selected.includes(id))} onChange={(event) => setSelected(event.target.checked ? activeSelectable : [])} className="h-4 w-4 accent-[#532735]" />
                    </th>
                    <th scope="col" className="px-3 py-3">Customer</th>
                    <th scope="col" className="px-3 py-3">Restriction</th>
                    <th scope="col" className="px-3 py-3">Reason</th>
                    <th scope="col" className="px-3 py-3">Ends</th>
                    <th scope="col" className="px-3 py-3">Prevented</th>
                    <th scope="col" className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5ECEF]">
                  {list.rows.map((row) => (
                    <tr key={row.id} className="transition hover:bg-[#FFFAFB]">
                      <td className="px-4 py-3.5 align-top">
                        <input type="checkbox" disabled={row.displayStatus !== 'ACTIVE'} aria-label={`Select ${row.customer?.fullName ?? row.subjectName ?? 'restriction'}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((ids) => (event.target.checked ? [...ids, row.id] : ids.filter((id) => id !== row.id)))} className="h-4 w-4 accent-[#532735] disabled:opacity-30" />
                      </td>
                      <td className="px-3 py-3.5 align-top">
                        <p className="font-semibold text-[#2D121C]">{row.customer?.fullName ?? row.subjectName ?? 'Guest customer'}</p>
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {row.identifiers.slice(0, 3).map((identifier) => (
                            <span key={identifier.id} className="rounded-md bg-[#F7EFF1] px-1.5 py-0.5 text-[10.5px] text-[#6B5960]" dir="ltr">{IDENTIFIER_KIND_LABELS[identifier.kind] ?? identifier.kind}: {identifier.valueHint}</span>
                          ))}
                          {row.identifiers.length > 3 && <span className="text-[10.5px] text-[#A08A92]">+{row.identifiers.length - 3}</span>}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 align-top"><div className="flex flex-wrap gap-1.5"><StatusBadge status={row.displayStatus} /><ScopeBadge scope={row.scope} /><DurationBadge expiresAt={row.expiresAt} /></div></td>
                      <td className="max-w-[220px] px-3 py-3.5 align-top"><p className="font-medium text-[#532735]">{reasonLabel(row.reasonCode)}</p>{row.reasonDetail && <p className="mt-0.5 truncate text-[11.5px] text-[#8E7780]" title={row.reasonDetail}>{row.reasonDetail}</p>}</td>
                      <td className="px-3 py-3.5 align-top text-[12px] text-[#4A3A40]">{row.expiresAt ? formatDateTime(row.expiresAt, timeZone) : 'Never'}<p className="mt-0.5 text-[10.5px] text-[#A08A92]">by {row.createdByEmail}</p></td>
                      <td className="px-3 py-3.5 align-top font-semibold text-[#532735]">{row.blockedAttempts}</td>
                      <td className="px-3 py-3.5 text-right align-top">
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => openDetail(row.id)} className="rounded-full p-2 text-[#8A5462] hover:bg-[#F7EFF1]" aria-label={`View details for ${row.customer?.fullName ?? row.subjectName ?? 'restriction'}`}>{detailLoading === row.id ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}</button>
                          {row.displayStatus === 'ACTIVE' && <button type="button" onClick={() => unblock(row)} className="rounded-full p-2 text-emerald-700 hover:bg-emerald-50" aria-label={`Unblock ${row.customer?.fullName ?? row.subjectName ?? 'customer'}`}><Undo2 size={16} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <ul className="divide-y divide-[#F5ECEF] lg:hidden">
                {list.rows.map((row) => (
                  <li key={row.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <input type="checkbox" disabled={row.displayStatus !== 'ACTIVE'} aria-label={`Select ${row.customer?.fullName ?? row.subjectName ?? 'restriction'}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((ids) => (event.target.checked ? [...ids, row.id] : ids.filter((id) => id !== row.id)))} className="mt-1 h-4 w-4 accent-[#532735] disabled:opacity-30" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#2D121C]">{row.customer?.fullName ?? row.subjectName ?? 'Guest customer'}</p>
                        <p className="text-[11.5px] text-[#8E7780]" dir="ltr">{row.identifiers[0] ? `${row.identifiers[0].valueHint}` : ''}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={row.displayStatus} /><ScopeBadge scope={row.scope} /><DurationBadge expiresAt={row.expiresAt} /></div>
                        <p className="mt-2 text-[12px] text-[#532735]">{reasonLabel(row.reasonCode)} · ends {row.expiresAt ? formatDateTime(row.expiresAt, timeZone) : 'never'}</p>
                        <div className="mt-3 flex gap-2">
                          <button type="button" onClick={() => openDetail(row.id)} className="inline-flex items-center gap-1.5 rounded-full border border-[#EADBE0] px-3 py-1.5 text-[11.5px] font-semibold text-[#532735]"><Eye size={13} aria-hidden="true" /> Details</button>
                          {row.displayStatus === 'ACTIVE' && <button type="button" onClick={() => unblock(row)} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-700"><Undo2 size={13} aria-hidden="true" /> Unblock</button>}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {list.total > 0 && (
          <nav aria-label="Blacklist pages" className="flex items-center justify-between gap-3 border-t border-[#F3E8EB] px-4 py-3 text-[12px] text-[#7A6670]">
            <span>{(list.page - 1) * list.pageSize + 1}–{Math.min(list.total, list.page * list.pageSize)} of {list.total}</span>
            <div className="flex gap-1">
              <button type="button" disabled={list.page <= 1 || loading} onClick={() => load(filters, list.page - 1)} className="rounded-full p-2 hover:bg-[#F7EFF1] disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={16} /></button>
              <span className="px-2 py-2 font-semibold text-[#532735]">{list.page} / {pages}</span>
              <button type="button" disabled={list.page >= pages || loading} onClick={() => load(filters, list.page + 1)} className="rounded-full p-2 hover:bg-[#F7EFF1] disabled:opacity-30" aria-label="Next page"><ChevronRight size={16} /></button>
            </div>
          </nav>
        )}
      </section>

      {detail && <RestrictionDrawer detail={detail} timeZone={timeZone} onClose={() => setDetail(null)} onEdit={() => startEdit(detail)} onUnblock={() => unblock(detail)} />}

      {(blockOpen || editing) && (
        <BlockCustomerModal
          key={editing?.id ?? 'new'}
          open
          editing={editing}
          subject={editing ? undefined : blockSubject}
          initialScope={editing ? undefined : blockScope}
          onClose={() => { setBlockOpen(false); setEditing(null); setBlockSubject(undefined); }}
          onSaved={(message) => { setBlockOpen(false); setEditing(null); setBlockSubject(undefined); showToast(message); refresh(); }}
        />
      )}

      {bulkOpen && <BulkBlockDialog onClose={() => setBulkOpen(false)} onDone={(count) => { setBulkOpen(false); showToast(`${count} phone number${count === 1 ? '' : 's'} blocked`); refresh(); }} />}
    </div>
  );
}

function RestrictionDrawer({ detail, timeZone, onClose, onEdit, onUnblock }: { detail: RestrictionDetail; timeZone: string; onClose: () => void; onEdit: () => void; onUnblock: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const name = detail.customer?.fullName ?? detail.subjectName ?? 'Guest customer';
  return (
    <div className="fixed inset-0 z-[9998] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="restriction-drawer-title">
      <div className="absolute inset-0 bg-[#2D121C]/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col bg-[#FFFCFD] shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-right">
        <header className="flex items-start justify-between gap-3 border-b border-[#F0E3E7] p-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#A56A78]">Restriction details</p>
            <h2 id="restriction-drawer-title" className="mt-1 font-serif text-2xl font-bold text-[#532735]">{name}</h2>
            <div className="mt-3 flex flex-wrap gap-1.5"><StatusBadge status={detail.displayStatus} /><ScopeBadge scope={detail.scope} /><DurationBadge expiresAt={detail.expiresAt} /></div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="rounded-full p-2 text-[#9C8790] hover:bg-[#F6ECEF]" aria-label="Close details"><X size={18} /></button>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto p-6 text-[12.5px] text-[#4A3A40]">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Reason</dt><dd className="mt-0.5 font-medium text-[#532735]">{reasonLabel(detail.reasonCode)}</dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Ends</dt><dd className="mt-0.5">{detail.expiresAt ? formatDateTime(detail.expiresAt, timeZone) : 'Never (permanent)'}</dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Blocked by</dt><dd className="mt-0.5">{detail.createdByEmail}</dd></div>
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Created</dt><dd className="mt-0.5">{formatDateTime(detail.createdAt, timeZone)}</dd></div>
            {detail.liftedAt && <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Unblocked</dt><dd className="mt-0.5">{formatDateTime(detail.liftedAt, timeZone)} by {detail.liftedByEmail}</dd></div>}
            <div><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Attempts prevented</dt><dd className="mt-0.5">{detail.blockedAttempts}{detail.lastAttemptAt ? ` · last ${formatDateTime(detail.lastAttemptAt, timeZone)}` : ''}</dd></div>
            {detail.customer && <div className="col-span-2"><dt className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Customer record</dt><dd className="mt-0.5" dir="ltr">{detail.customer.fullName} · {detail.customer.primaryPhone} · {detail.customer.ordersCount} orders</dd></div>}
          </dl>
          {detail.reasonDetail && <div><h3 className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Detail</h3><p className="mt-1">{detail.reasonDetail}</p></div>}
          {detail.internalNotes && <div className="rounded-2xl border border-[#EADBE0] bg-white p-3.5"><h3 className="text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Internal notes</h3><p className="mt-1 whitespace-pre-line">{detail.internalNotes}</p></div>}
          <div>
            <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">Matches on</h3>
            <ul className="space-y-1.5">{detail.identifiers.map((identifier) => <li key={identifier.id} className="flex justify-between rounded-xl border border-[#F0E3E7] bg-white px-3 py-2"><span className="text-[10.5px] font-bold uppercase tracking-wider text-[#A56A78]">{IDENTIFIER_KIND_LABELS[identifier.kind] ?? identifier.kind}</span><span dir="ltr">{identifier.valueHint}</span></li>)}</ul>
          </div>
          <div>
            <h3 className="mb-3 text-[10px] font-bold uppercase tracking-wider text-[#9C7E88]">History</h3>
            <ol className="relative space-y-4 border-l border-[#EADBE0] pl-5">
              {detail.events.map((event) => {
                let details: Record<string, unknown> | null = null;
                try { details = event.detailsJson ? JSON.parse(event.detailsJson) : null; } catch { details = null; }
                const before = details?.before as Record<string, unknown> | undefined;
                const after = details?.after as Record<string, unknown> | undefined;
                const changes = before && after ? Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])) : [];
                return (
                  <li key={event.id} className="relative">
                    <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#A56A78]" aria-hidden="true" />
                    <p className="font-semibold text-[#532735]">{EVENT_LABELS[event.type] ?? event.type}{event.count > 1 ? ` ×${event.count}` : ''}</p>
                    <p className="text-[11px] text-[#9C8790]">{formatDateTime(event.createdAt, timeZone)}{event.count > 1 ? ` – ${formatDateTime(event.lastSeenAt, timeZone)}` : ''}{event.actorEmail ? ` · ${event.actorEmail}` : ''}</p>
                    {changes.length > 0 && <p className="mt-1 text-[11.5px]">Changed: {changes.map((key) => `${key} ${String(before![key] ?? '—')} → ${String(after![key] ?? '—')}`).join('; ')}</p>}
                    {typeof details?.reason === 'string' && details.reason && <p className="mt-1 text-[11.5px]">Note: {details.reason}</p>}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        {detail.displayStatus !== 'LIFTED' && (
          <footer className="flex gap-2 border-t border-[#F0E3E7] p-4">
            <button type="button" onClick={onEdit} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-[#E1CDD3] bg-white px-4 py-3 text-[12px] font-semibold text-[#532735] hover:bg-[#FBF3F5]"><Pencil size={14} aria-hidden="true" /> Edit restriction</button>
            {detail.displayStatus === 'ACTIVE' && <button type="button" onClick={onUnblock} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-700 px-4 py-3 text-[12px] font-bold text-white hover:bg-emerald-800"><Undo2 size={14} aria-hidden="true" /> Unblock</button>}
          </footer>
        )}
      </aside>
    </div>
  );
}

function BulkBlockDialog({ onClose, onDone }: { onClose: () => void; onDone: (count: number) => void }) {
  const [phones, setPhones] = useState('');
  const [scope, setScope] = useState('ORDER');
  const [reasonCode, setReasonCode] = useState('FAKE_ORDERS');
  const [reasonDetail, setReasonDetail] = useState('');
  const [duration, setDuration] = useState<DurationPreset>('30d');
  const [acknowledged, setAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = phones.split(/[\n,;]+/).map((value) => value.trim()).filter(Boolean);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !saving && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const submit = async () => {
    setError(null);
    if (!list.length) return setError('Paste at least one phone number.');
    if (list.length > 100) return setError('Bulk blocking is limited to 100 numbers at a time.');
    if (!acknowledged) return setError('Confirm the bulk action first.');
    setSaving(true);
    try {
      const response = await fetch('/api/admin/restrictions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'block', phones: list, scope, reasonCode, reasonDetail: reasonDetail.trim() || null, duration, confirm: true }),
      });
      if (!response.ok) throw new Error(await readError(response, 'The numbers could not be blocked.'));
      onDone((await response.json()).created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The numbers could not be blocked.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="bulk-block-title">
      <div className="absolute inset-0 bg-[#2D121C]/60 backdrop-blur-[3px]" onClick={() => !saving && onClose()} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-t-[28px] border border-[#E9D9DE] bg-[#FFFCFD] p-6 shadow-2xl sm:rounded-[28px] sm:p-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#A56A78]">Customer blacklist</p>
        <h2 id="bulk-block-title" className="font-serif text-2xl font-bold text-[#532735]">Bulk block phone numbers</h2>
        <p className="mt-1 text-[12px] text-[#7A6670]">One restriction is created per number, so each can be unblocked on its own.</p>
        <label htmlFor="bulk-phones" className="mt-5 block text-[11.5px] font-semibold text-[#532735]">Phone numbers ({list.length}/100)</label>
        <textarea id="bulk-phones" autoFocus rows={5} value={phones} onChange={(event) => setPhones(event.target.value)} placeholder={'01012345678\n01198765432'} dir="ltr" className="mt-1.5 w-full resize-none rounded-2xl border border-[#E6D4DA] bg-white px-4 py-3 text-[13px] outline-none focus:border-[#A56A78] focus:ring-4 focus:ring-[#A56A78]/10" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <AdminSelect label="Restriction type" value={scope} onChange={setScope} options={[{ value: 'ORDER', label: 'Order block' }, { value: 'SITE', label: 'Full website block' }]} />
          <AdminSelect label="Duration" value={duration} onChange={(value) => setDuration(value as DurationPreset)} options={DURATION_PRESET_KEYS.filter((key) => key !== 'custom').map((key) => ({ value: key, label: DURATION_PRESETS[key].label }))} />
          <AdminSelect label="Reason" value={reasonCode} onChange={setReasonCode} options={RESTRICTION_REASON_CODES.map((code) => ({ value: code, label: RESTRICTION_REASONS[code] }))} />
          <input value={reasonDetail} onChange={(event) => setReasonDetail(event.target.value)} maxLength={300} placeholder={reasonCode === 'CUSTOM' ? 'Describe the reason' : 'Detail (optional)'} aria-label="Reason detail" className="rounded-2xl border border-[#E6D4DA] bg-white px-4 py-3 text-[13px] outline-none focus:border-[#A56A78]" />
        </div>
        <label className="mt-4 flex gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-[12px] text-rose-900">
          <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-0.5 h-4 w-4 accent-rose-700" />
          <span>I confirm blocking {list.length || 'these'} phone number{list.length === 1 ? '' : 's'} with the settings above.</span>
        </label>
        {error && <p role="alert" className="mt-3 text-[12.5px] font-medium text-rose-700">{error}</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-full border border-[#E1CDD3] bg-white px-6 py-3 text-[12px] font-semibold text-[#532735]">Cancel</button>
          <button type="button" onClick={submit} disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#7A2E3F] to-[#532735] px-6 py-3 text-[12px] font-bold text-white disabled:opacity-60">
            {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />} Block {list.length || ''} numbers
          </button>
        </div>
      </div>
    </div>
  );
}
