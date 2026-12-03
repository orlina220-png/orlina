'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

interface WishlistContextValue {
  productIds: string[];
  isLoaded: boolean;
  hasProduct: (productId: string) => boolean;
  toggleProduct: (productId: string) => void;
}

const WishlistContext = createContext<WishlistContextValue | undefined>(undefined);
const WISHLIST_STORAGE_KEY = 'orlina_guest_wishlist_v1';

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [productIds, setProductIds] = useState<string[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')) {
          queueMicrotask(() => {
            setProductIds(parsed);
            setIsLoaded(true);
          });
          return;
        } else {
          throw new Error('Stored wishlist must be an array of product IDs');
        }
      }
    } catch (error) {
      console.error('Unable to load the saved wishlist.', error);
    }
    queueMicrotask(() => {
      setIsLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(productIds));
    } catch (error) {
      console.error('Unable to save the wishlist.', error);
    }
  }, [productIds, isLoaded]);

  const hasProduct = (productId: string) => productIds.includes(productId);
  const toggleProduct = (productId: string) => {
    setProductIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  };

  return (
    <WishlistContext.Provider value={{ productIds, isLoaded, hasProduct, toggleProduct }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error('useWishlist must be used within a WishlistProvider');
  }
  return context;
}
