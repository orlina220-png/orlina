'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from '@/components/ui/IntentLink';
import { useStorePathname } from '@/lib/use-store-pathname';
import { useLocale } from '@/lib/locale-context';
import { useCart } from '@/lib/cart-context';
import { House, Search, Compass, Truck, ShoppingCart } from 'lucide-react';

interface MobileBottomNavProps {
  onOpenSearch: () => void;
  isSearchOpen?: boolean;
}

export function MobileBottomNav({ onOpenSearch, isSearchOpen = false }: MobileBottomNavProps) {
  const pathname = useStorePathname();
  const { t, isRtl } = useLocale();
  const { toggleCart, totalCount } = useCart();
  const [cartBouncing, setCartBouncing] = useState(false);
  const [bouncingTab, setBouncingTab] = useState<string | null>(null);
  const bounceTimerRef = useRef<number | null>(null);
  const cartBounceTimerRef = useRef<number | null>(null);

  const triggerBounce = useCallback((tab: string) => {
    setBouncingTab(tab);
    if (bounceTimerRef.current) {
      window.clearTimeout(bounceTimerRef.current);
    }
    bounceTimerRef.current = window.setTimeout(() => {
      setBouncingTab((curr) => (curr === tab ? null : curr));
    }, 550);
  }, []);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current) {
        window.clearTimeout(bounceTimerRef.current);
      }
    };
  }, []);

  // When pathname changes, trigger the bounce on the newly active tab
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (pathname === '/') triggerBounce('home');
      else if (pathname.startsWith('/shop') || pathname.startsWith('/product')) triggerBounce('shop');
      else if (pathname.startsWith('/track')) triggerBounce('track');
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, triggerBounce]);

  useEffect(() => {
    if (!isSearchOpen) return;
    const frame = window.requestAnimationFrame(() => triggerBounce('search'));
    return () => window.cancelAnimationFrame(frame);
  }, [isSearchOpen, triggerBounce]);

  useEffect(() => {
    const handleBounce = () => {
      setCartBouncing(true);
      triggerBounce('cart');
      if (cartBounceTimerRef.current) {
        window.clearTimeout(cartBounceTimerRef.current);
      }
      cartBounceTimerRef.current = window.setTimeout(() => setCartBouncing(false), 600);
    };

    window.addEventListener('cart:item-added', handleBounce);
    return () => {
      window.removeEventListener('cart:item-added', handleBounce);
      if (cartBounceTimerRef.current) {
        window.clearTimeout(cartBounceTimerRef.current);
      }
    };
  }, [triggerBounce]);

  // Hide mobile bottom nav on checkout or admin pages to avoid blocking controls
  if (
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/order-confirmation')
  ) {
    return null;
  }

  const isHome = pathname === '/';
  const isShop = pathname.startsWith('/shop') || pathname.startsWith('/product');
  const isTrack = pathname.startsWith('/track');

  return (
    <nav
      aria-label="Mobile navigation"
      className="mobile-bottom-nav md:hidden fixed bottom-5 inset-x-0 z-40 px-3 sm:px-4 pointer-events-none"
    >
      <div className="flex items-center justify-center gap-2.5 max-w-[420px] mx-auto w-full">
        {/* Main Floating Capsule */}
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="pointer-events-auto flex-1 h-[58px] px-2 bg-[#fffafb] backdrop-blur-none rounded-full border border-[#EFE5E8] shadow-[0_8px_20px_-4px_rgba(83,39,53,0.10),0_3px_8px_-2px_rgba(83,39,53,0.05),inset_0_1px_1px_rgba(255,255,255,0.55)] flex items-center justify-between transition-all"
        >
          {/* Home */}
          <Link
            href="/"
            onClick={() => triggerBounce('home')}
            aria-label={t.nav.home}
            className={`transition-all duration-300 flex items-center justify-center ${
              isHome
                ? 'bg-[#EFE7EB] text-[#532735] px-3.5 py-2 rounded-full font-semibold text-xs gap-1.5 shadow-[inset_0_1px_2px_rgba(83,39,53,0.06)] animate-nav-pill'
                : 'w-10 h-10 rounded-full text-[#856B74] hover:text-[#532735] hover:bg-black/5 active:scale-90 transition-transform'
            }`}
          >
            <div className={bouncingTab === 'home' ? 'animate-nav-spring' : ''}>
              <House
                className={isHome ? 'w-4 h-4 fill-[#532735] text-[#532735] shrink-0' : 'w-5 h-5 shrink-0'}
                strokeWidth={isHome ? 2.2 : 1.75}
              />
            </div>
            {isHome && (
              <span className="whitespace-nowrap tracking-tight animate-nav-label">
                {t.nav.home}
              </span>
            )}
          </Link>

          {/* Search */}
          <button
            type="button"
            onClick={() => {
              triggerBounce('search');
              onOpenSearch();
            }}
            aria-label={t.nav.search}
            className={`transition-all duration-300 flex items-center justify-center ${
              isSearchOpen
                ? 'bg-[#EFE7EB] text-[#532735] px-3.5 py-2 rounded-full font-semibold text-xs gap-1.5 shadow-[inset_0_1px_2px_rgba(83,39,53,0.06)] animate-nav-pill'
                : 'w-10 h-10 rounded-full text-[#856B74] hover:text-[#532735] hover:bg-black/5 active:scale-90 transition-transform'
            }`}
          >
            <div className={bouncingTab === 'search' ? 'animate-nav-spring' : ''}>
              <Search
                className={isSearchOpen ? 'w-4 h-4 text-[#532735] shrink-0' : 'w-5 h-5 shrink-0'}
                strokeWidth={isSearchOpen ? 2.2 : 1.75}
              />
            </div>
            {isSearchOpen && (
              <span className="whitespace-nowrap tracking-tight animate-nav-label">
                {t.nav.search}
              </span>
            )}
          </button>

          {/* Shop */}
          <Link
            href="/shop"
            onClick={() => triggerBounce('shop')}
            aria-label={t.nav.shop}
            className={`transition-all duration-300 flex items-center justify-center ${
              isShop && !isSearchOpen
                ? 'bg-[#EFE7EB] text-[#532735] px-3.5 py-2 rounded-full font-semibold text-xs gap-1.5 shadow-[inset_0_1px_2px_rgba(83,39,53,0.06)] animate-nav-pill'
                : 'w-10 h-10 rounded-full text-[#856B74] hover:text-[#532735] hover:bg-black/5 active:scale-90 transition-transform'
            }`}
          >
            <div className={bouncingTab === 'shop' ? 'animate-nav-spring' : ''}>
              <Compass
                className={isShop && !isSearchOpen ? 'w-4 h-4 text-[#532735] shrink-0' : 'w-5 h-5 shrink-0'}
                strokeWidth={isShop && !isSearchOpen ? 2.2 : 1.75}
              />
            </div>
            {isShop && !isSearchOpen && (
              <span className="whitespace-nowrap tracking-tight animate-nav-label">
                {t.nav.shop}
              </span>
            )}
          </Link>

          {/* Track */}
          <Link
            href="/track"
            onClick={() => triggerBounce('track')}
            aria-label={t.nav.trackOrder}
            className={`transition-all duration-300 flex items-center justify-center ${
              isTrack && !isSearchOpen
                ? 'bg-[#EFE7EB] text-[#532735] px-3.5 py-2 rounded-full font-semibold text-xs gap-1.5 shadow-[inset_0_1px_2px_rgba(83,39,53,0.06)] animate-nav-pill'
                : 'w-10 h-10 rounded-full text-[#856B74] hover:text-[#532735] hover:bg-black/5 active:scale-90 transition-transform'
            }`}
          >
            <div className={bouncingTab === 'track' ? 'animate-nav-spring' : ''}>
              <Truck
                className={isTrack && !isSearchOpen ? 'w-4 h-4 text-[#532735] shrink-0' : 'w-5 h-5 shrink-0'}
                strokeWidth={isTrack && !isSearchOpen ? 2.2 : 1.75}
              />
            </div>
            {isTrack && !isSearchOpen && (
              <span className="whitespace-nowrap tracking-tight animate-nav-label">
                {t.nav.trackOrder}
              </span>
            )}
          </Link>
        </div>

        {/* Floating Cart Circle Button */}
        <button
          type="button"
          onClick={() => {
            triggerBounce('cart');
            toggleCart();
          }}
          aria-label={isRtl ? `سلة التسوق (${totalCount})` : `Shopping Cart (${totalCount})`}
          className={`pointer-events-auto relative shrink-0 w-[58px] h-[58px] bg-[#fffafb] backdrop-blur-none rounded-full border border-[#EFE5E8] shadow-[0_8px_20px_-4px_rgba(83,39,53,0.10),0_3px_8px_-2px_rgba(83,39,53,0.05),inset_0_1px_1px_rgba(255,255,255,0.55)] flex items-center justify-center text-[#532735] hover:text-[#A56A78] active:scale-90 transition-transform ${
            cartBouncing || bouncingTab === 'cart' ? 'animate-nav-spring' : ''
          }`}
        >
          <div className={bouncingTab === 'cart' || cartBouncing ? 'animate-nav-spring' : ''}>
            <ShoppingCart className="w-5 h-5 text-[#532735]" strokeWidth={1.8} />
          </div>
          {totalCount > 0 && (
            <span
              className={`absolute top-2 right-2 min-w-[19px] h-[19px] px-1 bg-[#E11D48] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center shadow-[0_2px_6px_rgba(225,29,72,0.45)] ring-2 ring-white ${
                cartBouncing || bouncingTab === 'cart' ? 'animate-nav-spring' : ''
              }`}
            >
              {totalCount > 99 ? '99+' : totalCount}
            </span>
          )}
        </button>
      </div>
    </nav>
  );
}
