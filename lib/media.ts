export function isVideoMediaUrl(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(path);
}

const R2_SHARE_SOURCE = /^(https:\/\/[^?#]+\/catalog\/[a-f0-9]{32}\/)(?:\d{2,4}\.webp|original\.(?:webp|gif|avif))$/;

/**
 * URL for places outside the storefront that may not accept WebP (Meta catalog feed, link
 * previews). R2 WebP variants map to catalog/<hash>/original, which the media Worker serves as the
 * stored original JPEG/PNG. Every other URL (Cloudinary, local files) is returned unchanged.
 */
export function shareImageUrl(url: string): string {
  const match = R2_SHARE_SOURCE.exec(url);
  return match ? `${match[1]}original` : url;
}
