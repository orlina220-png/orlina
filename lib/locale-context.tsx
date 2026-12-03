'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Locale, DICTIONARY } from './i18n';

interface LocaleContextType {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  toggleLocale: () => void;
  t: typeof DICTIONARY[Locale];
  isRtl: boolean;
}

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

const LOCALE_STORAGE_KEY = 'orlina_locale_pref';

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en');

  useEffect(() => {
    try {
      const stored = localStorage.getItem(LOCALE_STORAGE_KEY) as Locale;
      if (stored === 'ar' || stored === 'en') {
        queueMicrotask(() => {
          setLocaleState(stored);
        });
        document.documentElement.dir = stored === 'ar' ? 'rtl' : 'ltr';
        document.documentElement.lang = stored;
      }
    } catch {
      // Ignore
    }
  }, []);

  const setLocale = (newLoc: Locale) => {
    setLocaleState(newLoc);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, newLoc);
      document.documentElement.dir = newLoc === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = newLoc;
    } catch {
      // Ignore
    }
  };

  const toggleLocale = () => {
    setLocale(locale === 'en' ? 'ar' : 'en');
  };

  const t = DICTIONARY[locale] || DICTIONARY.en;
  const isRtl = locale === 'ar';

  return (
    <LocaleContext.Provider value={{ locale, setLocale, toggleLocale, t, isRtl }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return context;
}
