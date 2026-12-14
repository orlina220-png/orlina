'use client';

import React, { useState } from 'react';
import { useStorePathname } from '@/lib/use-store-pathname';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { CartDrawer } from '../cart/CartDrawer';
import { FullscreenSearchModal } from '../search/FullscreenSearchModal';
import { StoreExperienceEffects } from './StoreExperienceEffects';
import { OfferPopup } from './OfferPopup';
import type { PublicSettings } from '@/lib/public-settings-client';
import type { CategoryItem } from '@/components/home/ShopByCategorySection';

export function StoreLayoutClient({
  children,
  categories,
  settings,
}: {
  children: React.ReactNode;
  categories: CategoryItem[];
  settings: PublicSettings;
}) {
  const pathname = useStorePathname();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const isAdminRoute = pathname?.startsWith('/admin');
  // The Access Denied page stands alone: no navigation into routes the visitor cannot open.
  const isBareRoute = isAdminRoute || pathname === '/access-denied';

  if (isBareRoute) {
    return <>{children}</>;
  }

  return (
    <div className="storefront min-h-screen flex flex-col">
      <StoreExperienceEffects />
      <Navbar categories={categories} onOpenSearch={() => setIsSearchOpen(true)} />
      
      <main key={pathname} className="store-page-transition flex-1">
        {children}
      </main>

      <Footer settings={settings} />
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
