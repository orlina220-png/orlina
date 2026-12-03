'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_RETURNS_POLICY, type ReturnsPolicy } from './returns-policy';
import { useLocale } from './locale-context';

const ReturnsPolicyContext = createContext<ReturnsPolicy>(DEFAULT_RETURNS_POLICY);

export function ReturnsPolicyProvider({ policy, children }: { policy: ReturnsPolicy; children: ReactNode }) {
  return <ReturnsPolicyContext.Provider value={policy}>{children}</ReturnsPolicyContext.Provider>;
}

export function useReturnsPolicy() {
  const { locale } = useLocale();
  const policy = useContext(ReturnsPolicyContext);
  return policy[locale === 'ar' ? 'ar' : 'en'];
}
