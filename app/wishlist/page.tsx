import type { Metadata } from 'next';
import { WishlistPageClient } from '@/components/wishlist/WishlistPageClient';

export const metadata: Metadata = {
  title: 'Wishlist',
  description: 'View your saved ORLINA handbags.',
};

export default function WishlistPage() {
  return <WishlistPageClient />;
}
