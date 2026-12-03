'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

export function StoreExperienceEffects() {
  const pathname = usePathname();
  const [scrollProgress, setScrollProgress] = useState(0);
  // Page-to-page loading feedback lives in <NavigationProgress> (root layout) and app/loading.tsx.

  // 1. Subtle, silky scroll progress indicator
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const doc = document.documentElement;
          const totalHeight = doc.scrollHeight - window.innerHeight;
          if (totalHeight > 0) {
            const current = (window.scrollY / totalHeight) * 100;
            setScrollProgress(Math.min(100, Math.max(0, current)));
          }
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [pathname]);

  // 2. Simple scroll reveal animation for sections and cards
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;

    const main = document.querySelector('.storefront main');
    if (!main) return;

    const targets = main.querySelectorAll<HTMLElement>(
      'section:not(.campaign-hero), .store-promises > div, .product-card, .category-card, .editorial-story'
    );
    if (!targets.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const element = entry.target as HTMLElement;
          element.classList.add('is-scroll-visible');
          observer.unobserve(element);
        }
      },
      { rootMargin: '0px 0px -36px 0px', threshold: 0.05 }
    );

    const viewportHeight = window.innerHeight;

    targets.forEach((element) => {
      element.classList.add('is-scroll-reveal');
      const rect = element.getBoundingClientRect();
      // Elements already above or within the initial viewport reveal immediately
      if (rect.top < viewportHeight * 0.92) {
        element.classList.add('is-scroll-visible');
      } else {
        observer.observe(element);
      }
    });

    return () => {
      observer.disconnect();
      targets.forEach((element) => {
        element.classList.remove('is-scroll-reveal', 'is-scroll-visible');
      });
    };
  }, [pathname]);

  return (
    <>
      <div
        className="store-scroll-progress"
        style={{ width: `${scrollProgress}%` }}
        aria-hidden="true"
      />
    </>
  );
}
