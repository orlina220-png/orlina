import type { Metadata } from 'next';
import { ReturnsPolicyPage } from '@/components/returns/ReturnsPolicyPage';

// Static, cached for a day; saving the returns policy refreshes it at once.
export const revalidate = 86400;
export const metadata: Metadata = { title: 'Returns & Exchanges', description: 'Orlino return and exchange policy.' };

export default function ReturnsPage() {
  return <ReturnsPolicyPage />;
}
