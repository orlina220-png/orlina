'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useLocale } from './locale-context';
import { DEFAULT_SHIPPING_POLICY, type ShippingPolicy } from './shipping-policy';

const ShippingPolicyContext = createContext<ShippingPolicy>(DEFAULT_SHIPPING_POLICY);

export function ShippingPolicyProvider({ policy, children }: { policy: ShippingPolicy; children: ReactNode }) {
  return <ShippingPolicyContext.Provider value={policy}>{children}</ShippingPolicyContext.Provider>;
}

export function useShippingPolicy() {
  const { locale } = useLocale();
  const policy = useContext(ShippingPolicyContext);
  return policy[locale === 'ar' ? 'ar' : 'en'];
}
