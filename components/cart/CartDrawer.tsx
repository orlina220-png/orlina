'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { useCart } from '@/lib/cart-context';
import { useLocale } from '@/lib/locale-context';
import { formatEgp } from '@/lib/money';
import { CartOfferSummary } from './CartOfferSummary';
import { isVideoMediaUrl } from '@/lib/media';
import { productColorSwatchStyle } from '@/lib/product-colors';
import { X, Plus, Minus, Trash2, ShoppingBag, ArrowRight, ShieldCheck } from 'lucide-react';

export function CartDrawer() {
  const { items, isOpen, closeCart, updateQuantity, removeItem, subtotal, baseSubtotal, discountTotal, totalCount, lineSubtotals } = useCart();
  const { t, isRtl } = useLocale();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [quantityAnimationKeys, setQuantityAnimationKeys] = useState<Record<string, number>>({});

  const changeQuantity = (id: string, delta: number) => {
    updateQuantity(id, delta);
    setQuantityAnimationKeys((keys) => ({ ...keys, [id]: (keys[id] ?? 0) + 1 }));
  };

  const handleRemove = (id: string) => {
    setRemovingId(id);
    window.setTimeout(() => {
      removeItem(id);
      setRemovingId((current) => (current === id ? null : current));
    }, 280);
  };

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCart();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, closeCart]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end animate-fadeIn">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={closeCart}
      />

      {/* Drawer Panel */}
      <div className="relative w-full max-w-md bg-[#FFFFFF] shadow-2xl z-10 flex flex-col h-full border-l rtl:border-l-0 rtl:border-r border-[#E9D9DE] transform transition-transform duration-300">
        
        {/* Header */}
        <div className="p-5 border-b border-[#E9D9DE] bg-[#FCF7F8] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#532735]">
            <ShoppingBag className="w-5 h-5 text-[#A56A78]" />
            <h3 className="font-serif text-lg font-bold">
              {t.cart.title} ({totalCount})
            </h3>
          </div>

          <button
            onClick={closeCart}
            className="p-1.5 rounded-full text-[#532735] hover:bg-[#E9D9DE] transition-colors"
            aria-label="Close Shopping Cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Items Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-gray-500">
              <div className="w-16 h-16 rounded-full bg-[#FCF7F8] flex items-center justify-center text-[#A56A78] mb-4">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h4 className="font-serif text-lg font-bold text-[#532735]">
                {t.cart.empty}
              </h4>
              <p className="text-xs text-gray-500 mt-1 max-w-xs">
                {t.cart.emptySubtitle}
              </p>
              <button
                onClick={closeCart}
                className="mt-6 px-7 py-3 rounded-full bg-[#532735] text-[#FFFFFF] text-xs font-semibold hover:bg-[#6c3547] active:scale-95 shadow-md hover:shadow-lg transition-all"
              >
                {t.cart.startShopping}
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className={`cart-item-enter ${removingId === item.id ? 'cart-item-exit' : ''} flex gap-4 p-3 rounded-xl border border-[#E9D9DE] bg-[#FCF7F8]/40 hover:bg-[#FCF7F8] transition-all`}
              >
                {/* Product Thumbnail */}
                <div className="relative w-20 h-24 rounded-lg overflow-hidden bg-[#E9D9DE] shrink-0 border border-[#E9D9DE]">
                  {isVideoMediaUrl(item.imageUrl) ? <video
                    src={item.imageUrl}
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  /> : <Image
                    src={item.imageUrl}
                    alt={isRtl ? item.nameAr : item.nameEn}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />}
                </div>

                {/* Details */}
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/product/${item.slug}`}
                        onClick={closeCart}
                        className="font-sans text-base font-semibold text-[#532735] hover:text-[#A56A78] line-clamp-2"
                      >
                        {isRtl ? item.nameAr : item.nameEn}
                      </Link>

                      <button
                        onClick={() => handleRemove(item.id)}
                        className="text-gray-400 hover:text-[#8B2635] p-1.5 rounded-lg hover:bg-rose-50 active:scale-90 active:rotate-[-12deg] transition-all"
                        aria-label="Remove item"
                        title={isRtl ? 'حذف من السلة' : 'Remove item'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Selected Color (COLOR ONLY) */}
                    <div className="flex items-center gap-1.5 mt-1">
                      <span
                        className="w-3 h-3 rounded-full border border-black/20"
                        style={productColorSwatchStyle(item.colorNameEn || item.colorNameAr, item.colorHex)}
                      />
                      <span className="text-sm text-[#532735] font-medium">
                        {isRtl ? item.colorNameAr : item.colorNameEn}
                      </span>
                    </div>

                    <div className="text-sm text-[#532735] font-semibold mt-1.5">
                      {formatEgp(item.unitPrice, isRtl ? 'ar' : 'en')} {isRtl ? 'للقطعة' : 'each'}
                    </div>
                    {item.offerQuantity && item.offerPrice != null && item.quantity >= item.offerQuantity && <div className="text-xs text-[#754256] font-medium mt-1">{isRtl ? `تم تطبيق عرض ${item.offerQuantity} قطع` : `${item.offerQuantity}-piece offer applied`}</div>}
                  </div>

                  {/* Quantity adjustment */}
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#E9D9DE]/60">
                    <div className="cart-quantity-control flex items-center border border-[#CDAFBC] rounded-lg bg-white" aria-label={isRtl ? 'الكمية' : 'Quantity'}>
                      <button
                        onClick={() => changeQuantity(item.id, -1)}
                        disabled={item.quantity <= 1}
                        className="p-2 text-[#532735] hover:bg-[#F4E8ED] rounded-s-lg active:scale-90 transition-transform disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={isRtl ? 'تقليل الكمية' : 'Decrease quantity'}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span key={quantityAnimationKeys[item.id] ?? 0} className={`cart-quantity-value px-3 text-base font-bold text-[#351923] ${quantityAnimationKeys[item.id] ? 'quantity-value-pop' : ''}`} aria-live="polite">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => changeQuantity(item.id, 1)}
                        disabled={item.quantity >= item.maxStock}
                        className="p-2 text-[#532735] hover:bg-[#F4E8ED] rounded-e-lg active:scale-90 transition-transform disabled:opacity-40"
                        aria-label={isRtl ? 'زيادة الكمية' : 'Increase quantity'}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <span className="text-sm font-bold text-[#351923]">
                      {formatEgp(lineSubtotals[item.colorVariantId] ?? item.unitPrice * item.quantity, isRtl ? 'ar' : 'en')}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Checkout Summary */}
        {items.length > 0 && (
          <div className="p-5 border-t border-[#E9D9DE] bg-[#F2E8EC] space-y-4">
            <CartOfferSummary />
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600 font-medium">{t.cart.subtotal}</span>
              <span className="flex flex-col items-end leading-tight">
                {discountTotal > 0 && (
                  <span className="text-xs font-medium text-[#80656d] line-through decoration-[#a56a78]">
                    {formatEgp(baseSubtotal, isRtl ? 'ar' : 'en')}
                  </span>
                )}
                <span className="font-serif font-black text-[#48212E] text-lg">
                  {formatEgp(subtotal, isRtl ? 'ar' : 'en')}
                </span>
              </span>
            </div>

            <p className="text-[11px] text-gray-500 font-sans">
              {t.cart.shippingNote}
            </p>

            <Link
              href="/checkout"
              onClick={closeCart}
              className="w-full py-4 rounded-full bg-gradient-to-r from-[#532735] to-[#744554] text-[#FFFFFF] hover:from-[#6c3547] hover:to-[#87495e] active:scale-[0.98] font-bold text-xs uppercase tracking-[0.2em] flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all"
            >
              <span>{t.cart.checkoutBtn}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </Link>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-gray-500">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A56A78]" />
              <span>{isRtl ? 'معاينة الطلب عند الاستلام متاحة' : 'Package inspection on delivery supported'}</span>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
