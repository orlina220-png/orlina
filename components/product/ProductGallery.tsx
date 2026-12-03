'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Maximize2, X, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { productImagePosition } from '@/lib/product-image';
import { isVideoMediaUrl } from '@/lib/media';
import { useLocale } from '@/lib/locale-context';

export interface GalleryImage {
  id: string;
  url: string;
  altEn?: string | null;
  altAr?: string | null;
  colorVariantId?: string | null;
}

const FALLBACK_IMAGES: GalleryImage[] = [
  { id: 'default', url: '/brand/poetry-in-details-v2.webp' },
];

export function ProductGallery({
  images,
  selectedColorId,
  discountPercent,
  onImageSelect,
}: {
  images: GalleryImage[];
  selectedColorId?: string | null;
  discountPercent?: number | null;
  onImageSelect?: (colorId: string) => void;
}) {
  const { isRtl } = useLocale();
  const safeImages = images.length ? images : FALLBACK_IMAGES;
  const preferredIdx = Math.max(
    0,
    safeImages.findIndex((image) => image.colorVariantId === selectedColorId)
  );
  const [selection, setSelection] = useState({ colour: selectedColorId, index: preferredIdx });
  const activeIdx =
    selection.colour === selectedColorId
      ? Math.min(selection.index, safeImages.length - 1)
      : preferredIdx;
  const activeImage = safeImages[activeIdx];
  const activeIdxRef = useRef(activeIdx);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const lightbox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);

  const selectImage = useCallback((index: number) => {
    const image = safeImages[index];
    if (!image) return;

    setSelection({ colour: image.colorVariantId ?? selectedColorId, index });
    if (image.colorVariantId && image.colorVariantId !== selectedColorId) {
      onImageSelect?.(image.colorVariantId);
    }
  }, [onImageSelect, safeImages, selectedColorId]);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();

    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsLightboxOpen(false);
      if (event.key === 'Tab') {
        const controls = lightbox.current?.querySelectorAll<HTMLButtonElement>('button');
        if (controls?.length) {
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        selectImage((activeIdxRef.current + direction + safeImages.length) % safeImages.length);
      }
    }

    document.addEventListener('keydown', keyboard);
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
      document.removeEventListener('keydown', keyboard);
    };
  }, [isLightboxOpen, safeImages.length, selectImage]);

  const alt =
    (isRtl ? activeImage.altAr : activeImage.altEn) ||
    (isRtl ? 'تفاصيل حقيبة أورلينا' : 'ORLINA luxury handbag details');

  return (
    <div className="product-gallery-container w-full">
      <div className="group relative isolate aspect-[9/10] w-full overflow-hidden rounded-[1.4rem] border border-[#eadde2] bg-[#f4ecef] shadow-[0_22px_60px_rgba(83,39,53,0.12)] sm:aspect-[4/5]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-[#2f1720]/10 via-transparent to-white/10"
        />
        {discountPercent && discountPercent > 0 ? (
          <div className="absolute left-4 top-4 z-20 rounded-full bg-[#10B981] px-3 py-1.5 text-[10px] font-bold tracking-wider text-white shadow-sm rtl:left-auto rtl:right-4">
            -{discountPercent}%
          </div>
        ) : null}

        {isVideoMediaUrl(activeImage.url) ? (
          <video
            key={activeImage.url}
            src={activeImage.url}
            controls
            playsInline
            className="relative z-0 h-full w-full object-contain"
            aria-label={alt}
          />
        ) : (
          <button
            key={activeImage.id || activeImage.url}
            type="button"
            className="relative h-full w-full cursor-zoom-in block"
            onClick={() => setIsLightboxOpen(true)}
            aria-label={isRtl ? 'اعرضي الصورة بحجم كامل' : 'View photograph in full screen'}
          >
            <Image
              src={activeImage.url}
              alt={alt}
              fill
              priority
              sizes="(max-width: 767px) 100vw, 50vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.025]"
              style={{ objectPosition: productImagePosition(activeImage.url) }}
            />
            <span className="absolute bottom-4 right-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/70 bg-white/85 text-[#532735] shadow-md backdrop-blur-md transition-opacity sm:opacity-0 sm:group-hover:opacity-100 rtl:right-auto rtl:left-4">
              <Maximize2 size={15} strokeWidth={1.5} />
            </span>
          </button>
        )}

        {safeImages.length > 1 && (
          <div aria-hidden="true" className="hidden">
            {[(activeIdx + 1) % safeImages.length, (activeIdx - 1 + safeImages.length) % safeImages.length]
              .filter((index, position, all) => index !== activeIdx && all.indexOf(index) === position && !isVideoMediaUrl(safeImages[index].url))
              .map((index) => (
                <Image
                  key={safeImages[index].id}
                  src={safeImages[index].url}
                  alt=""
                  fill
                  loading="eager"
                  sizes="(max-width: 767px) 100vw, 50vw"
                />
              ))}
          </div>
        )}

        {safeImages.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => selectImage((activeIdx - 1 + safeImages.length) % safeImages.length)}
              aria-label={isRtl ? 'الصورة السابقة' : 'Previous image'}
              className="absolute left-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/80 text-[#532735] shadow-md backdrop-blur-md transition hover:scale-105 hover:bg-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#532735] sm:opacity-0 sm:group-hover:opacity-100 rtl:left-auto rtl:right-3"
            >
              <ChevronLeft size={19} className="rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => selectImage((activeIdx + 1) % safeImages.length)}
              aria-label={isRtl ? 'الصورة التالية' : 'Next image'}
              className="absolute right-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/80 text-[#532735] shadow-md backdrop-blur-md transition hover:scale-105 hover:bg-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#532735] sm:opacity-0 sm:group-hover:opacity-100 rtl:right-auto rtl:left-3"
            >
              <ChevronRight size={19} className="rtl:rotate-180" />
            </button>
          </>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between px-1 sm:mt-4">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#927987]">
          {isRtl ? 'معرض الصور' : 'Gallery'}
        </span>
        <span className="rounded-full border border-[#eadde2] bg-[#fbf8f9] px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#765866]">
          {String(activeIdx + 1).padStart(2, '0')} <span className="mx-1 text-[#c2aeb8]">/</span> {String(safeImages.length).padStart(2, '0')}
        </span>
      </div>

      {safeImages.length > 1 && (
        <div
          className="product-gallery-thumbnails mt-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 py-1 sm:mt-2 sm:gap-3 sm:py-2"
          style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(83, 39, 53, .25) transparent' }}
          role="group"
          aria-label={isRtl ? 'صور المنتج' : 'Product images'}
        >
          {safeImages.map((image, index) => {
            const isSelected = activeIdx === index;
            return (
              <button
                key={image.id}
                type="button"
                onClick={() => selectImage(index)}
                aria-label={`${isRtl ? 'الصورة' : 'Thumbnail'} ${index + 1} ${isRtl ? 'من' : 'of'} ${safeImages.length}`}
                aria-pressed={isSelected}
                className={`group/thumb relative aspect-[4/5] w-14 flex-none snap-start overflow-hidden rounded-xl border bg-[#f4ecef] transition-all sm:w-[5rem] ${
                  isSelected
                    ? 'border-[#532735] ring-2 ring-[#532735]/15 opacity-100 shadow-md'
                    : 'border-[#eadde2] opacity-65 hover:border-[#b996a6] hover:opacity-100'
                }`}
              >
                {isVideoMediaUrl(image.url) ? (
                  <video
                    src={image.url}
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Image
                    src={image.url}
                    alt=""
                    fill
                    sizes="80px"
                    loading="eager"
                    className="object-cover transition-transform duration-500 group-hover/thumb:scale-105"
                    style={{ objectPosition: productImagePosition(image.url) }}
                  />
                )}
                {isVideoMediaUrl(image.url) && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white shadow">
                      <Play size={12} fill="currentColor" />
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {isLightboxOpen && (
        <div
          ref={lightbox}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isRtl ? 'معرض صور الحقيبة' : 'Handbag photo gallery'}
        >
          <button
            ref={closeButton}
            type="button"
            className="absolute top-5 right-5 text-white/80 hover:text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-20"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Close gallery"
          >
            <X size={24} />
          </button>
          <button
            type="button"
            className="absolute left-4 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white rtl:left-auto rtl:right-4"
            onClick={() => selectImage((activeIdx - 1 + safeImages.length) % safeImages.length)}
            aria-label={isRtl ? 'الصورة السابقة' : 'Previous photograph'}
          >
            <ChevronLeft size={28} className="rtl:rotate-180" />
          </button>
          <div className="relative w-full max-w-4xl max-h-[85vh] aspect-[4/5] flex items-center justify-center">
            {isVideoMediaUrl(activeImage.url) ? (
              <video
                src={activeImage.url}
                controls
                autoPlay
                playsInline
                className="max-h-[85vh] w-auto object-contain rounded-lg"
              />
            ) : (
              <Image
                src={activeImage.url}
                alt={alt}
                fill
                sizes="90vw"
                className="object-contain"
              />
            )}
          </div>
          <button
            type="button"
            className="absolute right-4 top-1/2 z-20 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white rtl:right-auto rtl:left-4"
            onClick={() => selectImage((activeIdx + 1) % safeImages.length)}
            aria-label={isRtl ? 'الصورة التالية' : 'Next photograph'}
          >
            <ChevronRight size={28} className="rtl:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
}
