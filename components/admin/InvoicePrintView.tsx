'use client';

import React, { useRef } from 'react';
import { formatEgp } from '@/lib/money';
import { getOrderPaymentSummary } from '@/lib/order-payment-summary';
import Link from '@/components/ui/IntentLink';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { InvoiceToolbar } from './InvoiceToolbar';

export interface InvoiceOrder {
  id: string;
  orderNumber: string;
  createdAt: string | Date;
  customerName: string;
  primaryPhone: string;
  secondaryPhone?: string | null;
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
  hasPaymentProof: boolean;
  amountClaimed: number;
  items: Array<{
    id: string;
    productNameAr: string;
    colorNameAr: string;
    sku: string;
    unitPrice: number;
    quantity: number;
    subtotal: number;
  }>;
}

interface InvoiceOrderProps {
  backHref?: string;
  backLabel?: string;
  order: InvoiceOrder;
}

/** Every invoice prints as one 10 cm × 15 cm portrait label (standard thermal shipping label). */
export const INVOICE_LABEL_WIDTH_MM = 100;
export const INVOICE_LABEL_HEIGHT_MM = 150;
const LABEL_PAGE_STYLE = `@page { size: ${INVOICE_LABEL_WIDTH_MM}mm ${INVOICE_LABEL_HEIGHT_MM}mm; margin: 0; }`;
/** More lines than this switch the label to smaller type so it still fits on one label. */
const COMPACT_ITEM_COUNT = 3;

const paymentMethodLabels: Record<string, string> = {
  COD: 'الدفع عند الاستلام',
  INSTAPAY: 'إنستاباي',
  WALLET: 'محفظة إلكترونية',
};

const paymentStatusLabels: Record<string, string> = {
  VERIFIED: 'تم التحقق من الدفع',
  PENDING: 'قيد الانتظار',
  PENDING_REVIEW: 'الدفع قيد المراجعة',
  NOT_REQUIRED: 'غير مطلوب',
  REJECTED: 'مرفوض',
};

function depositLabel(order: InvoiceOrder) {
  const base = order.paymentMethod === 'COD' ? 'مصاريف الشحن المدفوعة مقدمًا' : 'المدفوع مقدمًا';
  if (order.paymentStatus === 'VERIFIED') return `${base} (معتمد)`;
  if (order.paymentStatus === 'REJECTED') return `${base} (مرفوض)`;
  if (order.hasPaymentProof) return `${base} (بانتظار المراجعة)`;
  return `${base} (لم يُرسل)`;
}

/** One 10 × 15 cm invoice label. Several labels can be printed or exported to PDF together. */
export function InvoiceSheet({ order, className = '' }: { order: InvoiceOrder; className?: string }) {
  const paymentSummary = getOrderPaymentSummary({
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    verifiedDeposit: order.verifiedDeposit,
    remainingDue: order.remainingDue,
    paymentStatus: order.paymentStatus,
    hasPaymentProof: order.hasPaymentProof,
    amountClaimed: order.amountClaimed,
  });
  const formattedDate = new Date(order.createdAt).toLocaleDateString('ar-EG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const compact = order.items.length > COMPACT_ITEM_COUNT;
  const address = [order.streetAddress, order.buildingDetails].filter(Boolean).join(' · ');

  return (
    <article
      data-invoice-sheet={order.orderNumber}
      className={`invoice-label${compact ? ' is-compact' : ''} ${className}`}
      aria-label={`فاتورة الطلب ${order.orderNumber}`}
    >
      <div className="invoice-label-head">
        <div className="invoice-label-brand">
          <BrandLogo className="invoice-label-logo" />
          <div>
            <strong>أورلينا للحقائب</strong>
            <span>فاتورة · إيصال توصيل</span>
          </div>
        </div>
        <div className="invoice-label-order">
          <span>رقم الطلب</span>
          <strong dir="ltr">#{order.orderNumber}</strong>
          <small>{formattedDate}</small>
        </div>
      </div>

      <div className="invoice-label-customer">
        <div className="invoice-label-field">
          <span>العميل</span>
          <strong>{order.customerName}</strong>
        </div>
        <div className="invoice-label-field">
          <span>الهاتف</span>
          <strong dir="ltr" className="invoice-label-phone">
            {order.primaryPhone}{order.secondaryPhone ? ` / ${order.secondaryPhone}` : ''}
          </strong>
        </div>
        <div className="invoice-label-field">
          <span>العنوان</span>
          <p><strong>{order.governorateNameAr}</strong> · {order.city}<br />{address}</p>
        </div>
        {order.deliveryNotes && (
          <div className="invoice-label-field">
            <span>ملاحظات</span>
            <p>{order.deliveryNotes}</p>
          </div>
        )}
      </div>

      <table className="invoice-label-items">
        <thead>
          <tr>
            <th scope="col">المنتج</th>
            <th scope="col">الكمية</th>
            <th scope="col">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td>
                <strong>{item.productNameAr || 'منتج'}</strong>
                <small>{item.colorNameAr || 'غير محدد'} · <bdi>{item.sku}</bdi></small>
              </td>
              <td>{item.quantity}</td>
              <td>{formatEgp(item.subtotal, 'ar')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="invoice-label-totals">
        <div><dt>إجمالي المنتجات</dt><dd>{formatEgp(order.subtotal, 'ar')}</dd></div>
        {order.discountTotal > 0 && (
          <div><dt>الخصومات</dt><dd>− {formatEgp(order.discountTotal, 'ar')}</dd></div>
        )}
        <div><dt>الشحن ({order.governorateNameAr})</dt><dd>{formatEgp(order.shippingFee, 'ar')}</dd></div>
        <div className="is-total"><dt>إجمالي الطلب</dt><dd>{formatEgp(order.finalTotal, 'ar')}</dd></div>
        {order.requiredDeposit > 0 && (
          <div>
            <dt>{depositLabel(order)}</dt>
            <dd>
              {paymentSummary.depositCredit > 0 ? '− ' : ''}
              {formatEgp(paymentSummary.depositCredit > 0 ? paymentSummary.depositCredit : order.requiredDeposit, 'ar')}
            </dd>
          </div>
        )}
      </dl>

      <div className={`invoice-label-collect${paymentSummary.amountDue <= 0 ? ' is-paid' : ''}`}>
        <span>{paymentSummary.amountDue > 0 ? 'المطلوب تحصيله عند الاستلام' : 'مدفوع بالكامل · لا يُحصَّل شيء'}</span>
        <strong>{formatEgp(paymentSummary.amountDue, 'ar')}</strong>
      </div>

      <div className="invoice-label-foot">
        <p>
          الدفع: <strong>{paymentMethodLabels[order.paymentMethod] || 'غير محدد'}</strong>
          {' · '}{paymentStatusLabels[order.paymentStatus] || 'غير محددة'}
        </p>
        <div className="invoice-label-signature">
          <span>توقيع المستلم</span>
          <i aria-hidden="true" />
        </div>
        <small>نرجو معاينة الطلب عند الاستلام · خدمة العملاء: <span dir="ltr">+20 100 123 4567</span> · إيصال تجاري وليس فاتورة ضريبية</small>
      </div>
    </article>
  );
}

export function InvoicePrintView({ order, backHref, backLabel = 'العودة إلى تفاصيل الطلب' }: InvoiceOrderProps) {
  const sheetsRef = useRef<HTMLDivElement>(null);
  return (
    <div dir="rtl" lang="ar" className="invoice-print-page min-h-screen bg-gray-100 py-4 sm:py-8 px-2 sm:px-4 print:p-0 print:bg-white text-gray-900">
      <style>{LABEL_PAGE_STYLE}</style>
      <InvoiceToolbar
        sheetsRef={sheetsRef}
        backHref={backHref || `/admin/orders/${order.id}`}
        backLabel={backLabel}
        printLabel="طباعة الفاتورة (10×15)"
        fileName={`ORLINA-invoice-${order.orderNumber}.pdf`}
        shareTitle={`فاتورة أورلينا #${order.orderNumber}`}
        summary="ملصق 10×15 سم"
      />
      <div ref={sheetsRef} className="invoice-labels">
        <InvoiceSheet order={order} />
      </div>
    </div>
  );
}

/** Every selected order's invoice in one document: one 10 × 15 cm label per order. */
export function BulkInvoicesView({ orders, backHref = '/admin/orders' }: { orders: InvoiceOrder[]; backHref?: string }) {
  const sheetsRef = useRef<HTMLDivElement>(null);
  const today = new Date().toISOString().slice(0, 10);
  const fileName = orders.length === 1
    ? `ORLINA-invoice-${orders[0].orderNumber}.pdf`
    : `ORLINA-invoices-${orders.length}-orders-${today}.pdf`;
  return (
    <div dir="rtl" lang="ar" className="invoice-print-page min-h-screen bg-gray-100 py-4 sm:py-8 px-2 sm:px-4 print:p-0 print:bg-white text-gray-900">
      <style>{LABEL_PAGE_STYLE}</style>
      <InvoiceToolbar
        sheetsRef={sheetsRef}
        backHref={backHref}
        backLabel="العودة إلى الطلبات"
        printLabel={`طباعة الفواتير (${orders.length})`}
        fileName={fileName}
        shareTitle={orders.length === 1 ? `فاتورة أورلينا #${orders[0].orderNumber}` : `فواتير أورلينا · ${orders.length} طلبات`}
        summary={orders.length === 1 ? 'فاتورة واحدة · ملصق 10×15 سم' : `${orders.length} فواتير · كل فاتورة على ملصق 10×15 سم مستقل`}
        disabled={orders.length === 0}
      />
      {orders.length === 0 ? (
        <div className="max-w-4xl mx-auto rounded-lg border border-[#E9D9DE] bg-white p-10 text-center text-sm text-gray-600">
          <p className="font-semibold text-[#532735]">لم يتم العثور على الطلبات المحددة.</p>
          <Link href={backHref} className="mt-3 inline-block text-xs font-semibold text-[#A56A78] hover:underline">العودة إلى الطلبات واختيار الطلبات مرة أخرى</Link>
        </div>
      ) : (
        <div ref={sheetsRef} className="invoice-labels">
          {orders.map((order) => <InvoiceSheet key={order.id} order={order} />)}
        </div>
      )}
    </div>
  );
}
