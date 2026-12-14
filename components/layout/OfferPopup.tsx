'use client';

import React, { useEffect, useState } from 'react';
import Link from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { ArrowRight, Gift, Sparkles, X } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import { offerDescription, offerState, type Offer } from '@/lib/offers';
import { fetchActiveOffers } from '@/lib/offers-client';

const SHOW_DELAY_MS = 1200;
const HIDDEN_PATHS = ['/checkout', '/order-confirmation', '/receipt'];

/** Elegant one-time-per-visit popup announcing the store's currently active offers. */
export function OfferPopup() {
  const { isRtl } = useLocale();
  const pathname = usePathname();
  const hidden = HIDDEN_PATHS.some(path => pathname?.startsWith(path));
  const completed = React.useRef(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (hidden || completed.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        // Shared with the hero banner: one offers request per page load.
        const offers = await fetchActiveOffers();
        if (cancelled) return;
        if (!offers) { completed.current = true; return; }
        const data: { offers?: Offer[] } = { offers };
        // The response is CDN-cached briefly, so re-check each offer's dates against the current time.
        const stillActive = () => (data.offers ?? []).filter(offer => offerState(offer) === 'ACTIVE');
        const active = stillActive();
        if (!active.length) { completed.current = true; return; }
        setOffers(active);
        timer = setTimeout(() => {
          if (cancelled) return;
          completed.current = true;
          const current = stillActive();
          if (current.length === 0) return;
          setOffers(current);
          setOpen(true);
        }, SHOW_DELAY_MS);
      } catch {
        // Offers are a nice-to-have; never disturb the storefront if they fail to load.
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hidden]);

  const close = React.useCallback(() => {
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 220);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open || hidden) return null;

  const [featured] = offers;
  const name = (offer: Offer) => (isRtl && offer.nameAr ? offer.nameAr : offer.nameEn);
  const description = (offer: Offer) => offerDescription(offer, isRtl).split(' · ')[0];
  const num = (value: number) => value.toLocaleString(isRtl ? 'ar-EG' : 'en-US');

  // The deal itself as a big, instantly readable figure, e.g. "20%" + "OFF".
  const headline = (offer: Offer): { big: string; unit: string } | null => {
    const discount = offer.kind === 'PRODUCT_DISCOUNT' || offer.kind === 'ORDER_DISCOUNT';
    if (discount && offer.rewardType === 'PERCENT_OFF') return { big: `${num(offer.rewardValue)}%`, unit: isRtl ? 'خصم' : 'OFF' };
    if (discount && offer.rewardType === 'AMOUNT_OFF') return { big: num(offer.rewardValue), unit: isRtl ? 'ج.م خصم' : 'EGP OFF' };
    if (offer.kind === 'BUY_GET' && offer.rewardType === 'FREE') return { big: `${num(offer.buyQuantity)}+${num(offer.freeQuantity)}`, unit: isRtl ? 'مجاناً' : 'FREE' };
    if (offer.kind === 'BUNDLE') return { big: num(offer.quantity), unit: isRtl ? `قطع بـ ${num(offer.bundlePrice)} ج.م` : `for ${num(offer.bundlePrice)} EGP` };
    return null;
  };
  const endsOn = (offer: Offer) => {
    if (!offer.endDate) return null;
    const date = new Date(`${offer.endDate}T12:00:00`);
    if (Number.isNaN(date.getTime())) return null;
    const label = date.toLocaleDateString(isRtl ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long' });
    return isRtl ? `ينتهي ${label}` : `Ends ${label}`;
  };
  const featuredHeadline = headline(featured);
  const featuredEnds = endsOn(featured);

  // Celebratory luxury emojis drifting down the card: [emoji, left %, size px, fall seconds, delay seconds, sway px]
  const celebratoryEmojis: [string, number, number, number, number, number][] = [
    ['✨', 8, 19, 8.5, 0.2, 26],
    ['💖', 20, 17, 10.5, 2.2, -22],
    ['🤍', 34, 16, 9.8, 4.8, 30],
    ['✨', 48, 21, 11.2, 1.0, -26],
    ['🎁', 62, 17, 9.2, 3.4, 22],
    ['✨', 75, 20, 10.8, 5.8, -28],
    ['💖', 86, 17, 9.6, 0.8, 24],
    ['✨', 93, 19, 11.5, 4.0, -18],
  ];

  return (
    <div
      className={`offer-popup-backdrop ${closing ? 'is-closing' : ''}`}
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={close}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-popup-title"
        className={`offer-popup-card ${isRtl ? 'font-arabic' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Floating Celebratory Emojis */}
        <div className="offer-petals" aria-hidden="true">
          {celebratoryEmojis.map(([emoji, left, size, fall, delay, sway], index) => (
            <span
              key={index}
              className="offer-petal"
              style={{
                left: `${left}%`,
                fontSize: `${size}px`,
                animationDuration: `${fall}s, ${fall / 2.2}s`,
                animationDelay: `${delay}s, ${delay}s`,
                ['--sway' as string]: `${sway}px`,
              }}
            >
              {emoji}
            </span>
          ))}
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={close}
          aria-label={isRtl ? 'إغلاق' : 'Close'}
          className="offer-popup-close-btn"
        >
          <X size={17} strokeWidth={2} />
        </button>

        {/* Top Photographic Hero Container */}
        <div className="offer-popup-hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/campaign-special-offer.webp"
            alt={isRtl ? 'عرض أورلينا الفاخر' : 'Orlina Exclusive Offer'}
            className="offer-popup-img"
          />
          <div className="offer-popup-hero-gradient" />
          <div className="offer-popup-pill-badge">
            <Sparkles size={11} className="text-[#fbd3de] shrink-0" aria-hidden="true" />
            <span>{isRtl ? 'عرض حصري ومميز' : 'EXCLUSIVE PROMOTION'}</span>
          </div>
        </div>

        {/* Card Body */}
        <div className="offer-popup-content">
          <span className="offer-popup-kicker">
            {isRtl ? 'أورلينا · تشكيلة فاخرة' : 'ORLINA · PRIVATE EDIT'}
          </span>

          <h2 id="offer-popup-title" className="offer-popup-title">
            {name(featured)}
          </h2>

          {/* Deal Highlight Chip */}
          {featuredHeadline && (
            <div className="offer-popup-deal-chip">
              <Gift size={15} className="text-[#a56a78] shrink-0" aria-hidden="true" />
              <strong className="deal-chip-text">
                {featuredHeadline.big} {featuredHeadline.unit}
              </strong>
            </div>
          )}

          <p className="offer-popup-desc">
            {description(featured) || (isRtl ? 'خصم استثنائي يطبق تلقائياً على سلتك فور اختيار القطع المؤهلة.' : 'An exclusive privilege automatically applied at checkout.')}
          </p>

          {/* Trust points */}
          <div className="offer-popup-perks">
            <span>{isRtl ? 'معاينة الطلب عند الاستلام' : 'Inspection on delivery'}</span>
            <span className="perk-dot">·</span>
            <span>{isRtl ? 'شحن لجميع المحافظات' : 'Delivery across Egypt'}</span>
          </div>

          {featuredEnds && (
            <p className="offer-popup-timer">
              <span className="timer-pulse-dot" aria-hidden="true" />
              <span>{featuredEnds}</span>
            </p>
          )}

          {/* Action CTAs */}
          <div className="offer-popup-footer">
            <Link href="/shop" onClick={close} className="offer-popup-primary-btn">
              <span>{isRtl ? 'اكتشفي التشكيلة وتسوّقي العرض' : 'Shop The Collection & Offer'}</span>
              <ArrowRight size={15} strokeWidth={2} className="rtl:rotate-180" aria-hidden="true" />
            </Link>
            <button type="button" onClick={close} className="offer-popup-dismiss-btn">
              {isRtl ? 'تصفح الموقع أولاً' : 'Browse store first'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
