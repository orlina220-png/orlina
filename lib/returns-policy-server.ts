import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';
import { readPublicData } from './public-cache';
import { parseReturnsPolicy, RETURNS_POLICY_KEY } from './returns-policy';

export const RETURNS_POLICY_CACHE_TAG = 'returns-policy';

const loadPolicyRecord = () => prisma.siteSetting.findUnique({
    where: { key: RETURNS_POLICY_KEY },
    select: { value: true, updatedAt: true },
  });

const readNextPolicyRecord = unstable_cache(loadPolicyRecord, ['returns-policy-record-v1'],
  { tags: [RETURNS_POLICY_CACHE_TAG], revalidate: 1800 },
);

export const getReturnsPolicy = cache(async () => {
  try {
    const record = await readPublicData('returns-policy', [RETURNS_POLICY_CACHE_TAG], 1800, loadPolicyRecord, readNextPolicyRecord);
    return { ...parseReturnsPolicy(record?.value), updatedAt: record?.updatedAt.toISOString() ?? null };
  } catch {
    return { ...parseReturnsPolicy(null), updatedAt: null };
  }
});
