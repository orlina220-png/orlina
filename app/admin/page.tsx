import React from 'react';
import { getAdminSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Prisma, type Order } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { formatEgp } from '@/lib/money';
import { cairoDayStart, nextReportDate, validReportDate } from '@/lib/report-dates';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import Link from '@/components/ui/IntentLink';
import { AdminButton } from '@/components/admin/AdminButton';
import {
  ShoppingBag,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  ArrowRight,
  TrendingUp,
  CalendarDays,
  RotateCcw,
  AlertCircle,
  Plus,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface AdminOverviewPageProps {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
}

function parseDate(value?: string | string[]) {
  return typeof value === 'string' && validReportDate(value) ? value : null;
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

async function AdminOverviewPage({ searchParams }: AdminOverviewPageProps) {
  const session = await getAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  const params = await searchParams;
  const from = parseDate(params.from);
  const to = parseDate(params.to);
  const hasInvalidDate = (Boolean(params.from) && !from) || (Boolean(params.to) && !to);
  const hasInvalidRange = !!from && !!to && from > to;
  const hasDateError = hasInvalidDate || hasInvalidRange;
  const dateRange = hasDateError
    ? {}
    : {
        ...(from ? { gte: cairoDayStart(from) } : {}),
        ...(to ? { lt: cairoDayStart(nextReportDate(to)) } : {}),
      };
  const dates = Prisma.sql`WHERE TRUE
    ${dateRange.gte ? Prisma.sql`AND "createdAt" >= ${dateRange.gte}` : Prisma.empty}
    ${dateRange.lt ? Prisma.sql`AND "createdAt" < ${dateRange.lt}` : Prisma.empty}`;
  type Overview = {
    totalOrders: number; pendingOrders: number; confirmedOrders: number; shippedOrders: number;
    deliveredOrders: number; cancelledOrders: number; returnedOrders: number;
    pendingTotal: number; shippedTotal: number; deliveredTotal: number; cancelledTotal: number; returnedTotal: number;
    pendingProofs: number;
    recentOrders: Pick<Order, 'id' | 'orderNumber' | 'customerName' | 'governorateNameEn' | 'paymentMethod' | 'orderStatus' | 'finalTotal'>[];
    lowStockVariants: { id: string; stock: number; colorHex: string; colorNameEn: string; productName: string }[];
  };
  // A single statement provides one consistent snapshot. Date filters never constrain current stock.
  const [{ totalOrders, pendingOrders, confirmedOrders, shippedOrders, deliveredOrders, cancelledOrders, returnedOrders,
    pendingTotal, shippedTotal, deliveredTotal, cancelledTotal, returnedTotal, pendingProofs, recentOrders, lowStockVariants }] = await prisma.$queryRaw<Overview[]>`
    SELECT count(*)::int AS "totalOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'PENDING'))::int AS "pendingOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'CONFIRMED'))::int AS "confirmedOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'SHIPPED'))::int AS "shippedOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'DELIVERED'))::int AS "deliveredOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'CANCELLED'))::int AS "cancelledOrders",
      (count(*) FILTER (WHERE "orderStatus" = 'RETURNED'))::int AS "returnedOrders",
      COALESCE(sum(GREATEST(0, "finalTotal" - "shippingFee")) FILTER (WHERE "orderStatus" = 'PENDING'), 0) AS "pendingTotal",
      COALESCE(sum(GREATEST(0, "finalTotal" - "shippingFee")) FILTER (WHERE "orderStatus" = 'SHIPPED'), 0) AS "shippedTotal",
      COALESCE(sum(GREATEST(0, "finalTotal" - "shippingFee")) FILTER (WHERE "orderStatus" = 'DELIVERED'), 0) AS "deliveredTotal",
      COALESCE(sum(GREATEST(0, "finalTotal" - "shippingFee")) FILTER (WHERE "orderStatus" = 'CANCELLED'), 0) AS "cancelledTotal",
      COALESCE(sum(GREATEST(0, "finalTotal" - "shippingFee")) FILTER (WHERE "orderStatus" = 'RETURNED'), 0) AS "returnedTotal",
      (SELECT count(*)::int FROM "Payment" ${dates} AND status = 'PENDING_REVIEW') AS "pendingProofs",
      COALESCE((SELECT json_agg(recent) FROM (
        SELECT id, "orderNumber", "customerName", "governorateNameEn", "paymentMethod", "orderStatus", "finalTotal"
        FROM "Order" ${dates} ORDER BY "createdAt" DESC, id LIMIT 6
      ) recent), '[]') AS "recentOrders",
      COALESCE((SELECT json_agg(low) FROM (
        SELECT v.id, v.stock, v."colorHex", v."colorNameEn", p."nameEn" AS "productName"
        FROM "ProductColorVariant" v JOIN "Product" p ON p.id = v."productId"
        WHERE v.stock <= 2 AND v."isAvailable" ORDER BY v.stock, v.id LIMIT 5
      ) low), '[]') AS "lowStockVariants"
    FROM "Order" ${dates}`;

  const orderTotals = [
    { status: 'Pending', count: pendingOrders, total: pendingTotal },
    { status: 'Shipped', count: shippedOrders, total: shippedTotal },
    { status: 'Delivered', count: deliveredOrders, total: deliveredTotal },
    { status: 'Cancelled', count: cancelledOrders, total: cancelledTotal },
    { status: 'Returned', count: returnedOrders, total: returnedTotal },
  ];

  const dateDescription = hasDateError || (!from && !to) ? 'All dates'
    : from && to ? `${displayDate(from)} – ${displayDate(to)}`
    : from ? `From ${displayDate(from)}` : `Until ${displayDate(to!)}`;

  return (
    <div className="dashboard-overview space-y-8 max-w-7xl mx-auto">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">
            Business Intelligence
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">
            Dashboard Overview
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Real-time sales, order fulfillment, and transfer proof review metrics.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <AdminButton
            href="/admin/orders"
            variant="next"
            size="sm"
          >
            Manage Orders
          </AdminButton>
          <AdminButton
            href="/admin/products/new"
            variant="primary"
            size="sm"
            icon={<Plus size={15} />}
          >
            Add Product
          </AdminButton>
        </div>
      </div>

      <section className="dashboard-period" aria-labelledby="dashboard-period-title">
        <header className="dashboard-period-heading">
          <div><span className="dashboard-period-icon"><CalendarDays size={21} aria-hidden="true" /></span><div><h2 id="dashboard-period-title">Reporting period</h2><p>Choose a date range to filter your dashboard activity.</p></div></div>
          <span className="dashboard-timezone"><Clock size={13} aria-hidden="true" />Cairo time</span>
        </header>
        <form key={`${from || ''}:${to || ''}`} method="get" action="/admin" className="dashboard-period-form">
          <label htmlFor="from"><span>From</span><input id="from" name="from" type="date" defaultValue={from || ''} aria-invalid={hasDateError || undefined} aria-describedby={hasDateError ? 'dashboard-date-error' : undefined} /></label>
          <label htmlFor="to"><span>To</span><input id="to" name="to" type="date" defaultValue={to || ''} aria-invalid={hasDateError || undefined} aria-describedby={hasDateError ? 'dashboard-date-error' : undefined} /></label>
          <div className="dashboard-period-actions">
            <button type="submit" className="orders-tool-button is-primary"><CheckCircle2 size={16} aria-hidden="true" />Apply dates</button>
            <Link href="/admin" className="dashboard-clear-dates"><RotateCcw size={14} aria-hidden="true" />Clear</Link>
          </div>
        </form>
        {hasDateError && <p id="dashboard-date-error" className="dashboard-date-error" role="alert"><AlertCircle size={17} aria-hidden="true" /><span>{hasInvalidRange ? 'The start date must be on or before the end date.' : 'Enter valid dates to filter the dashboard.'}</span></p>}
        <div className="dashboard-period-summary"><span className="dashboard-period-indicator" aria-hidden="true" /><span>Showing</span><strong>{dateDescription}</strong></div>
      </section>

      <section className="dashboard-metrics" aria-label="Dashboard statistics">
        <article className="dashboard-metric is-order-totals">
          <header><h2 id="dashboard-order-totals-title">Order totals</h2><span className="dashboard-metric-icon"><TrendingUp size={20} aria-hidden="true" /></span></header>
          <table className="dashboard-order-totals" aria-labelledby="dashboard-order-totals-title">
            <thead><tr><th scope="col">Status</th><th scope="col">Orders</th><th scope="col">Total</th></tr></thead>
            <tbody>
              {orderTotals.map(({ status, count, total }) => (
                <tr key={status}>
                  <th scope="row">{status}</th>
                  <td>{count.toLocaleString('en-US')}</td>
                  <td>{formatEgp(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <footer><p>After discounts, excluding shipping</p></footer>
        </article>
        <article className="dashboard-metric is-orders">
          <header><h2>Total orders</h2><span className="dashboard-metric-icon"><ShoppingBag size={20} aria-hidden="true" /></span></header>
          <div className="dashboard-metric-value">{totalOrders}</div>
          <footer className="dashboard-metric-breakdown"><span><i aria-hidden="true" />{confirmedOrders} confirmed</span><span><i aria-hidden="true" />{deliveredOrders} delivered</span></footer>
        </article>
        <article className="dashboard-metric is-pending">
          <header><h2>Pending orders</h2><span className="dashboard-metric-icon"><Clock size={20} aria-hidden="true" /></span></header>
          <div className="dashboard-metric-value">{pendingOrders}</div>
          <footer><p>Awaiting verification or packing</p></footer>
        </article>
        <article className="dashboard-metric is-proofs">
          <header><h2>Payment proofs to review</h2><span className="dashboard-metric-icon"><Banknote size={20} aria-hidden="true" /></span></header>
          <div className="dashboard-metric-value">{pendingProofs}</div>
          <footer><p>InstaPay and wallet transfers waiting for verification</p><Link href="/admin/payments">Review proofs<ArrowRight size={14} aria-hidden="true" /></Link></footer>
        </article>
      </section>

      {/* Main Content Split: Recent Orders & Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Recent Orders Table */}
        <div className="lg:col-span-8 bg-[#FFFFFF] p-6 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-[#E9D9DE]">
            <h2 className="font-serif text-lg font-bold text-[#532735]">
              Orders in Selected Period
            </h2>
            <Link
              href="/admin/orders"
              className="text-xs font-semibold text-[#532735] hover:text-[#A56A78] flex items-center gap-1"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-gray-400 border-b border-[#E9D9DE]">
                  <th className="pb-3 font-semibold">Order</th>
                  <th className="pb-3 font-semibold">Customer</th>
                  <th className="pb-3 font-semibold">Governorate</th>
                  <th className="pb-3 font-semibold">Method</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold text-right">Total</th>
                  <th className="pb-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9D9DE]/60">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-500">
                      No orders found for this date range.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-[#FCF7F8]/50 transition-colors">
                      <td className="py-3 font-mono font-bold text-[#532735]">
                        #{o.orderNumber}
                      </td>
                      <td className="py-3 text-gray-900 font-medium">
                        {o.customerName}
                      </td>
                      <td className="py-3 text-gray-600">
                        {o.governorateNameEn}
                      </td>
                      <td className="py-3 font-semibold text-[#532735]">
                        {o.paymentMethod}
                      </td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          o.orderStatus === 'CONFIRMED'
                            ? 'bg-green-100 text-green-800'
                            : o.orderStatus === 'CANCELLED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {o.orderStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right font-bold text-[#532735]">
                        {formatEgp(o.finalTotal)}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="text-[#A56A78] hover:text-[#532735] font-bold"
                        >
                          Review →
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Low Stock Alerts */}
        <div className="lg:col-span-4 space-y-6">
          {/* Low Stock Warning Card */}
          <div className="bg-[#FFFFFF] p-6 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-4">
            <div className="flex items-center gap-2 text-[#532735]">
              <AlertTriangle className="w-5 h-5 text-[#A56A78]" />
              <h3 className="font-serif text-base font-bold">
                Low Stock Alerts
              </h3>
            </div>

            <div className="space-y-3">
              {lowStockVariants.length === 0 ? (
                <div className="text-xs text-gray-500 py-4 text-center">
                  All active handbag color variants are sufficiently stocked.
                </div>
              ) : (
                lowStockVariants.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#FCF7F8] text-xs border border-[#E9D9DE]"
                  >
                    <div>
                      <div className="font-bold text-[#532735] line-clamp-1">{v.productName}</div>
                      <div className="text-[11px] text-gray-500 flex items-center gap-1.5 mt-0.5">
                        <span className="w-2.5 h-2.5 rounded-full border" style={{ backgroundColor: v.colorHex }} />
                        <span>{v.colorNameEn}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        v.stock === 0 ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {v.stock === 0 ? 'Out of Stock' : `${v.stock} left`}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Link
              href="/admin/products"
              className="text-xs font-semibold text-[#532735] hover:text-[#A56A78] block text-center pt-2"
            >
              Review products & stock →
            </Link>
          </div>

        </div>

      </div>

    </div>
  );
}

export default withDatabaseDiagnostics('admin.overview', AdminOverviewPage);
