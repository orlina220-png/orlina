'use client';

import React, { useState, useEffect } from 'react';
import Link from '@/components/ui/IntentLink';
import {
  ShoppingBag,
  Check,
  Plus,
  Minus,
  Truck,
  PackageCheck,
  Tag,
  Heart,
  Share2,
  ShieldCheck,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import { useCart } from '@/lib/cart-context';
import { formatEgp } from '@/lib/money';
import { useReturnsPolicy } from '@/lib/returns-policy-context';
import { useShippingPolicy } from '@/lib/shipping-policy-context';
import { useWishlist } from '@/lib/wishlist-context';
import { getProductPrice, getQuantityOfferSubtotal } from '@/lib/product-pricing';
import { isVideoMediaUrl } from '@/lib/media';
import { productColorSwatchStyle } from '@/lib/product-colors';
import type { ProductCardProps } from '@/components/shop/ProductCard';
import { ProductReviews } from './ProductReviews';

export type DetailProduct = ProductCardProps['product'] & {
  descriptionEn: string;
  descriptionAr: string;
  detailsEn?: string | null;
  detailsAr?: string | null;
  category?: {
    id: string;
    slug: string;
    nameEn: string;
    nameAr: string;
  } | null;
};

export function ProductDetails({
  product,
  selectedColorId,
  onColorChange,
  onDiscountCalculated,
}: {
  product: DetailProduct;
  selectedColorId: string;
  onColorChange: (colorId: string) => void;
  onDiscountCalculated?: (discountPercent: number | null) => void;
}) {
  const { isRtl, t } = useLocale();
  const { addItem } = useCart();
  const { hasProduct, toggleProduct } = useWishlist();
  const returnsCopy = useReturnsPolicy();
  const shippingCopy = useShippingPolicy();

  const [previousColorId, setPreviousColorId] = useState(selectedColorId);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [quantityAnimationKey, setQuantityAnimationKey] = useState(0);
  const [wishlistAnimationKey, setWishlistAnimationKey] = useState(0);
  const [cartAnimationKey, setCartAnimationKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'description' | 'reviews' | 'questions'>('description');

  if (previousColorId !== selectedColorId) {
    setPreviousColorId(selectedColorId);
    setQuantity(1);
    setAdded(false);
  }

  const isWishlisted = hasProduct(product.id);
  const selectedVariant = product.colorVariants.find((v) => v.id === selectedColorId);
  const { price: activePrice, originalPrice, hasDiscount } = getProductPrice(
    product.basePrice,
    product.discountPrice ?? null,
    selectedVariant?.priceOverride
  );

  const discountPercent =
    hasDiscount && originalPrice > activePrice
      ? Math.round(((originalPrice - activePrice) / originalPrice) * 100)
      : null;

  useEffect(() => {
    onDiscountCalculated?.(discountPercent);
  }, [discountPercent, onDiscountCalculated]);

  const maxStock = selectedVariant?.isAvailable ? selectedVariant.stock : 0;
  const isSoldOut = maxStock <= 0;

  function changeQuantity(delta: number) {
    setQuantity((current) => Math.min(maxStock, Math.max(1, current + delta)));
    setQuantityAnimationKey((key) => key + 1);
    setAdded(false);
  }

  function addToBag() {
    if (isSoldOut || !selectedVariant) return;
    const photos = product.images.filter((image) => !isVideoMediaUrl(image.url));
    const imageUrl =
      photos.find((image) => image.colorVariantId === selectedVariant.id)?.url ||
      photos.find((image) => image.isMain)?.url ||
      photos[0]?.url ||
      '/brand/poetry-in-details-v2.webp';

    addItem({
      productId: product.id,
      slug: product.slug,
      nameEn: product.nameEn,
      nameAr: product.nameAr,
      colorVariantId: selectedVariant.id,
      colorNameEn: selectedVariant.colorNameEn,
      colorNameAr: selectedVariant.colorNameAr,
      colorHex: selectedVariant.colorHex,
      sku: selectedVariant.sku,
      unitPrice: activePrice,
      quantity,
      maxStock,
      imageUrl,
      offerQuantity: product.offerQuantity,
      offerPrice: product.offerPrice,
    });
    setAdded(true);
    setCartAnimationKey((key) => key + 1);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cart:item-added'));
    }
  }

  const handleShare = async () => {
    if (typeof window !== 'undefined') {
      try {
        if (navigator.share) {
          await navigator.share({
            title: isRtl ? product.nameAr : product.nameEn,
            url: window.location.href,
          });
        } else {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }
      } catch {
        // user canceled share
      }
    }
  };

  const activeDescription = isRtl
    ? product.descriptionAr || product.descriptionEn
    : product.descriptionEn || product.descriptionAr;

  const shortExcerpt = activeDescription.trim();

  const hasQuantityOffer =
    product.offerQuantity != null &&
    product.offerPrice != null &&
    getQuantityOfferSubtotal(activePrice, product.offerQuantity, product.offerQuantity, product.offerPrice) <
      activePrice * product.offerQuantity;

  return (
    <div className="product-details-panel w-full space-y-4 sm:space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Breadcrumb Navigation at top of details column */}
      <nav className="flex items-center space-x-2 rtl:space-x-reverse text-xs text-gray-500 font-sans">
        <Link href="/" className="hover:text-[#532735] transition-colors">
          {t.nav.home}
        </Link>
        <ChevronRight className="w-3 h-3 rtl:rotate-180 text-gray-400" />
        <Link href="/shop" className="hover:text-[#532735] transition-colors">
          {t.nav.shop}
        </Link>
        {product.category && (
          <>
            <ChevronRight className="w-3 h-3 rtl:rotate-180 text-gray-400" />
            <Link
              href={`/shop?category=${product.category.slug}`}
              className="hover:text-[#532735] transition-colors"
              dir="auto"
            >
              {isRtl ? product.category.nameAr : product.category.nameEn}
            </Link>
          </>
        )}
      </nav>

      {/* Product Title */}
      <div>
        <h1 className="text-start text-2xl sm:text-3xl lg:text-4xl font-bold text-[#1E1215] tracking-tight mb-2" dir="auto">
          {isRtl ? product.nameAr : product.nameEn}
        </h1>
        {shortExcerpt && (
          <p className="text-start text-sm text-gray-500 leading-relaxed font-sans line-clamp-2" dir="auto">
            {shortExcerpt}
          </p>
        )}
      </div>

      {/* Price Section */}
      <div className="flex items-baseline gap-3 pt-1">
        <span className="text-2xl sm:text-3xl font-bold text-[#1E1215]">
          {formatEgp(activePrice, isRtl ? 'ar' : 'en')}
        </span>
        {hasDiscount && (
          <del className="text-base text-gray-400 line-through">
            {formatEgp(originalPrice, isRtl ? 'ar' : 'en')}
          </del>
        )}
      </div>

      {hasQuantityOffer && (
        <div className="p-2.5 rounded-lg bg-[#FAF0F3] border border-[#E8D0D7] text-xs font-semibold text-[#8C3A54]">
          {isRtl
            ? `عرض خاص: ${product.offerQuantity} قطع بسعر ${formatEgp(product.offerPrice ?? 0, 'ar')}`
            : `Special Offer: ${product.offerQuantity} for ${formatEgp(product.offerPrice ?? 0)}`}
        </div>
      )}

      {/* Color Selection */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-700">{t.product.color}:</span>
            <span className="font-bold text-[#532735]" dir="auto">
              {isRtl ? selectedVariant?.colorNameAr : selectedVariant?.colorNameEn}
            </span>
          </div>
          {selectedColorId !== product.colorVariants[0]?.id && (
            <button
              type="button"
              onClick={() => {
                const first = product.colorVariants[0]?.id;
                if (first) onColorChange(first);
              }}
              className="text-gray-400 hover:text-gray-600 transition-colors flex items-center gap-1 text-[11px]"
            >
              <span>✕</span> {isRtl ? 'إعادة ضبط' : 'Clear'}
            </button>
          )}
        </div>

        {/* Circular Color Swatches */}
        <div className="flex flex-wrap items-center gap-2.5">
          {product.colorVariants.map((variant) => {
            const isSelected = variant.id === selectedColorId;
            const isOutOfStock = !variant.isAvailable || variant.stock <= 0;

            return (
              <span key={variant.id} className="group/color relative inline-flex">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#532735] px-3 py-1.5 text-[10px] font-semibold text-white opacity-0 shadow-lg transition duration-150 group-hover/color:opacity-100 group-focus-within/color:opacity-100"
                  dir="auto"
                >
                  {isRtl ? variant.colorNameAr : variant.colorNameEn}
                  {isOutOfStock && (
                    <span className="ms-1 font-normal opacity-75">
                      · {isRtl ? 'غير متوفر' : 'Out of stock'}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => onColorChange(variant.id)}
                  aria-label={isRtl ? variant.colorNameAr : variant.colorNameEn}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-transform active:scale-95 ${
                    isSelected
                      ? 'scale-105 ring-2 ring-[#532735] ring-offset-2'
                      : 'ring-1 ring-black/10 hover:scale-105'
                  } ${isOutOfStock ? 'cursor-not-allowed opacity-65' : ''}`}
                  style={productColorSwatchStyle(
                    variant.colorNameEn || variant.colorNameAr,
                    variant.colorHex
                  )}
                >
                  {isOutOfStock && (
                    <span
                      aria-hidden="true"
                      className="absolute h-px w-9 rotate-45 bg-[#532735]/80"
                    />
                  )}
                  {isSelected && (
                    <Check
                      size={13}
                      className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                      strokeWidth={2.5}
                    />
                  )}
                </button>
              </span>
            );
          })}
        </div>
      </div>

      {/* Stock Status Indicator */}
      <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 pt-1">
        <Check size={14} className="text-emerald-600" />
        <span>
          {isSoldOut
            ? t.product.soldOut
            : maxStock <= 3
            ? isRtl
              ? `متبقي ${maxStock} قطع فقط في المخزن!`
              : `Only ${maxStock} in stock · Order soon`
            : isRtl
            ? 'متوفر في المخزن · جاهز للشحن الفوري'
            : 'In stock · Ready for immediate dispatch'}
        </span>
      </div>

      {/* Quantity Stepper & High-Contrast Add to Cart */}
      <div className="flex items-center gap-3 pt-2">
        {/* Stepper */}
        <div className="flex items-center border border-gray-200 rounded-lg bg-gray-50/70 h-[52px] shrink-0">
          <button
            type="button"
            disabled={isSoldOut || quantity <= 1}
            onClick={() => {
              changeQuantity(-1);
            }}
            aria-label={isRtl ? 'تقليل الكمية' : 'Decrease quantity'}
            className="w-10 h-full flex items-center justify-center text-gray-500 hover:text-black transition-all active:scale-90 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Minus size={15} />
          </button>
          <span key={quantityAnimationKey} className={`w-9 text-center font-bold text-sm text-[#1E1215] tabular-nums ${quantityAnimationKey ? 'quantity-value-pop' : ''}`}>
            {quantity}
          </span>
          <button
            type="button"
            disabled={isSoldOut || quantity >= maxStock}
            onClick={() => {
              changeQuantity(1);
            }}
            aria-label={isRtl ? 'زيادة الكمية' : 'Increase quantity'}
            className="w-10 h-full flex items-center justify-center text-gray-500 hover:text-black transition-all active:scale-90 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Plus size={15} />
          </button>
        </div>

        {/* Add to Cart Button */}
        <button
          type="button"
          disabled={isSoldOut}
          onClick={addToBag}
          className="flex-1 h-[52px] bg-[#1E1215] hover:bg-[#532735] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:bg-gray-300 disabled:cursor-not-allowed shadow-sm"
        >
          <span key={cartAnimationKey} className={cartAnimationKey ? 'cart-action-pop inline-flex' : 'inline-flex'}>
            {added ? (
              <Check size={18} className="text-emerald-400" />
            ) : (
              <ShoppingBag size={18} strokeWidth={1.8} />
            )}
          </span>
          <span>{isSoldOut ? t.product.soldOut : added ? t.cart.itemAdded : t.product.addToCart}</span>
        </button>
      </div>

      {/* Secondary Actions Row: Wishlist and Share */}
      <div className="flex items-center justify-between pt-3 pb-2 text-xs font-medium text-gray-600 border-b border-gray-100">
        {/* Wishlist */}
        <button
          type="button"
          onClick={() => {
            toggleProduct(product.id);
            setWishlistAnimationKey((key) => key + 1);
          }}
          aria-pressed={isWishlisted}
          className="flex items-center gap-1.5 hover:text-[#532735] transition-colors"
        >
          <span key={wishlistAnimationKey} className={wishlistAnimationKey ? 'wishlist-heart-pop inline-flex' : 'inline-flex'}>
            <Heart
              size={16}
              className={isWishlisted ? 'fill-[#E11D48] text-[#E11D48]' : 'text-gray-500'}
            />
          </span>
          <span>{isRtl ? 'المفضلة' : 'Wishlist'}</span>
        </button>

        {/* Share */}
        <button
          type="button"
          onClick={handleShare}
          className="flex items-center gap-1.5 hover:text-[#532735] transition-colors"
        >
          {copied ? (
            <Check size={16} className="text-emerald-600" />
          ) : (
            <Share2 size={16} className="text-gray-500" />
          )}
          <span>{copied ? (isRtl ? 'تم النسخ!' : 'Copied!') : (isRtl ? 'مشاركة' : 'Share')}</span>
        </button>
      </div>

      {/* Meta Specs: Category */}
      {product.category && (
        <div className="pt-2">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#a88c9a]">
            {isRtl ? 'التصنيف' : 'CATEGORY'}
          </p>
          <Link
            href={`/shop?category=${encodeURIComponent(product.category.slug)}`}
            className="group inline-flex max-w-full items-center gap-3 rounded-xl border border-[#eadde2] bg-gradient-to-r from-[#fdfafb] to-[#fbf6f8] px-3.5 py-2.5 text-sm font-medium text-[#532735] shadow-sm transition hover:border-[#c5a5b3] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#532735]"
          >
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white text-[#9b6b7d] shadow-sm">
              <Tag size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0 whitespace-normal text-start leading-5" dir="auto">
              {isRtl ? product.category.nameAr : product.category.nameEn}
            </span>
            <ChevronRight
              size={15}
              className="flex-none text-[#a88c9a] transition-transform group-hover:translate-x-0.5 rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>
        </div>
      )}

      {/* Middle Tabbed Specifications & Reassurances Section */}
      <div className="pt-8 border-t border-gray-100">
        {/* Tab Buttons */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-8 border-b border-gray-200 pb-3 text-sm font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('description')}
            className={`pb-2 border-b-2 transition-all ${
              activeTab === 'description'
                ? 'border-[#1E1215] text-[#1E1215]'
                : 'border-transparent text-gray-400 hover:text-gray-700'
            }`}
          >
            {isRtl ? 'الوصف' : 'Description'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`pb-2 border-b-2 transition-all ${
              activeTab === 'reviews'
                ? 'border-[#1E1215] text-[#1E1215]'
                : 'border-transparent text-gray-400 hover:text-gray-700'
            }`}
          >
            {isRtl ? 'التقييمات' : 'Reviews'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`pb-2 border-b-2 transition-all ${
              activeTab === 'questions'
                ? 'border-[#1E1215] text-[#1E1215]'
                : 'border-transparent text-gray-400 hover:text-gray-700'
            }`}
          >
            {isRtl ? 'الشحن والمعاينة' : 'Shipping & Inspection'}
          </button>
        </div>

        {/* Tab Content Display */}
        <div className="py-4 text-sm leading-relaxed text-gray-600 sm:py-5 font-sans">
          {activeTab === 'description' && (
            <div className="space-y-4">
              <p className="rounded-2xl border border-[#E9D9DE] bg-[#FCF7F8] p-4 text-start text-[15px] leading-7 text-[#3D2C31] whitespace-pre-line sm:p-6 sm:text-lg sm:leading-8" dir="auto">
                {activeDescription}
              </p>
            </div>
          )}

          {activeTab === 'reviews' && (
            <ProductReviews productSlug={product.slug} />
          )}

          {activeTab === 'questions' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#532735] font-bold text-xs">
                    <Truck size={16} />
                    <span>{isRtl ? 'توصيل سريع لكافة المحافظات' : 'Fast Nationwide Delivery'}</span>
                  </div>
                  <p className="text-xs text-gray-500">
                    {isRtl
                      ? 'يتم شحن طلبك وتوصيله بعناية لجميع محافظات مصر من 1 إلى 3 أيام عمل.'
                      : 'Orders are dispatched within 24 hours with reliable courier tracking across Egypt.'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#532735] font-bold text-xs">
                    <PackageCheck size={16} />
                    <span>{isRtl ? 'معاينة مجانية عند الاستلام' : 'Guaranteed Inspection'}</span>
                  </div>
                  <p className="text-xs text-gray-500">
                    {isRtl
                      ? 'يمكنك فتح الشحنة والتأكد من اللون والجودة بنفسك قبل تسليم المبلغ للمندوب.'
                      : 'You are welcome to unbox and inspect your bag with the courier before paying.'}
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <Link
                  href="/shipping-policy"
                  className="group flex w-full min-w-0 items-center justify-between gap-4 rounded-xl border border-[#eadde2] bg-[#fdfafb] px-4 py-3.5 text-sm font-semibold text-[#532735] shadow-sm transition hover:border-[#c5a5b3] hover:bg-[#fbf6f8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#532735]"
                >
                  <span className="min-w-0 whitespace-normal text-start leading-5">
                    {isRtl ? 'اقرئي سياسة الشحن والإرجاع كاملة' : 'Read full shipping & returns policy'}
                  </span>
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-[#eadde2] bg-white transition group-hover:border-[#c5a5b3]">
                    <ChevronRight size={16} className="rtl:rotate-180" aria-hidden="true" />
                  </span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
