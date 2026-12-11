/**
 * ORLINA media Worker: serves approved catalog media from the private R2 bucket `orlina-media`
 * through a native R2 binding, on https://orlina-media.<account>.workers.dev (no custom domain).
 *
 * What it does and does not do:
 * - Read-only. GET and HEAD only; there is no upload, delete or list path. Writes happen only from
 *   the migration script and the admin upload flow, never through this Worker.
 * - Serves only keys the catalog uses: catalog/<32 hex>/<width>.webp and catalog/<32 hex>/original.<ext>.
 *   Anything else (payment proofs, other prefixes, listings) is a 404 without touching R2.
 * - Every catalog key is content-addressed, so responses are immutable for a year. Workers Caching
 *   (wrangler config `cache`) serves repeat requests from Cloudflare's tiered cache without running
 *   this code or reading R2; browsers keep the files for a year.
 * - Query strings are refused (404, no R2 read) so nobody can bust the cache with ?x=1, ?x=2, ...
 * - catalog/<hash>/original (no extension) serves the stored original photo, whatever its format.
 *   The Meta catalog feed and link previews use it, because Meta documents JPEG/PNG, not WebP.
 */

import { IMMUTABLE, TYPES, candidateKeys } from './media-keys.mjs';

const SHORT_404 = 'public, max-age=60';
const ROBOTS = 'User-agent: *\nAllow: /catalog/\nDisallow: /\n';

const baseHeaders = () => new Headers({
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Access-Control-Allow-Origin': '*',
  'Timing-Allow-Origin': '*',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Referrer-Policy': 'no-referrer',
});

function plain(status, body, cacheControl, extra = {}) {
  const headers = baseHeaders();
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  headers.set('Cache-Control', cacheControl);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(body, { status, headers });
}

function objectHeaders(object, key) {
  const headers = baseHeaders();
  object.writeHttpMetadata(headers);
  const extension = key.slice(key.lastIndexOf('.') + 1);
  // The key decides the type, so a wrong stored content-type can never turn an image into HTML.
  headers.set('Content-Type', TYPES[extension]);
  headers.set('Cache-Control', IMMUTABLE);
  headers.set('ETag', object.httpEtag);
  headers.set('Last-Modified', object.uploaded.toUTCString());
  if (headers.get('Content-Type').startsWith('video/')) headers.set('Accept-Ranges', 'bytes');
  headers.delete('Content-Disposition');
  headers.delete('Content-Language');
  return headers;
}

const mediaWorker = {
  async fetch(request, env) {
    const method = request.method;
    if (method !== 'GET' && method !== 'HEAD') {
      return plain(405, 'Method not allowed\n', 'no-store', { Allow: 'GET, HEAD' });
    }
    const url = new URL(request.url);
    if (url.pathname === '/robots.txt' && !url.search) return plain(200, ROBOTS, 'public, max-age=86400');

    const keys = url.search ? [] : candidateKeys(url.pathname);
    if (!keys.length) return plain(404, 'Not found\n', 'public, max-age=3600');

    let key = keys[0];
    let isVideo = false;
    let object = null;
    try {
      for (const candidate of keys) {
        key = candidate;
        isVideo = TYPES[key.slice(key.lastIndexOf('.') + 1)].startsWith('video/');
        object = await env.MEDIA.get(key, {
          onlyIf: request.headers,
          // Byte ranges matter for video seeking only; images are always sent whole.
          ...(isVideo && request.headers.has('Range') ? { range: request.headers } : {}),
        });
        if (object !== null) break;
      }
    } catch {
      return plain(503, 'Media temporarily unavailable\n', 'no-store', { 'Retry-After': '30' });
    }
    if (object === null) return plain(404, 'Not found\n', SHORT_404);

    const headers = objectHeaders(object, key);
    // A failed precondition (If-None-Match / If-Modified-Since) returns metadata without a body.
    if (!('body' in object)) return new Response(null, { status: 304, headers });

    if (object.range && isVideo && request.headers.has('Range')) {
      const range = object.range;
      const offset = 'suffix' in range ? object.size - range.suffix : (range.offset ?? 0);
      const length = 'suffix' in range ? range.suffix : (range.length ?? object.size - offset);
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      headers.set('Content-Length', String(length));
      return new Response(object.body, { status: 206, headers });
    }
    headers.set('Content-Length', String(object.size));
    // HEAD keeps the body on purpose: the runtime drops it for the client, and a cached HEAD
    // response can then still answer a later GET for the same key.
    return new Response(object.body, { status: 200, headers });
  },
};

export default mediaWorker;
