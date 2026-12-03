'use client';

import { Gift, RefreshCw } from 'lucide-react';
import { useCart } from '@/lib/cart-context';
import { useLocale } from '@/lib/locale-context';
import { formatEgp } from '@/lib/money';

export function CartOfferSummary() {
  const { appliedOffer, discountTotal, isPricing, pricingError, refreshPricing } = useCart();
  const { isRtl } = useLocale();
  return <div className="cart-offer-summary" aria-live="polite">
    {isPricing && <p className="cart-pricing-status">{isRtl ? 'جارٍ التحقق من الأسعار والعروض...' : 'Checking current prices & offers…'}</p>}
    {pricingError && <div className="cart-pricing-error" role="alert"><p>{pricingError}</p><button type="button" onClick={refreshPricing}><RefreshCw size={13} />{isRtl ? 'إعادة المحاولة' : 'Retry pricing'}</button></div>}
    {appliedOffer && discountTotal > 0 && <div className="cart-applied-offer"><Gift size={19} /><div><strong>{isRtl ? appliedOffer.nameAr || appliedOffer.descriptionAr : appliedOffer.nameEn}</strong><p>{isRtl ? appliedOffer.descriptionAr : appliedOffer.descriptionEn}</p><small>{isRtl ? 'تم تطبيق العرض على طلبك' : 'Your best eligible offer, applied automatically'}</small></div><b>−{formatEgp(discountTotal, isRtl ? 'ar' : 'en')}</b></div>}
  </div>;
}
