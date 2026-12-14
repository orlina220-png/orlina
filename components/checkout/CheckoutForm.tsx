'use client';
import { useReturnsPolicy } from '@/lib/returns-policy-context';
import { WHATSAPP_CHECKOUT_SUBMIT_CONSENT } from '@/lib/whatsapp';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CartOfferSummary } from '@/components/cart/CartOfferSummary';
import { useCart } from '@/lib/cart-context';
import { useLocale } from '@/lib/locale-context';
import { formatEgp, roundEgp } from '@/lib/money';
import { isValidEgyptianPhone } from '@/lib/phone';
import { startNavigationProgress } from '@/lib/navigation-progress';
import { getOfficialInstaPayPaymentLink } from '@/lib/instapay-payment-link';
import { MAX_PAYMENT_PROOF_FILE_SIZE_BYTES, preparePaymentProofFile } from '@/lib/payment-proof-upload';
import { productColorSwatchStyle } from '@/lib/product-colors';
import { trackAddPaymentInfo, trackInitiateCheckout, trackServerConfirmedEvent, type TrackedCartLine } from '@/lib/analytics/meta-events';
import type { MetaPaymentMethod } from '@/lib/analytics/meta-config';
import Link from '@/components/ui/IntentLink';
import {
  CreditCard,
  Banknote,
  Smartphone,
  CloudUpload,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Lock,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Truck,
  Clock3,
  Trash2,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ShippingGovernorateSelect, ShippingDeliveryCard, getDeliveryTime } from './ShippingGovernorateSelect';
import { requiresShippingPrepayment } from '@/lib/shipping-prepayment';

interface Governorate {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  shippingFee: number;
  estimatedDaysEn?: string | null;
  estimatedDaysAr?: string | null;
  isActive: boolean;
  requiresShippingPrepayment?: boolean | null;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes === 0) return '';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

interface CheckoutFormProps {
  governorates: Governorate[];
  settings?: Record<string, string>;
  whatsAppEnabled?: boolean;
}

const subscribeToHydration = () => () => {};
const isClient = () => true;
const isServer = () => false;

export function CheckoutPageTitle() {
  const { t, isRtl } = useLocale();
  return <span dir={isRtl ? 'rtl' : 'ltr'}>{t.checkout.title}</span>;
}

export function CheckoutPageDescription() {
  const { t, isRtl } = useLocale();
  return <span dir={isRtl ? 'rtl' : 'ltr'}>{t.checkout.description}</span>;
}

export function CheckoutSecureLabel() {
  const { isRtl } = useLocale();
  return <span dir={isRtl ? 'rtl' : 'ltr'}>{isRtl ? 'دفع آمن' : 'Secure checkout'}</span>;
}

export function CheckoutForm({ governorates, settings = {}, whatsAppEnabled = false }: CheckoutFormProps) {
  const router = useRouter();
  const { items, subtotal, baseSubtotal, lineSubtotals, clearCart, isPricing, pricingError, refreshPricing } = useCart();
  const { t, isRtl } = useLocale();
  const returnsCopy = useReturnsPolicy();

  // Form State
  const [fullName, setFullName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [governorateCode, setGovernorateCode] = useState(governorates.find(gov => gov.isActive)?.code ?? '');
  const [city, setCity] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [buildingDetails, setBuildingDetails] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [transferFromName, setTransferFromName] = useState('');
  const [transferFromAccount, setTransferFromAccount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'INSTAPAY' | 'WALLET'>('COD');
  const [codTransferMethod, setCodTransferMethod] = useState<'INSTAPAY' | 'WALLET'>('INSTAPAY');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const isMounted = useSyncExternalStore(subscribeToHydration, isClient, isServer);
  const [activeCheckoutStep, setActiveCheckoutStep] = useState(1);

  // ---- Meta tracking (product totals after offers, shipping excluded) ----
  const trackedCartLines = (): TrackedCartLine[] => items.map((it) => ({
    colorVariantId: it.colorVariantId,
    quantity: it.quantity,
    unitPrice: (lineSubtotals[it.colorVariantId] ?? it.unitPrice * it.quantity) / it.quantity,
  }));

  // InitiateCheckout once per checkout visit, after the bag is loaded and prices are verified.
  const initiateCheckoutSent = useRef(false);
  useEffect(() => {
    if (initiateCheckoutSent.current || items.length === 0 || isPricing || pricingError) return;
    initiateCheckoutSent.current = true;
    trackInitiateCheckout(trackedCartLines(), subtotal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isPricing, pricingError, subtotal]);

  // AddPaymentInfo once per payment method: COD when chosen or submitted, transfers when the receipt uploads.
  const paymentInfoSent = useRef(new Set<MetaPaymentMethod>());
  const reportPaymentInfo = (method: MetaPaymentMethod) => {
    if (paymentInfoSent.current.has(method) || items.length === 0) return;
    paymentInfoSent.current.add(method);
    trackAddPaymentInfo(trackedCartLines(), subtotal, method);
  };

  const handleSelectPaymentMethod = (method: 'COD' | 'INSTAPAY' | 'WALLET', autoClose = true) => {
    setPaymentMethod(method);
    if (method === 'COD') reportPaymentInfo('COD');
    // Auto return to checkout page after brief selection confirmation
    if (autoClose && typeof window !== 'undefined') {
      window.setTimeout(() => {
        setIsPaymentModalOpen(false);
      }, 180);
    }
  };

  useEffect(() => {
    if (!isPaymentModalOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPaymentModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPaymentModalOpen]);

  // Proof Upload State
  const [proof, setProof] = useState<{
    details: string;
    file?: File;
    preview?: string;
    token?: string;
    pending?: boolean;
    error?: string;
  } | null>(null);
  const proofRequest = useRef<AbortController | null>(null);

  // Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Synchronous guard: a fast double tap must never send two orders (or two Purchases).
  const submitInFlight = useRef(false);
  const checkoutAttempt = useRef<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedPaymentDetail, setCopiedPaymentDetail] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const selectedGov = governorates.find(gov => gov.code === governorateCode && gov.isActive) ?? governorates.find(gov => gov.isActive);
  const shippingFee = selectedGov?.shippingFee ?? 0;
  const finalTotal = roundEgp(subtotal + shippingFee);

  // COD normally needs no transfer, but some governorates require the delivery fee in advance.
  const codShippingPrepay = requiresShippingPrepayment(selectedGov, 'COD');
  const isShippingPrepay = paymentMethod === 'COD' && codShippingPrepay;
  const requiresUpfrontTransfer = paymentMethod !== 'COD' || isShippingPrepay;
  const requiredUpfrontAmount = paymentMethod !== 'COD' ? finalTotal : isShippingPrepay ? shippingFee : 0;
  const instapayAccount = settings.instapay_account || 'orlina.boutique@instapay';
  const instapayName = settings.instapay_name || 'ORLINA Luxury Store';
  const instapayPaymentLink = getOfficialInstaPayPaymentLink(settings.instapay_payment_link);
  const walletNumber = settings.wallet_number || '01001234567';
  const walletName = settings.wallet_name || 'Vodafone Cash / ORLINA';
  const transferChannel = isShippingPrepay ? codTransferMethod : paymentMethod;
  const proofDetails = requiresUpfrontTransfer ? JSON.stringify([
    selectedGov?.code, paymentMethod, transferChannel, requiredUpfrontAmount,
    transferChannel === 'INSTAPAY' ? [instapayAccount, instapayPaymentLink] : walletNumber,
  ]) : '';
  const currentProof = proof?.details === proofDetails ? proof : null;
  const proofPreview = currentProof?.preview;
  const proofUploadToken = currentProof?.token;
  const uploadedFileMeta = currentProof?.file;
  const isUploadingProof = Boolean(currentProof?.pending);
  const uploadError = currentProof?.error;

  useEffect(() => () => proofRequest.current?.abort(), [proofDetails]);
  useEffect(() => () => {
    if (proof?.preview) URL.revokeObjectURL(proof.preview);
  }, [proof?.preview]);

  const handleRemoveProof = () => {
    proofRequest.current?.abort();
    setProof(null);
  };

  const selectedGovName = isRtl ? selectedGov?.nameAr : selectedGov?.nameEn;
  const cashDueAfterPrepay = roundEgp(Math.max(0, finalTotal - shippingFee));
  const codDescription = codShippingPrepay
    ? (isRtl ? 'حوّل مصاريف الشحن الآن وارفع صورة التحويل، وادفع باقي المبلغ نقدًا عند الاستلام.' : 'Transfer the delivery fee now and upload the receipt, then pay the rest in cash on delivery.')
    : t.checkout.codDesc;
  const remainingDueOnDelivery = roundEgp(Math.max(
    0,
    finalTotal - (proofUploadToken ? requiredUpfrontAmount : 0),
  ));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !proofDetails || submitInFlight.current) return;
    proofRequest.current?.abort();

    if (file.size > MAX_PAYMENT_PROOF_FILE_SIZE_BYTES) {
      setProof({ details: proofDetails, error: isRtl ? 'حجم الصورة يتجاوز الحد الأقصى ٢٥ ميجابايت.' : 'Screenshot exceeds the 25MB maximum size limit.' });
      return;
    }

    const controller = new AbortController();
    proofRequest.current = controller;
    const upload = { details: proofDetails, file, preview: URL.createObjectURL(file) };
    controller.signal.addEventListener('abort', () => {
      setProof(current => current?.pending && current.preview === upload.preview ? null : current);
    }, { once: true });
    setProof({ ...upload, pending: true });

    try {
      const uploadFile = await preparePaymentProofFile(file);
      if (controller.signal.aborted) return;
      const formData = new FormData();
      formData.append('file', uploadFile);
      const res = await fetch('/api/proof/upload', { method: 'POST', body: formData, signal: controller.signal });
      const data = await res.json().catch(() => null) as { error?: string; uploadToken?: string } | null;
      if (!res.ok) throw new Error(data?.error || 'Failed to upload screenshot');
      if (!data?.uploadToken) throw new Error('The upload server returned an invalid response.');
      if (controller.signal.aborted) return;
      setProof({ ...upload, token: data.uploadToken });
      reportPaymentInfo(paymentMethod);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const message = err instanceof TypeError
        ? (isRtl ? 'تعذر الاتصال بخادم رفع الصور. تحققي من اتصال الإنترنت وحاولي مرة أخرى.' : 'Could not reach the upload server. Check your connection and try again.')
        : err instanceof Error
          ? err.message
          : (isRtl ? 'حدث خطأ أثناء رفع الصورة.' : 'An error occurred while uploading the screenshot.');
      setProof({ ...upload, error: message });
    } finally {
      if (proofRequest.current === controller) proofRequest.current = null;
    }
  };

  // Submit Order
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlight.current || isUploadingProof) return;
    setFormError(null);

    // Form Validations
    if (!fullName.trim() || fullName.trim().length < 3) {
      setFormError(isRtl ? 'يرجى إدخال الاسم بالكامل' : 'Please enter your full name');
      return;
    }

    if (!isValidEgyptianPhone(primaryPhone)) {
      setFormError(t.checkout.phoneInvalid);
      return;
    }

    if (secondaryPhone.trim() && !isValidEgyptianPhone(secondaryPhone)) {
      setFormError(isRtl ? 'يرجى إدخال رقم هاتف ثانوي صحيح.' : 'Please enter a valid secondary phone number.');
      return;
    }

    if (!selectedGov) {
      setFormError(isRtl ? 'يرجى اختيار المحافظة.' : 'Please select a governorate.');
      return;
    }

    if (city.trim().length < 2) {
      setFormError(isRtl ? 'يرجى إدخال المدينة أو المنطقة.' : 'Please enter your city or district.');
      return;
    }

    if (!streetAddress.trim() || streetAddress.trim().length < 5) {
      setFormError(isRtl ? 'يرجى إدخال تفاصيل العنوان والشارع' : 'Please provide your full street address');
      return;
    }

    if (buildingDetails.trim().length < 2) {
      setFormError(isRtl ? 'يرجى إدخال رقم العمارة والطابق والشقة.' : 'Please enter your building, floor, and apartment details.');
      return;
    }

    if (requiresUpfrontTransfer) {
      if (transferFromName.trim().length < 2) {
        setFormError(isRtl ? 'يرجى إدخال اسم صاحب الحساب الذي تم التحويل منه.' : 'Please enter the name on the sending account.');
        return;
      }

      if (transferFromAccount.trim().length < 5) {
        setFormError(isRtl ? 'يرجى إدخال رقم الحساب أو المحفظة التي تم التحويل منها.' : 'Please enter the sending account or wallet number.');
        return;
      }

      if (!proofUploadToken) {
        setFormError(t.checkout.proofRequired);
        return;
      }
    }

    if (items.length === 0) {
      setFormError(t.cart.empty);
      return;
    }

    if (isPricing || pricingError) { setFormError(isRtl ? 'تحقق من الأسعار قبل إرسال الطلب.' : 'Wait for prices to be verified before placing your order.'); return; }

    submitInFlight.current = true;
    if (paymentMethod === 'COD') reportPaymentInfo('COD');
    setIsSubmitting(true);

    try {
      const payload = {
        expectedSubtotal: subtotal,
        expectedShippingFee: shippingFee,
        expectedShippingPrepayment: isShippingPrepay,
        fullName,
        primaryPhone,
        secondaryPhone: secondaryPhone.trim() || undefined,
        governorateCode: selectedGov.code,
        city: city.trim() || undefined,
        streetAddress,
        buildingDetails: buildingDetails.trim() || undefined,
        deliveryNotes: deliveryNotes.trim() || undefined,
        transferFromName: requiresUpfrontTransfer ? transferFromName.trim() : undefined,
        transferFromAccount: requiresUpfrontTransfer ? transferFromAccount.trim() : undefined,
        paymentMethod,
        proofUploadToken: requiresUpfrontTransfer ? proofUploadToken || undefined : undefined,
        items: items.map((it) => ({
          productId: it.productId,
          colorVariantId: it.colorVariantId,
          quantity: it.quantity,
        })),
      };

      // A lost response can follow a successful commit. Keep the key even if the shopper
      // edits the form before retrying, so the server can return the original order.
      checkoutAttempt.current ??= crypto.randomUUID();

      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, idempotencyKey: checkoutAttempt.current,
          ...(whatsAppEnabled && { whatsAppConsent: WHATSAPP_CHECKOUT_SUBMIT_CONSENT, preferredLanguage: isRtl ? 'ar' : 'en' }) }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.orderNumber || !data?.trackingToken) {
        const code = data?.code;
        if (code === 'PRICE_CHANGED' || code === 'OUT_OF_STOCK') refreshPricing();
        if (code === 'SHIPPING_CHANGED' || code === 'SHIPPING_PREPAYMENT_REQUIRED') router.refresh();
        if (code === 'PROOF_UNAVAILABLE') handleRemoveProof();
        throw new Error(data?.error || (isRtl ? 'تعذر إرسال الطلب. يرجى المحاولة مرة أخرى.' : 'Could not place the order. Please try again.'));
      }

      // Order created successfully. Repeat the server's Purchase in the browser with the same
      // event ID (Meta deduplicates the pair); only sent for newly created orders.
      trackServerConfirmedEvent(data.metaPurchase);
      // Clear guest cart and redirect
      clearCart();
      const confirmationHref = `/order-confirmation?order=${data.orderNumber}&token=${data.trackingToken}`;
      startNavigationProgress(confirmationHref);
      router.push(confirmationHref);
      // Drop this browser's cached copies of product/shop pages so the new stock shows right away.
      router.refresh();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'An error occurred during order submission.');
      submitInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const submitDisabled = !selectedGov || items.length === 0 || isSubmitting || isPricing || Boolean(pricingError) || isUploadingProof || (requiresUpfrontTransfer && !proofUploadToken);
  const copyPaymentDetail = async (label: string, value: string) => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedPaymentDetail(label);
      window.setTimeout(() => setCopiedPaymentDetail(null), 1800);
    } catch {
      setCopyError(isRtl ? 'تعذر النسخ تلقائياً. حددي الرقم وانسخيه.' : 'Could not copy automatically. Select and copy the detail instead.');
    }
  };

  const paymentModalContent = (
    <div
      id="paymentMethodFullPage"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'اختيار طريقة الدفع' : 'Payment Method'}
      className={`payment-method-full-page ${isPaymentModalOpen ? 'is-open' : ''}`}
    >
      {/* Top Navigation Bar */}
      <header className="w-full bg-white border-b border-[#eef2f6] px-4 sm:px-8 py-3.5 sticky top-0 z-10 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(false)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] font-semibold text-xs active:scale-95 transition-all"
            aria-label={isRtl ? 'العودة لصفحة الطلب' : 'Back to checkout'}
            title={isRtl ? 'العودة لصفحة الطلب' : 'Back to checkout'}
          >
            <ChevronLeft size={18} className="rtl:rotate-180" />
            <span>{isRtl ? 'رجوع' : 'Back'}</span>
          </button>

          <h2 className="text-base sm:text-lg font-bold text-[#1e293b] font-sans">
            {isRtl ? 'طريقة الدفع' : 'Payment Method'}
          </h2>

          <div className="flex items-center gap-1.5 text-[11px] text-[#059669] font-bold bg-[#ecfdf5] border border-[#d1fae5] px-2.5 py-1 rounded-full shadow-2xs">
            <Lock size={12} />
            <span>{isRtl ? 'دفع آمن' : 'Secure'}</span>
          </div>
        </div>
      </header>

      {/* Main Full Page Body */}
      <div className="max-w-xl mx-auto w-full flex-1 flex flex-col justify-between p-4 sm:p-8 space-y-6">
        <div>
          {/* Intro heading */}
          <div className="text-center sm:text-start pt-2 mb-6">
            <h3 className="text-xl sm:text-2xl font-bold text-[#1e293b] font-serif">
              {isRtl ? 'اختاري طريقة الدفع المناسبة' : 'Select your payment method'}
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              {codShippingPrepay && paymentMethod === 'COD'
                ? (isRtl ? 'اختاري قناة تحويل عربون الشحن، ثم اضغطي متابعة.' : 'Choose the delivery deposit transfer channel, then tap Continue.')
                : (isRtl ? 'اضغطي على الطريقة وسيتم تفعيلها والعودة تلقائياً لصفحة الطلب' : 'Tap any method to select it and automatically return to your order')}
            </p>
          </div>

          {/* Payment Methods Cards List */}
          <div className="space-y-3.5">
            {/* Cash on Delivery */}
            <div
              role="button"
              tabIndex={0}
              className={`payment-method-card ${paymentMethod === 'COD' ? 'is-active' : ''}`}
              onClick={() => handleSelectPaymentMethod('COD', !codShippingPrepay)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectPaymentMethod('COD', !codShippingPrepay);
                }
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#f7eef2] border border-[#eadce1] flex items-center justify-center text-[#532735] shrink-0 shadow-sm">
                  <Banknote size={24} strokeWidth={1.8} />
                </div>
                <div className="min-w-0 text-start">
                  <h4 className="text-sm sm:text-base font-bold text-[#1e293b]">
                    {t.checkout.cod}
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {codDescription}
                  </p>
                  {codShippingPrepay && (
                    <p className="checkout-prepay-inline-note">
                      <Truck size={12} aria-hidden="true" />
                      {isRtl
                        ? `يلزم تحويل مصاريف الشحن (${formatEgp(shippingFee, 'ar')}) مقدمًا لمحافظة ${selectedGovName}`
                        : `Delivery fee (${formatEgp(shippingFee, 'en')}) is paid in advance for ${selectedGovName}`}
                    </p>
                  )}
                </div>
              </div>

              <div className="payment-method-radio-indicator">
                <div className="payment-method-radio-dot" />
              </div>
            </div>

            {codShippingPrepay && paymentMethod === 'COD' && (
              <div className="cod-deposit-panel">
                <div className="cod-deposit-heading">
                  <span className="cod-deposit-icon"><Truck size={18} aria-hidden="true" /></span>
                  <div>
                    <span className="cod-deposit-eyebrow">{isRtl ? 'عربون التوصيل' : 'DELIVERY DEPOSIT'}</span>
                    <h4>
                    {isRtl ? 'اختاري طريقة تحويل عربون التوصيل' : 'Choose how to transfer the delivery deposit'}
                    </h4>
                    <p>
                      {isRtl ? 'الاختيار هنا يخص عربون الشحن فقط، وباقي المبلغ يُدفع عند الاستلام.' : 'This choice is only for the delivery fee; the remaining balance is paid on delivery.'}
                    </p>
                  </div>
                </div>

                <div className="cod-deposit-channels">
                  {(['INSTAPAY', 'WALLET'] as const).map(method => (
                    <button
                      key={method}
                      type="button"
                      aria-pressed={codTransferMethod === method}
                      onClick={() => setCodTransferMethod(method)}
                      className={`cod-deposit-channel ${
                        codTransferMethod === method
                          ? 'is-selected'
                          : ''
                      }`}
                    >
                      <span className="cod-deposit-channel-icon">
                        {method === 'INSTAPAY' ? <CreditCard size={18} /> : <Smartphone size={18} />}
                      </span>
                      <strong>
                        {method === 'INSTAPAY' ? 'InstaPay' : (isRtl ? 'محفظة إلكترونية' : 'Mobile Wallet')}
                      </strong>
                      <span>
                        {method === 'INSTAPAY'
                          ? (isRtl ? 'تحويل فوري عبر IPN' : 'Instant IPN transfer')
                          : (isRtl ? 'تحويل إلى رقم المحفظة' : 'Transfer to wallet number')}
                      </span>
                      <i aria-hidden="true" />
                    </button>
                  ))}
                </div>

                {codTransferMethod === 'INSTAPAY' ? (
                  <div className="checkout-transfer-method">
                    <div className="checkout-transfer-method-heading">
                      <span className="checkout-transfer-method-icon p-1 bg-white border border-[#e2e8f0]">
                        <Image src="/brand/instapay-badge.png" alt="InstaPay" width={24} height={24} className="w-5 h-5 object-contain" />
                      </span>
                      <div><strong>InstaPay</strong><span>{isRtl ? 'بيانات الحساب' : 'TRANSFER DETAILS'}</span></div>
                    </div>
                    <p className="checkout-transfer-method-description">
                      {isRtl ? 'حوّل مصاريف الشحن إلى عنوان إنستاباي أدناه.' : 'Transfer the delivery fee to the InstaPay address below.'}
                    </p>
                    <div className="checkout-transfer-detail">
                      <div><span>InstaPay IPA</span><strong className="select-all" dir="ltr">{instapayAccount}</strong><small>{instapayName}</small></div>
                      <button
                        type="button"
                        onClick={() => copyPaymentDetail('instapay', instapayAccount)}
                        className={`checkout-copy-button ${copiedPaymentDetail === 'instapay' ? 'bg-[#ecfdf5]! border-[#10b981]! text-[#047857]!' : ''}`}
                      >
                        {copiedPaymentDetail === 'instapay' ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedPaymentDetail === 'instapay' ? (isRtl ? 'تم النسخ بنجاح' : 'Copied!') : (isRtl ? 'نسخ' : 'Copy')}</span>
                      </button>
                    </div>
                    <a href={instapayPaymentLink || 'https://www.instapay.eg/?lang=en'} target="_blank" rel="noopener noreferrer" className="checkout-transfer-link">
                      <ExternalLink size={15} />
                      {instapayPaymentLink
                        ? (isRtl ? 'فتح رابط الدفع في InstaPay' : 'Open InstaPay payment link')
                        : (isRtl ? 'فتح موقع إنستاباي' : 'Open official InstaPay site')}
                    </a>
                  </div>
                ) : (
                  <div className="checkout-transfer-method">
                    <div className="checkout-transfer-method-heading">
                      <span className="checkout-transfer-method-icon"><Smartphone size={15} /></span>
                      <div><strong>{isRtl ? 'محفظة إلكترونية' : 'Mobile wallet'}</strong><span>{isRtl ? 'بيانات الحساب' : 'TRANSFER DETAILS'}</span></div>
                    </div>
                    <p className="checkout-transfer-method-description">
                      {isRtl ? 'حوّل مصاريف الشحن إلى رقم المحفظة أدناه.' : 'Transfer the delivery fee to the wallet number below.'}
                    </p>
                    <div className="checkout-transfer-detail">
                      <div><span>{isRtl ? 'رقم المحفظة' : 'Wallet number'}</span><strong className="select-all" dir="ltr">{walletNumber}</strong><small>{walletName}</small></div>
                      <button
                        type="button"
                        onClick={() => copyPaymentDetail('wallet', walletNumber)}
                        className={`checkout-copy-button ${copiedPaymentDetail === 'wallet' ? 'bg-[#ecfdf5]! border-[#10b981]! text-[#047857]!' : ''}`}
                      >
                        {copiedPaymentDetail === 'wallet' ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedPaymentDetail === 'wallet' ? (isRtl ? 'تم النسخ بنجاح' : 'Copied!') : (isRtl ? 'نسخ' : 'Copy')}</span>
                      </button>
                    </div>
                  </div>
                )}
                {copyError && <p role="status" className="text-[11px] text-red-700">{copyError}</p>}
              </div>
            )}

            {/* 1. InstaPay */}
            <div
              role="button"
              tabIndex={0}
              className={`payment-method-card ${paymentMethod === 'INSTAPAY' ? 'is-active' : ''}`}
              onClick={() => handleSelectPaymentMethod('INSTAPAY')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectPaymentMethod('INSTAPAY');
                }
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#ffffff] border border-[#e2e8f0] p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                  <Image
                    src="/brand/instapay-badge.png"
                    alt="InstaPay"
                    width={46}
                    height={46}
                    className="w-10 h-10 object-contain"
                  />
                </div>
                <div className="min-w-0 text-start">
                  <h4 className="text-sm sm:text-base font-bold text-[#1e293b]">
                    {isRtl ? 'إنستاباي (InstaPay IPN)' : 'InstaPay'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5 truncate max-w-[220px] sm:max-w-[290px]">
                    {instapayAccount ? `${instapayAccount} · ${isRtl ? 'تحويل بنكي فوري' : 'Instant IPN'}` : (isRtl ? 'تحويل بنكي لحظي من أي بنك أو محفظة' : 'Instant transfer via IPN address')}
                  </p>
                </div>
              </div>

              <div className="payment-method-radio-indicator">
                <div className="payment-method-radio-dot" />
              </div>
            </div>

            {/* 3. Mobile Wallet */}
            <div
              role="button"
              tabIndex={0}
              className={`payment-method-card ${paymentMethod === 'WALLET' ? 'is-active' : ''}`}
              onClick={() => handleSelectPaymentMethod('WALLET')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectPaymentMethod('WALLET');
                }
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#eff6ff] border border-[#dbeafe] flex items-center justify-center text-[#2563eb] shrink-0 shadow-sm">
                  <Smartphone size={24} strokeWidth={1.8} />
                </div>
                <div className="min-w-0 text-start">
                  <h4 className="text-sm sm:text-base font-bold text-[#1e293b]">
                    {isRtl ? 'المحافظ الإلكترونية' : 'Mobile Wallets'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-0.5 truncate max-w-[220px] sm:max-w-[290px]">
                    {walletNumber ? `${walletNumber} · ${isRtl ? 'فودافون كاش والمحافظ' : 'Vodafone Cash & Wallets'}` : (isRtl ? 'فودافون كاش، اتصالات، أورنج، وي' : 'Vodafone Cash, Orange, Etisalat, WE')}
                  </p>
                </div>
              </div>

              <div className="payment-method-radio-indicator">
                <div className="payment-method-radio-dot" />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Section: Summary & Action (Matching Reference Screenshot) */}
        <div className="space-y-4 pt-4 border-t border-[#eef2f6]">
          {/* Payment breakdown matching the selected method */}
          <div className="checkout-transfer-amount !py-4.5 !px-5 !rounded-2xl">
            <div>
              <span>{isShippingPrepay ? (isRtl ? 'مصاريف الشحن المطلوب تحويلها' : 'Delivery fee to transfer') : paymentMethod === 'COD' ? t.checkout.totalAmount : isRtl ? 'المبلغ المطلوب تحويله' : 'Amount to Transfer'}</span>
              <small className="checkout-transfer-amount-hint !text-[10px]">
                {isShippingPrepay
                  ? (isRtl ? `والباقي ${formatEgp(cashDueAfterPrepay, 'ar')} نقدًا عند الاستلام` : `Then ${formatEgp(cashDueAfterPrepay, 'en')} in cash on delivery`)
                  : paymentMethod === 'COD'
                  ? t.checkout.codDesc
                  : isRtl ? 'إجمالي الطلب كاملاً مع الشحن' : 'Full order total including delivery'}
              </small>
            </div>
            <strong className="!text-xl sm:!text-2xl">
              {formatEgp(isShippingPrepay ? shippingFee : finalTotal, isRtl ? 'ar' : 'en')}
            </strong>
          </div>

          {/* Financial breakdown rows */}
          <div className="px-2 space-y-1.5 text-xs text-gray-600">
            <div className="flex justify-between">
              <span>{isRtl ? 'تكلفة الشحن' : 'Shipping fee'}</span>
              <span className="font-semibold">{formatEgp(shippingFee, isRtl ? 'ar' : 'en')}</span>
            </div>
            <div className="flex justify-between font-bold text-[#1e293b] pt-1 border-t border-gray-200">
              <span>{isRtl ? 'إجمالي الطلب' : 'Total'}</span>
              <span>{formatEgp(finalTotal, isRtl ? 'ar' : 'en')}</span>
            </div>
          </div>

          {/* Confirm / Continue Button (Matching Pay button in reference image) */}
          <button
            type="button"
            onClick={() => setIsPaymentModalOpen(false)}
            className="w-full py-4 rounded-2xl bg-[#1e293b] text-white font-bold text-xs uppercase tracking-wider shadow-lg hover:bg-black active:scale-[0.98] transition-all"
          >
            {isRtl ? 'تأكيد طريقة الدفع والعودة للطلب' : 'Confirm & Return to Checkout'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <form noValidate onSubmit={handleSubmit} className="checkout-form grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-11">
      <nav className="checkout-progress lg:col-span-12" aria-label={isRtl ? 'خطوات إتمام الطلب' : 'Checkout steps'}>
        <a
          href="#checkout-customer-info"
          className={`checkout-progress-step${activeCheckoutStep === 1 ? ' is-current' : ''}`}
          aria-current={activeCheckoutStep === 1 ? 'step' : undefined}
          onClick={() => setActiveCheckoutStep(1)}
        >
          <span>01</span>
          <b>{t.checkout.customerInfo}</b>
        </a>
        <i aria-hidden="true" />
        <a
          href="#checkout-shipping"
          className={`checkout-progress-step${activeCheckoutStep === 2 ? ' is-current' : ''}`}
          aria-current={activeCheckoutStep === 2 ? 'step' : undefined}
          onClick={() => setActiveCheckoutStep(2)}
        >
          <span>02</span>
          <b>{t.checkout.shippingAddress}</b>
        </a>
        <i aria-hidden="true" />
        <a
          href="#checkout-payment"
          className={`checkout-progress-step${activeCheckoutStep === 3 ? ' is-current' : ''}`}
          aria-current={activeCheckoutStep === 3 ? 'step' : undefined}
          onClick={() => setActiveCheckoutStep(3)}
        >
          <span>03</span>
          <b>{t.checkout.paymentMethod}</b>
        </a>
      </nav>
      
      {/* LEFT COLUMN: Customer & Delivery Details */}
      <div className="lg:col-span-7 space-y-6 xl:space-y-7">
        
        {/* Customer Information Card */}
        <div id="checkout-customer-info" className="checkout-card bg-[#FFFFFF] p-6 sm:p-8 rounded-xl border border-[#E9D9DE] shadow-boutique">
          <h2 className="checkout-section-heading font-serif text-xl font-bold text-[#532735] mb-6 flex items-center gap-3">
            <span className="checkout-step-number">01</span>
            <span>{t.checkout.customerInfo}</span>
          </h2>

          <div className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                {t.checkout.fullName} *
              </label>
              <input
                type="text"
                id="fullName"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isRtl ? 'مثال: نورهان أحمد' : 'e.g. Nourhan Ahmed'}
                className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm"
              />
            </div>

            {/* Phones */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.primaryPhone} *
                </label>
                <input
                  type="tel"
                  id="primaryPhone"
                  required
                  value={primaryPhone}
                  onChange={(e) => setPrimaryPhone(e.target.value)}
                  placeholder={t.checkout.primaryPhonePlaceholder}
                  dir="ltr"
                  className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.secondaryPhone}
                </label>
                <input
                  type="tel"
                  value={secondaryPhone}
                  onChange={(e) => setSecondaryPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  dir="ltr"
                  className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm font-mono"
                />
              </div>
            </div>

          </div>
        </div>

        {/* Shipping Destination Card (27 Egyptian Governorates) */}
        <div id="checkout-shipping" className="checkout-card bg-[#FFFFFF] p-6 sm:p-8 rounded-xl border border-[#E9D9DE] shadow-boutique">
          <h2 className="checkout-section-heading font-serif text-xl font-bold text-[#532735] mb-6 flex items-center gap-3">
            <span className="checkout-step-number">02</span>
            <span>{t.checkout.shippingAddress}</span>
          </h2>

          <div className="space-y-4">
            {/* Governorate and City selection with responsive Estimated Delivery order */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="order-1 sm:order-1 sm:col-span-1">
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.governorate} *
                </label>
                <ShippingGovernorateSelect
                  governorates={governorates}
                  value={governorateCode}
                  onChange={(code) => setGovernorateCode(code)}
                  isRtl={isRtl}
                  showDetailsPill={false}
                />
              </div>

              {/* Luxury Shipping & Delivery Window Banner - On mobile: positioned directly under Governorate (order-2) and above City (order-3); on desktop: spans 2 cols below both (sm:order-3 sm:col-span-2) */}
              <div className="order-2 sm:order-3 sm:col-span-2">
                <ShippingDeliveryCard governorate={selectedGov} isRtl={isRtl} />
                {isShippingPrepay && (
                  <a href="#checkout-payment" className="checkout-prepay-notice" onClick={() => setActiveCheckoutStep(3)}>
                    <span className="checkout-prepay-notice-icon" aria-hidden="true"><Lock size={15} /></span>
                    <span>
                      <strong>{isRtl ? 'مصاريف الشحن تُدفع مقدمًا' : 'Delivery fee paid in advance'}</strong>
                      <small>
                        {isRtl
                          ? `للتوصيل إلى ${selectedGovName} يجب تحويل ${formatEgp(shippingFee, 'ar')} ورفع صورة التحويل في خطوة الدفع قبل تأكيد الطلب.`
                          : `For delivery to ${selectedGovName}, transfer ${formatEgp(shippingFee, 'en')} and upload the receipt in the payment step before placing the order.`}
                      </small>
                    </span>
                    <ChevronRight size={15} className="rtl:rotate-180" aria-hidden="true" />
                  </a>
                )}
              </div>

              <div className="order-3 sm:order-2 sm:col-span-1">
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.city} *
                </label>
                <input
                  type="text"
                  id="city"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={isRtl ? 'مثال: التجمع الخامس، المعادي، سموحة...' : 'e.g. New Cairo, Maadi, Smouha...'}
                  className="w-full h-[52px] px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm"
                />
              </div>
            </div>

            {/* Street Address */}
            <div>
              <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                {t.checkout.streetAddress} *
              </label>
              <input
                type="text"
                id="streetAddress"
                required
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder={isRtl ? 'اسم الشارع، رقم العقار، علامة مميزة' : 'Street name, building number, landmark'}
                className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm"
              />
            </div>

            {/* Building & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.buildingDetails} *
                </label>
                <input
                  type="text"
                  id="buildingDetails"
                  required
                  value={buildingDetails}
                  onChange={(e) => setBuildingDetails(e.target.value)}
                  placeholder={isRtl ? 'العمارة، الدور، الشقة' : 'Building, Floor, Apt'}
                  className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#532735] uppercase tracking-wider mb-1.5">
                  {t.checkout.deliveryNotes}
                </label>
                <input
                  type="text"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder={isRtl ? 'ملاحظات لمندوب التوصيل' : 'Instructions for courier'}
                  className="w-full px-4 py-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/50 text-[#532735] focus:bg-[#FFFFFF] focus:outline-none focus:border-[#A56A78] transition-all text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Payment Method Card (Q14: COD, InstaPay, Mobile Wallet) */}
        <div id="checkout-payment" className="checkout-card checkout-payment-card bg-[#FFFFFF] p-6 sm:p-8 rounded-xl border border-[#E9D9DE] shadow-boutique">
          <h2 className="checkout-section-heading font-serif text-xl font-bold text-[#532735] mb-6 flex items-center gap-3">
            <span className="checkout-step-number">03</span>
            <span>{t.checkout.paymentMethod}</span>
          </h2>

          {/* Primary form radio inputs for reliable checkout form posting & tests */}
          <div className="sr-only" aria-hidden="true">
            {(['COD', 'INSTAPAY', 'WALLET'] as const).map((method) => (
              <input
                key={method}
                type="radio"
                name="paymentMethod"
                value={method}
                checked={paymentMethod === method}
                onChange={() => handleSelectPaymentMethod(method)}
                aria-label={t.checkout[method === 'COD' ? 'cod' : method === 'INSTAPAY' ? 'instapay' : 'wallet']}
              />
            ))}
          </div>

          {/* Prominent Active Payment Method Card on Checkout Page */}
          <div
            className="checkout-selected-method-card mb-6 cursor-pointer hover:border-[#a56a78] transition-all group"
            onClick={() => setIsPaymentModalOpen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsPaymentModalOpen(true);
              }
            }}
          >
            <div className="flex items-center gap-4 min-w-0">
              {/* Branded Icon Container */}
              {paymentMethod === 'INSTAPAY' ? (
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#ffffff] border border-[#e2e8f0] p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                  <Image
                    src="/brand/instapay-badge.png"
                    alt="InstaPay"
                    width={46}
                    height={46}
                    className="w-10 h-10 object-contain"
                  />
                </div>
              ) : paymentMethod === 'WALLET' ? (
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#eff6ff] border border-[#dbeafe] flex items-center justify-center text-[#2563eb] shrink-0 shadow-sm">
                  <Smartphone size={26} strokeWidth={1.8} />
                </div>
              ) : (
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#f7eef2] border border-[#eadce1] flex items-center justify-center text-[#532735] shrink-0 shadow-sm">
                  <Banknote size={26} strokeWidth={1.8} />
                </div>
              )}

              {/* Title, description and payment amount */}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-sans text-base font-bold text-[#1e293b]">
                    {paymentMethod === 'COD'
                      ? t.checkout.cod
                      : paymentMethod === 'INSTAPAY'
                        ? (isRtl ? 'إنستاباي (تحويل فوري IPN)' : 'InstaPay (Instant Transfer)')
                        : (isRtl ? 'محفظة إلكترونية (فودافون كاش وغيرها)' : 'Mobile Wallets (Vodafone Cash, etc.)')}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#f1f5f9] text-[#475569] text-[10px] font-bold">
                    {isShippingPrepay
                      ? (isRtl
                        ? `الشحن مقدمًا: ${formatEgp(shippingFee, 'ar')} · ${codTransferMethod === 'INSTAPAY' ? 'إنستاباي' : 'محفظة'}`
                        : `Delivery fee upfront: ${formatEgp(shippingFee, 'en')} · ${codTransferMethod === 'INSTAPAY' ? 'InstaPay' : 'Wallet'}`)
                      : requiresUpfrontTransfer && (isRtl ? `مطلوب تحويله مقدمًا: ${formatEgp(finalTotal, 'ar')}` : `Upfront: ${formatEgp(finalTotal, 'en')}`)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {paymentMethod === 'COD'
                    ? codDescription
                    : paymentMethod === 'INSTAPAY'
                      ? t.checkout.instapayDesc
                      : t.checkout.walletDesc}
                </p>
              </div>
            </div>

            {/* Button that opens the dedicated "Payment Method" view matching reference design */}
            <button
              type="button"
              id="checkoutOpenPaymentBtn"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsPaymentModalOpen(true);
              }}
              className="checkout-open-payment-btn"
              aria-haspopup="dialog"
              aria-expanded={isPaymentModalOpen}
            >
              <CreditCard size={15} />
              <span>{isRtl ? 'تغيير طريقة الدفع' : 'Change Payment Method'}</span>
              <ChevronRight size={14} className="rtl:rotate-180" />
            </button>
          </div>

          {requiresUpfrontTransfer && (
          <div className="checkout-transfer-panel">
            <section className={`checkout-transfer-card${isShippingPrepay ? ' is-shipping-prepay' : ''}`} aria-labelledby="checkout-transfer-title">
              <header className="checkout-transfer-header">
                <span className="checkout-transfer-header-icon">{isShippingPrepay ? <Truck size={19} /> : <CreditCard size={19} />}</span>
                <div className="checkout-transfer-header-copy">
                  <span className="checkout-transfer-eyebrow">{isRtl ? 'الخطوة التالية' : 'NEXT STEP'}</span>
                  <h3 id="checkout-transfer-title">
                    {isShippingPrepay
                      ? (isRtl ? 'تحويل مصاريف الشحن مقدمًا' : 'Delivery fee in advance')
                      : (isRtl ? 'بيانات التحويل' : 'Payment transfer')}
                  </h3>
                  <p>
                    {isShippingPrepay
                      ? (isRtl
                        ? `التوصيل إلى ${selectedGovName} يتطلب تحويل مصاريف الشحن قبل تأكيد الطلب. حوّل المبلغ وارفع صورة التحويل، وباقي المبلغ يُدفع عند الاستلام.`
                        : `Delivery to ${selectedGovName} requires the delivery fee before the order is placed. Transfer it and upload the receipt; the rest is paid on delivery.`)
                      : (isRtl ? 'حوّل المبلغ وارفع الإيصال لتأكيد طلبك' : 'Complete your transfer and upload the receipt to confirm your order.')}
                  </p>
                </div>
                <span className="checkout-transfer-required"><Lock size={13} />{isRtl ? 'مطلوب' : 'REQUIRED'}</span>
              </header>

              <div className="checkout-transfer-content">
                <div className="checkout-transfer-amount">
                  <div>
                    <span>{isShippingPrepay ? (isRtl ? 'مصاريف الشحن المطلوب تحويلها' : 'DELIVERY FEE TO TRANSFER') : (isRtl ? 'المبلغ المطلوب تحويله' : 'AMOUNT TO TRANSFER')}</span>
                    <small className="checkout-transfer-amount-hint">
                      {isShippingPrepay
                        ? (isRtl ? `مصاريف الشحن فقط · والباقي ${formatEgp(cashDueAfterPrepay, 'ar')} نقدًا عند الاستلام` : `Delivery fee only · ${formatEgp(cashDueAfterPrepay, 'en')} in cash on delivery`)
                        : (isRtl ? 'إجمالي الطلب كاملاً شاملاً التوصيل' : 'Full order total including delivery')}
                    </small>
                  </div>
                  <strong>{formatEgp(requiredUpfrontAmount, isRtl ? 'ar' : 'en')}</strong>
                </div>
                
                {!isShippingPrepay && paymentMethod !== 'WALLET' && (
                  <div className="checkout-transfer-method">
                    <div className="checkout-transfer-method-heading">
                      <span className="checkout-transfer-method-icon p-1 bg-white border border-[#e2e8f0]">
                        <Image
                          src="/brand/instapay-badge.png"
                          alt="InstaPay"
                          width={24}
                          height={24}
                          className="w-5 h-5 object-contain"
                        />
                      </span>
                      <div><strong>InstaPay</strong><span>{isRtl ? 'بيانات الحساب' : 'TRANSFER DETAILS'}</span></div>
                    </div>
                    <p className="checkout-transfer-method-description">
                      {isShippingPrepay
                        ? (isRtl ? 'حوّل مصاريف الشحن إلى عنوان إنستاباي أدناه.' : 'Transfer the delivery fee to the InstaPay address below.')
                        : (isRtl ? 'حوّل إجمالي الطلب شاملاً الشحن إلى عنوان إنستاباي أدناه.' : 'Transfer the full order total, including delivery, to the InstaPay address below.')}
                    </p>
                    <div className="checkout-transfer-detail">
                      <div><span>InstaPay IPA</span><strong className="select-all" dir="ltr">{instapayAccount}</strong><small>{instapayName}</small></div>
                      <button
                        type="button"
                        onClick={() => copyPaymentDetail('instapay', instapayAccount)}
                        className={`checkout-copy-button ${copiedPaymentDetail === 'instapay' ? 'bg-[#ecfdf5]! border-[#10b981]! text-[#047857]!' : ''}`}
                      >
                        {copiedPaymentDetail === 'instapay' ? <Check size={14} className="text-[#059669]" /> : <Copy size={14} />}
                        <span>{copiedPaymentDetail === 'instapay' ? (isRtl ? 'تم النسخ بنجاح' : 'Copied!') : (isRtl ? 'نسخ' : 'Copy')}</span>
                      </button>
                    </div>
                    <a href={instapayPaymentLink || 'https://www.instapay.eg/?lang=en'} target="_blank" rel="noopener noreferrer" className="checkout-transfer-link">
                      <ExternalLink size={15} />{instapayPaymentLink
                        ? (isRtl ? 'فتح رابط الدفع في InstaPay' : 'Open InstaPay payment link')
                        : (isRtl ? 'فتح موقع إنستاباي' : 'Open official InstaPay site')}
                    </a>
                    <p className="text-[10px] leading-relaxed text-gray-500">
                      {instapayPaymentLink
                        ? (isRtl ? 'سيُفتح رابط الدفع الذي أضافه المتجر.' : 'Opens the official payment link configured by the store.')
                        : (isRtl ? 'انسخ عنوان IPA وأدخله في تطبيق إنستاباي. لا يمكن إنشاء رابط دفع من عنوان IPA فقط.' : 'Copy the IPA into InstaPay. A direct payment link cannot be created from the IPA address alone.')}
                    </p>
                  </div>
                )}
                {!isShippingPrepay && paymentMethod !== 'INSTAPAY' && (
                  <div className="checkout-transfer-method">
                    <div className="checkout-transfer-method-heading">
                      <span className="checkout-transfer-method-icon"><Smartphone size={15} /></span>
                      <div><strong>{isRtl ? 'محفظة إلكترونية' : 'Mobile wallet'}</strong><span>{isRtl ? 'بيانات الحساب' : 'TRANSFER DETAILS'}</span></div>
                    </div>
                    <p className="checkout-transfer-method-description">
                      {isShippingPrepay
                        ? (isRtl ? 'أو حوّل مصاريف الشحن إلى رقم المحفظة أدناه.' : 'Or transfer the delivery fee to the wallet number below.')
                        : (isRtl ? 'حوّل إجمالي الطلب شاملاً الشحن إلى رقم المحفظة أدناه.' : 'Transfer the full order total, including delivery, to the wallet number below.')}
                    </p>
                    <div className="checkout-transfer-detail">
                      <div><span>{isRtl ? 'رقم المحفظة' : 'Wallet number'}</span><strong className="select-all" dir="ltr">{walletNumber}</strong><small>{walletName}</small></div>
                      <button
                        type="button"
                        onClick={() => copyPaymentDetail('wallet', walletNumber)}
                        className={`checkout-copy-button ${copiedPaymentDetail === 'wallet' ? 'bg-[#ecfdf5]! border-[#10b981]! text-[#047857]!' : ''}`}
                      >
                        {copiedPaymentDetail === 'wallet' ? <Check size={14} className="text-[#059669]" /> : <Copy size={14} />}
                        <span>{copiedPaymentDetail === 'wallet' ? (isRtl ? 'تم النسخ بنجاح' : 'Copied!') : (isRtl ? 'نسخ' : 'Copy')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {!isShippingPrepay && copyError && <p role="status" className="text-[11px] text-red-700">{copyError}</p>}
                <div className="checkout-transfer-sender">
                  <div className="checkout-transfer-subheading">
                    <span>02</span>
                    <div>
                      <strong>{isRtl ? 'بيانات الحساب المُحوِّل' : 'Sender details'}</strong>
                      <small>{isRtl ? 'اكتبي الاسم ورقم الحساب/المحفظة المستخدم في التحويل للمطابقة السريعة' : 'Enter the name and account used to send the transfer for verification.'}</small>
                    </div>
                  </div>
                  <div className="checkout-transfer-sender-fields">
                    <label>
                      <span>
                        {t.checkout.transferFromName} <span className="text-[#e11d48] font-bold">*</span>
                      </span>
                      <input
                        id="transferFromName"
                        type="text"
                        autoComplete="name"
                        required
                        value={transferFromName}
                        onChange={(event) => setTransferFromName(event.target.value)}
                        placeholder={isRtl ? 'اسم صاحب الحساب أو المحفظة' : 'Account holder name'}
                      />
                    </label>
                    <label>
                      <span>
                        {t.checkout.transferFromAccount} <span className="text-[#e11d48] font-bold">*</span>
                      </span>
                      <input
                        id="transferFromAccount"
                        type="text"
                        autoComplete="off"
                        required
                        dir="ltr"
                        value={transferFromAccount}
                        onChange={(event) => setTransferFromAccount(event.target.value)}
                        placeholder={isRtl ? 'عنوان إنستاباي أو رقم الهاتف المُحوَّل منه' : 'Sending IPA or mobile number'}
                      />
                    </label>
                  </div>
                </div>

                <div className="checkout-proof-upload">
                  <div className="checkout-proof-heading">
                    <span className="checkout-proof-step">03</span>
                    <div>
                      <strong>{t.checkout.uploadProofTitle}</strong>
                      <span>{isRtl ? 'JPG أو PNG أو WebP · حتى ٢٥ ميجابايت' : 'JPG, PNG or WebP · up to 25MB'}</span>
                    </div>
                    <Lock size={15} aria-hidden="true" />
                  </div>

                  <input
                    type="file"
                    id="proofUpload"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {/* Dropzone Card with Recessed Gray Background & Raised White Cloud Squircle */}
                  <label
                    htmlFor="proofUpload"
                    className="checkout-proof-dropzone block cursor-pointer rounded-2xl bg-[#edf0f4] hover:bg-[#e5e9f0] transition-colors p-6 sm:p-8 text-center border border-transparent hover:border-[#d7dee8]"
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-white flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.03)] mb-3 text-[#1e293b] hover:scale-105 transition-transform">
                      <CloudUpload size={28} strokeWidth={1.8} />
                    </div>
                    <strong className="block text-xs sm:text-sm font-semibold text-[#1e293b]">
                      {isRtl ? 'اسحبي صورة الإيصال هنا أو اضغطي للاختيار' : 'Drop your files here or browse'}
                    </strong>
                    <span className="block text-[11px] text-gray-500 mt-1">
                      {isRtl ? 'الحد الأقصى ٢٥ ميجابايت · JPG, PNG, WebP' : 'Max file size up to 25 MB · JPG, PNG, WebP'}
                    </span>
                  </label>

                  {/* Active Uploading Item with Progress Bar */}
                  {isUploadingProof && (
                    <div className="checkout-proof-file-card is-progress p-3.5 sm:p-4 bg-white border border-[#e8eaee] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#f4f5f8] flex items-center justify-center shrink-0 border border-[#eef0f3] text-[#532735]">
                            <Loader2 size={20} className="animate-spin" />
                          </div>
                          <div className="min-w-0 text-start">
                            <p className="text-xs sm:text-sm font-semibold text-[#1e293b] truncate max-w-[200px] sm:max-w-[260px]">
                              {uploadedFileMeta?.name || (isRtl ? 'صورة الإيصال' : 'receipt.png')}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-gray-400 mt-0.5">
                              <span>{t.checkout.uploading}</span>
                              {uploadedFileMeta?.size ? <span>· {formatBytes(uploadedFileMeta.size)}</span> : null}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-[#edf0f4] rounded-full overflow-hidden">
                        <div className="h-full bg-[#1e293b] rounded-full animate-pulse w-3/4" />
                      </div>
                    </div>
                  )}

                  {/* Uploaded File Cards, Divider Dots & Preview */}
                  {proofPreview && (
                    <div className="space-y-3">
                      {/* Three Dots Divider */}
                      <div className="flex items-center justify-center gap-1.5 py-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                      </div>

                      {/* Uploaded File Item Card */}
                      <div className="checkout-proof-file-card flex items-center justify-between p-3 sm:p-3.5 bg-white border border-[#e8eaee] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#f4f5f8] flex items-center justify-center shrink-0 border border-[#eef0f3] overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={proofPreview}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 text-start">
                            <p className="text-xs sm:text-sm font-semibold text-[#1e293b] truncate max-w-[180px] sm:max-w-[240px]">
                              {uploadedFileMeta?.name || (isRtl ? 'صورة الإيصال' : 'receipt.png')}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px] text-gray-400 mt-0.5">
                              {uploadedFileMeta?.size ? <span>{formatBytes(uploadedFileMeta.size)}</span> : null}
                              {proofUploadToken && (
                                <span className="inline-flex items-center gap-1 text-[#24734f] font-semibold">
                                  <CheckCircle2 size={12} />
                                  {t.checkout.uploadSuccess}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleRemoveProof}
                          className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                          aria-label={isRtl ? 'حذف صورة الإيصال' : 'Remove receipt image'}
                          title={isRtl ? 'حذف صورة الإيصال' : 'Remove receipt image'}
                        >
                          <Trash2 size={17} strokeWidth={1.8} />
                        </button>
                      </div>

                      {/* Full receipt visual preview */}
                      <div className="checkout-proof-preview">
                        {/* Blob previews need the original browser URL rather than Next image optimization. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={proofPreview}
                          alt={isRtl ? 'صورة إيصال التحويل' : 'Payment transfer screenshot'}
                        />
                        <span>
                          {proofUploadToken
                            ? (isRtl ? 'تم رفع الإيصال' : 'Receipt uploaded')
                            : isUploadingProof
                              ? (isRtl ? 'جارٍ رفع الإيصال' : 'Uploading receipt')
                              : (isRtl ? 'معاينة الإيصال' : 'Receipt preview')}
                        </span>
                      </div>
                    </div>
                  )}

                  {uploadError && <p role="alert" className="checkout-proof-error">{uploadError}</p>}
                  <p className="checkout-proof-privacy">
                    <ShieldCheck size={14} />
                    {isRtl ? 'تُستخدم صورة الإيصال للتحقق من التحويل فقط.' : 'Your receipt is stored securely and used only to verify your transfer.'}
                  </p>
                </div>
              </div>
            </section>
          </div>
          )}

        </div>

      </div>

      {/* RIGHT COLUMN: Authoritative Order Summary & Financial Breakdown */}
      <div className="lg:col-span-5">
        <div className="checkout-card checkout-summary-card bg-[#FFFFFF] p-6 sm:p-8 rounded-xl border border-[#E9D9DE] shadow-boutique space-y-4 sm:space-y-6">
          <h2 className="checkout-summary-heading font-serif text-xl font-bold text-[#532735] pb-4 border-b border-[#E9D9DE]">
            {t.checkout.orderSummary}
          </h2>

          {/* Line items list */}
          <div className="space-y-3 pr-1 lg:max-h-60 lg:overflow-y-auto">
            {items.length > 0 ? items.map((it) => (
                <div key={it.id} className="flex min-w-0 items-start gap-3 text-xs text-[#532735]">
                  <div className="relative w-12 h-14 rounded bg-[#FCF7F8] overflow-hidden shrink-0 border border-[#E9D9DE]">
                    <Image src={it.imageUrl} alt="" fill sizes="48px" className="object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-serif font-bold leading-snug">{isRtl ? it.nameAr : it.nameEn}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] text-gray-500">
                      <span className="w-2.5 h-2.5 rounded-full border" style={productColorSwatchStyle(it.colorNameEn || it.colorNameAr, it.colorHex)} />
                      <span>{isRtl ? it.colorNameAr : it.colorNameEn}</span>
                      <span>· {it.quantity}x</span>
                    </div>
                  </div>
                  <div className="shrink-0 whitespace-nowrap text-xs font-bold">
                    {formatEgp(lineSubtotals[it.colorVariantId] ?? it.unitPrice * it.quantity, isRtl ? 'ar' : 'en')}
                  </div>
                </div>
              )) : (
                <div className="checkout-empty-cart">
                  <p>{isRtl ? 'سلتك فارغة حالياً.' : 'Your cart is empty for now.'}</p>
                  <Link href="/shop">{isRtl ? 'تصفحي المنتجات' : 'Explore the collection'}</Link>
                </div>
              )}
          </div>

          {/* Authoritative Financial Breakdown */}
          <div className="pt-4 border-t border-[#E9D9DE] space-y-2.5 text-xs">
            <div className="flex justify-between text-gray-600">
              <span>{t.cart.subtotal}</span>
              <span className="font-semibold text-[#532735]">{formatEgp(baseSubtotal, isRtl ? 'ar' : 'en')}</span>
            </div>

            <CartOfferSummary />

            {/* Luxury Shipping Fee & Window Card */}
            <div className="space-y-2 rounded-xl border border-[#E9D9DE] bg-gradient-to-br from-[#FCF7F8] to-[#FAF1F4] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 text-[#532735]">
                  <div className="w-6 h-6 rounded-md bg-[#532735]/8 flex items-center justify-center text-[#532735] shrink-0">
                    <Truck size={13} />
                  </div>
                <div className="min-w-0">
                    <span className="font-semibold">{t.checkout.shippingFee}</span>
                    <span className="text-gray-500 font-normal ms-1 text-[11px]">
                      ({isRtl ? selectedGov?.nameAr : selectedGov?.nameEn})
                    </span>
                  </div>
                </div>
                <span className="font-bold text-sm text-[#532735] font-serif">
                  {formatEgp(shippingFee, isRtl ? 'ar' : 'en')}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E9D9DE]/60 pt-1.5 text-[11px]">
                <span className="flex items-center gap-1.5 text-[11px] text-gray-500">
                  <Clock3 size={12} className="text-[#A56A78]" />
                  <span>{isRtl ? 'مدة التوصيل المتوقعة:' : 'Estimated delivery:'}</span>
                </span>
                <bdi className="rounded-md border border-[#E9D9DE] bg-white px-2 py-0.5 text-[10px] font-bold text-[#532735] shadow-2xs">
                  {getDeliveryTime(selectedGov, isRtl)}
                </bdi>
              </div>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[#E9D9DE] pt-3 text-sm font-bold text-[#532735]">
              <span>{t.checkout.totalAmount}</span>
              <span className="whitespace-nowrap font-serif text-xl">{formatEgp(finalTotal, isRtl ? 'ar' : 'en')}</span>
            </div>
          </div>

          {requiresUpfrontTransfer && (
            <div className="space-y-2 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8] p-4 text-xs">
                <div className="flex justify-between text-[#532735]">
                  <span className="font-semibold">
                    {proofUploadToken ? t.checkout.upfrontTransferSubmitted : t.checkout.upfrontTransferRequired}:
                  </span>
                  <span className="font-bold text-sm text-[#A56A78]">
                    {proofUploadToken ? '− ' : ''}{formatEgp(requiredUpfrontAmount, isRtl ? 'ar' : 'en')}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E9D9DE]/60 pt-1 text-[#532735]">
                  <span className="font-semibold">{t.checkout.remainingDueTitle}:</span>
                  <span className="text-sm font-bold">{formatEgp(remainingDueOnDelivery, isRtl ? 'ar' : 'en')}</span>
                </div>
                <p className="pt-1 text-[10px] leading-relaxed text-gray-500">
                  {isShippingPrepay
                    ? (isRtl
                      ? `حوّل مصاريف الشحن وارفع صورة التحويل لتأكيد الطلب. باقي المبلغ (${formatEgp(cashDueAfterPrepay, 'ar')}) يُدفع نقدًا عند الاستلام.`
                      : `Transfer the delivery fee and upload the screenshot to place your order. The remaining ${formatEgp(cashDueAfterPrepay, 'en')} is paid in cash on delivery.`)
                    : isRtl
                    ? 'حوّل إجمالي الطلب شاملاً الشحن وارفع صورة التحويل لتأكيد الطلب. لا يوجد مبلغ متبقٍ عند الاستلام.'
                    : 'Transfer the full order total, including shipping, and upload the screenshot to place your order. Nothing is due on delivery.'}
                </p>
            </div>
          )}

          {formError && (
            <div role="alert" aria-live="assertive" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {whatsAppEnabled && <p id="checkout-whatsapp-notice" className="text-xs leading-relaxed text-[#532735]">
            {isRtl
              ? 'بإتمام الطلب، توافق على استقبال تأكيد هذا الطلب وتذكيراته من أورلينا على واتساب على رقمك الأساسي. لإيقاف الرسائل، رد بكلمة STOP.'
              : 'By placing your order, you agree to receive its confirmation and reminders from ORLINA on WhatsApp at your primary number. Reply STOP to opt out.'}
          </p>}

          {/* Submit Button */}
          <button
            type="submit"
            aria-describedby={whatsAppEnabled ? 'checkout-whatsapp-notice' : undefined}
            disabled={submitDisabled}
            className={`w-full py-4 rounded-full font-semibold text-sm flex items-center justify-center gap-2 shadow-boutique-hover transition-all ${
              submitDisabled
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : 'bg-[#532735] text-[#FCF7F8] hover:bg-[#A56A78] hover:text-[#532735]'
            }`}
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>{isSubmitting ? t.checkout.submitting : whatsAppEnabled
              ? (isRtl ? 'إتمام الطلب واستلام التأكيد على واتساب' : 'Place order & get WhatsApp confirmation')
              : t.checkout.submitOrder}</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-[11px] text-gray-500 pt-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#A56A78]" />
            <span>{isRtl ? 'يمكنك معاينة الطلب عند الاستلام' : 'Secure ordering with guaranteed inspection on delivery'}</span>
          </div>

          {/* Returns & Exchange Guarantee Card (User Requirement) */}
          <div className="checkout-returns-card pt-5 border-t border-[#E9D9DE] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[#532735]">
                <RefreshCw className="w-4 h-4 text-[#A56A78]" />
                <span className="font-bold text-sm">
                  {returnsCopy.messageTitle}
                </span>
              </div>
              <Link
                href="/returns"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A56A78] hover:underline"
              >
                {isRtl ? 'سياسة الاستبدال والاسترجاع' : 'Exchange & returns policy'}
              </Link>
            </div>

            <div className="p-4 rounded-xl bg-[#FCF7F8] border border-[#E9D9DE]/70 text-[11px] text-gray-600 space-y-3 leading-relaxed font-sans">
              <div className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3 h-3 text-green-600 shrink-0 mt-0.5" />
                <span>
                  {returnsCopy.inspectionMessage}
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3 h-3 text-green-600 shrink-0 mt-0.5" />
                <span>
                  {returnsCopy.message}
                </span>
              </div>
            </div>
          </div>

        </div>
      </div>

      </form>

      {/* Standalone Full-Page Screen for Payment Method Selection (portaled to document.body) */}
      {isMounted && typeof document !== 'undefined'
        ? createPortal(paymentModalContent, document.body)
        : null}
    </>
  );
}
