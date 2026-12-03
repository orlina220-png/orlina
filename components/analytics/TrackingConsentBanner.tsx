'use client';

import Link from '@/components/ui/IntentLink';
import { X } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import type { ConsentState } from '@/lib/analytics/consent';

interface TrackingConsentBannerProps {
  current: ConsentState | null;
  onAccept: () => void;
  onDecline: () => void;
  onClose?: () => void;
}

/** Advertising-cookie choice. Nothing from Meta loads until the visitor taps Accept. */
export function TrackingConsentBanner({ current, onAccept, onDecline, onClose }: TrackingConsentBannerProps) {
  const { isRtl } = useLocale();
  const status = current === 'granted'
    ? (isRtl ? 'اختياركِ الحالي: مسموح' : 'Current choice: allowed')
    : current === 'denied'
      ? (isRtl ? 'اختياركِ الحالي: مرفوض' : 'Current choice: declined')
      : null;

  return (
    <section
      role="region"
      aria-label={isRtl ? 'ملفات تعريف الارتباط الإعلانية' : 'Advertising cookies'}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] z-[130] mx-auto max-w-md rounded-2xl border border-[#E9D9DE] bg-white p-4 text-[#532735] shadow-[0_12px_40px_rgba(83,39,53,0.18)] md:inset-x-auto md:bottom-6 md:start-6 md:mx-0 sm:p-5"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={isRtl ? 'إغلاق' : 'Close'}
          className="absolute top-3 end-3 flex h-8 w-8 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-[#FCF7F8] hover:text-[#532735]"
        >
          <X size={16} />
        </button>
      )}
      <h2 className="pe-8 font-serif text-base font-bold">
        {isRtl ? 'ملفات تعريف الارتباط الإعلانية' : 'Advertising cookies'}
      </h2>
      <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
        {isRtl
          ? 'نستخدم Meta Pixel لقياس إعلاناتنا على فيسبوك وإنستجرام وعرض عروض تناسبكِ. المتجر يعمل بنفس الطريقة سواء قبلتِ أو رفضتِ.'
          : 'We use the Meta Pixel to measure our Facebook and Instagram ads and show you relevant offers. The store works the same whether you accept or decline.'}{' '}
        <Link href="/privacy-policy" className="font-semibold text-[#A56A78] underline underline-offset-2">
          {isRtl ? 'سياسة الخصوصية' : 'Privacy policy'}
        </Link>
      </p>
      {status && <p className="mt-1 text-[11px] text-gray-500">{status}</p>}
      <div className="mt-3.5 flex gap-2">
        <button
          type="button"
          onClick={onAccept}
          className="flex-1 rounded-full bg-[#532735] px-4 py-2.5 text-xs font-semibold text-[#FCF7F8] transition-colors hover:bg-[#A56A78]"
        >
          {isRtl ? 'قبول' : 'Accept'}
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="flex-1 rounded-full border border-[#532735] px-4 py-2.5 text-xs font-semibold text-[#532735] transition-colors hover:bg-[#FCF7F8]"
        >
          {isRtl ? 'رفض' : 'Decline'}
        </button>
      </div>
    </section>
  );
}
