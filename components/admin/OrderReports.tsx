'use client';

import { useState, type FormEvent } from 'react';
import { AlertCircle, CalendarDays, Check, ChevronDown, Download, FileSpreadsheet, LoaderCircle, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { OrderStatusSelect } from './OrderStatusSelect';

type ReportFilters = { status: string; from: string; to: string };
const allOrders: ReportFilters = { status: '', from: '', to: '' };

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

export function OrderReports({ currentStatus }: { currentStatus: string }) {
  const [expanded, setExpanded] = useState(false);
  const [filters, setFilters] = useState<ReportFilters>({ ...allOrders, status: currentStatus === 'ALL' ? '' : currentStatus });
  const [downloading, setDownloading] = useState<'all' | 'custom' | null>(null);
  const [error, setError] = useState('');
  const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const status = filters.status ? filters.status[0] + filters.status.slice(1).toLowerCase() : 'All statuses';
  const period = filters.from && filters.to ? `${dateLabel(filters.from)} – ${dateLabel(filters.to)}` : filters.from ? `From ${dateLabel(filters.from)}` : filters.to ? `Until ${dateLabel(filters.to)}` : 'All dates';

  function changeFilter(key: keyof ReportFilters, value: string) {
    setFilters(previous => ({ ...previous, [key]: value }));
    setError('');
  }

  async function download(scope: 'all' | 'custom') {
    const selected = scope === 'all' ? allOrders : filters;
    if (downloading || (scope === 'custom' && invalidDates)) return;
    setDownloading(scope);
    setError('');
    try {
      const params = new URLSearchParams();
      if (selected.status) params.set('status', selected.status);
      if (selected.from) params.set('from', selected.from);
      if (selected.to) params.set('to', selected.to);
      const response = await fetch(`/api/orders/export?${params}`);
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Could not download the report. Please try again.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'ORLINA-Orders.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download the report. Please try again.');
    } finally {
      setDownloading(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void download('custom');
  }

  return <section className={`orders-report-tools${expanded ? ' is-expanded' : ''}`} aria-labelledby="orders-report-title">
    <div className="orders-report-toolbar">
      <div className="orders-report-heading">
        <span className="orders-report-icon"><FileSpreadsheet size={23} aria-hidden="true" /></span>
        <div><h2 id="orders-report-title">Order reports</h2><p>One Excel sheet: customer, address, products, prices, payment method and deposit for every order.</p></div>
      </div>
      <div className="orders-report-buttons">
        <button type="button" onClick={() => setExpanded(previous => !previous)} aria-expanded={expanded} aria-controls="orders-report-options" className={`orders-tool-button${expanded ? ' is-active' : ''}`}>
          <SlidersHorizontal size={16} aria-hidden="true" /><span>Report options</span><ChevronDown size={14} className="orders-report-chevron" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => void download('all')} disabled={Boolean(downloading)} className="orders-tool-button is-primary">
          {downloading === 'all' ? <LoaderCircle size={16} className="orders-report-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}<span>{downloading === 'all' ? 'Preparing file…' : 'Export all orders'}</span>
        </button>
      </div>
    </div>
    {expanded && <form id="orders-report-options" className="orders-report-options" onSubmit={submit}>
      <div className="orders-report-body">
        <div className="orders-report-filter-panel">
          <div className="orders-report-section-heading"><SlidersHorizontal size={17} aria-hidden="true" /><div><h3>Choose what to include</h3><p>Leave a filter empty to include all matching orders.</p></div></div>
          <div className="orders-report-status-field">
            <span className="orders-report-field-label">Order status</span>
            <OrderStatusSelect value={filters.status} onChange={value => changeFilter('status', value)} label="Report status filter" includeAll compact disabled={Boolean(downloading)} />
          </div>
          <fieldset className="orders-report-date-fields" disabled={Boolean(downloading)}>
            <legend><CalendarDays size={15} aria-hidden="true" />Order date</legend>
            <label><span>From</span><input type="date" value={filters.from} max={filters.to || undefined} onChange={event => changeFilter('from', event.target.value)} aria-describedby={invalidDates ? 'report-date-error' : undefined} aria-invalid={invalidDates || undefined} /></label>
            <label><span>To</span><input type="date" value={filters.to} min={filters.from || undefined} onChange={event => changeFilter('to', event.target.value)} aria-describedby={invalidDates ? 'report-date-error' : undefined} aria-invalid={invalidDates || undefined} /></label>
          </fieldset>
          {invalidDates && <p id="report-date-error" className="orders-report-error" role="alert">The end date must be on or after the start date.</p>}
        </div>
        <aside className="orders-report-preview" aria-label="Workbook contents">
          <span className="orders-report-file-type"><FileSpreadsheet size={22} aria-hidden="true" /><span>EXCEL SHEET<small>.xlsx · 1 sheet · one row per order</small></span></span>
          <h3>Side by side in one sheet</h3>
          <ul>
            <li><Check size={15} aria-hidden="true" /><div><strong>Customer</strong><span>Name and mobile number</span></div></li>
            <li><Check size={15} aria-hidden="true" /><div><strong>Delivery</strong><span>Address, area and governorate</span></div></li>
            <li><Check size={15} aria-hidden="true" /><div><strong>Order</strong><span>Order number and every product with its colour</span></div></li>
            <li><Check size={15} aria-hidden="true" /><div><strong>Payment</strong><span>Order price, delivery, total, payment method, deposit and amount due</span></div></li>
          </ul>
        </aside>
      </div>
      <footer className="orders-report-footer">
        <div className="orders-report-summary"><span>YOUR REPORT</span><strong>{status}</strong><small>{period}</small></div>
        <div className="orders-report-footer-actions">
          <button type="button" className="orders-report-reset" onClick={() => { setFilters(allOrders); setError(''); }} disabled={Boolean(downloading) || (!filters.status && !filters.from && !filters.to)}><RotateCcw size={14} aria-hidden="true" />Reset filters</button>
          <button type="submit" className="orders-tool-button is-primary" disabled={Boolean(downloading) || invalidDates}>{downloading === 'custom' ? <LoaderCircle size={16} className="orders-report-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}<span>{downloading === 'custom' ? 'Preparing file…' : 'Download report'}</span></button>
        </div>
      </footer>
    </form>}
    {error && <p className="orders-report-error" role="alert"><AlertCircle size={16} aria-hidden="true" />{error}</p>}
  </section>;
}
