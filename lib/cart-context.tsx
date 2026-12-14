'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { priceOffers, type OfferPricing } from './offers';
import { trackAddToCart } from './analytics/meta-events';

export interface CartItem {
  id: string; // unique cart line ID: `${productId}-${colorVariantId}`
  productId: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  colorVariantId: string;
  colorNameEn: string;
  colorNameAr: string;
  colorHex: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  maxStock: number;
  imageUrl: string;
  offerQuantity?: number | null;
  offerPrice?: number | null;
}

interface CartContextType {
  items: CartItem[];
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  addItem: (item: Omit<CartItem, 'id'>) => void;
  updateQuantity: (id: string, delta: number) => void;
  removeItem: (id: string) => void;
  changeItemColor: (oldId: string, newVariant: { id: string; nameEn: string; nameAr: string; hex: string; sku: string; stock: number; price?: number }) => void;
  clearCart: () => void;
  subtotal: number;
  baseSubtotal: number;
  discountTotal: number;
  appliedOffer: OfferPricing['appliedOffer'];
  lineSubtotals: Record<string, number>;
  isPricing: boolean;
  pricingError: string;
  refreshPricing: () => void;
  totalCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'orlina_guest_cart_v1';
const QUOTE_REFRESH_INTERVAL = 5 * 60 * 1000;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [pricingVersion, setPricingVersion] = useState(0);
  const [pricingState, setPricingState] = useState<{ key: string; data: OfferPricing | null; error: string; checkedAt: number }>({ key: '', data: null, error: '', checkedAt: 0 });
  const refreshPricing = useCallback(() => setPricingVersion(value => value + 1), []);
  const requestBody = items.length ? JSON.stringify({ pricingOnly: true, items: items.map(item => ({ colorVariantId: item.colorVariantId, quantity: item.quantity })) }) : '';
  const pricingKey = requestBody + ':' + pricingVersion;
  const pricingVisible = isOpen || pathname === '/checkout';

  useEffect(() => {
    if (!pricingVisible || !requestBody) return;
    if (pricingState.key === pricingKey && Date.now() - pricingState.checkedAt < QUOTE_REFRESH_INTERVAL) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/cart/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: requestBody, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not verify current prices.');
        if (!controller.signal.aborted) setPricingState({ key: pricingKey, data, error: '', checkedAt: Date.now() });
      } catch (error) {
        if (!controller.signal.aborted) setPricingState({ key: pricingKey, data: null, error: error instanceof Error ? error.message : 'Could not verify current prices.', checkedAt: Date.now() });
      }
    }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [requestBody, pricingKey, pricingVisible, pricingState.key, pricingState.checkedAt]);

  useEffect(() => {
    if (!requestBody || !pricingVisible || pricingState.key !== pricingKey) return;
    const refreshOnFocus = () => {
      if (Date.now() - pricingState.checkedAt >= QUOTE_REFRESH_INTERVAL) refreshPricing();
    };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [requestBody, pricingVisible, pricingKey, pricingState.key, pricingState.checkedAt, refreshPricing]);


  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(CART_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        queueMicrotask(() => {
          setItems(parsed);
          setIsLoaded(true);
        });
        return;
      }
    } catch {
      // Ignore parse errors
    }
    queueMicrotask(() => {
      setIsLoaded(true);
    });
  }, []);

  // Save to localStorage
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota exceeded
    }
  }, [items, isLoaded]);

  const openCart = () => setIsOpen(true);
  const closeCart = () => setIsOpen(false);
  const toggleCart = () => setIsOpen((prev) => !prev);

  const addItem = (newItem: Omit<CartItem, 'id'>) => {
    if (!Number.isInteger(newItem.maxStock) || newItem.maxStock <= 0 || !Number.isInteger(newItem.quantity) || newItem.quantity <= 0) return;
    const lineId = `${newItem.productId}-${newItem.colorVariantId}`;
    // Meta AddToCart counts only pieces that actually go into the bag (stock caps the quantity).
    const currentQuantity = items.find((item) => item.id === lineId)?.quantity ?? 0;
    const addedQuantity = Math.min(newItem.maxStock, currentQuantity + newItem.quantity) - currentQuantity;
    if (addedQuantity > 0) {
      trackAddToCart({ colorVariantId: newItem.colorVariantId, nameEn: newItem.nameEn, unitPrice: newItem.unitPrice, quantity: addedQuantity });
    }
    setItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.id === lineId);
      if (existingIndex > -1) {
        const updated = [...prev];
        const currentQty = updated[existingIndex].quantity;
        const max = newItem.maxStock;
        const newQty = Math.min(max, currentQty + newItem.quantity);
        updated[existingIndex] = { ...newItem, id: lineId, quantity: newQty };
        return updated;
      } else {
        return [...prev, { ...newItem, quantity: Math.min(newItem.maxStock, newItem.quantity), id: lineId }];
      }
    });
    // Ultimate Interactive Smart Cart requirement: open immediately upon adding
    setIsOpen(true);
  };

  const updateQuantity = (id: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0 || item.maxStock <= 0) return null;
            const capped = Math.min(item.maxStock, nextQty);
            return { ...item, quantity: capped };
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const changeItemColor = (
    oldId: string,
    newVariant: { id: string; nameEn: string; nameAr: string; hex: string; sku: string; stock: number; price?: number }
  ) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.id === oldId);
      if (!existing || !Number.isInteger(newVariant.stock) || newVariant.stock <= 0) return prev;

      const newId = `${existing.productId}-${newVariant.id}`;
      // Remove old item
      const filtered = prev.filter((i) => i.id !== oldId);

      // Check if target color already exists in cart
      const targetExisting = filtered.find((i) => i.id === newId);
      if (targetExisting) {
        return filtered.map((i) =>
          i.id === newId
            ? {
              ...i,
              maxStock: newVariant.stock,
              unitPrice: newVariant.price !== undefined ? newVariant.price : i.unitPrice,
              quantity: Math.min(newVariant.stock, i.quantity + existing.quantity),
            }
            : i
        );
      }

      const updatedItem: CartItem = {
        ...existing,
        id: newId,
        colorVariantId: newVariant.id,
        colorNameEn: newVariant.nameEn,
        colorNameAr: newVariant.nameAr,
        colorHex: newVariant.hex,
        sku: newVariant.sku,
        unitPrice: newVariant.price !== undefined ? newVariant.price : existing.unitPrice,
        maxStock: newVariant.stock,
        quantity: Math.min(newVariant.stock, existing.quantity),
      };

      return [...filtered, updatedItem];
    });
  };

  const clearCart = () => {
    setItems([]);
  };

  const fallback = priceOffers(items.map(item => ({ ...item, id: item.colorVariantId })), []);
  const currentPricing = pricingState.key === pricingKey ? pricingState : null;
  const pricing = currentPricing?.data ?? fallback;
  const subtotal = pricing.total;
  const isPricing = items.length > 0 && !currentPricing;
  const pricingError = currentPricing?.error ?? '';
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        isOpen,
        openCart,
        closeCart,
        toggleCart,
        addItem,
        updateQuantity,
        removeItem,
        changeItemColor,
        clearCart,
        subtotal,
        baseSubtotal: pricing.baseSubtotal,
        discountTotal: pricing.discountTotal,
        appliedOffer: pricing.appliedOffer,
        lineSubtotals: pricing.lineSubtotals,
        isPricing,
        pricingError,
        refreshPricing,
        totalCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
