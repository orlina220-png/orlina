export function isVideoMediaUrl(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(path);
}
