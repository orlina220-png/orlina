import { cache } from 'react';
import { prisma } from './prisma';
import { DEFAULT_PUBLIC_SETTINGS, type PublicSettings } from './public-settings-client';
import { PUBLIC_SETTINGS_TAG, readPublicData } from './public-cache';
import { parseReturnsPolicy, RETURNS_POLICY_KEY } from './returns-policy';
import { parseShippingPolicy, SHIPPING_POLICY_KEY } from './shipping-policy';
import { RETURNS_POLICY_CACHE_TAG } from './returns-policy-server';
import { SHIPPING_POLICY_CACHE_TAG } from './shipping-policy-server';

export const publicSettingKeys = Object.keys(DEFAULT_PUBLIC_SETTINGS);

export function publicContactSettings(rows: { key: string; value: string }[]): PublicSettings {
  const result = { ...DEFAULT_PUBLIC_SETTINGS };
  for (const { key, value } of rows) {
    if (Object.hasOwn(result, key) && (value || key.endsWith('_enabled'))) result[key as keyof PublicSettings] = value;
  }
  return result;
}

// The shell always renders both policies and the footer. Read only these public keys together.
export const getStoreSettings = cache(async () => {
  const records = await readPublicData('store-layout',
    [PUBLIC_SETTINGS_TAG, RETURNS_POLICY_CACHE_TAG, SHIPPING_POLICY_CACHE_TAG], 1800,
    () => prisma.siteSetting.findMany({
      where: { key: { in: [...publicSettingKeys, RETURNS_POLICY_KEY, SHIPPING_POLICY_KEY] } },
      select: { key: true, value: true },
    })).catch(() => []);
  const contact = publicContactSettings(records);
  return {
    contact,
    hotline: records.find(row => row.key === 'concierge_phone')?.value || contact.social_whatsapp_number,
    policy: parseReturnsPolicy(records.find(row => row.key === RETURNS_POLICY_KEY)?.value).policy,
    shippingPolicy: parseShippingPolicy(records.find(row => row.key === SHIPPING_POLICY_KEY)?.value).policy,
  };
});
