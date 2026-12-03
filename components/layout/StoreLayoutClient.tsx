'use client';

import React, { useState } from 'react';
import { useStorePathname } from '@/lib/use-store-pathname';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { CartDrawer } from '../cart/CartDrawer';
import { FullscreenSearchModal } from '../search/FullscreenSearchModal';
import { StoreExperienceEffects } from './StoreExperienceEffects';
import { OfferPopup } from './OfferPopup';import type { CategoryItem } from '@/components/home/ShopByCategorySection';

export function StoreLayoutClient({
  children,
  categories,
}: {
  children: React.ReactNode;
  categories: CategoryItem[];
}) {
  const pathname = useStorePathname();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const isAdminRoute = pathname?.startsWith('/admin');

  if (isAdminRoute) {
    return <>{children}</>;
  }

  return (
    <div className="storefront min-h-screen flex flex-col">
      <StoreExperienceEffects />
      <Navbar categories={categories} onOpenSearch={() => setIsSearchOpen(true)} />
      
      <main key={pathname} className="store-page-transition flex-1">
        {children}
      </main>

      <Footer />
      <MobileBottomNav
        onOpenSearch={() => setIsSearchOpen(true)}
        isSearchOpen={isSearchOpen}
      />
      <CartDrawer />
      <OfferPopup />
      <FullscreenSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </div>
  );
}
