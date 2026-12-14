import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { readPublicData } from './public-cache';
import { parseShippingPolicy, SHIPPING_POLICY_KEY } from './shipping-policy';

export const SHIPPING_POLICY_CACHE_TAG = 'shipping-policy';

const loadPolicyRecord = () => prisma.siteSetting.findUnique({
    where: { key: SHIPPING_POLICY_KEY },
    select: { value: true, updatedAt: true },
  });

const readNextPolicyRecord = unstable_cache(loadPolicyRecord, ['shipping-policy-record-v1'],
  { tags: [SHIPPING_POLICY_CACHE_TAG], revalidate: 1800 },
);

export const getShippingPolicy = cache(async () => {
  try {
    const record = await readPublicData('shipping-policy', [SHIPPING_POLICY_CACHE_TAG], 1800, loadPolicyRecord, readNextPolicyRecord);
    return { ...parseShippingPolicy(record?.value), updatedAt: record?.updatedAt.toISOString() ?? null };
  } catch {
    return { ...parseShippingPolicy(null), updatedAt: null };
  }
});
