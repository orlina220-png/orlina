export interface SlideData {
  id: string;
  titleEn: string;
  titleAr: string;
  subtitleEn?: string | null;
  subtitleAr?: string | null;
  desktopImageUrl: string;
  ctaTextEn?: string | null;
  ctaTextAr?: string | null;
  ctaLink?: string | null;
}

export const DEFAULT_HERO_SLIDES: SlideData[] = [
  {
    id: 'rose-reverie',
    titleEn: 'A little romance.\nEvery day.',
    titleAr: 'حقائب لكل يوم.',
    subtitleEn: 'For the moments that become your story. Beautiful bags with a character all their own.',
    subtitleAr: 'تصفحي حقائب بتصاميم وألوان مختلفة.',
    desktopImageUrl: '/brand/rose-reverie-v2.webp',
    ctaTextEn: 'Discover the collection',
    ctaTextAr: 'تسوقي الحقائب',
    ctaLink: '/shop',
  },
  {
    id: 'poetry-in-details',
    titleEn: 'The art of\nlittle details.',
    titleAr: 'اختاري حقيبتك.',
    subtitleEn: 'Sculptural silhouettes. A softer point of view. Find the piece that feels like you.',
    subtitleAr: 'تصفحي المنتجات واختاري ما يناسبك.',
    desktopImageUrl: '/brand/poetry-in-details-v2.webp',
    ctaTextEn: 'Find your favourite',
    ctaTextAr: 'تصفحي المنتجات',
    ctaLink: '/shop?sort=best_selling',
  },
];
