import { notFound } from 'next/navigation';
import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import { prisma } from '@/lib/prisma';
import { formatEgp } from '@/lib/money';
import { getOrderPaymentSummary } from '@/lib/order-payment-summary';
import { CheckCircle2, Clock, Printer, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { CelebrationAnimation } from '@/components/ui/CelebrationAnimation';

interface Props {
  searchParams: Promise<{ order?: string; token?: string }>;
}

export const metadata: Metadata = {
  title: 'Order Confirmation',
  description: 'Your ORLINA luxury handbag order details, item breakdown, and delivery status.',
};

export default async function OrderConfirmationPage({ searchParams }: Props) {
  const { order: orderNumber, token } = await searchParams;

  if (typeof orderNumber !== 'string' || !orderNumber.trim() || orderNumber.length > 128 ||
      typeof token !== 'string' || !token.trim() || token.length > 256) {
    notFound();
  }

  const order = await prisma.order.findFirst({
    where: {
      orderNumber,
      trackingToken: token,
    },
    select: {
      orderNumber: true, trackingToken: true, customerName: true, primaryPhone: true, city: true, streetAddress: true,
      deliveryNotes: true, subtotal: true, shippingFee: true, finalTotal: true, paymentMethod: true, paymentStatus: true,
      requiredDeposit: true, verifiedDeposit: true, remainingDue: true,
      governorateNameEn: true,
      items: { select: { id: true, productNameEn: true, colorNameEn: true, colorHex: true, productImage: true,
        quantity: true, unitPrice: true, subtotal: true } },
      payment: { select: { amountClaimed: true, proof: { select: { id: true } } } },
    },
  });

  if (!order) {
    notFound();
  }

  const hasUpfrontPayment = order.paymentMethod !== 'COD' || order.requiredDeposit > 0 || order.paymentStatus !== 'NOT_REQUIRED';
  const paymentSummary = getOrderPaymentSummary({
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    verifiedDeposit: order.verifiedDeposit,
    remainingDue: order.remainingDue,
    paymentStatus: order.paymentStatus,
    hasPaymentProof: Boolean(order.payment?.proof),
    amountClaimed: order.payment?.amountClaimed ?? 0,
  });

  return (
    <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20">
      <CelebrationAnimation />
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#E9D9DE] shadow-boutique p-6 sm:p-12 space-y-8 animate-in fade-in zoom-in-95 duration-500">
        
        {/* Top Celebration / Received Status */}
        <div className="text-center space-y-3 pb-8 border-b border-[#E9D9DE]">
          <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-[#532735] to-[#7A3E50] text-[#E4C5CF] flex items-center justify-center mx-auto mb-3 shadow-xl ring-8 ring-[#F4E8EC] animate-pulse">
            <CheckCircle2 className="w-10 h-10 text-[#FCF7F8]" strokeWidth={2.2} />
            <Sparkles className="w-5 h-5 text-[#D4AF37] absolute -top-1 -right-1 animate-bounce" />
          </div>

          <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] block">
            Thank you for shopping with ORLINA
          </span>

          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#532735]">
            Order #{order.orderNumber} Received
          </h1>

          <p className="text-sm text-gray-600 max-w-lg mx-auto font-sans leading-relaxed">
            Your order has been registered. Review the details below and use your tracking link to follow its status.
          </p>
        </div>

        {/* Payment Verification Status Callout (CRITICAL RULE: Order Received vs Payment Verified) */}
        <div className={`p-5 rounded-sm border ${
          order.paymentStatus === 'VERIFIED'
            ? 'bg-green-50 border-green-200 text-green-900'
            : hasUpfrontPayment
            ? 'bg-[#FDF9F2] border-[#A56A78]/60 text-[#532735]'
            : 'bg-[#FCF7F8] border-[#E9D9DE] text-[#532735]'
        }`}>
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#A56A78] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-serif font-bold text-base">
                {order.paymentStatus === 'VERIFIED'
                  ? order.paymentMethod === 'COD' ? 'Shipping Deposit Verified & Order Confirmed' : 'Payment Verified & Order Confirmed'
                  : hasUpfrontPayment
                  ? 'Order Pending — Screenshot Received'
                  : 'Cash on Delivery Confirmed'}
              </h3>
              <p className="text-xs text-gray-600 leading-relaxed font-sans">
                {order.paymentStatus === 'VERIFIED'
                  ? order.paymentMethod === 'COD'
                    ? 'Your upfront shipping payment has been confirmed by our financial desk. Your handbag is being prepared for dispatch.'
                    : 'Your full order payment has been confirmed by our financial desk. Your handbag is being prepared for dispatch.'
                  : hasUpfrontPayment
                  ? 'We received your transfer screenshot and registered the order as pending. The delivery balance reflects payments verified so far.'
                  : 'You have chosen Cash on Delivery. You will pay the full amount in cash upon delivery to our courier after inspecting the bag.'}
              </p>
            </div>
          </div>
        </div>

        {/* Customer & Address Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-5 rounded-sm bg-[#FCF7F8]/50 border border-[#E9D9DE] text-xs">
          <div>
            <span className="font-bold text-[#532735] uppercase tracking-wider block mb-1">
              Customer Details:
            </span>
            <div className="font-semibold text-sm text-[#532735]">{order.customerName}</div>
            <div className="text-gray-600 font-mono mt-0.5">{order.primaryPhone}</div>
          </div>

          <div>
            <span className="font-bold text-[#532735] uppercase tracking-wider block mb-1">
              Delivery Destination:
            </span>
            <div className="font-semibold text-[#532735]">
              {order.governorateNameEn}
            </div>
            <div className="text-gray-600 mt-0.5">{order.streetAddress}</div>
            {order.city && <div className="text-gray-600">{order.city}</div>}
            {order.deliveryNotes && (
              <div className="text-gray-500 italic mt-1">Note: {order.deliveryNotes}</div>
            )}
          </div>
        </div>

        {/* Items Ordered with Photos, Quantities, and Prices */}
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#E9D9DE]">
            <h3 className="font-serif text-lg font-bold text-[#532735]">
              Ordered Silhouettes
            </h3>
            <span className="text-xs text-gray-500 font-medium">
              {order.items.reduce((acc, it) => acc + it.quantity, 0)} {order.items.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="divide-y divide-[#E9D9DE]">
            {order.items.map((it) => (
              <div key={it.id} className="py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 sm:gap-4">
                  <div className="relative w-20 h-24 sm:w-24 sm:h-28 rounded-xl bg-[#FCF7F8] overflow-hidden shrink-0 border border-[#E9D9DE] shadow-sm">
                    <Image
                      src={it.productImage || '/brand/campaign-crafted-detail.jpeg'}
                      alt={it.productNameEn}
                      fill
                      sizes="(max-width: 640px) 80px, 96px"
                      className="object-cover"
                      unoptimized={Boolean(it.productImage?.startsWith('http'))}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="font-bold text-sm sm:text-base text-[#532735]">
                      {it.productNameEn}
                    </div>
                    <div className="text-gray-600 text-xs flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#FCF7F8] border border-[#E9D9DE]">
                        <span className="w-2.5 h-2.5 rounded-full border border-gray-300" style={{ backgroundColor: it.colorHex || '#532735' }} />
                        <span className="font-medium">{it.colorNameEn}</span>
                      </span>
                      <span className="text-gray-400">·</span>
                      <span className="font-medium text-[#532735]">Qty: {it.quantity}</span>
                      <span className="text-gray-400">·</span>
                      <span className="text-gray-500 font-mono">{formatEgp(it.unitPrice)} each</span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-bold text-sm sm:text-base text-[#532735]">
                    {formatEgp(it.subtotal)}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Average per item: {formatEgp(it.unitPrice)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Financial Breakdown */}
        <div className="p-5 rounded-sm bg-[#FCF7F8] border border-[#E9D9DE] space-y-2.5 text-xs">
          <div className="flex justify-between text-gray-600">
            <span>Product Subtotal:</span>
            <span className="font-semibold">{formatEgp(order.subtotal)}</span>
          </div>

          <div className="flex justify-between text-gray-600">
            <span>Shipping to {order.governorateNameEn}:</span>
            <span className="font-semibold">{formatEgp(order.shippingFee)}</span>
          </div>

          <div className="pt-2 border-t border-[#E9D9DE] flex justify-between text-sm font-bold text-[#532735]">
            <span>Total Order Amount:</span>
            <span className="text-base">{formatEgp(order.finalTotal)}</span>
          </div>

          {hasUpfrontPayment && (
            <div className="pt-2 border-t border-dashed border-[#E9D9DE] flex justify-between text-gray-700">
              <span>{order.paymentMethod === 'COD' ? 'Shipping transfer (deducted from balance):' : 'Upfront payment (deducted from balance):'}</span>
              <span className="font-semibold text-[#A56A78]">− {formatEgp(paymentSummary.depositCredit)}</span>
            </div>
          )}

          <div className="pt-2 border-t-2 border-[#532735] flex justify-between text-base font-bold text-[#532735]">
            <span>{order.paymentStatus === 'PENDING' || order.paymentStatus === 'PENDING_REVIEW' ? 'Amount Due on Delivery (after payment approval):' : 'Amount Due on Delivery:'}</span>
            <span>{formatEgp(paymentSummary.amountDue)}</span>
          </div>
          {(order.paymentStatus === 'PENDING' || order.paymentStatus === 'PENDING_REVIEW') && paymentSummary.depositCredit > 0 && (
            <p className="text-[11px] text-gray-500">The transfer shown is deducted from the delivery balance, subject to payment approval.</p>
          )}
        </div>

        {/* Action Buttons: Track & Print */}
        <div className="flex flex-col sm:flex-row gap-4 pt-4 border-t border-[#E9D9DE]">
          <Link
            href={`/track?token=${order.trackingToken}&order=${order.orderNumber}`}
            className="flex-1 py-3.5 rounded-full bg-[#532735] text-[#FCF7F8] font-semibold text-xs flex items-center justify-center gap-2 shadow-boutique-hover hover:bg-[#A56A78] hover:text-[#532735] transition-all text-center"
          >
            <span>Track Order Status</span>
            <ArrowRight className="w-4 h-4 rtl:rotate-180" />
          </Link>

          <Link
            href={`/receipt?order=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`}
            target="_blank"
            className="px-6 py-3.5 rounded-full border border-[#532735] text-[#532735] font-semibold text-xs flex items-center justify-center gap-2 hover:bg-[#532735] hover:text-white transition-all text-center"
          >
            <Printer className="w-4 h-4" />
            <span>Print Receipt</span>
          </Link>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-gray-500 pt-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#A56A78]" />
          <span>Save your order number or tracking code for future reference.</span>
        </div>

      </div>
    </div>
  );
}
