'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import Image from 'next/image';
import { Plus, Trash2, CloudUpload, ImageIcon, ChevronLeft, ChevronRight, ChevronDown, Star, Maximize2, X, GripVertical, Undo2, Link2, Loader2 } from 'lucide-react';
import { detectProductColor, productColorSwatchStyle } from '@/lib/product-colors';
import { assignProductImage, emptyProductVariant, moveColorImage, moveProductImage, normalizeProductImages, removeProductImage, updateVariantColorName, type ProductImageDraft, type ProductVariantDraft } from '@/lib/product-media';
import { ColorVariantSelect } from './ColorVariantSelect';
import { ColorNameInput } from './ColorNameInput';
import { isVideoMediaUrl } from '@/lib/media';

const DRAG_TYPE = 'application/x-orlino-product-photo';
const labelForColor = (variant: ProductVariantDraft, index: number) => variant.colorNameEn || variant.colorNameAr || `Colour ${index + 1}`;

interface MediaProps {
  variants: ProductVariantDraft[];
  setVariants: Dispatch<SetStateAction<ProductVariantDraft[]>>;
  images: ProductImageDraft[];
  setImages: Dispatch<SetStateAction<ProductImageDraft[]>>;
  uploading: boolean;
  setUploading: (uploading: boolean) => void;
  onError: (message: string | null) => void;
}

interface PhotoProps {
  image: ProductImageDraft; number: number; first: boolean; last: boolean; colourCover: boolean;
  variants: ProductVariantDraft[]; disabled: boolean;
  onMove: (direction: number) => void; onCover: () => void; onDelete: () => void;
  onAssign: (variantId: string | null) => void; onPreview: () => void;
  onDropImage: (source: string, target: string) => void;
}

function ProductPhotoTile({ image, number, first, last, colourCover, variants, disabled, onMove, onCover, onDelete, onAssign, onPreview, onDropImage }: PhotoProps) {
  const [dragOver, setDragOver] = useState(false);
  return <article className={`media-photo ${dragOver ? 'is-drag-over' : ''}`} draggable={!disabled} onDragStart={(event) => { event.dataTransfer.setData(DRAG_TYPE, image.clientId); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => { if (!disabled && event.dataTransfer.types.includes(DRAG_TYPE)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragOver(true); } }} onDragLeave={() => setDragOver(false)} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setDragOver(false); const source = event.dataTransfer.getData(DRAG_TYPE); if (source && !disabled) onDropImage(source, image.clientId); }}>
    <div className="media-photo-image"><button type="button" className="media-photo-preview" onClick={onPreview} aria-label={`Preview media ${number}`}>{isVideoMediaUrl(image.url) ? <video src={image.url} muted loop playsInline autoPlay className="absolute inset-0 h-full w-full object-contain" /> : <Image src={image.url} alt={`Product photograph ${number}`} fill sizes="(max-width: 640px) 45vw, 260px" className="object-contain" draggable={false} />}<span className="media-photo-enlarge"><Maximize2 size={15} /></span></button><span className="media-photo-number"><GripVertical size={12} />{String(number).padStart(2, '0')}</span><button type="button" className="media-photo-delete" onClick={onDelete} disabled={disabled} aria-label={`Remove media ${number}`} title="Remove this media"><Trash2 size={16} /></button>{(image.isMain || colourCover) && <span className="media-photo-badge"><Star size={10} />{image.isMain ? 'Product cover' : 'Colour cover'}</span>}</div>
    <div className="media-photo-settings"><div className="media-photo-colour"><span><Link2 size={13} />Linked to</span><ColorVariantSelect value={image.colorVariantId || ''} variants={variants} disabled={disabled} onChange={value => onAssign(value || null)} label={`Colour for photo ${number}`} includeGeneral compact /></div><div className="media-photo-order"><button type="button" disabled={disabled || first} onClick={() => onMove(-1)} aria-label={`Move photo ${number} earlier`} title="Move earlier"><ChevronLeft size={16} /></button><button type="button" disabled={disabled || last} onClick={() => onMove(1)} aria-label={`Move photo ${number} later`} title="Move later"><ChevronRight size={16} /></button><button type="button" className="media-make-cover" disabled={disabled || image.isMain || isVideoMediaUrl(image.url)} onClick={onCover}>{image.isMain ? 'Cover photo' : 'Make product cover'}</button></div></div>
  </article>;
}

function MediaDropzone({ colour, disabled, onUpload, onAssignImage }: { colour: string | null; disabled: boolean; onUpload: (files: File[], colour: string | null) => void; onAssignImage: (id: string, colour: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);
  return (
    <div
      className={`admin-media-dropzone ${active ? 'is-active' : ''} ${disabled ? 'is-uploading' : ''}`}
      onDragOver={(event) => {
        if (!disabled) {
          event.preventDefault();
          setActive(true);
        }
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setActive(false);
        if (disabled) return;
        const image = event.dataTransfer.getData(DRAG_TYPE);
        if (image) onAssignImage(image, colour);
        else if (event.dataTransfer.files.length) onUpload(Array.from(event.dataTransfer.files), colour);
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-busy={disabled}
        onClick={() => input.current?.click()}
        className="admin-dropzone-button"
      >
        <span className="admin-dropzone-icon-box">
          {disabled ? (
            <Loader2 size={26} strokeWidth={1.8} className="animate-spin text-[#532735]" />
          ) : (
            <CloudUpload size={28} strokeWidth={1.8} className="text-[#1e293b]" />
          )}
        </span>
        <strong className="admin-dropzone-title">
          {disabled ? 'Uploading your media…' : 'Drop your files here or browse'}
        </strong>
        <span className="admin-dropzone-hint">
          {disabled
            ? 'Please keep this page open while the upload finishes.'
            : colour
            ? 'Max file size up to 100 MB · Automatically linked to this colour'
            : 'Max file size up to 100 MB · JPG, PNG, WebP, AVIF, MP4'}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"
        multiple
        hidden
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          if (files.length) onUpload(files, colour);
        }}
      />
    </div>
  );
}

export function ProductMediaEditor({ variants, setVariants, images, setImages, uploading, setUploading, onError }: MediaProps) {
  const uploadLock = useRef(false);
  const nameInputs = useRef(new Map<string, HTMLInputElement>());
  const [focusColour, setFocusColour] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [filter, setFilter] = useState('all');
  const [imageUrl, setImageUrl] = useState('');
  const [linkColour, setLinkColour] = useState('');
  const [progress, setProgress] = useState('');
  const [removed, setRemoved] = useState<{ image: ProductImageDraft; index: number } | null>(null);
  const [preview, setPreview] = useState<ProductImageDraft | null>(null);
  const previewClose = useRef<HTMLButtonElement>(null);
  const resolvedFilter = filter === 'all' || filter === 'general' || variants.some((variant) => variant.id === filter) ? filter : 'all';
  const visible = images.filter((image) => resolvedFilter === 'all' || image.colorVariantId === (resolvedFilter === 'general' ? null : resolvedFilter));

  useEffect(() => { if (focusColour) nameInputs.current.get(focusColour)?.focus(); }, [focusColour]);
  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; previewClose.current?.focus();
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') setPreview(null); if (event.key === 'Tab') { event.preventDefault(); previewClose.current?.focus(); } }
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; previous?.focus(); document.removeEventListener('keydown', onKey); };
  }, [preview]);

  function addColour() {
    const id = `new-colour-${crypto.randomUUID()}`;
    setVariants((previous) => [...previous, emptyProductVariant(id)]);
    setFocusColour(id);
  }
  function removeColour(id: string) {
    if (variants.length <= 1) return;
    setVariants((previous) => previous.filter((variant) => variant.id !== id));
    setImages((previous) => normalizeProductImages(previous.map((image) => image.colorVariantId === id ? { ...image, colorVariantId: null } : image)));
    if (filter === id) setFilter('general');
    if (linkColour === id) setLinkColour('');
  }
  function nameChanged(id: string, language: 'en' | 'ar', value: string) {
    setVariants((previous) => previous.map((variant) => variant.id === id ? updateVariantColorName(variant, language, value) : variant));
  }
  function changeVariant(id: string, field: 'stock' | 'priceOverride' | 'colorHex', value: string) {
    setVariants((previous) => previous.map((variant) => variant.id === id ? { ...variant, [field]: value, ...(field === 'colorHex' ? { colorSource: 'custom' as const } : {}) } : variant));
  }
  function deleteImage(id: string) {
    const index = images.findIndex((image) => image.clientId === id);
    if (index < 0) return;
    setRemoved({ image: images[index], index });
    setImages((previous) => removeProductImage(previous, id));
  }
  function undoRemoval() {
    if (!removed) return;
    const image = { ...removed.image, colorVariantId: variants.some((variant) => variant.id === removed.image.colorVariantId) ? removed.image.colorVariantId : null };
    setImages((previous) => { if (previous.some((item) => item.clientId === image.clientId)) return previous; const next = [...previous]; next.splice(Math.min(removed.index, next.length), 0, image); return normalizeProductImages(next); });
    setRemoved(null);
  }
  function assignImage(id: string, colour: string | null) { setImages((previous) => assignProductImage(previous, id, colour)); }
  function dragImage(source: string, target: string) {
    const targetIndex = images.findIndex((image) => image.clientId === target);
    setImages((previous) => moveProductImage(previous, source, targetIndex));
  }
  async function uploadFiles(files: File[], colour: string | null) {
    if (uploadLock.current || !files.length) return;
    if (images.length + files.length > 100) { onError('A product can have up to 100 media files. Remove a file before uploading more.'); return; }
    uploadLock.current = true; setUploading(true); onError(null); setProgress(`Uploading ${files.length} ${files.length === 1 ? 'file' : 'files'}…`);
    try {
      const form = new FormData(); files.forEach((file) => form.append('files', file));
      const response = await fetch('/api/admin/media/upload', { method: 'POST', body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The images could not be uploaded.');
      const urls: string[] = result.urls || (result.url ? [result.url] : []);
      if (!urls.length) throw new Error('No media files were returned. Please try the upload again.');
      const additions = urls.map((url) => ({ clientId: crypto.randomUUID(), url, colorVariantId: colour, isMain: false }));
      setImages((previous) => normalizeProductImages([...previous, ...additions]));
      if (result.failures?.length) onError(`${urls.length} media files uploaded. Could not upload: ${result.failures.map((failure: { name: string }) => failure.name).join(', ')}. Please try those files again.`);
      setProgress(`${urls.length} ${urls.length === 1 ? 'file added' : 'files added'}${colour ? ' and linked to its colour' : ''}. Save the product to publish.`);
    } catch (failure) { onError(failure instanceof Error ? failure.message : 'Upload failed. Please try again.'); setProgress('Upload failed. Your existing media is unchanged.'); }
    finally { uploadLock.current = false; setUploading(false); }
  }
  function addUrl() {
    const url = imageUrl.trim();
    if (!url) return;
    if (!(url.startsWith('/') && !url.startsWith('//')) && !/^https:\/\//i.test(url)) { onError('Use an uploaded media path or an https:// media URL.'); return; }
    if (images.length >= 100) { onError('Remove a media file before adding more.'); return; }
    setImages((previous) => normalizeProductImages([...previous, { clientId: crypto.randomUUID(), url, colorVariantId: linkColour || null, isMain: false }]));
    setImageUrl(''); onError(null);
  }
  function photoTile(image: ProductImageDraft, position: number, group: ProductImageDraft[], grouped: boolean) {
    return <ProductPhotoTile key={image.clientId} image={image} number={images.findIndex((item) => item.clientId === image.clientId) + 1} first={position === 0} last={position === group.length - 1} colourCover={!!image.colorVariantId && images.find((item) => item.colorVariantId === image.colorVariantId)?.clientId === image.clientId} variants={variants} disabled={uploading} onMove={(direction) => setImages((previous) => grouped ? moveColorImage(previous, image.clientId, direction) : moveProductImage(previous, image.clientId, position + direction))} onCover={() => setImages((previous) => moveProductImage(previous, image.clientId, 0))} onDelete={() => deleteImage(image.clientId)} onAssign={(id) => assignImage(image.clientId, id)} onPreview={() => setPreview(image)} onDropImage={dragImage} />;
  }

  return <>
    <section id="piece-colours" className="editor-section media-colours-section"><div className="media-section-heading"><div><span className="eyebrow">04 / COLOURS & STOCK</span><h2>One colour. Its own story.</h2><p>Type a colour name to fill its swatch. Upload inside a colour to link its photos automatically.</p></div><button type="button" onClick={addColour} disabled={uploading} className="media-add-colour"><Plus size={15} />Add colour</button></div>
      <fieldset disabled={uploading} className="media-colour-list">{variants.map((variant, index) => {
        const colourImages = images.filter((image) => image.colorVariantId === variant.id);
        const closed = collapsed.includes(variant.id);
        const detected = detectProductColor(variant.colorNameEn) || detectProductColor(variant.colorNameAr);
        const swatchStyle = variant.colorHex ? productColorSwatchStyle(variant.colorNameEn || variant.colorNameAr, variant.colorHex) : undefined;
        return <article className="media-colour-card" key={variant.id}><div className="media-colour-card-heading"><button type="button" className="media-colour-toggle" aria-expanded={!closed} aria-controls={`colour-body-${variant.id}`} onClick={() => setCollapsed((previous) => closed ? previous.filter((id) => id !== variant.id) : [...previous, variant.id])}><span className={`media-colour-dot ${variant.colorHex ? '' : 'is-empty'}`} style={swatchStyle} /><span><strong>{labelForColor(variant, index)}</strong><small>{colourImages.length} photos linked{variant.stock !== '' ? ` · ${variant.stock} in stock` : ''}</small></span><ChevronDown size={17} className={closed ? '' : 'is-expanded'} /></button><button type="button" className="media-remove-colour" disabled={variants.length <= 1} onClick={() => removeColour(variant.id)} aria-label={`Remove ${labelForColor(variant, index)}`} title={variants.length <= 1 ? 'Keep at least one colour' : 'Photos move to the general gallery'}><Trash2 size={16} /></button></div>
          {!closed && <div id={`colour-body-${variant.id}`} className="media-colour-body"><div className="media-colour-fields"><div className="media-colour-name-field"><label htmlFor={`colour-en-${variant.id}`}>Colour name</label><ColorNameInput id={`colour-en-${variant.id}`} value={variant.colorNameEn} language="en" onChange={(value) => nameChanged(variant.id, 'en', value)} placeholder="Search or type a colour, e.g. Tiger" inputRef={(element) => { if (element) nameInputs.current.set(variant.id, element); else nameInputs.current.delete(variant.id); }} /><small>Search the list, choose a shade, or type any colour name.</small></div><div className="media-colour-name-field"><label htmlFor={`colour-ar-${variant.id}`}>اسم اللون بالعربي</label><ColorNameInput id={`colour-ar-${variant.id}`} value={variant.colorNameAr} language="ar" onChange={(value) => nameChanged(variant.id, 'ar', value)} placeholder="ابحثي أو اكتبي اسم اللون" /><small>ابحثي في القائمة أو اكتبي اسم اللون بنفسكِ.</small></div><div className="media-swatch-field"><span>Choose the exact colour</span><p className="media-swatch-help">Pick any shade, even if it is not in the suggested colour list.</p><label className="media-custom-swatch"><input type="color" value={variant.colorHex || '#D8CCD2'} onChange={(event) => changeVariant(variant.id, 'colorHex', event.target.value)} aria-label={`Choose a custom colour for ${labelForColor(variant, index)}`} /><span><strong>{variant.colorHex ? variant.colorSource === 'auto' ? 'Matched from colour name' : 'Your custom colour' : 'Choose your own colour'}</strong><small>{variant.colorHex || 'Click the swatch to pick any shade'}</small></span></label>{!variant.colorHex && (variant.colorNameEn || variant.colorNameAr) && !detected && <small className="media-unmatched-colour">Name not recognised. Pick its exact colour using the swatch.</small>}</div><label htmlFor={`colour-stock-${variant.id}`}>Available quantity<input id={`colour-stock-${variant.id}`} type="number" min="0" step="1" value={variant.stock} onChange={(event) => changeVariant(variant.id, 'stock', event.target.value)} placeholder="e.g. 12" /></label><div className="media-unified-price-card" title="All colors share the product base price"><span>Price (EGP)</span><strong>Unified Price</strong><small>Shares product price</small></div></div>
            <div className="media-colour-photo-heading"><span><ImageIcon size={14} />Photos for {labelForColor(variant, index)}</span><small>First linked photo is this colour’s cover</small></div><MediaDropzone colour={variant.id} disabled={uploading} onUpload={uploadFiles} onAssignImage={assignImage} />{colourImages.length > 0 && <div className="media-photo-grid">{colourImages.map((image, photoIndex) => photoTile(image, photoIndex, colourImages, true))}</div>}
          </div>}
        </article>;
      })}</fieldset>
    </section>
    <section id="piece-photography" className="editor-section media-gallery-section"><div className="media-section-heading"><div><span className="eyebrow">05 / PRODUCT MEDIA</span><h2>Every photo and video, in its place.</h2><p>Drag to reorder, use the arrows on mobile, or make any photo the product cover. Removing media here removes it from this product when you save.</p></div><span className="media-gallery-count">{images.length}<small>files</small></span></div><MediaDropzone colour={null} disabled={uploading} onUpload={uploadFiles} onAssignImage={assignImage} />
      {uploading && (
        <div className="admin-upload-progress-card mt-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#f4f5f8] flex items-center justify-center border border-[#eef0f3] text-gray-500 font-bold text-xs uppercase shrink-0">
                <Loader2 size={18} className="animate-spin text-[#532735]" />
              </div>
              <div className="min-w-0 text-left">
                <p className="text-xs font-semibold text-[#1e293b] truncate">{progress || 'Uploading media files…'}</p>
                <span className="text-[10px] text-gray-400">Preparing and uploading files</span>
              </div>
            </div>
          </div>
          <div className="w-full h-1.5 bg-[#eef0f4] rounded-full overflow-hidden mt-2.5">
            <div className="h-full bg-black rounded-full animate-pulse w-3/4" />
          </div>
        </div>
      )}
      {progress && !uploading && <div className="media-upload-progress" role="status" aria-live="polite"><span>{progress}</span></div>}
      <details className="media-url-editor"><summary>Already have a media URL?</summary><div><input type="text" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://… or /uploads/…" aria-label="Media URL" disabled={uploading} /><ColorVariantSelect value={linkColour} variants={variants} onChange={setLinkColour} label="Colour for media URL" disabled={uploading} includeGeneral compact /><button type="button" onClick={addUrl} disabled={uploading || !imageUrl.trim()}>Add media<Plus size={14} /></button></div></details>
      {images.length > 0 ? <><div className="media-gallery-filters" aria-label="Filter gallery photos">{[{ id: 'all', label: 'All photos', count: images.length }, { id: 'general', label: 'General', count: images.filter((image) => !image.colorVariantId).length }, ...variants.map((variant, index) => ({ id: variant.id, label: labelForColor(variant, index), count: images.filter((image) => image.colorVariantId === variant.id).length }))].map((item) => <button key={item.id} type="button" aria-pressed={resolvedFilter === item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{item.count}</span></button>)}</div>{visible.length ? <div className="media-photo-grid media-master-gallery">{visible.map((image, index) => photoTile(image, index, visible, resolvedFilter !== 'all'))}</div> : <div className="media-no-photos">No photos in this group yet. Drop a photo onto its colour or change “Linked to”.</div>}</> : <div className="media-no-photos"><ImageIcon size={27} strokeWidth={1.1} /><p>Your photography starts here.</p><span>Add general photos above, or upload directly inside a colour.</span></div>}
    </section>
    {removed && <div className="media-undo-toast" role="status"><span>Photo removed from this product.</span><button type="button" onClick={undoRemoval} disabled={uploading}><Undo2 size={14} />Undo</button><button type="button" aria-label="Dismiss photo removal message" onClick={() => setRemoved(null)}><X size={15} /></button></div>}
    {preview && <div className="media-preview-modal" role="dialog" aria-modal="true" aria-label="Product media preview"><button type="button" ref={previewClose} onClick={() => setPreview(null)} aria-label="Close media preview"><X size={24} /></button><div>{isVideoMediaUrl(preview.url) ? <video src={preview.url} controls autoPlay playsInline className="h-full w-full object-contain" /> : <Image src={preview.url} alt="Full product photo preview" fill sizes="90vw" className="object-contain" unoptimized />}</div></div>}
  </>;
}
