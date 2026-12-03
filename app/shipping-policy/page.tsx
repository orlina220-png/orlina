import React from 'react';
import type { Metadata } from 'next';
import { ShippingPolicyContent } from '@/components/policy/ShippingPolicyContent';

export const metadata: Metadata = {
  title: 'Shipping Policy',
  description: 'ORLINO shipping guidelines, delivery timelines, and governorate coverage across Egypt.',
};

// Static, cached for a day; saving the shipping policy refreshes it at once.
export const revalidate = 86400;

export default async function ShippingPolicyPage() {
  return <ShippingPolicyContent />;
}
