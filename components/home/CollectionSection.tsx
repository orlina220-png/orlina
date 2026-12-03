'use client';

import Link from '@/components/ui/IntentLink';
import { ArrowRight } from 'lucide-react';
import { ProductCard, type ProductCardProps } from '@/components/shop/ProductCard';
import { useLocale } from '@/lib/locale-context';

interface CollectionSectionProps {
  products: ProductCardProps['product'][];
  bestSellers?: boolean;
  sale?: boolean;
}

export function CollectionSection({ products, bestSellers = false, sale = false }: CollectionSectionProps) {
  const { isRtl } = useLocale();
  if (sale && products.length === 0) return null;
  const label = sale
    ? (isRtl ? 'عروض خاصة' : 'On Sale')
    : bestSellers ? (isRtl ? 'الأكثر مبيعاً' : 'Best Sellers') : (isRtl ? 'وصل حديثاً' : 'New Arrivals');
  const title = sale
    ? (isRtl ? 'منتجات بأسعار مخفضة' : 'A little something, for a little less.')
    : bestSellers ? (isRtl ? 'الأكثر مبيعاً' : 'Forever favourites') : (isRtl ? 'أحدث المنتجات' : 'Meet your next favourite.');
  const description = sale
    ? (isRtl ? 'تسوقي المنتجات المعروضة بسعر أقل.' : 'Selected pieces, at a special price while the offer lasts.')
    : bestSellers ? (isRtl ? 'هذه الحقائب هي الأكثر طلباً.' : 'The pieces you come back to. And carry everywhere.') : (isRtl ? 'تصفحي أحدث الحقائب التي وصلت إلى المتجر.' : 'A little something new. A little more you.');
  return (
    <section className={`collection-section ${bestSellers ? 'collection-favourites' : ''} ${sale ? 'collection-sale' : ''}`}>
      <div className="editorial-container">
        <div className="section-heading">
          <div><span className="collection-section-label">{label}</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          <Link className="text-link" href={sale ? '/shop?filter=sale' : bestSellers ? '/shop?sort=best_selling' : '/shop?filter=new'}>{isRtl ? 'عرض الكل' : 'Explore the edit'}<ArrowRight size={16} strokeWidth={1.3} className="rtl:rotate-180" /></Link>
        </div>
        {products.length ? <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-7">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} sale={sale} />)}</div> : <div className="collection-empty"><span aria-hidden="true">✧</span><p>{isRtl ? 'لا توجد منتجات حالياً.' : 'Something beautiful is on its way.'}</p><Link href="/shop" className="text-link">{isRtl ? 'عرض كل المنتجات' : 'Discover the collection'}<ArrowRight size={16} /></Link></div>}
      </div>
    </section>
  );
}
