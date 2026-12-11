/**
 * Which R2 keys the public media Worker may serve. Kept apart from the Worker module because the
 * Workers runtime treats every named export of the entry module as an entrypoint.
 */
const KEY = /^catalog\/[a-f0-9]{32}\/(?:\d{2,4}\.webp|original\.(?:jpg|png|webp|gif|avif|mp4|webm|mov))$/;
const ORIGINAL_PHOTO = /^catalog\/[a-f0-9]{32}\/original$/;
// Most likely first: the current catalog has 523 JPEG and 3 PNG originals.
const PHOTO_EXTENSIONS = ['jpg', 'png', 'webp', 'avif', 'gif'];

export const TYPES = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Returns the R2 key for an approved catalog path, or null. */
export function catalogKey(pathname) {
  const key = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  return KEY.test(key) ? key : null;
}

/** The R2 keys to try, in order, for an approved path; empty when the path is not approved. */
export function candidateKeys(pathname) {
  const key = catalogKey(pathname);
  if (key) return [key];
  const alias = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  return ORIGINAL_PHOTO.test(alias) ? PHOTO_EXTENSIONS.map((extension) => `${alias}.${extension}`) : [];
}
