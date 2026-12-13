'use client';

import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { CalendarDays, ChevronRight, MapPin, MessageCircle, Phone, ShoppingBag } from 'lucide-react';
import type { OrderData } from './OrdersManagerClient';
import { formatEgp } from '@/lib/money';
import { getOrderPaymentSummary } from '@/lib/order-payment-summary';
import { productImagePosition } from '@/lib/product-image';
import { formatEgyptianPhoneForMeta } from '@/lib/whatsapp';
import { OrderStatusSelect } from './OrderStatusSelect';
import { WhatsAppOrderActions } from './WhatsAppOrderActions';

interface OrderCardProps {
  order: OrderData;
  selected: boolean;
  updating: boolean;
  dateLabel: string;
  onSelect: () => void;
  onStatusChange: (status: string) => void;
}

export function OrderCard({ order, selected, updating, dateLabel, onSelect, onStatusChange }: OrderCardProps) {
  const whatsAppNumber = formatEgyptianPhoneForMeta(order.primaryPhone);
  const picturedItem = order.items.find(item => item.productImage);
  const image = picturedItem?.productImage;
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const paymentSummary = getOrderPaymentSummary({
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    verifiedDeposit: order.verifiedDeposit,
    remainingDue: order.remainingDue,
    paymentStatus: order.paymentStatus,
    hasPaymentProof: Boolean(order.payment?.proof),
    amountClaimed: order.payment?.amountClaimed ?? 0,
  });
  const hasDeposit = paymentSummary.depositCredit > 0;
  const depositLabel = order.paymentStatus === 'VERIFIED'
    ? 'Deposit verified'
    : order.paymentStatus === 'REJECTED'
      ? 'Deposit rejected'
      : order.payment?.proof
        ? 'Deposit (receipt submitted)'
        : 'Deposit required';
  const depositAmount = paymentSummary.depositCredit > 0
    ? paymentSummary.depositCredit
    : order.requiredDeposit;

  return <article className={`order-summary-card${selected ? ' is-selected' : ''}`} aria-busy={updating} aria-labelledby={`order-card-${order.id}`}>
    <header className="order-summary-header">
      <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select order ${order.orderNumber}`} />
      <Link href={`/admin/orders/${order.id}`} id={`order-card-${order.id}`} className="order-summary-number">#{order.orderNumber}</Link>
      <div className={`order-summary-status status-${order.orderStatus.toLowerCase()}`}>
        <OrderStatusSelect value={order.orderStatus} onChange={onStatusChange} disabled={updating} compact label={`Status for order ${order.orderNumber}`} />
      </div>
    </header>

    <div className="order-summary-customer-section">
      <div className="order-summary-customer">
        <Link href={`/admin/orders/${order.id}`} className="order-summary-photo" aria-label={`View products for order ${order.orderNumber}`}>
          {image ? <Image src={image} alt={picturedItem?.productNameEn || 'Ordered product'} fill sizes="100px" className="object-cover" style={{ objectPosition: productImagePosition(image) }} /> : <ShoppingBag size={29} strokeWidth={1.3} aria-hidden="true" />}
        </Link>
        <div className="order-summary-person">
          <h2 dir="auto">{order.customerName}</h2>
          <a className="order-summary-phone" href={`tel:${order.primaryPhone}`}><Phone size={13} aria-hidden="true" /><span dir="ltr">{order.primaryPhone}</span></a>
          <span className="order-summary-items"><ShoppingBag size={13} aria-hidden="true" />{itemCount} {itemCount === 1 ? 'Item' : 'Items'}</span>
        </div>
      </div>
      <time className="order-summary-date" dateTime={new Date(order.createdAt).toISOString()}><CalendarDays size={16} aria-hidden="true" /><span>{dateLabel}</span></time>
    </div>

    <div className="order-summary-bottom">
      <div className="order-summary-location"><MapPin size={16} aria-hidden="true" /><strong>{order.governorateNameEn || order.city}</strong></div>
      <div className="order-summary-payment-tags"><span>{order.paymentMethod}</span><span className={hasDeposit ? 'has-deposit' : ''}>{depositLabel}: {formatEgp(depositAmount)}</span></div>
      <dl className="order-summary-finances">
        <div><dt>Total order (incl. shipping):</dt><dd>{formatEgp(order.finalTotal)}</dd></div>
        <div><dt>{depositLabel}:</dt><dd className={hasDeposit ? 'has-deposit' : ''}>{hasDeposit ? '− ' : ''}{formatEgp(depositAmount)}</dd></div>
        <div className="order-summary-net"><dt>Net to collect<small>(after submitted deposit)</small></dt><dd>{formatEgp(paymentSummary.amountDue)}</dd></div>
      </dl>
      <div className="order-summary-contact">
        <a href={`tel:${order.primaryPhone}`} className="order-summary-call" aria-label={`Call ${order.customerName}`}><Phone size={17} aria-hidden="true" />Call</a>
        {whatsAppNumber && <a href={`https://wa.me/${whatsAppNumber}`} target="_blank" rel="noopener noreferrer" className="order-summary-chat" aria-label={`Chat with ${order.customerName} on WhatsApp`}><MessageCircle size={17} aria-hidden="true" />Chat</a>}
      </div>
      {order.whatsappResend && <div className="order-summary-resend">
        <WhatsAppOrderActions id={order.id} updatedAt={order.whatsappResend.updatedAt}
          resendUnavailable={order.whatsappResend.unavailable} />
      </div>}
      <Link href={`/admin/orders/${order.id}`} className="order-summary-view">View / Edit<ChevronRight size={16} aria-hidden="true" /></Link>
    </div>
  </article>;
}
