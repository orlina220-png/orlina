'use client';

import React, { useState, useEffect } from 'react';
import { useLocale } from '@/lib/locale-context';
import { MessageSquare, X } from 'lucide-react';
import { fetchPublicSettings, DEFAULT_PUBLIC_SETTINGS } from '@/lib/public-settings-client';
import { trackContact } from '@/lib/analytics/meta-events';

export function WhatsAppFloat() {
  const { isRtl } = useLocale();
  const [settings, setSettings] = useState({
    social_whatsapp_number: DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number,
    social_whatsapp_enabled: DEFAULT_PUBLIC_SETTINGS.social_whatsapp_enabled,
  });
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicSettings().then((data) => {
      if (active && data) {
        setSettings({
          social_whatsapp_number: data.social_whatsapp_number || DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number,
          social_whatsapp_enabled: data.social_whatsapp_enabled ?? DEFAULT_PUBLIC_SETTINGS.social_whatsapp_enabled,
        });
      }
    });

    // Show tooltip after 4 seconds to welcome the visitor
    const timer = setTimeout(() => {
      if (active) setShowTooltip(true);
    }, 4000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  if (settings.social_whatsapp_enabled === 'false') {
    return null;
  }

  const cleanNumber = settings.social_whatsapp_number.replace(/[^0-9]/g, '');
  const internationalNumber = cleanNumber.startsWith('20')
    ? cleanNumber
    : cleanNumber.startsWith('0')
    ? `2${cleanNumber}`
    : `20${cleanNumber}`;

  const message = encodeURIComponent(
    isRtl
      ? 'مرحباً، أود الاستفسار عن الحقائب والتوصيل.'
      : 'Hello ORLINO Boutique, I would like to inquire about your handbags and delivery.'
  );

  return (
    <div className="fixed bottom-20 md:bottom-8 end-4 md:end-8 z-40 flex flex-col items-end rtl:items-start group">
      
      {/* Luxury Concierge Tooltip Banner */}
      {showTooltip && (
        <div className="mb-3 max-w-xs bg-white text-[#532735] p-3.5 rounded-sm shadow-xl border border-[#E9D9DE] text-xs font-sans relative animate-fadeIn flex items-start gap-2.5">
          <button
            onClick={() => setShowTooltip(false)}
            className="text-gray-400 hover:text-[#532735] transition-colors shrink-0 mt-0.5"
            aria-label="Close tooltip"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <div>
            <div className="font-bold text-[#532735] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span>{isRtl ? 'خدمة العملاء متاحة' : 'Personal Stylist Online'}</span>
            </div>
            <p className="text-[11px] text-gray-600 mt-1 leading-relaxed">
              {isRtl
                ? 'هل لديك سؤال عن المنتجات أو التوصيل؟ راسلينا هنا.'
                : 'Need help choosing the right handbag silhouette or color? Chat directly with us.'}
            </p>
          </div>
        </div>
      )}

      {/* Floating Button */}
      <a
        href={`https://wa.me/${internationalNumber}?text=${message}`}
        onClick={() => trackContact('whatsapp')}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with ORLINO Concierge on WhatsApp"
        className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#25D366] text-white font-semibold text-xs shadow-2xl hover:bg-green-600 transition-all transform hover:scale-105 active:scale-95 border-2 border-white/40"
      >
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
        </span>
        <MessageSquare className="w-5 h-5 fill-white" />
        <span className="hidden sm:inline-block font-sans font-bold tracking-wide">
          {isRtl ? 'محادثة واتساب' : 'Chat with Us'}
        </span>
      </a>
    </div>
  );
}
