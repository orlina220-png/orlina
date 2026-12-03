import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { STORE_CACHE_SECONDS } from './catalog-cache';
import { parseReturnsPolicy, RETURNS_POLICY_KEY } from './returns-policy';

export const RETURNS_POLICY_CACHE_TAG = 'returns-policy';

const getCachedReturnsPolicyRecord = unstable_cache(
  () => prisma.siteSetting.findUnique({
    where: { key: RETURNS_POLICY_KEY },
    select: { value: true, updatedAt: true },
  }),
  ['returns-policy-record-v1'],
  { tags: [RETURNS_POLICY_CACHE_TAG], revalidate: STORE_CACHE_SECONDS },
);

export const getReturnsPolicy = cache(async () => {
  try {
    const record = await getCachedReturnsPolicyRecord();
    return { ...parseReturnsPolicy(record?.value), updatedAt: record?.updatedAt.toISOString() ?? null };
  } catch {
    return { ...parseReturnsPolicy(null), updatedAt: null };
  }
});
