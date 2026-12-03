import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { STORE_CACHE_SECONDS } from './catalog-cache';
import { parseShippingPolicy, SHIPPING_POLICY_KEY } from './shipping-policy';

export const SHIPPING_POLICY_CACHE_TAG = 'shipping-policy';

const getCachedShippingPolicyRecord = unstable_cache(
  () => prisma.siteSetting.findUnique({
    where: { key: SHIPPING_POLICY_KEY },
    select: { value: true, updatedAt: true },
  }),
  ['shipping-policy-record-v1'],
  { tags: [SHIPPING_POLICY_CACHE_TAG], revalidate: STORE_CACHE_SECONDS },
);

export const getShippingPolicy = cache(async () => {
  try {
    const record = await getCachedShippingPolicyRecord();
    return { ...parseShippingPolicy(record?.value), updatedAt: record?.updatedAt.toISOString() ?? null };
  } catch {
    return { ...parseShippingPolicy(null), updatedAt: null };
  }
});
