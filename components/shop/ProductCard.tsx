'use client';

import { useState } from 'react';
import Image from 'next/image';
import { IntentLink } from '@/components/ui/IntentLink';
import { ShoppingCart, Check, ArrowUpRight, Heart, Sparkles } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import { useCart } from '@/lib/cart-context';
import { useWishlist } from '@/lib/wishlist-context';
import { formatEgp } from '@/lib/money';
import { productImagePosition, initialProductVariant } from '@/lib/product-image';
import { getProductPrice } from '@/lib/product-pricing';
import { getQuantityOfferSubtotal } from '@/lib/product-pricing';
import { isVideoMediaUrl } from '@/lib/media';
import { productColorSwatchStyle } from '@/lib/product-colors';

export interface ProductCardProps {
  product: {
    id: string; slug: string; nameEn: string; nameAr: string;
    basePrice: number; discountPrice?: number | null; offerQuantity?: number | null; offerPrice?: number | null; isNewArrival?: boolean; isBestSeller?: boolean;
    colorVariants: Array<{ id: string; colorNameEn: string; colorNameAr: string; colorHex: string; sku: string; stock: number; priceOverride?: number | null; isAvailable: boolean; restockedAt?: Date | string | null }>;
    images: Array<{ id: string; url: string; colorVariantId?: string | null; isMain: boolean }>;
  };
  preferredColorHex?: string | null;
  sale?: boolean;
  /** Position in the grid; the first cards load their photo eagerly so they never show as blank frames. */
  index?: number;
}

export function ProductCard({ product, preferredColorHex, sale = false, index }: ProductCardProps) {
  const { isRtl, t } = useLocale();
  const { addItem } = useCart();
  const { hasProduct, toggleProduct } = useWishlist();
  const isWishlisted = hasProduct(product.id);
  const available = product.colorVariants.filter((variant) => variant.isAvailable && variant.stock > 0);
  const [selectedId, setSelectedId] = useState(() =>
    product.colorVariants.find((variant) => variant.colorHex === preferredColorHex)?.id
      ?? initialProductVariant(product.colorVariants, product.images)?.id
  );
  const selected = product.colorVariants.find((variant) => variant.id === selectedId) || available[0] || product.colorVariants[0];
  const canAdd = !!selected && selected.isAvailable && selected.stock > 0;
  const isRestocked = !!selected && selected.stock > 0 && !!selected.restockedAt;
  const [hovered, setHovered] = useState(false);
  const [added, setAdded] = useState(false);
  const [wishlistAnimationKey, setWishlistAnimationKey] = useState(0);
  const [cartAnimationKey, setCartAnimationKey] = useState(0);
  const photos = product.images.filter((image) => !isVideoMediaUrl(image.url));
  const primary = photos.find((image) => image.colorVariantId === selected?.id)?.url || photos.find((image) => image.isMain)?.url || photos[0]?.url || '/brand/poetry-in-details-v2.webp';
  const secondary = photos.find((image) => image.url !== primary && (!image.colorVariantId || image.colorVariantId === selected?.id))?.url || primary;
  const image = hovered ? secondary : primary;
  const { price, originalPrice, hasDiscount: discounted } = getProductPrice(product.basePrice, product.discountPrice ?? null, selected?.priceOverride);
  const quantityDeal = product.offerQuantity != null && product.offerPrice != null &&
    getQuantityOfferSubtotal(price, product.offerQuantity, product.offerQuantity, product.offerPrice) < price * product.offerQuantity;
  const cardLabel = !available.length
    ? t.product.soldOut
    : isRestocked
      ? (isRtl ? 'عاد إلى المتجر' : 'Restocked')
      : product.isNewArrival
        ? (isRtl ? 'جديد' : 'New in')
        : null;

  function quickAdd() {
    if (!canAdd || !selected) return;
    addItem({ productId: product.id, slug: product.slug, nameEn: product.nameEn, nameAr: product.nameAr, colorVariantId: selected.id, colorNameEn: selected.colorNameEn, colorNameAr: selected.colorNameAr, colorHex: selected.colorHex, sku: selected.sku, unitPrice: price, quantity: 1, maxStock: selected.stock, imageUrl: primary, offerQuantity: product.offerQuantity, offerPrice: product.offerPrice });
    setAdded(true);
    setCartAnimationKey((key) => key + 1);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cart:item-added'));
    }
  }

  return <article className={`product-card product-card-v3${sale ? ' product-card--sale' : ''}${!available.length ? ' product-card--sold-out' : ''}`} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <div className="product-frame"><IntentLink href={`/product/${product.slug}`} className="block w-full h-full"><Image src={image} alt={isRtl ? product.nameAr : product.nameEn} fill sizes="(max-width: 767px) 48vw, (max-width: 1024px) 30vw, 23vw" priority={index !== undefined && index < 8} loading={index !== undefined && index >= 8 && index < 24 ? 'eager' : undefined} className="object-cover" style={{ objectPosition: productImagePosition(image) }} /></IntentLink>
      {cardLabel && <span className={`product-card-label${!available.length ? ' product-card-label--sold-out' : ''}`}>{cardLabel}</span>}
    </div>
    <div className="product-card-copy">
      <div className={`product-card-kicker${sale ? ' product-card-kicker--sale' : ''}`}>
        {sale
          ? <span className="product-card-sale-tag"><Sparkles size={11} />{isRtl ? 'عرض خاص' : 'A special find'}</span>
          : <span>{isRtl ? 'حقائب أورلينا' : 'A little everyday luxury'}</span>}
        {discounted && <span>{isRtl ? 'سعر مخفض' : 'Special price'}</span>}
      </div>
      <IntentLink href={`/product/${product.slug}`} className="product-card-title">
        <h3 dir="auto">{isRtl ? product.nameAr : product.nameEn}</h3>
        <ArrowUpRight size={17} strokeWidth={1.2} />
      </IntentLink>
      <div className="product-card-price-row">
        <div className={`product-card-price${discounted ? ' is-discounted' : ''}`}>
          <strong>{formatEgp(price, isRtl ? 'ar' : 'en')}</strong>
          {discounted && <span><small>{isRtl ? 'بدلاً من' : 'Was'}</small><del>{formatEgp(originalPrice, isRtl ? 'ar' : 'en')}</del></span>}
        </div>
        <div className="product-card-actions">
          <button
            type="button"
            className={`product-wishlist${isWishlisted ? ' is-active' : ''}`}
            onClick={() => {
              toggleProduct(product.id);
              setWishlistAnimationKey((key) => key + 1);
            }}
            aria-label={isRtl
              ? `${isWishlisted ? 'إزالة' : 'إضافة'} ${product.nameAr} ${isWishlisted ? 'من' : 'إلى'} المفضلة`
              : `${isWishlisted ? 'Remove' : 'Add'} ${product.nameEn} ${isWishlisted ? 'from' : 'to'} wishlist`}
            aria-pressed={isWishlisted}
          >
            <span key={wishlistAnimationKey} className={wishlistAnimationKey ? 'wishlist-heart-pop inline-flex' : 'inline-flex'}>
              <Heart size={17} strokeWidth={1.5} fill={isWishlisted ? 'currentColor' : 'none'} />
            </span>
          </button>
          <button
            type="button"
            className="product-card-cart"
            onClick={quickAdd}
            disabled={!canAdd}
            aria-label={isRtl
              ? canAdd ? `أضف ${product.nameAr} إلى السلة` : `${product.nameAr} غير متوفر`
              : canAdd ? `Add ${product.nameEn} to cart` : `${product.nameEn} is sold out`}
            title={!canAdd ? t.product.soldOut : t.product.addToCart}
          >
            <span key={cartAnimationKey} className={cartAnimationKey ? 'cart-action-pop inline-flex' : 'inline-flex'}>
              {added ? <Check size={16} /> : <ShoppingCart size={16} strokeWidth={1.7} />}
            </span>
          </button>
        </div>
      </div>
      {quantityDeal && <span className="product-stock">{isRtl ? `${product.offerQuantity} قطع بـ ${formatEgp(product.offerPrice ?? 0, 'ar')}` : `${product.offerQuantity} for ${formatEgp(product.offerPrice ?? 0)}`}</span>}
      <div className="product-card-bottom">
        <div className="product-swatches">
          {product.colorVariants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              className="product-swatch"
              aria-label={isRtl ? variant.colorNameAr : variant.colorNameEn}
              aria-pressed={selected?.id === variant.id}
              onClick={() => { setSelectedId(variant.id); setAdded(false); }}
              title={isRtl ? variant.colorNameAr : variant.colorNameEn}
            >
              <span style={productColorSwatchStyle(variant.colorNameEn || variant.colorNameAr, variant.colorHex)} />
            </button>
          ))}
        </div>
        <span dir="auto">{isRtl ? selected?.colorNameAr : selected?.colorNameEn}</span>
      </div>
      {canAdd && selected.stock <= 3 && <span className="product-stock">{isRtl ? `متبقي ${selected.stock}` : `Only ${selected.stock} left`}</span>}
      <span className="sr-only" role="status">{added ? t.cart.itemAdded : ''}</span>
    </div>
  </article>;
}
