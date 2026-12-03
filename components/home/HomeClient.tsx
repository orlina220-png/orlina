'use client';

import React from 'react';
import { HeroSlider } from './HeroSlider';
import type { SlideData } from '@/lib/hero-slides';
import { CollectionSection } from './CollectionSection';
import { EditorialStory, StorePromises } from './EditorialStory';
import { ShopByCategorySection, type CategoryItem } from './ShopByCategorySection';
import type { ProductCardProps } from '../shop/ProductCard';

interface HomeClientProps {
  slides: SlideData[];
  newArrivals: ProductCardProps['product'][];
  bestSellers: ProductCardProps['product'][];
  saleProducts: ProductCardProps['product'][];
  categories: CategoryItem[];
}

export function HomeClient({
  slides,
  newArrivals,
  bestSellers,
  saleProducts,
  categories,
}: HomeClientProps) {
  return (
    <>
      {/* 1. Hero Slider (Q04 / Q05) */}
      <HeroSlider slides={slides} />

      <StorePromises />

      <ShopByCategorySection categories={categories} />

      <CollectionSection
        sale
        products={saleProducts}
      />

      {/* 2. STRICT SHOPPING SECTION 1: NEW ARRIVALS */}
      <CollectionSection
        products={newArrivals}
      />

      <EditorialStory />
      <CollectionSection
        bestSellers
        products={bestSellers}
      />

    </>
  );
}
