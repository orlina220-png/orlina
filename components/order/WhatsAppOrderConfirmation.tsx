'use client';

import React, { useState } from 'react';
import { WhatsAppIcon } from '@/components/ui/SocialIcons';
import { buildOrderWhatsAppText } from '@/lib/whatsapp';
import { Copy, Check, ChevronDown, ChevronUp, MessageCircle, ExternalLink } from 'lucide-react';

interface OrderItemSummary {
  id: string;
  productNameEn: string;
  productNameAr?: string | null;
  colorNameEn: string;
  colorNameAr?: string | null;
  colorHex?: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  productImage?: string | null;
}

interface WhatsAppOrderConfirmationProps {
  orderNumber: string;
  customerName: string;
  primaryPhone: string;
  governorateNameEn?: string | null;
  governorateNameAr?: string | null;
  streetAddress?: string | null;
  city?: string | null;
  paymentMethod: string;
  finalTotal: number;
  remainingDue: number;
  shippingFee: number;
  requiredDeposit?: number;
  subtotal: number;
  trackingToken: string;
  items: OrderItemSummary[];
}

export function WhatsAppOrderConfirmation({
  orderNumber,
  customerName,
  primaryPhone,
  governorateNameEn,
  governorateNameAr,
  streetAddress,
  city,
  paymentMethod,
  finalTotal,
  remainingDue,
  shippingFee,
  requiredDeposit,
  subtotal,
  trackingToken,
  items,
}: WhatsAppOrderConfirmationProps) {
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const boutiqueWhatsApp = '201271188308';
  const waMessage = buildOrderWhatsAppText({
    orderNumber,
    customerName,
    primaryPhone,
    governorateNameEn,
    governorateNameAr,
    streetAddress,
    city,
    paymentMethod,
    finalTotal,
    remainingDue,
    shippingFee,
    requiredDeposit,
    subtotal,
    trackingToken,
    items,
  });

  const waUrl = `https://wa.me/${boutiqueWhatsApp}?text=${encodeURIComponent(waMessage)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      console.error('Failed to copy WhatsApp message', e);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#128C7E]/10 via-[#25D366]/5 to-[#FCF7F8] border-2 border-[#25D366]/40 p-5 sm:p-7 shadow-lg shadow-[#25D366]/10">
      {/* Decorative WhatsApp Glow Badge */}
      <div className="absolute top-0 right-0 -mt-6 -mr-6 w-28 h-28 bg-[#25D366]/15 rounded-full blur-2xl pointer-events-none" />

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-[#25D366]/20">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#128C7E] to-[#25D366] text-white flex items-center justify-center shadow-md shadow-[#25D366]/30 shrink-0 animate-bounce">
            <WhatsAppIcon className="w-7 h-7 fill-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#25D366]/20 text-[#0F6B56]">
                PRIORITY BOUTIQUE CONCIERGE
              </span>
            </div>
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[#532735] mt-0.5">
              Direct WhatsApp Order Confirmation
            </h2>
            <p className="text-xs text-gray-600 font-sans mt-0.5">
              Instant 1-Click Confirmation & Delivery Dispatch with ORLINA Concierge
            </p>
          </div>
        </div>

        {/* Status indicator */}
        <div className="flex items-center gap-2 self-start md:self-auto bg-white/80 backdrop-blur px-3 py-1.5 rounded-full border border-[#25D366]/30 text-xs text-[#0F6B56] font-medium">
          <span className="w-2 h-2 rounded-full bg-[#25D366] animate-ping" />
          <span>Concierge Available Online</span>
        </div>
      </div>

      <div className="py-4 space-y-3">
        <p className="text-xs sm:text-sm text-gray-700 font-sans leading-relaxed">
          Fast-track your order preparation and priority courier dispatch. Click below to confirm your order details and delivery destination directly with our boutique concierge on WhatsApp:
        </p>

        {/* Main WhatsApp Direct Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl bg-gradient-to-r from-[#1EBE5D] to-[#25D366] hover:from-[#179C4C] hover:to-[#1EBE5D] text-white font-bold text-sm sm:text-base shadow-md shadow-[#25D366]/30 transition-all hover:scale-[1.01] active:scale-[0.99] text-center"
          >
            <WhatsAppIcon className="w-5 h-5 fill-white shrink-0" />
            <span>Confirm Order on WhatsApp Now</span>
            <ExternalLink className="w-4 h-4 opacity-80" />
          </a>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-white border border-[#25D366]/40 hover:bg-[#F4E8EC]/30 text-[#532735] font-semibold text-xs sm:text-sm shadow-sm transition-all"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-green-600" />
                <span className="text-green-700 font-bold">Order Details Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#A56A78]" />
                <span>Copy Order Message</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Message Preview Accordion */}
      <div className="mt-3 pt-3 border-t border-[#25D366]/20">
        <button
          type="button"
          onClick={() => setShowPreview(!showPreview)}
          className="flex items-center justify-between w-full text-xs font-semibold text-[#532735] hover:text-[#A56A78] transition-colors py-1"
        >
          <span className="flex items-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
            <span>View Luxury Order Message Preview</span>
          </span>
          {showPreview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showPreview && (
          <div className="mt-3 p-4 rounded-xl bg-white/95 border border-[#25D366]/30 font-mono text-xs text-gray-800 whitespace-pre-wrap leading-relaxed shadow-inner">
            {waMessage}
          </div>
        )}
      </div>
    </div>
  );
}
