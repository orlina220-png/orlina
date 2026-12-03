/**
 * Serve Cloudinary photos straight from Cloudinary's CDN (resized + auto format)
 * so they never depend on the Vercel image-optimization quota. Local files are served as-is.
 */
export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  const marker = '/image/upload/';
  if (src.startsWith('https://res.cloudinary.com/') && src.includes(marker)) {
    const [head, tail] = src.split(marker);
    return `${head}${marker}f_auto,q_${quality ?? 'auto'},c_limit,w_${width}/${tail}`;
  }
  return src;
}
