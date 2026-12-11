/**
 * next/image loader. Nothing goes through /_next/image (no Vercel image-optimization usage).
 *
 * - R2 media (catalog/<hash>/<width>.webp): picks the smallest pre-generated WebP variant that
 *   covers the requested width. The variants are created once at upload time, so there is no
 *   on-demand transformation and each size is an immutable, CDN-cached object.
 * - Cloudinary photos (kept for rollback and for not-yet-migrated URLs): resized by Cloudinary.
 * - Everything else (local /brand files, original-only uploads, videos) is served as-is.
 */
const VARIANT = /^(.*\/catalog\/[a-f0-9]{32}\/)(\d{3,4})\.webp$/;
const VARIANT_WIDTHS = [480, 960, 1600];

export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  const variant = VARIANT.exec(src);
  if (variant) {
    const stored = Number(variant[2]);
    const wanted = VARIANT_WIDTHS.find((candidate) => candidate >= width) ?? VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1];
    return `${variant[1]}${Math.min(wanted, stored)}.webp`;
  }
  const marker = '/image/upload/';
  if (src.startsWith('https://res.cloudinary.com/') && src.includes(marker)) {
    const [head, tail] = src.split(marker);
    return `${head}${marker}f_auto,q_${quality ?? 'auto'},c_limit,w_${width}/${tail}`;
  }
  return src;
}
