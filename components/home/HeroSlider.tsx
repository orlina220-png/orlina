'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import { isVideoMediaUrl } from '@/lib/media';
import { DEFAULT_HERO_SLIDES, type SlideData } from '@/lib/hero-slides';
import { offerDescription, offerHeadline, offerState, type Offer } from '@/lib/offers';
import { fetchActiveOffers } from '@/lib/offers-client';

const OFFER_REFRESH_MS = 5 * 60 * 1000;

export function HeroSlider({ slides = [] }: { slides?: SlideData[] }) {
  const baseSlides = slides && slides.length > 0 ? slides : DEFAULT_HERO_SLIDES;
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const { isRtl } = useLocale();
  const [featuredOffer, setFeaturedOffer] = useState<Offer | null>(null);

  // While an offer is live it becomes the FIRST slide (01) with dedicated luxury campaign photography.
  // As soon as the offer ends or expires, the slide disappears automatically.
  const offerSlide: SlideData | null = featuredOffer ? (() => {
    const headlineAr = offerHeadline(featuredOffer, true);
    const headlineEn = offerHeadline(featuredOffer, false);
    const figureAr = headlineAr ? `${headlineAr.big} ${headlineAr.unit}` : 'لفترة محدودة';
    const figureEn = headlineEn ? `${headlineEn.big} ${headlineEn.unit}` : 'Limited time';

    return {
      id: `offer-${featuredOffer.id}`,
      titleEn: `Exclusive Offer.\n${figureEn}.`,
      titleAr: `عرض خاص وحصري.\n${figureAr}.`,
      subtitleEn: featuredOffer.nameEn || offerDescription(featuredOffer, false),
      subtitleAr: featuredOffer.nameAr || featuredOffer.nameEn || offerDescription(featuredOffer, true),
      desktopImageUrl: '/brand/campaign-special-offer.webp',
      ctaTextEn: 'Shop the offer',
      ctaTextAr: 'تسوقي العرض',
      ctaLink: '/shop',
    };
  })() : null;

  // Offer slide is placed FIRST (slide 01) when an offer is active
  const activeSlides = offerSlide ? [offerSlide, ...baseSlides] : baseSlides;
  const index = currentIdx % activeSlides.length;

  // Watchdog timer: immediately drops the slide if the offer expires between polling cycles
  useEffect(() => {
    if (!featuredOffer) return;
    const timer = window.setInterval(() => {
      if (offerState(featuredOffer) !== 'ACTIVE') {
        setFeaturedOffer(null);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [featuredOffer]);

  // Fetch active offers and poll periodically so that deactivated/expired offers disappear automatically
  useEffect(() => {
    let cancelled = false;
    let lastFetch = 0;
    const fetchActiveOffer = () => {
      // Only refresh while the tab is visible, and at most every 5 minutes, to keep Vercel usage low.
      if (document.visibilityState === 'hidden' || Date.now() - lastFetch < OFFER_REFRESH_MS) return;
      lastFetch = Date.now();
      // Shared with the offer popup: one offers request per page load.
      fetchActiveOffers()
        .then((offers) => {
          if (!cancelled) {
            const active = offers?.find(o => offerState(o) === 'ACTIVE') ?? null;
            setFeaturedOffer(active);
          }
        })
        .catch(() => {});
    };

    fetchActiveOffer();
    const pollInterval = window.setInterval(fetchActiveOffer, OFFER_REFRESH_MS);
    document.addEventListener('visibilitychange', fetchActiveOffer);
    return () => {
      cancelled = true;
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', fetchActiveOffer);
    };
  }, []);

  useEffect(() => {
    if (
      isHovered ||
      (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) ||
      activeSlides.length < 2
    ) {
      return;
    }
    const timer = window.setInterval(() => setCurrentIdx((value) => (value + 1) % activeSlides.length), 8000);
    return () => window.clearInterval(timer);
  }, [isHovered, activeSlides.length]);

  function advance(direction: number) {
    setCurrentIdx((value) => (value + direction + activeSlides.length) % activeSlides.length);
  }

  return (
    <section
      className={`campaign-hero${featuredOffer ? ' has-offer' : ''}`}
      aria-label="Orlino campaign"
      aria-roledescription="carousel"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsHovered(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsHovered(false);
      }}
      onTouchStart={(event) => setTouchStart(event.touches[0].clientX)}
      onTouchEnd={(event) => {
        if (touchStart !== null && Math.abs(touchStart - event.changedTouches[0].clientX) > 50) {
          advance((touchStart > event.changedTouches[0].clientX ? 1 : -1) * (isRtl ? -1 : 1));
        }
        setTouchStart(null);
      }}
    >
      {activeSlides.map((slide, slideIndex) => {
        const isOffer = slide.id.startsWith('offer-');
        return (
          <div
            key={slide.id}
            className={`campaign-slide ${slideIndex === index ? 'is-active' : ''}`}
            aria-hidden={slideIndex !== index}
            inert={slideIndex !== index}
          >
            <div className="campaign-image">
              {isVideoMediaUrl(slide.desktopImageUrl) ? (
                slideIndex === index ? (
                  <video
                    src={slide.desktopImageUrl}
                    muted
                    loop
                    autoPlay
                    playsInline
                    preload="metadata"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : null
              ) : (
                <Image
                  src={slide.desktopImageUrl}
                  alt={
                    slide.id === 'rose-reverie'
                      ? 'A burgundy handbag and blush silk dress in soft afternoon sunlight'
                      : slide.id === 'poetry-in-details'
                      ? 'A sculptural burgundy shoulder bag on draped rose silk'
                      : isOffer
                      ? 'Exclusive Orlina luxury handbag special promotion'
                      : (isRtl ? slide.titleAr : slide.titleEn)
                  }
                  fill
                  sizes="100vw"
                  priority={slideIndex === 0}
                  className="object-cover"
                />
              )}
            </div>
            <div className="campaign-wash" />
            <div className="campaign-content">
              <div className="eyebrow">
                <span className="fine-line" />
                {isOffer
                  ? (isRtl ? 'عرض لفترة محدودة · تشكيلة خاصة' : 'Limited time special offer')
                  : (isRtl ? 'حقائب أورلينا' : 'A new chapter of everyday elegance')}
              </div>
              {slideIndex === index ? (
                <h1>
                  {(isRtl ? slide.titleAr : slide.titleEn).split('\n').map((line, i) => (
                    <span key={line} className={i === 1 ? 'hero-italic' : ''}>
                      {line}
                    </span>
                  ))}
                </h1>
              ) : (
                <h2>
                  {(isRtl ? slide.titleAr : slide.titleEn).split('\n').map((line, i) => (
                    <span key={line} className={i === 1 ? 'hero-italic' : ''}>
                      {line}
                    </span>
                  ))}
                </h2>
              )}
              <p>{isRtl ? slide.subtitleAr || slide.subtitleEn : slide.subtitleEn}</p>
              <Link href={slide.ctaLink || '/shop'} className="button-primary">
                <span>{isRtl ? slide.ctaTextAr || 'تسوقي العرض' : slide.ctaTextEn || 'Shop the offer'}</span>
                <ArrowRight size={17} strokeWidth={1.3} className="rtl:rotate-180" />
              </Link>
              <span className="hero-footnote">
                {isOffer
                  ? (isRtl ? 'العرض سارٍ لفترة محدودة وحتى نفاد الكمية' : 'Offer valid for a limited time while quantities last.')
                  : (isRtl ? 'توصيل إلى جميع محافظات مصر' : 'Considered details. Effortless style.')}
              </span>
            </div>
            <span className="campaign-side-note" dir="ltr">
              {isOffer ? 'THE ORLINA EDIT — EXCLUSIVE OFFER' : 'THE ORLINA EDIT — VOL. 01'}
            </span>
          </div>
        );
      })}

      <div className="campaign-controls" dir="ltr">
        <div className="slide-pagination">
          {activeSlides.map((slide, slideIndex) => (
            <button
              key={slide.id}
              onClick={() => setCurrentIdx(slideIndex)}
              aria-label={`Go to slide ${slideIndex + 1}`}
              aria-current={slideIndex === index ? 'true' : undefined}
            >
              <span>0{slideIndex + 1}</span>
              <i className={slideIndex === index ? 'active' : ''} />
            </button>
          ))}
        </div>
        <div className="slide-arrows">
          <button onClick={() => advance(-1)} aria-label="Previous slide">
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => advance(1)} aria-label="Next slide">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}
