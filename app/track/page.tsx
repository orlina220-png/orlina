import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { formatEgp } from '@/lib/money';
import { getOrderPaymentSummary } from '@/lib/order-payment-summary';
import { isValidEgyptianPhone, normalizeEgyptianPhone } from '@/lib/phone';
import { DELIVERY_TIME_EN, DELIVERY_TIME_AR } from '@/lib/delivery-time';
import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import {
  Search,
  Package,
  CheckCircle2,
  Clock,
  Truck,
  XCircle,
  MapPin,
  Phone,
  Calendar,
  FileText,
  AlertCircle,
  Sparkles,
  ShoppingBag,
  CreditCard,
  Check,
} from 'lucide-react';
import type { Metadata } from 'next';
import { WhatsAppIcon } from '@/components/ui/SocialIcons';

interface Props {
  searchParams: Promise<{ token?: string; order?: string; phone?: string }>;
}

export const metadata: Metadata = {
  title: 'Track your order | ORLINA',
  description: 'Check your order status and delivery updates.',
};

interface BilingualCopy {
  en: string;
  ar: string;
}

function getOrderStatusCopy(status: string): BilingualCopy {
  switch (status) {
    case 'PENDING': return { en: 'Order received', ar: 'استلمنا طلبك' };
    case 'CONFIRMED': return { en: 'Preparing your order', ar: 'نجهز طلبك' };
    case 'SHIPPED': return { en: 'On the way', ar: 'طلبك في الطريق' };
    case 'DELIVERED': return { en: 'Delivered', ar: 'تم التوصيل' };
    case 'CANCELLED': return { en: 'Cancelled', ar: 'تم إلغاء الطلب' };
    case 'RETURNED': return { en: 'Returned', ar: 'تم إرجاع الطلب' };
    case 'REFUNDED': return { en: 'Refunded', ar: 'تم رد المبلغ' };
    default: return { en: 'In progress', ar: 'قيد التنفيذ' };
  }
}

function getPaymentMethodCopy(paymentMethod: string): BilingualCopy {
  switch (paymentMethod) {
    case 'COD': return { en: 'Cash on delivery', ar: 'الدفع عند الاستلام' };
    case 'INSTAPAY': return { en: 'InstaPay', ar: 'إنستا باي' };
    case 'WALLET': return { en: 'Mobile wallet', ar: 'محفظة إلكترونية' };
    default: return { en: 'Other', ar: 'طريقة أخرى' };
  }
}

export default async function TrackOrderPage({ searchParams }: Props) {
  const { token, order: orderNumber, phone } = await searchParams;

  const select = {
    orderNumber: true, trackingToken: true, orderStatus: true, createdAt: true, cancellationReason: true,
    customerName: true, primaryPhone: true, secondaryPhone: true, governorateNameAr: true, governorateNameEn: true,
    city: true, streetAddress: true, buildingDetails: true, deliveryNotes: true, subtotal: true, shippingFee: true,
    paymentMethod: true, paymentStatus: true, finalTotal: true, requiredDeposit: true, verifiedDeposit: true, remainingDue: true,
    items: { select: { id: true, productNameEn: true, productNameAr: true, colorHex: true, colorNameEn: true,
      colorNameAr: true, productImage: true, quantity: true, unitPrice: true, subtotal: true } },
    payment: { select: { amountClaimed: true, proof: { select: { id: true } } } },
  } satisfies Prisma.OrderSelect;
  let order: Prisma.OrderGetPayload<{ select: typeof select }> | null = null;
  const reference = typeof orderNumber === 'string' && orderNumber.length <= 128 ? orderNumber.trim() : '';

  if (reference && typeof token === 'string' && token.length > 256) {
    // Invalid tokens must not fall back to the phone lookup.
    order = null;
  } else if (reference && typeof token === 'string' && token.trim()) {
    // Secure tokenized lookup
    order = await prisma.order.findFirst({
      where: {
        orderNumber: reference,
        trackingToken: token.trim(),
      },
      select,
    });
  } else if (reference && typeof phone === 'string' && isValidEgyptianPhone(phone)) {
    const normalizedPhone = normalizeEgyptianPhone(phone);
    order = await prisma.order.findFirst({
      where: { orderNumber: reference, primaryPhone: normalizedPhone },
      select,
    });

    if (!order) {
      // Historical admin edits may have stored a formatted phone number.
      const legacy = await prisma.order.findUnique({ where: { orderNumber: reference }, select: { primaryPhone: true } });
      if (legacy && legacy.primaryPhone !== normalizedPhone && normalizeEgyptianPhone(legacy.primaryPhone) === normalizedPhone) {
        order = await prisma.order.findFirst({ where: { orderNumber: reference, primaryPhone: legacy.primaryPhone }, select });
      }
    }
  }

  const STEPS = [
    { key: 'PENDING', labelEn: 'Order received', labelAr: 'استلمنا طلبك', icon: Clock },
    { key: 'CONFIRMED', labelEn: 'Preparing your order', labelAr: 'نجهز طلبك', icon: CheckCircle2 },
    { key: 'SHIPPED', labelEn: 'On the way', labelAr: 'طلبك في الطريق', icon: Truck },
    { key: 'DELIVERED', labelEn: 'Delivered', labelAr: 'تم التوصيل', icon: Package },
  ];

  const getStepIndex = (status: string) => {
    switch (status) {
      case 'PENDING': return 0;
      case 'CONFIRMED': return 1;
      case 'SHIPPED': return 2;
      case 'DELIVERED':
      case 'RETURNED':
      case 'REFUNDED': return 3;
      default: return 0;
    }
  };

  const currentStep = order ? getStepIndex(order.orderStatus) : 0;
  const paymentSummary = order ? getOrderPaymentSummary({
    finalTotal: order.finalTotal,
    requiredDeposit: order.requiredDeposit,
    verifiedDeposit: order.verifiedDeposit,
    remainingDue: order.remainingDue,
    paymentStatus: order.paymentStatus,
    hasPaymentProof: Boolean(order.payment?.proof),
    amountClaimed: order.payment?.amountClaimed ?? 0,
  }) : null;
  const isCancelled = order?.orderStatus === 'CANCELLED';
  const progressPercent = Math.min(100, Math.round((currentStep / 3) * 100));
  const orderStatusCopy = order ? getOrderStatusCopy(order.orderStatus) : null;
  const paymentMethodCopy = order ? getPaymentMethodCopy(order.paymentMethod) : null;

  const whatsappInquiryUrl = order
    ? `https://wa.me/201271188308?text=${encodeURIComponent(`Hello, I need help with order #${order.orderNumber}. / مرحبًا، أحتاج مساعدة بخصوص الطلب رقم ${order.orderNumber}.`)}`
    : `https://wa.me/201271188308?text=${encodeURIComponent('Hello, I need help tracking my order. / مرحبًا، أحتاج مساعدة في تتبع طلبي.')}`;

  return (
    <div className="min-h-screen bg-[#FAF5F6] px-3 py-8 pb-32 sm:px-6 sm:py-12 sm:pb-12 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-5 sm:space-y-8">
        
        <div className="relative isolate mx-auto max-w-3xl overflow-hidden rounded-3xl border border-[#E9D9DE] bg-gradient-to-br from-white via-[#FCF7F8] to-[#F2E5EA] px-5 py-7 text-center shadow-[0_16px_40px_rgba(83,39,53,0.06)] sm:px-8 sm:py-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-[#A56A78]/10 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-12 h-40 w-40 rounded-full bg-[#532735]/5 blur-3xl" />
          <div className="relative mx-auto max-w-xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E9D9DE] bg-white/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#A56A78] shadow-sm">
              <Sparkles size={13} className="text-[#A56A78]" />
              <span>Order support / مساعدة الطلب</span>
            </div>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-[#532735] sm:text-4xl lg:text-5xl">
              <span className="block">Track your order</span>
              <span className="mt-1 block font-arabic text-xl font-medium sm:text-2xl" dir="rtl">تابعي طلبك</span>
            </h1>
            <div className="mx-auto max-w-lg space-y-1 text-xs leading-relaxed text-[#80606B] sm:text-sm">
              <p>See your order status and delivery updates.</p>
              <p className="font-arabic" dir="rtl">اعرفي حالة طلبك ومواعيد التوصيل.</p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-[#E9D9DE] bg-white p-4 shadow-[0_12px_32px_rgba(83,39,53,0.05)] sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#532735] text-white shadow-sm">
              <Search size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-bold text-[#532735] sm:text-xl">Find your order / ابحثي عن طلبك</h2>
              <p className="text-xs leading-relaxed text-[#80606B]">Enter the order number and phone used when you ordered.</p>
              <p className="font-arabic text-xs leading-relaxed text-[#80606B]" dir="rtl">اكتبي رقم الطلب ورقم الموبايل المستخدم عند الشراء.</p>
            </div>
          </div>
          <form method="GET" action="/track" className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="track-order-number" className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-2">
                Order number / رقم الطلب
              </label>
              <input
                id="track-order-number"
                type="text"
                name="order"
                defaultValue={orderNumber || ''}
                required
                placeholder="e.g. ORL-2610-1001"
                className="h-12 w-full min-w-0 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/60 px-4 text-sm text-[#532735] transition-all focus:border-[#A56A78] focus:bg-white focus:outline-none font-mono"
              />
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="track-phone-number" className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-2">
                Phone number / رقم الموبايل
              </label>
              <input
                id="track-phone-number"
                type="tel"
                name="phone"
                defaultValue={phone || ''}
                placeholder="010XXXXXXXX"
                className="h-12 w-full min-w-0 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/60 px-4 text-sm text-[#532735] transition-all focus:border-[#A56A78] focus:bg-white focus:outline-none font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#532735] px-5 text-sm font-semibold text-white transition-all hover:bg-[#411b27] hover:shadow-md active:scale-[0.98]"
              >
                <Search size={15} />
                <span>Track / تتبعي</span>
              </button>
            </div>
          </form>
          <div className="mt-4 flex flex-col gap-2 text-[11px] leading-relaxed text-[#80606B] sm:flex-row sm:items-center sm:justify-between">
            <span>
              <span className="block">Use the phone number from your order.</span>
              <span className="block font-arabic" dir="rtl">استخدمي رقم الموبايل المسجل في الطلب.</span>
            </span>
          </div>
        </div>

        {/* Order Result Display */}
        {order && (
          <div className="space-y-6 rounded-3xl border border-[#E9D9DE] bg-white p-4 shadow-[0_16px_40px_rgba(83,39,53,0.06)] animate-fadeIn sm:space-y-8 sm:p-8 lg:p-10">
            
            {/* Top Order Reference & Status Badge */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E9D9DE]">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#A56A78] uppercase tracking-wider">
                  <ShoppingBag size={14} />
                  <span>Order found / تم العثور على الطلب</span>
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#532735] mt-1">
                  #{order.orderNumber}
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#80606B] mt-1">
                  <span className="flex items-center gap-1">
                    <Calendar size={13} className="text-[#A56A78]" />
                    {new Date(order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <span>•</span>
                  <span>
                    <span>Delivery to / التوصيل إلى: </span>
                    <strong className="text-[#532735]">{order.governorateNameEn}</strong> ({order.governorateNameAr})
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 sm:items-end">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#80606B]">
                  Order status / حالة الطلب
                </span>
                <span className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wide ${
                  isCancelled
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : order.orderStatus === 'DELIVERED'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : order.orderStatus === 'SHIPPED'
                    ? 'bg-[#532735] text-white shadow-sm'
                    : 'bg-[#FCF7F8] text-[#532735] border border-[#E9D9DE]'
                }`}>
                  {!isCancelled && (
                    <span className={`w-2 h-2 rounded-full ${
                      order.orderStatus === 'DELIVERED'
                        ? 'bg-emerald-500'
                        : order.orderStatus === 'SHIPPED'
                        ? 'bg-[#E9D9DE] animate-pulse'
                        : 'bg-[#A56A78]'
                    }`} />
                  )}
                  <span className="text-center">
                    <span className="block">{orderStatusCopy?.en}</span>
                    <span className="block font-arabic text-[10px]" dir="rtl">{orderStatusCopy?.ar}</span>
                  </span>
                </span>
              </div>
            </div>

            {/* Cancelled State Alert or Visual Progress Stepper */}
            {isCancelled ? (
              <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-3">
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <strong className="text-sm font-semibold text-red-800">Order cancelled / تم إلغاء الطلب</strong>
                  <p className="text-red-700 leading-relaxed">
                      {order.cancellationReason || 'Your order was cancelled. Contact us if you need help. / تم إلغاء طلبك. تواصلي معنا إذا احتجتِ مساعدة.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-2">
                {/* Stepper with Connecting Bar */}
                <div className="relative">
                  {/* Background Track Line */}
                  <div className="absolute top-5 left-8 right-8 h-1 bg-[#F0E6EA] rounded-full hidden sm:block" />
                  
                  {/* Filled Progress Bar */}
                  <div
                    className="absolute top-5 left-8 h-1 bg-gradient-to-r from-[#532735] to-[#A56A78] rounded-full transition-all duration-700 hidden sm:block"
                    style={{ width: `calc(${progressPercent}% * 0.85)` }}
                  />

                  {/* Steps Grid */}
                  <div className="relative grid grid-cols-1 gap-2.5 sm:grid-cols-4 sm:gap-2">
                    {STEPS.map((step, idx) => {
                      const isDone = currentStep >= idx;
                      const isCurrent = currentStep === idx;
                      const Icon = step.icon;
                      return (
                        <div
                          key={step.key}
                          className={`relative z-10 flex min-w-0 items-center gap-3 rounded-2xl border px-3 py-3 text-left sm:flex-col sm:items-center sm:gap-0 sm:rounded-xl sm:border-0 sm:px-2 sm:py-2 sm:text-center ${
                            isCurrent
                              ? 'border-[#A56A78] bg-white shadow-sm ring-1 ring-[#A56A78]/15 sm:bg-transparent sm:shadow-none sm:ring-0'
                              : isDone
                              ? 'border-[#E9D9DE] bg-[#FCF7F8]/70 sm:bg-transparent'
                              : 'border-[#E9D9DE]/70 bg-white/80 sm:bg-transparent'
                          }`}
                        >
                          <div
                            className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-300 sm:h-11 sm:w-11 ${
                              isDone
                                ? 'bg-[#532735] text-white shadow-md'
                                : 'bg-white text-gray-400 border border-[#E9D9DE]'
                            } ${isCurrent ? 'ring-4 ring-[#A56A78]/30 scale-105' : ''}`}
                          >
                            {isDone && !isCurrent ? (
                              <Check size={18} strokeWidth={2.5} className="text-[#FCF7F8]" />
                            ) : (
                              <Icon size={18} />
                            )}
                          </div>
                          
                          <div className="min-w-0 flex-1 space-y-0.5 text-left sm:mt-2.5 sm:flex-none sm:text-center">
                            <span className={`block text-sm font-bold sm:text-xs ${
                              isDone ? 'text-[#532735]' : 'text-gray-400'
                            }`}>
                              {step.labelEn}
                            </span>
                            <span className="block text-[11px] text-[#80606B] font-medium font-arabic">
                              {step.labelAr}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Estimated Delivery Window Callout */}
                <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[#E9D9DE] bg-[#FAF5F6] p-3 text-xs sm:mt-8 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white border border-[#E9D9DE] flex items-center justify-center text-[#532735] shrink-0">
                      <Truck size={18} />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-semibold text-[#532735]">
                        Delivery in {DELIVERY_TIME_EN}
                      </span>
                      <span className="block text-[11px] text-[#80606B] font-arabic" dir="rtl">
                        التوصيل {DELIVERY_TIME_AR}
                      </span>
                    </div>
                  </div>
                  <div className="border-t border-[#E9D9DE] pt-3 text-left sm:border-t-0 sm:pt-0 sm:text-right">
                    <span className="block text-[11px] text-[#80606B]">Before the courier leaves</span>
                    <span className="block font-semibold text-[#532735] text-xs">Check your order first.</span>
                    <span className="mt-0.5 block font-arabic text-[11px] text-[#80606B]" dir="rtl">افحصي طلبك قبل ما المندوب يمشي.</span>
                  </div>
                </div>
              </div>
            )}

            {/* Order Items List */}
            <div className="space-y-3 pt-2">
              <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#532735] sm:text-lg">
                <ShoppingBag size={18} className="text-[#A56A78]" />
                <span>
                  <span className="block">Items in your order ({order.items.length})</span>
                  <span className="block font-arabic text-xs font-medium text-[#80606B]" dir="rtl">منتجات طلبك</span>
                </span>
              </h3>

              <div className="divide-y divide-[#E9D9DE] border border-[#E9D9DE] rounded-xl overflow-hidden bg-white">
                {order.items.map((item) => (
                  <div key={item.id} className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-3 transition-colors hover:bg-[#FCF7F8]/40 sm:flex sm:gap-4 sm:p-4">
                    <div className="relative flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E9D9DE] bg-[#FAF5F6] sm:h-16 sm:w-16">
                      {item.productImage ? (
                        <Image
                          src={item.productImage}
                          alt={item.productNameEn}
                          fill
                          sizes="(max-width: 640px) 48px, 64px"
                          className="object-cover"
                        />
                      ) : (
                        <Package size={22} className="text-[#A56A78]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="font-serif font-bold text-sm text-[#532735] truncate">
                        {item.productNameEn}
                      </h4>
                      <p className="text-xs text-[#80606B] truncate font-arabic">
                        {item.productNameAr}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        {item.colorHex && (
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/10 inline-block shrink-0 shadow-xs"
                            style={{ backgroundColor: item.colorHex }}
                            title={item.colorNameEn}
                          />
                        )}
                        <span className="text-[10px] font-medium text-[#532735] sm:text-[11px]">
                          {item.colorNameEn} {item.colorNameAr ? `(${item.colorNameAr})` : ''}
                        </span>
                        <span className="text-gray-400 text-xs">•</span>
                        <span className="text-[10px] text-gray-500 sm:text-[11px]">Qty / الكمية: {item.quantity}</span>
                      </div>
                    </div>

                    <div className="col-start-2 flex items-center justify-between gap-2 text-right sm:ml-auto sm:block sm:shrink-0">
                      <span className="block font-bold text-sm text-[#532735]">
                        {formatEgp(item.subtotal)}
                      </span>
                      {item.quantity > 1 && (
                        <span className="block text-[10px] text-gray-400">
                          {formatEgp(item.unitPrice)} each
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Two-Column Grid: Delivery Address & Payment Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              
              {/* Delivery Destination Card */}
              <div className="min-w-0 space-y-3 rounded-2xl border border-[#E9D9DE] bg-[#FCF7F8] p-4 sm:p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#532735] uppercase tracking-wider">
                  <MapPin size={15} className="text-[#A56A78]" />
                  <span>Delivery address / عنوان التوصيل</span>
                </div>
                
                <div className="space-y-1.5 text-xs text-[#532735]">
                  <p className="font-bold text-sm">{order.customerName}</p>
                  <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-gray-700">
                    <Phone size={13} className="text-[#A56A78]" />
                    <span>{order.primaryPhone}</span>
                    {order.secondaryPhone && <span className="text-gray-400">/ {order.secondaryPhone}</span>}
                  </p>
                  <p className="break-words pt-1 text-gray-700 [overflow-wrap:anywhere]">
                    <strong className="text-[#532735]">{order.governorateNameEn}</strong> ({order.governorateNameAr}) — {order.city}
                  </p>
                  <p className="break-words leading-relaxed text-gray-600 [overflow-wrap:anywhere]">
                    {order.streetAddress}{order.buildingDetails ? `, ${order.buildingDetails}` : ''}
                  </p>
                  {order.deliveryNotes && (
                    <div className="mt-2 pt-2 border-t border-[#E9D9DE] text-[11px] text-[#80606B]">
                      <strong>Delivery note / ملاحظة التوصيل:</strong> {order.deliveryNotes}
                    </div>
                  )}
                </div>
              </div>

              {/* Financial & Remaining Due Card */}
              <div className="min-w-0 space-y-3 rounded-2xl border border-[#E9D9DE] bg-[#FCF7F8] p-4 sm:p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#532735] uppercase tracking-wider">
                  <CreditCard size={15} className="text-[#A56A78]" />
                  <span>Payment details / تفاصيل الدفع</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-3 text-gray-600">
                    <span className="min-w-0">Payment method / طريقة الدفع</span>
                    <span className="shrink-0 text-right font-bold text-[#532735]">
                      <span className="block">{paymentMethodCopy?.en}</span>
                      <span className="block font-arabic text-[10px]" dir="rtl">{paymentMethodCopy?.ar}</span>
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-3 text-gray-600">
                    <span className="min-w-0">Items total / إجمالي المنتجات</span>
                    <span className="shrink-0 text-right font-medium text-gray-800">{formatEgp(order.subtotal)}</span>
                  </div>

                  <div className="flex items-start justify-between gap-3 text-gray-600">
                    <span className="min-w-0">Delivery fee / رسوم التوصيل</span>
                    <span className="shrink-0 text-right font-medium text-gray-800">{formatEgp(order.shippingFee)}</span>
                  </div>

                  <div className="flex items-start justify-between gap-3 text-gray-600">
                    <span className="min-w-0">Total with delivery / الإجمالي مع التوصيل</span>
                    <span className="shrink-0 text-right font-medium text-gray-800">{formatEgp(order.finalTotal)}</span>
                  </div>

                  {paymentSummary && paymentSummary.depositCredit > 0 && (
                    <div className="flex items-start justify-between gap-3 text-green-700">
                      <span className="min-w-0">
                        <span className="block">{order.paymentMethod === 'COD' ? 'Delivery deposit' : 'Paid in advance'}</span>
                        <span className="block font-arabic text-[10px]" dir="rtl">{order.paymentMethod === 'COD' ? 'مقدم التوصيل' : 'المبلغ المدفوع مقدمًا'}</span>
                      </span>
                      <span className="shrink-0 text-right font-semibold">− {formatEgp(paymentSummary.depositCredit)}</span>
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-3 border-t border-[#E9D9DE] pt-2.5">
                    <span className="min-w-0 font-bold text-gray-800">
                      <span className="block">Cash due on delivery</span>
                      <span className="block font-arabic text-[10px] font-medium text-[#80606B]" dir="rtl">المبلغ عند الاستلام</span>
                    </span>
                    <span className="shrink-0 text-right font-serif text-lg font-bold text-[#532735]">
                      {formatEgp(paymentSummary?.amountDue ?? order.remainingDue)}
                    </span>
                  </div>
                </div>

                <p className="space-y-1 pt-1 text-[10px] leading-relaxed text-[#80606B]">
                  <span className="block">Pay the courier when your order arrives.</span>
                  <span className="block font-arabic" dir="rtl">ادفعي للمندوب عند وصول طلبك.</span>
                </p>
              </div>

            </div>

            {/* Quick Concierge Actions */}
            <div className="flex flex-col items-stretch justify-between gap-2.5 border-t border-[#E9D9DE] pt-4 sm:flex-row sm:items-center sm:gap-3">
              <a
                href={whatsappInquiryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-center text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#20ba59] sm:w-auto sm:px-5 sm:text-xs"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0 fill-current" />
                <span>
                  <span className="block">Chat on WhatsApp</span>
                  <span className="block font-arabic text-[10px] font-medium" dir="rtl">كلمينا على واتساب</span>
                </span>
              </a>

              <Link
                href={`/receipt?order=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`}
                target="_blank"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E9D9DE] bg-white px-4 py-3 text-center text-sm font-semibold text-[#532735] transition-all hover:border-[#A56A78] hover:bg-[#FAF5F6] sm:w-auto sm:px-5 sm:text-xs"
              >
                <FileText size={15} className="text-[#A56A78]" />
                <span>
                  <span className="block">View receipt</span>
                  <span className="block font-arabic text-[10px] font-medium" dir="rtl">عرض الإيصال</span>
                </span>
              </Link>
            </div>

          </div>
        )}

        {/* Empty State when order is not found */}
        {orderNumber && !order && (
          <div className="mx-auto max-w-xl space-y-4 rounded-3xl border border-[#E9D9DE] bg-white p-5 text-center shadow-[0_16px_40px_rgba(83,39,53,0.06)] sm:p-12">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertCircle size={24} />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-serif text-2xl font-bold text-[#532735]">
                Order not found / لم يتم العثور على الطلب
              </h2>
              <p className="text-xs text-[#80606B] leading-relaxed">
                We could not find this order. Check the order number and phone number, then try again.
                <span className="mt-1 block font-arabic" dir="rtl">لم نجد هذا الطلب. تأكدي من رقم الطلب ورقم الموبايل ثم حاولي مرة أخرى.</span>
              </p>
            </div>
            <div className="pt-2">
              <a
                href={whatsappInquiryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#20ba59] sm:w-auto sm:text-xs"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0 fill-current" />
                <span>
                  <span className="block">Chat on WhatsApp</span>
                  <span className="block font-arabic text-[10px] font-medium" dir="rtl">كلمينا على واتساب</span>
                </span>
              </a>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
