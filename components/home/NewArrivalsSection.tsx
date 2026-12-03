'use client';

import React from 'react';
import Link from '@/components/ui/IntentLink';
import { useLocale } from '@/lib/locale-context';
import { ProductCard, type ProductCardProps } from '@/components/shop/ProductCard';
import { ArrowRight } from 'lucide-react';

interface NewArrivalsSectionProps {
  products: ProductCardProps['product'][];
}

export function NewArrivalsSection({ products }: NewArrivalsSectionProps) {
  const { t, isRtl } = useLocale();

  return (
    <section className="py-16 md:py-24 bg-[#FCF7F8]/60 border-b border-[#E9D9DE]/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10">
          <div>
            <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] block mb-2">
              ORLINO Editorial 2026
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl md:text-4xl font-bold text-[#532735]">
              {t.home.sectionNewArrivals}
            </h2>
            <p className="mt-2 text-sm text-gray-600 max-w-lg font-sans">
              {t.home.sectionNewArrivalsSubtitle}
            </p>
          </div>

          <div className="mt-4 md:mt-0">
            <Link
              href="/shop?filter=new"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#532735] hover:text-[#A56A78] transition-colors group"
            >
              <span>{t.home.viewAll}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180 transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>

        {/* Product Grid or Curated Empty State */}
        {products && products.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {products.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="p-8 text-center rounded-sm bg-white border border-[#E9D9DE] text-xs text-gray-500">
            {isRtl ? 'ستتوفر منتجات جديدة قريباً.' : 'New luxury silhouettes are arriving soon to our boutique catalog.'}
          </div>
        )}

      </div>
    </section>
  );
}
