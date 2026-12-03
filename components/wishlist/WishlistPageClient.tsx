'use client';

import { useMemo } from 'react';
import Link from '@/components/ui/IntentLink';
import { Heart } from 'lucide-react';
import { ProductCard, type ProductCardProps } from '@/components/shop/ProductCard';
import { useLocale } from '@/lib/locale-context';
import { useWishlist } from '@/lib/wishlist-context';

type WishlistProduct = ProductCardProps['product'];

export function WishlistPageClient({ products }: { products: WishlistProduct[] }) {
  const { isRtl } = useLocale();
  const { productIds, isLoaded } = useWishlist();
  const savedProducts = useMemo(() => {
    const productsById = new Map(products.map((product) => [product.id, product]));
    return productIds.reduce<WishlistProduct[]>((saved, productId) => {
      const product = productsById.get(productId);
      if (product) saved.push(product);
      return saved;
    }, []);
  }, [productIds, products]);

  return (
    <main className="editorial-container py-12 md:py-20" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="shop-heading text-center max-w-2xl mx-auto mb-12">
        <span className="eyebrow justify-center mb-3">{isRtl ? 'اختياراتك الخاصة' : 'Saved for later'}</span>
        <h1 className="font-serif text-5xl sm:text-6xl md:text-7xl text-[#532735]">
          {isRtl ? 'قائمة المفضلة' : 'Wishlist'}
        </h1>
        <p className="mt-3 text-sm text-gray-600 font-sans">
          {isLoaded && savedProducts.length
            ? isRtl ? `${savedProducts.length} حقائب في قائمتك` : `${savedProducts.length} saved ${savedProducts.length === 1 ? 'bag' : 'bags'}`
            : isRtl ? 'الحقائب التي اخترتها لتعودي إليها لاحقًا.' : 'The bags you love, kept together in one place.'}
        </p>
      </header>

      {!isLoaded ? (
        <p className="py-20 text-center text-sm text-gray-500" role="status">
          {isRtl ? 'جارٍ تحميل قائمتك...' : 'Loading your wishlist...'}
        </p>
      ) : savedProducts.length ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {savedProducts.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      ) : (
        <div className="text-center py-20 bg-white rounded-sm border border-[#E9D9DE] p-8">
          <Heart size={30} className="mx-auto mb-4 text-[#A56A78]" strokeWidth={1.4} aria-hidden="true" />
          <p className="font-serif text-xl text-[#532735] font-bold">
            {isRtl ? 'لم تضيفي أي حقيبة إلى المفضلة بعد.' : 'Your wishlist is empty.'}
          </p>
          <Link href="/shop" className="button-primary mt-6">
            {isRtl ? 'تسوّقي الحقائب' : 'Explore the collection'}
          </Link>
        </div>
      )}
    </main>
  );
}
