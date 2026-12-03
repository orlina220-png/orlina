'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from '@/components/ui/IntentLink';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductGallery } from './ProductGallery';
import { ProductDetails, type DetailProduct } from './ProductDetails';
import { initialProductVariant, productImagePosition } from '@/lib/product-image';
import { useLocale } from '@/lib/locale-context';
import { formatEgp } from '@/lib/money';
import { getProductPrice } from '@/lib/product-pricing';
import { isVideoMediaUrl } from '@/lib/media';
import { trackViewContent } from '@/lib/analytics/meta-events';

interface ProductViewClientProps {
  product: DetailProduct;
  relatedProducts?: DetailProduct[];
}

export function ProductViewClient({ product, relatedProducts = [] }: ProductViewClientProps) {
  const { isRtl } = useLocale();
  const defaultVariant = initialProductVariant(product.colorVariants, product.images);

  const [selectedColorId, setSelectedColorId] = useState<string>(
    defaultVariant?.id || ''
  );
  const [discountPercent, setDiscountPercent] = useState<number | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Meta ViewContent: once per product page view (the ref absorbs React Strict Mode's re-run).
  const viewedProductId = useRef<string | null>(null);
  useEffect(() => {
    if (viewedProductId.current === product.id) return;
    viewedProductId.current = product.id;
    trackViewContent({
      id: product.id,
      nameEn: product.nameEn,
      categoryNameEn: product.category?.nameEn,
      price: getProductPrice(product.basePrice, product.discountPrice ?? null, defaultVariant?.priceOverride).price,
    });
  }, [product.id, product.nameEn, product.category?.nameEn, product.basePrice, product.discountPrice, defaultVariant?.priceOverride]);

  const scrollRelated = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = 300;
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  return (
    <div className="product-view-layout space-y-10 sm:space-y-16">
      {/* Top 2-Column Section (Gallery on Left, Details on Right) */}
      <div className="grid grid-cols-1 items-start gap-5 sm:gap-8 lg:grid-cols-12 lg:gap-14">
        {/* Left Column: Image Gallery (5 / 12) */}
        <div className="w-full lg:sticky lg:top-24 lg:col-span-6">
          <ProductGallery
            images={product.images}
            selectedColorId={selectedColorId}
            discountPercent={discountPercent}
            onImageSelect={setSelectedColorId}
          />
        </div>

        {/* Right Column: Details & Color Selection (6 / 12) */}
        <div className="w-full lg:col-span-6">
          <ProductDetails
            product={product}
            selectedColorId={selectedColorId}
            onColorChange={setSelectedColorId}
            onDiscountCalculated={(percent) => setDiscountPercent(percent)}
          />
        </div>
      </div>

      {/* Bottom Section: "You might also like" (Matching Template Image) */}
      {relatedProducts && relatedProducts.length > 0 && (
        <section className="border-t border-gray-100 pt-8 sm:pt-12" dir={isRtl ? 'rtl' : 'ltr'}>
          {/* Section Heading & Navigation Arrows */}
          <div className="mb-5 flex items-center justify-between sm:mb-8">
            <h2 className="text-xl sm:text-2xl font-bold text-[#1E1215] tracking-tight">
              {isRtl ? 'قد يعجبكِ أيضاً' : 'You might also like'}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollRelated(isRtl ? 'right' : 'left')}
                aria-label={isRtl ? 'السابق' : 'Previous'}
                className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-black hover:border-gray-400 transition-colors"
              >
                <ChevronLeft size={16} className="rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => scrollRelated(isRtl ? 'left' : 'right')}
                aria-label={isRtl ? 'التالي' : 'Next'}
                className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-black hover:border-gray-400 transition-colors"
              >
                <ChevronRight size={16} className="rtl:rotate-180" />
              </button>
            </div>
          </div>

          {/* Related Products Grid / Carousel */}
          <div
            ref={scrollContainerRef}
            className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto pb-4 scrollbar-none"
          >
            {relatedProducts.map((relProduct) => {
              const photos = relProduct.images.filter((img) => !isVideoMediaUrl(img.url));
              const primaryPhoto =
                photos.find((img) => img.isMain)?.url ||
                photos[0]?.url ||
                '/brand/poetry-in-details-v2.webp';

              const { price, originalPrice, hasDiscount } = getProductPrice(
                relProduct.basePrice,
                relProduct.discountPrice ?? null
              );

              return (
                <Link
                  key={relProduct.id}
                  href={`/product/${relProduct.slug}`}
                  className="group flex flex-col space-y-2.5 text-start"
                >
                  {/* Photo Canvas */}
                  <div className="relative aspect-[3/4] w-full bg-[#FBF7F8] rounded-xl overflow-hidden border border-gray-100 group-hover:shadow-md transition-shadow">
                    <Image
                      src={primaryPhoto}
                      alt={isRtl ? relProduct.nameAr : relProduct.nameEn}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                      style={{ objectPosition: productImagePosition(primaryPhoto) }}
                    />
                  </div>

                  {/* Title & Pricing */}
                  <div>
                    <h3 className="font-semibold text-xs sm:text-sm text-[#1E1215] group-hover:text-[#532735] transition-colors truncate">
                      {isRtl ? relProduct.nameAr : relProduct.nameEn}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-bold text-xs sm:text-sm text-[#1E1215]">
                        {formatEgp(price, isRtl ? 'ar' : 'en')}
                      </span>
                      {hasDiscount && (
                        <del className="text-[11px] text-gray-400 line-through">
                          {formatEgp(originalPrice, isRtl ? 'ar' : 'en')}
                        </del>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
