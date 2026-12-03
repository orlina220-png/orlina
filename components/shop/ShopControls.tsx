'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from '@/lib/locale-context';
import { Select, type SelectOption } from '@/components/ui/Select';
import { ArrowUpDown, Filter, ShoppingBag } from 'lucide-react';
import { startNavigationProgress } from '@/lib/navigation-progress';

interface ShopControlsProps {
  availableColors: Array<{ hex: string; nameEn: string; nameAr: string }>;
  categories: Array<{ id: string; slug: string; nameEn: string; nameAr: string }>;
  selectedColor: string | null;
  selectedCategory: string | null;
  onSelectColor: (colorHex: string | null) => void;
  sortBy: 'newest' | 'best_selling';
  onSelectSort: (sort: 'newest' | 'best_selling') => void;
}

export function ShopControls({
  availableColors,
  categories,
  selectedColor,
  selectedCategory,
  onSelectColor,
  sortBy,
  onSelectSort,
}: ShopControlsProps) {
  const { t, isRtl } = useLocale();
  const router = useRouter();

  const colorOptions = useMemo<SelectOption[]>(() => [
    {
      value: '',
      label: t.shop.filterAllColors,
      icon: <span className="shop-control-color-dot shop-control-color-dot--all" />,
    },
    ...availableColors.map((color) => ({
      value: color.hex,
      label: isRtl ? color.nameAr : color.nameEn,
      icon: <span className="shop-control-color-dot" style={{ backgroundColor: color.hex }} />,
    })),
  ], [availableColors, isRtl, t.shop.filterAllColors]);

  const categoryOptions = useMemo<SelectOption[]>(() => [
    { value: '', label: isRtl ? 'كل المنتجات' : 'All products', icon: <ShoppingBag size={16} /> },
    ...categories.map((category) => ({
      value: category.slug,
      label: isRtl ? category.nameAr : category.nameEn,
    })),
  ], [categories, isRtl]);

  function selectCategory(category: string) {
    const params = new URLSearchParams(window.location.search);
    params.delete('category');
    if (category) params.set('category', category);
    const query = params.toString();
    const href = `/shop${query ? `?${query}` : ''}`;
    startNavigationProgress(href);
    router.push(href);
  }

  return (
    <div className="shop-controls mb-8 rounded-sm border border-[#E9D9DE] bg-white p-4 shadow-boutique sm:p-5">
      <section className="shop-control-group" aria-label={t.shop.filterColor}>
        <span className="shop-control-label"><Filter className="h-3.5 w-3.5 text-[#A56A78]" />{t.shop.filterColor}</span>
        <Select
          value={selectedColor ?? ''}
          options={colorOptions}
          onChange={(value) => onSelectColor(value || null)}
          label={t.shop.filterColor}
          dir={isRtl ? 'rtl' : 'ltr'}
          compact
          className="shop-controls-select"
        />
      </section>

      <section className="shop-control-group" aria-label={t.nav.categories}>
        <span className="shop-control-label"><ShoppingBag className="h-3.5 w-3.5 text-[#A56A78]" />{t.nav.categories}</span>
        <Select
          value={selectedCategory ?? ''}
          options={categoryOptions}
          onChange={selectCategory}
          label={t.nav.categories}
          dir={isRtl ? 'rtl' : 'ltr'}
          compact
          className="shop-controls-select"
        />
      </section>

      <section className="shop-sort-control" aria-label={isRtl ? 'ترتيب المنتجات' : 'Sort products'}>
        <span className="shop-control-label"><ArrowUpDown className="h-3.5 w-3.5 text-[#A56A78]" />{isRtl ? 'ترتيب المنتجات' : 'Sort products'}</span>
        <div className="flex items-center justify-start gap-2 md:justify-end">
          <button
            type="button"
            onClick={() => onSelectSort('newest')}
            aria-pressed={sortBy === 'newest'}
            className={`min-h-9 rounded-full border px-3 py-2 text-[10px] font-semibold transition-all active:scale-[0.98] ${
              sortBy === 'newest'
                ? 'border-[#532735] bg-[#532735] text-white shadow-sm'
                : 'border-[#E9D9DE] bg-[#FFFAFB] text-[#532735] hover:border-[#CDAFBC]'
            }`}
          >
            {t.shop.sortNewest}
          </button>
          <button
            type="button"
            onClick={() => onSelectSort('best_selling')}
            aria-pressed={sortBy === 'best_selling'}
            className={`min-h-9 rounded-full border px-3 py-2 text-[10px] font-semibold transition-all active:scale-[0.98] ${
              sortBy === 'best_selling'
                ? 'border-[#532735] bg-[#532735] text-white shadow-sm'
                : 'border-[#E9D9DE] bg-[#FFFAFB] text-[#532735] hover:border-[#CDAFBC]'
            }`}
          >
            {t.shop.sortBestSelling}
          </button>
        </div>
      </section>
    </div>
  );
}
