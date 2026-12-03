'use client';

import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';

export interface CategoryItem {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  imageUrl?: string | null;
}

export function ShopByCategorySection({ categories }: { categories: CategoryItem[] }) {
  const { isRtl } = useLocale();

  if (!categories.length) return null;

  return (
    <section className="category-section" aria-label={isRtl ? 'تسوقي حسب النوع' : 'Shop by category'}>
      <div className="editorial-container">
        <div className="category-heading-row">
          <div className="category-header">
            <span className="eyebrow">{isRtl ? 'التصنيفات' : 'CATEGORIES'}</span>
            <h2>{isRtl ? 'تسوقي حسب الفئة' : 'Shop by category'}</h2>
          </div>
          <Link href="/shop" className="category-view-all">
            {isRtl ? 'عرض الكل' : 'View all'}
            <ArrowRight size={16} className={isRtl ? 'rotate-180' : ''} aria-hidden="true" />
          </Link>
        </div>
        <nav className="category-grid" aria-label={isRtl ? 'التصنيفات' : 'Categories'}>
          {categories.map((category) => (
            <Link key={category.id} href={`/shop?category=${encodeURIComponent(category.slug)}`} className="category-card group">
              <div className="category-image relative overflow-hidden bg-[#FAF3F5]">
                {category.imageUrl ? (
                  <Image
                    src={category.imageUrl}
                    alt={isRtl ? category.nameAr : category.nameEn}
                    fill
                    sizes="(max-width: 767px) 110px, (max-width: 1024px) 240px, 220px"
                    className="object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : (
                  <div className="category-image-fallback"><ShoppingBag size={24} strokeWidth={1.3} /></div>
                )}
              </div>
              <div className="category-title">
                <h3>{isRtl ? category.nameAr : category.nameEn}</h3>
                <span className="category-action" aria-hidden="true">
                  <span>{isRtl ? 'تسوقي الآن' : 'Explore'}</span>
                  <ArrowRight size={12} className={isRtl ? 'rotate-180' : ''} />
                </span>
              </div>
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
