'use client';

import React, { useState, useRef, useTransition } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { Search, Printer, ChevronLeft, ChevronRight, CheckCircle2, ShoppingBag, Check, MapPin, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { OrderCard } from './OrderCard';
import { AdminSelect } from './AdminSelect';
import { OrderStatusSelect } from './OrderStatusSelect';
import { OrderReports } from './OrderReports';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';
import { startNavigationProgress } from '@/lib/navigation-progress';
import { releasesStock, restockCopy } from '@/lib/order-stock-status';

export interface OrderItemData {
  id: string;
  productNameEn: string;
  productNameAr: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  productImage?: string | null;
  product?: {
    id: string;
    nameEn: string;
    slug: string;
  } | null;
}

export interface OrderData {
  id: string;
  orderNumber: string;
  customerName: string;
  primaryPhone: string;
  secondaryPhone?: string | null;
  email: string;
  governorateCode: string;
  governorateNameEn: string;
  governorateNameAr: string;
  city: string;
  streetAddress: string;
  buildingDetails?: string | null;
  deliveryNotes?: string | null;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  finalTotal: number;
  requiredDeposit: number;
  verifiedDeposit: number;
  remainingDue: number;
  createdAt: string | Date;
  whatsappResend?: { updatedAt: string; unavailable: string };
  items: OrderItemData[];
  payment?: {
    status: string;
    amountClaimed: number;
    amountVerified: number;
    proof: { id: string } | null;
  } | null;
}

export interface GovernorateOption {
  code: string;
  nameEn: string;
  nameAr: string;
}

export interface ProductOption {
  id: string;
  nameEn: string;
  nameAr: string;
}

interface OrdersManagerClientProps {
  orders: OrderData[];
  totalOrdersCount: number;
  statusCounts: Record<string, number>;
  governorates: GovernorateOption[];
  products: ProductOption[];
  currentPage: number;
  totalPages: number;
  currentStatus: string;
  currentGov: string;
  currentSearch: string;
  currentProductId: string;
}

const ORDER_STATUSES = [
  { key: 'ALL', label: 'All Statuses' },
  { key: 'PENDING', label: 'PENDING' },
  { key: 'CONFIRMED', label: 'CONFIRMED' },
  { key: 'SHIPPED', label: 'SHIPPED' },
  { key: 'DELIVERED', label: 'DELIVERED' },
  { key: 'CANCELLED', label: 'CANCELLED' },
  { key: 'RETURNED', label: 'RETURNED' },
  { key: 'REFUNDED', label: 'REFUNDED' },
];

export function OrdersManagerClient({
  orders: initialOrders,
  totalOrdersCount,
  statusCounts,
  governorates,
  products,
  currentPage,
  totalPages,
  currentStatus,
  currentGov,
  currentSearch,
  currentProductId,
}: OrdersManagerClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const { confirm, alert } = useConfirm();

  const orders = initialOrders;
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [updateFeedback, setUpdateFeedback] = useState<string | null>(null);
  const [bulkStatus, setBulkStatus] = useState('');
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [isExportingSelected, setIsExportingSelected] = useState(false);

  // Governorate scroll container ref
  const govScrollRef = useRef<HTMLDivElement>(null);

  const scrollGov = (direction: 'left' | 'right') => {
    if (govScrollRef.current) {
      const offset = direction === 'left' ? -250 : 250;
      govScrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  // Helper to format Egyptian phone for WhatsApp
  const getWhatsAppLink = (phone: string) => {
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.startsWith('0')) clean = clean.substring(1);
    if (!clean.startsWith('20')) clean = `20${clean}`;
    return `https://wa.me/${clean}`;
  };

  // Helper to format date like screenshot: "27 Oct 2026 - 9:31 PM"
  const formatOrderDate = (dateVal: string | Date) => {
    const date = new Date(dateVal);
    const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }).format(date);
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Cairo' }).format(date);
    return `${day} · ${time}`;
  };

  // Navigate with updated search params
  const updateQuery = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === '' || value === 'ALL') {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    });
    // Reset to page 1 on filter changes unless page itself is updated
    if (!('page' in updates)) {
      params.delete('page');
    }
    const href = `${pathname}?${params.toString()}`;
    startNavigationProgress(href);
    startTransition(() => {
      router.push(href);
    });
  };

  // Quick order status change directly on the card
  const handleQuickStatusChange = async (orderId: string, newStatus: string) => {
    const selectedOrder = orders.find(order => order.id === orderId);
    let restockCancelledItems: boolean | undefined = undefined;
    // Cancelling, returning or refunding an order asks whether its pieces go back into stock.
    const releasing = releasesStock(newStatus) && !releasesStock(selectedOrder?.orderStatus);
    if (releasing) {
      const copy = restockCopy(newStatus);
      restockCancelledItems = await confirm({
        title: copy.title,
        message: copy.message,
        confirmText: 'Restock to Inventory',
        cancelText: 'Leave Out of Stock',
        type: 'warning',
      });
    }
    setUpdatingOrderId(orderId);
    setUpdateFeedback(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderStatus: newStatus, ...(restockCancelledItems !== undefined ? { restockCancelledItems } : {}) }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to update order status');
      }

      setUpdateFeedback(releasing
        ? `Order ${restockCopy(newStatus).done(Boolean(restockCancelledItems))}.`
        : `Order status updated to ${newStatus}`);
      setTimeout(() => setUpdateFeedback(null), 3500);
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error updating order status';
      await alert({
        title: 'Update Error',
        message,
        type: 'danger',
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Toggle order checkbox
  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const pageIds = new Set(orders.map(order => order.id));
    setSelectedOrderIds(previous => orders.every(order => previous.includes(order.id))
      ? previous.filter(id => !pageIds.has(id))
      : [...new Set([...previous, ...pageIds])]);
  };

  // Invoices follow the order shown on the page, whatever order they were ticked in.
  const selectedInvoiceIds = [
    ...orders.filter(order => selectedOrderIds.includes(order.id)).map(order => order.id),
    ...selectedOrderIds.filter(id => !orders.some(order => order.id === id)),
  ];
  const selectedInvoicesHref = `/admin/orders/invoices?ids=${selectedInvoiceIds.map(encodeURIComponent).join(',')}`;

  // The selected orders as the same Excel workbook as the full report.
  const exportSelectedToExcel = async () => {
    if (isExportingSelected || selectedInvoiceIds.length === 0) return;
    setIsExportingSelected(true);
    try {
      const response = await fetch(`/api/orders/export?ids=${selectedInvoiceIds.map(encodeURIComponent).join(',')}`);
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Could not export the selected orders.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'ORLINA-Orders.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setUpdateFeedback(`Excel file with ${selectedInvoiceIds.length} ${selectedInvoiceIds.length === 1 ? 'order' : 'orders'} downloaded.`);
    } catch (error) {
      setUpdateFeedback(error instanceof Error ? error.message : 'Could not export the selected orders.');
    } finally {
      setIsExportingSelected(false);
      window.setTimeout(() => setUpdateFeedback(null), 4000);
    }
  };

  const applyBulkStatus = async () => {
    if (!bulkStatus || selectedOrderIds.length === 0 || isBulkUpdating) return;
    const statusLabel = ORDER_STATUSES.find((status) => status.key === bulkStatus)?.label || bulkStatus;
    const confirmed = await confirm({
      title: 'Update Selected Orders?',
      message: `Are you sure you want to change ${selectedOrderIds.length} selected orders to ${statusLabel}?`,
      confirmText: `Change to ${statusLabel}`,
      cancelText: 'Cancel',
      type: 'warning',
    });
    if (!confirmed) return;

    // Cancelling, returning or refunding active orders asks whether their pieces go back into stock.
    const releasingActiveOrders = releasesStock(bulkStatus) && orders.some(order => selectedOrderIds.includes(order.id) && !releasesStock(order.orderStatus));
    let restockCancelledItems: boolean | undefined = undefined;
    if (releasingActiveOrders) {
      const copy = restockCopy(bulkStatus, selectedOrderIds.length);
      restockCancelledItems = await confirm({
        title: copy.title,
        message: copy.message,
        confirmText: 'Restock to Inventory',
        cancelText: 'Leave Out of Stock',
        type: 'warning',
      });
    }

    setIsBulkUpdating(true);
    setUpdateFeedback(null);
    try {
      const response = await fetch('/api/admin/orders/bulk-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: selectedOrderIds, orderStatus: bulkStatus, ...(restockCancelledItems !== undefined ? { restockCancelledItems } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update selected orders.');

      setUpdateFeedback(releasingActiveOrders
        ? `${result.updatedCount} orders ${restockCopy(bulkStatus, result.updatedCount).done(Boolean(restockCancelledItems))}.`
        : `${result.updatedCount} orders updated to ${statusLabel}.`);
      setSelectedOrderIds([]);
      setBulkStatus('');
      setTimeout(() => setUpdateFeedback(null), 4000);
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not update selected orders.';
      setUpdateFeedback(message);
      setTimeout(() => setUpdateFeedback(null), 5000);
    } finally {
      setIsBulkUpdating(false);
    }
  };

  return (
    <div className="orders-workspace space-y-4 pb-12">

      {/* Feedback Toast */}
      {updateFeedback && (
        <div className="fixed top-20 right-6 z-50 bg-[#532735] text-white px-5 py-3 rounded-lg shadow-2xl flex items-center gap-3 text-xs font-semibold animate-in fade-in slide-in-from-top-4 border border-[#A56A78]">
          <CheckCircle2 className="w-4 h-4 text-green-400" />
          <span>{updateFeedback}</span>
        </div>
      )}

      <header className="workspace-page-heading orders-page-heading">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#A56A78]">
            ORDER MANAGEMENT
          </span>
          <h1 className="font-serif text-3xl font-bold text-[#532735]">
            Orders & delivery
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Review orders, update statuses and keep deliveries on track.
          </p>
        </div>

      </header>

      <div className="workspace-metrics"><div><span>Orders in this view</span><strong>{totalOrdersCount.toString().padStart(2, '0')}</strong><small>Matching your current filters</small></div><div><span>Awaiting confirmation</span><strong>{(statusCounts.PENDING || 0).toString().padStart(2, '0')}</strong><small>Across all orders</small></div><div><span>Delivered</span><strong>{(statusCounts.DELIVERED || 0).toString().padStart(2, '0')}</strong><small>Across all orders</small></div></div>

      <OrderReports currentStatus={currentStatus} />

      {/* BAR 1: TOP STATUS FILTER PILLS (Matching screenshot) */}
      <div className="orders-status-toolbar">
        <div className="flex items-center gap-2 min-w-max">
          {ORDER_STATUSES.map((st) => {
            const isSelected = (currentStatus === st.key) || (!currentStatus && st.key === 'ALL');

            return (
              <button
                key={st.key}
                type="button"
                onClick={() => updateQuery({ status: st.key === 'ALL' ? null : st.key })}
                className={`orders-status-filter-pill${isSelected ? ' is-active' : ''}`}
              >
                <span>{st.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* BAR 2: HORIZONTAL SCROLLABLE GOVERNORATE PILLS (Matching screenshot with < and >) */}
      <div className="orders-governorate-toolbar">
        {/* Left Arrow Button */}
        <button
          type="button"
          onClick={() => scrollGov('left')}
          className="orders-governorate-arrow"
          title="Scroll Left"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Scrollable Container */}
        <div
          ref={govScrollRef}
          className="orders-governorate-list"
        >
          {/* GOV Label */}
          <span className="orders-governorate-label">
            <MapPin size={11} aria-hidden="true" /> GOV.
          </span>

          {/* All Governorates Pill (Blue when active, exactly as screenshot) */}
          <button
            type="button"
            onClick={() => updateQuery({ gov: null })}
            className={`orders-governorate-pill${!currentGov || currentGov === 'ALL' ? ' is-active' : ''}`}
          >
            All Governorates
          </button>

          {/* All 27 Governorates */}
          {governorates.map((g) => {
            const isSelected = currentGov?.toLowerCase() === g.code.toLowerCase();
            return (
              <button
                key={g.code}
                type="button"
                onClick={() => updateQuery({ gov: g.code })}
                className={`orders-governorate-pill${isSelected ? ' is-active' : ''}`}
              >
                {g.nameEn}
              </button>
            );
          })}
        </div>

        {/* Right Arrow Button */}
        <button
          type="button"
          onClick={() => scrollGov('right')}
          className="orders-governorate-arrow"
          title="Scroll Right"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* BAR 3: SEARCH AND PRODUCT FILTER */}
      <div className="bg-white p-4 rounded-lg border border-[#E9D9DE] shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            defaultValue={currentSearch || ''}
            placeholder="Search order #, customer, phone..."
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                updateQuery({ search: (e.target as HTMLInputElement).value });
              }
            }}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E9D9DE] text-xs bg-[#FCF7F8]/50 focus:outline-none focus:border-[#A56A78]"
          />
        </div>

        {/* Product Filter */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Product Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-gray-500">Handbag:</span>
            <AdminSelect value={currentProductId || 'ALL'} onChange={value => updateQuery({ productId: value })} label="Filter orders by product" searchable compact options={[{ value: 'ALL', label: 'All products' }, ...products.map(product => ({ value: product.id, label: product.nameEn, description: product.nameAr }))]} />
          </div>
        </div>
      </div>

      <div className="order-results-heading">
        <div className="orders-results-summary">
          <label className="orders-select-all">
            <input type="checkbox" checked={orders.length > 0 && orders.every(order => selectedOrderIds.includes(order.id))} onChange={toggleSelectAll} disabled={orders.length === 0 || isBulkUpdating} />
            <span>Select all on this page</span>
          </label>
          <span>{orders.length} orders</span>
        </div>
      </div>

      {selectedOrderIds.length > 0 && (
        <section className="orders-bulk-actions" aria-label="Selected order actions" aria-busy={isBulkUpdating}>
          <div className="orders-bulk-selection">
            <span className="orders-selection-icon"><Check size={17} aria-hidden="true" /></span>
            <div>
              <strong role="status">{selectedOrderIds.length} {selectedOrderIds.length === 1 ? 'order' : 'orders'} selected</strong>
              <button type="button" onClick={() => { setSelectedOrderIds([]); setBulkStatus(''); }} disabled={isBulkUpdating} className="orders-clear-selection">Clear selection</button>
            </div>
          </div>
          <div className="orders-bulk-status">
            <OrderStatusSelect value={bulkStatus} onChange={setBulkStatus} label="Choose status for selected orders" placeholder="Choose status" disabled={isBulkUpdating} compact />
            <button type="button" onClick={() => void applyBulkStatus()} disabled={!bulkStatus || isBulkUpdating} className="orders-tool-button is-primary">
              <Check size={15} aria-hidden="true" /><span>{isBulkUpdating ? 'Updating…' : 'Apply status'}</span>
            </button>
          </div>
          {/* All selected invoices open together in one tab, ready to print, save as PDF or share. */}
          <a
            href={selectedInvoicesHref}
            target="_blank"
            rel="noopener"
            aria-disabled={isBulkUpdating}
            onClick={(event) => { if (isBulkUpdating) event.preventDefault(); }}
            className={`orders-tool-button orders-print-invoices${isBulkUpdating ? ' is-disabled' : ''}`}
          >
            <Printer size={16} aria-hidden="true" /><span>Print / PDF / Share invoices ({selectedOrderIds.length})</span>
          </a>
          <button
            type="button"
            onClick={() => void exportSelectedToExcel()}
            disabled={isBulkUpdating || isExportingSelected}
            className="orders-tool-button orders-export-selected"
          >
            {isExportingSelected ? <LoaderCircle size={16} className="orders-report-spinner" aria-hidden="true" /> : <FileSpreadsheet size={16} aria-hidden="true" />}
            <span>{isExportingSelected ? 'Preparing Excel…' : `Export to Excel (${selectedOrderIds.length})`}</span>
          </button>
        </section>
      )}

      {orders.length === 0 ? <div className="workspace-empty"><ShoppingBag size={34} strokeWidth={1} /><h2>A quieter corner of your boutique.</h2><p>No orders match these filters. Try a different name, status, or location.</p><button className="text-link" onClick={() => updateQuery({ search: null, status: null, gov: null, productId: null, page: null })}>Clear all filters</button></div> : <div className="order-summary-grid">
        {orders.map(order => <OrderCard
          key={order.id}
          order={order}
          selected={selectedOrderIds.includes(order.id)}
          updating={updatingOrderId === order.id}
          dateLabel={formatOrderDate(order.createdAt)}
          whatsAppHref={getWhatsAppLink(order.primaryPhone)}
          onSelect={() => toggleSelectOrder(order.id)}
          onStatusChange={status => handleQuickStatusChange(order.id, status)}
        />)}
      </div>}

      {/* PAGINATION: 100 ORDERS PER PAGE (Requirement: "kol 100 odr f page") */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-5 rounded-lg border border-[#E9D9DE] shadow-sm">
          <span className="text-xs text-gray-500">
            Showing Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> ({totalOrdersCount} total orders, 100 per page)
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1 || isPending}
              onClick={() => updateQuery({ page: String(currentPage - 1) })}
              className="flex items-center gap-1 px-4 py-2 rounded-full border border-[#E9D9DE] text-xs font-bold text-[#532735] hover:bg-[#FCF7F8] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {/* Page number buttons */}
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => {
                if (
                  pg === 1 ||
                  pg === totalPages ||
                  (pg >= currentPage - 2 && pg <= currentPage + 2)
                ) {
                  return (
                    <button
                      key={pg}
                      type="button"
                      onClick={() => updateQuery({ page: String(pg) })}
                      className={`w-8 h-8 rounded-full text-xs font-bold transition-all ${
                        currentPage === pg
                          ? 'bg-[#532735] text-[#FCF7F8] shadow-sm'
                          : 'bg-[#F4E8EC] text-[#80656D] hover:bg-[#E9D9DE]'
                      }`}
                    >
                      {pg}
                    </button>
                  );
                }
                return null;
              })}
            </div>

            <button
              type="button"
              disabled={currentPage >= totalPages || isPending}
              onClick={() => updateQuery({ page: String(currentPage + 1) })}
              className="flex items-center gap-1 px-4 py-2 rounded-full border border-[#E9D9DE] text-xs font-bold text-[#532735] hover:bg-[#FCF7F8] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
