'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { AlertCircle, CheckCircle2, ArrowLeft, ImageIcon, Lock, Sparkles } from 'lucide-react';
import Link from '@/components/ui/IntentLink';
import { formatEgp } from '@/lib/money';
import { productProfit } from '@/lib/product-cost';
import { productImagePosition } from '@/lib/product-image';
import { AdminSelect } from './AdminSelect';
import { AdminButton } from './AdminButton';
import { ProductMediaEditor } from './ProductMediaEditor';
import { startNavigationProgress } from '@/lib/navigation-progress';
import { emptyProductVariant, normalizeProductImages, type ProductVariantDraft, type ProductImageDraft } from '@/lib/product-media';
import { validateProductMediaDraft } from '@/lib/product-media';
import { productColorSwatchStyle } from '@/lib/product-colors';

interface Category {
  id: string;
  nameEn: string;
  nameAr: string;
}

export interface InitialProductData {
  id?: string;
  nameEn?: string;
  nameAr?: string;
  slug?: string;
  descriptionEn?: string | null;
  descriptionAr?: string | null;
  detailsEn?: string | null;
  detailsAr?: string | null;
  basePrice?: number | string;
  discountPrice?: number | string | null;
  offerQuantity?: number | null;
  offerPrice?: number | string | null;
  /** What the shop paid (admin-only). */
  costPrice?: number | null;
  categoryId?: string | null;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isPublished?: boolean;
  colorVariants?: ProductVariantDraft[];
  images?: { id?: string; url: string; colorVariantId?: string | null }[];
}

interface ProductFormProps {
  initialProduct?: InitialProductData;
  categories: Category[];
}

export function ProductForm({ initialProduct, categories }: ProductFormProps) {
  const router = useRouter();
  const isEditing = !!initialProduct;

  const [nameEn, setNameEn] = useState(initialProduct?.nameEn || '');
  const [nameAr, setNameAr] = useState(initialProduct?.nameAr || '');
  const [slug] = useState(initialProduct?.slug || '');
  const [descriptionEn, setDescriptionEn] = useState(initialProduct?.descriptionEn || '');
  const [descriptionAr, setDescriptionAr] = useState(initialProduct?.descriptionAr || '');
  const [detailsEn, setDetailsEn] = useState(initialProduct?.detailsEn || '');
  const [detailsAr, setDetailsAr] = useState(initialProduct?.detailsAr || '');
  const [basePrice, setBasePrice] = useState(initialProduct?.basePrice || '');
  const [discountPrice, setDiscountPrice] = useState(initialProduct?.discountPrice || '');
  const [costPrice, setCostPrice] = useState(initialProduct?.costPrice != null ? String(initialProduct.costPrice) : '');
  // The price customers pay on the website: the sale price when set, otherwise the regular price.
  const websitePrice = Number(discountPrice) > 0 ? Number(discountPrice) : Number(basePrice);
  const profit = productProfit(costPrice === '' ? null : Number(costPrice), websitePrice);
  const [offerQuantity, setOfferQuantity] = useState(initialProduct?.offerQuantity?.toString() || '');
  const [offerPrice, setOfferPrice] = useState(initialProduct?.offerPrice?.toString() || '');
  const [categoryId, setCategoryId] = useState(initialProduct?.categoryId || (categories[0]?.id || ''));
  const [isNewArrival, setIsNewArrival] = useState(initialProduct?.isNewArrival ?? false);
  const [isBestSeller, setIsBestSeller] = useState(initialProduct?.isBestSeller ?? false);
  const [isPublished, setIsPublished] = useState(initialProduct?.isPublished ?? true);

  const [colorVariants, setColorVariants] = useState<ProductVariantDraft[]>(() => {
    const initial = (initialProduct?.colorVariants || []).filter((variant: ProductVariantDraft) => variant.isAvailable !== false);
    return initial.length ? initial.map((variant: ProductVariantDraft) => ({ ...variant, colorSource: 'custom' })) : [emptyProductVariant('new-colour-1')];
  });
  const [images, setImages] = useState<ProductImageDraft[]>(() => normalizeProductImages((initialProduct?.images || []).map((image: { id?: string; url: string; colorVariantId?: string | null }, index: number) => ({ clientId: image.id || 'initial-photo-' + index, url: image.url, colorVariantId: image.colorVariantId || null, isMain: index === 0 }))));
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploading) return;
    const mediaError = validateProductMediaDraft(colorVariants, images);
    if (mediaError) { setErrorMsg(mediaError); return; }
    if ((offerQuantity === '') !== (offerPrice === '')) {
      setErrorMsg('Enter both the offer quantity and total offer price, or leave both blank.');
      return;
    }
    if (offerQuantity !== '' && (!Number.isInteger(Number(offerQuantity)) || Number(offerQuantity) < 2 || !Number.isFinite(Number(offerPrice)) || Number(offerPrice) < 0)) {
      setErrorMsg('Set an offer quantity of at least 2 and a valid total price.');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);

    const sanitizedVariants = colorVariants.map((variant) => ({
      ...variant,
      priceOverride: null,
    }));

    const payload = {
      nameEn,
      nameAr,
      slug: slug || undefined,
      descriptionEn,
      descriptionAr,
      detailsEn: detailsEn || undefined,
      detailsAr: detailsAr || undefined,
      basePrice: Number(basePrice),
      discountPrice: discountPrice ? Number(discountPrice) : null,
      costPrice: costPrice === '' ? null : Number(costPrice),
      offerQuantity: offerQuantity ? Number(offerQuantity) : null,
      offerPrice: offerPrice ? Number(offerPrice) : offerPrice === '0' ? 0 : null,
      categoryId: categoryId || null,
      isNewArrival,
      isBestSeller,
      isPublished,
      colorVariants: sanitizedVariants,
      images: normalizeProductImages(images),
    };

    try {
      const endpoint = isEditing
        ? `/api/admin/products/${initialProduct.id}`
        : '/api/admin/products';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save product');

      startNavigationProgress('/admin/products');
      router.push('/admin/products');
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'An error occurred while saving the product');
      setIsSaving(false);
    }
  };

  return (
    <div className="product-editor-workspace">
      
      {/* Top Header */}
      <div className="product-editor-topbar">
        <Link
          href="/admin/products"
          className="product-editor-back"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products Catalog</span>
        </Link>
        <span className="product-studio-badge">
          <Sparkles size={13} />
          PRODUCT STUDIO
        </span>
      </div>

      <div className="product-editor-layout">
        
        {/* Title */}
        <div className="product-editor-heading workspace-page-heading">
          <span className="product-editor-eyebrow">
            {isEditing ? 'PRODUCT CATALOG / EDIT' : 'PRODUCT CATALOG / NEW'}
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#532735]">
            {isEditing ? 'Edit product' : 'Add a product'}
          </h1>
          <p>
            Add the product details, colours, stock and photos. Your preview updates as you work.
          </p>
        </div>

        {errorMsg && (
          <div role="alert" className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form id="product-editor-form" onSubmit={handleSubmit} className="product-editor-form text-xs">
          
          {/* Product story and pricing */}
          <section id="piece-details" className="editor-section product-form-section">
            <div className="product-section-heading">
              <span>01 / PRODUCT BASICS</span>
              <h2>What are you adding?</h2>
              <p>Start with the names customers will see in the shop.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="product-name-en" className="product-field-label">
                  Product name <span>English · required</span>
                </label>
                <input
                  id="product-name-en"
                  type="text"
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="e.g. Signature Monogram Tote"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs focus:outline-none focus:border-[#A56A78]"
                />
              </div>

              <div>
                <label htmlFor="product-name-ar" className="product-field-label">
                  Product name <span>Arabic · required</span>
                </label>
                <input
                  id="product-name-ar"
                  type="text"
                  required
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder="مثال: حقيبة توت كلاسيكية مطبعة"
                  dir="rtl"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs focus:outline-none focus:border-[#A56A78]"
                />
              </div>
            </div>

          </section>

          <section id="piece-pricing" className="editor-section product-form-section">
            <div className="product-section-heading">
              <span>02 / PRICING & COLLECTION</span>
              <h2>Set the price and category</h2>
              <p>Choose the standard price, an optional sale price, and where this piece belongs.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="product-base-price" className="product-field-label">
                  Regular price <span>EGP · required</span>
                </label>
                <input
                  id="product-base-price"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  placeholder="e.g. 1850"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono focus:outline-none focus:border-[#A56A78]"
                />
                <p className="product-field-hint">The price before any promotion.</p>
              </div>

              <div>
                <label htmlFor="product-sale-price" className="product-field-label">
                  Sale price <span>Optional · EGP</span>
                </label>
                <input
                  id="product-sale-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={discountPrice}
                  onChange={(e) => setDiscountPrice(e.target.value)}
                  placeholder="e.g. 1650"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono focus:outline-none focus:border-[#A56A78]"
                />
                <p className="product-field-hint">Leave blank if the product is not on sale.</p>
              </div>

              <div>
                <label htmlFor="product-offer-quantity" className="product-field-label">
                  Bundle quantity <span>Optional · pieces</span>
                </label>
                <input
                  id="product-offer-quantity"
                  type="number"
                  min="2"
                  step="1"
                  value={offerQuantity}
                  onChange={(e) => setOfferQuantity(e.target.value)}
                  placeholder="e.g. 4"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono focus:outline-none focus:border-[#A56A78]"
                />
                <p className="product-field-hint">Set how many of this product qualify for a bundle offer.</p>
              </div>

              <div>
                <label htmlFor="product-offer-price" className="product-field-label">
                  Bundle total <span>Optional · EGP</span>
                </label>
                <input
                  id="product-offer-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={offerPrice}
                  onChange={(e) => setOfferPrice(e.target.value)}
                  placeholder="e.g. 1000"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono focus:outline-none focus:border-[#A56A78]"
                />
                <p className="product-field-hint">The total price for the selected quantity. Leave both offer fields blank to disable it.</p>
              </div>

              <div>
                <label htmlFor="product-category" className="product-field-label">
                  Collection category <span>Optional</span>
                </label>
                <AdminSelect id="product-category" value={categoryId} onChange={setCategoryId} label="Collection category" searchable placeholder="No categories available" disabled={categories.length === 0} options={categories.map(category => ({ value: category.id, label: category.nameEn, description: category.nameAr }))} />
                <Link href="/admin/categories" className="product-categories-link">Add or view categories</Link>
              </div>
            </div>

            {/* Private: what the shop paid vs. what customers pay on the website. */}
            <div className="product-cost-panel">
              <div className="product-cost-heading">
                <Lock size={14} aria-hidden="true" />
                <strong>Cost & profit</strong>
                <span>Private · only you see this · customers never see it</span>
              </div>
              <div className="product-cost-grid">
                <div>
                  <label htmlFor="product-cost-price" className="product-field-label">
                    Purchase cost <span>What you paid · EGP</span>
                  </label>
                  <input
                    id="product-cost-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder="e.g. 900"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs font-mono focus:outline-none focus:border-[#A56A78]"
                  />
                  <p className="product-field-hint">Leave blank if you don’t want to record it.</p>
                </div>
                <dl className="product-cost-summary" aria-live="polite">
                  <div>
                    <dt>Website price</dt>
                    <dd>{websitePrice > 0 ? formatEgp(websitePrice) : '—'}<small>{Number(discountPrice) > 0 ? 'Sale price' : 'Regular price'}</small></dd>
                  </div>
                  <div className={profit && profit.profit < 0 ? 'is-loss' : 'is-profit'}>
                    <dt>{profit && profit.profit < 0 ? 'Loss per piece' : 'Profit per piece'}</dt>
                    <dd>{profit ? formatEgp(Math.abs(profit.profit)) : '—'}<small>{profit ? `${profit.margin}% of the website price` : 'Add the cost and price'}</small></dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          <section id="piece-story" className="editor-section product-form-section">
            <div className="product-section-heading">
              <span>03 / PRODUCT STORY</span>
              <h2>Tell its story</h2>
              <p>A short, clear description helps customers picture their new favourite.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="product-description-en" className="product-field-label">
                  Description <span>English</span>
                </label>
                <textarea
                  id="product-description-en"
                  rows={3}
                  value={descriptionEn}
                  onChange={(e) => setDescriptionEn(e.target.value)}
                  placeholder="Product story, styling advice, craftsmanship highlights..."
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs focus:outline-none focus:border-[#A56A78]"
                />
              </div>

              <div>
                <label htmlFor="product-description-ar" className="product-field-label">
                  Description <span>Arabic</span>
                </label>
                <textarea
                  id="product-description-ar"
                  rows={3}
                  value={descriptionAr}
                  onChange={(e) => setDescriptionAr(e.target.value)}
                  placeholder="اكتب وصفاً مختصراً للحقيبة."
                  dir="rtl"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E9D9DE] text-xs focus:outline-none focus:border-[#A56A78]"
                />
              </div>
            </div>
          </section>

          <ProductMediaEditor variants={colorVariants} setVariants={setColorVariants} images={images} setImages={setImages} uploading={isUploading} setUploading={setIsUploading} onError={setErrorMsg} />

          <section id="piece-publishing" className="editor-section product-form-section">
            <div className="product-section-heading">
              <span>06 / STOREFRONT</span>
              <h2>Choose how it appears</h2>
              <p>Set the visibility and optional collection badges for this product.</p>
            </div>
            <div className="product-publishing-options">
            <label className="product-publishing-option">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="w-4 h-4 text-[#532735] rounded"
              />
              <div>
                <strong>Publish immediately</strong>
                <span>Visible in the storefront after saving.</span>
              </div>
            </label>

            <label className="product-publishing-option">
              <input
                type="checkbox"
                checked={isNewArrival}
                onChange={(e) => setIsNewArrival(e.target.checked)}
                className="w-4 h-4 text-[#532735] rounded"
              />
              <div>
                <strong>New arrival</strong>
                <span>Feature it in the New In collection.</span>
              </div>
            </label>

            <label className="product-publishing-option">
              <input
                type="checkbox"
                checked={isBestSeller}
                onChange={(e) => setIsBestSeller(e.target.checked)}
                className="w-4 h-4 text-[#532735] rounded"
              />
              <div>
                <strong>Best seller</strong>
                <span>Highlight it as a customer favourite.</span>
              </div>
            </label>
            </div>
          </section>

          <details className="editor-section editor-specifications">
            <summary><span>07 / OPTIONAL DETAILS</span><strong>Materials, dimensions & care</strong><small>Optional</small></summary>
            <p className="product-optional-copy">Add extra product information customers can refer to.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              <label htmlFor="product-details-en" className="product-field-label">Details <span>English</span>
                <textarea id="product-details-en" rows={4} value={detailsEn} onChange={(event) => setDetailsEn(event.target.value)} placeholder="Dimensions, materials and care instructions." className="w-full mt-2 px-3 py-2 border border-[#E9D9DE]" />
              </label>
              <label htmlFor="product-details-ar" className="product-field-label" dir="rtl">تفاصيل المنتج <span>بالعربية</span>
                <textarea id="product-details-ar" rows={4} dir="rtl" value={detailsAr} onChange={(event) => setDetailsAr(event.target.value)} placeholder="الأبعاد والخامات وتعليمات العناية." className="w-full mt-2 px-3 py-2 border border-[#E9D9DE]" />
              </label>
            </div>
          </details>
          {/* Submit Actions */}
          <div className="editor-submit-bar items-center">
            <AdminButton
              variant="back"
              href="/admin/products"
            >
              Cancel
            </AdminButton>
            <AdminButton
              variant="submit"
              type="submit"
              loading={isSaving || isUploading}
              disabled={isSaving || isUploading}
            >
              {isSaving ? 'Saving your piece…' : isEditing ? 'Save changes' : 'Create product'}
            </AdminButton>
          </div>

        </form>
        <aside className="editor-preview"><div className="editor-preview-sticky"><span className="eyebrow">LIVE PRODUCT PREVIEW</span><div className="editor-preview-card"><div className="editor-preview-image">{images[0]?.url ? <Image src={images[0].url} alt={nameEn || 'Product preview'} fill sizes="(max-width: 1000px) 96px, 320px" className="object-cover" style={{ objectPosition: productImagePosition(images[0].url) }} /> : <div className="editor-photo-placeholder"><ImageIcon size={38} strokeWidth={1} /><p>Add a product photo<br /><em>to see the preview.</em></p></div>}<span className="catalog-status">{isPublished ? 'Publish on save' : 'Draft'}</span></div><div className="editor-preview-copy"><span className="catalog-category">{categories.find((category) => category.id === categoryId)?.nameEn || 'The collection'}</span><h2>{nameEn || 'Your next favourite'}</h2><p dir="rtl">{nameAr || 'قطعة جديدة في الحكاية'}</p><strong>{Number(basePrice) > 0 ? formatEgp(Number(discountPrice) || Number(basePrice)) : 'Add a price'}</strong><div className="editor-preview-swatches">{colorVariants.map((variant, index) =>         <span key={variant.id || index} style={productColorSwatchStyle(variant.colorNameEn || variant.colorNameAr, variant.colorHex)} title={variant.colorNameEn} />)}</div></div></div><nav aria-label="Product editor sections" className="editor-section-links"><a href="#piece-details"><span>01</span>Product basics<CheckCircle2 size={14} className={nameEn && nameAr ? 'is-complete' : ''} /></a><a href="#piece-pricing"><span>02</span>Pricing & category<CheckCircle2 size={14} className={Number(basePrice) > 0 ? 'is-complete' : ''} /></a><a href="#piece-story"><span>03</span>Product story<CheckCircle2 size={14} className={descriptionEn || descriptionAr ? 'is-complete' : ''} /></a><a href="#piece-colours"><span>04</span>Colours & stock<span>{colorVariants.length}</span></a><a href="#piece-photography"><span>05</span>Photography<span>{images.length}</span></a><a href="#piece-publishing"><span>06</span>Visibility & badges<CheckCircle2 size={14} className={isPublished ? 'is-complete' : ''} /></a></nav><p className="editor-preview-note">{isPublished ? 'This product will be visible in the shop after saving.' : 'This product will be saved as a draft.'}</p><AdminButton type="submit" form="product-editor-form" variant="submit" loading={isSaving || isUploading} disabled={isSaving || isUploading} className="w-full justify-center">{isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Create product'}</AdminButton></div></aside>
      </div>
    </div>
  );
}
