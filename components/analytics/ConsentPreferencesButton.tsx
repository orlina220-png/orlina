'use client';

import { openConsentPreferences } from '@/lib/analytics/consent';

/** Reopens the advertising-cookie choice so visitors can change or withdraw consent at any time. */
export function ConsentPreferencesButton({ className, label }: { className?: string; label: string }) {
  return (
    <button type="button" onClick={openConsentPreferences} className={className}>
      {label}
    </button>
  );
}
