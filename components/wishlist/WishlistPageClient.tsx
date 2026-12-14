'use client';

import { useEffect, useState } from 'react';
import Link from '@/components/ui/IntentLink';
import { Heart } from 'lucide-react';
import { ProductCard, type ProductCardProps } from '@/components/shop/ProductCard';
import { useLocale } from '@/lib/locale-context';
import { useWishlist } from '@/lib/wishlist-context';

type WishlistProduct = ProductCardProps['product'];

export function WishlistPageClient() {
  const { isRtl } = useLocale();
  const { productIds, isLoaded } = useWishlist();
  const [products, setProducts] = useState<Map<string, WishlistProduct | null>>(() => new Map());
  const [failed, setFailed] = useState('');
  const missing = JSON.stringify(productIds.filter(id => !products.has(id)));
  const loading = !isLoaded || missing !== '[]' && failed !== missing;
  const savedProducts = productIds.flatMap(id => products.get(id) ?? []);

  useEffect(() => {
    const ids: string[] = JSON.parse(missing);
    if (!isLoaded || !ids.length || missing === failed) return;
    const controller = new AbortController();
    async function load() {
      const results = new Map<string, WishlistProduct | null>();
      for (let offset = 0; offset < ids.length; offset += 50) {
        const batch = ids.slice(offset, offset + 50);
        const response = await fetch('/api/wishlist/products', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch), signal: controller.signal,
        });
        if (!response.ok) throw new Error('Could not load wishlist');
        const data: { products: WishlistProduct[] } = await response.json();
        const cards = new Map(data.products.map(product => [product.id, product]));
        for (const id of batch) results.set(id, cards.get(id) ?? null);
      }
      if (!controller.signal.aborted) setProducts(previous => new Map([...previous, ...results]));
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(missing); });
    return () => controller.abort();
  }, [isLoaded, missing, failed]);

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

      {failed === missing ? (
        <button className="button-primary mx-auto my-12" onClick={() => setFailed('')}>
          {isRtl ? 'حاولي مرة أخرى' : 'Try loading your wishlist again'}
        </button>
      ) : loading ? (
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
