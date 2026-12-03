# Orlino — Rose Reverie

The storefront uses luminous blush and dusty rose, with deep wine typography. Cormorant Garamond provides the editorial display typography, Manrope the interface typography, and IBM Plex Sans Arabic the Arabic typography. The navbar and footer use a live-text `orlino.` wordmark.

The existing catalog, prices, product photography, social URLs, contact details, and admin-uploaded campaigns remain supported. The original bundled hero campaigns are replaced at presentation time. Category and new-arrival links now filter the collection; best-seller links initialize the corresponding sort.

## Generated campaign assets

Created with the built-in `image_gen` tool. Converted to WebP with Sharp at quality 88 for the website. The PNG originals are retained in `brand_backup`.

- `public/brand/rose-reverie-v2.webp` — 1536 × 1024, approximately 177 KB.
- `public/brand/poetry-in-details-v2.webp` — 1536 × 1024, approximately 143 KB.

### Prompt 1 — Rose Reverie

Use case: ads-marketing. Generate a photorealistic luxury women's handbag campaign photograph for an elegant feminine fashion ecommerce website. Wide 3:2 landscape photograph. Scene: an airy Parisian apartment with pale dusty rose plaster walls, sunlight through tall curtains casting dramatic but delicate afternoon shadows. An elegant adult woman wearing a flowing blush silk dress seen from shoulder to knees on the RIGHT HALF of the composition, holding a sculptural deep oxblood burgundy leather top-handle handbag with small tasteful gold hardware. The handbag is the sharp focal point, beautifully crafted, natural rich leather grain. Her posture candid, relaxed, chic. The left half features pale pink wall, a soft sheer curtain and abundant beautiful usable negative space for burgundy typography to be added in HTML. Quiet feminine luxury, cinematic analog film editorial, sophisticated high fashion magazine photography, subtle film grain, warm luminous highlights, soft rose and wine color palette. Realistic hands and anatomy. Not dark. No text, no monograms, no logos, no watermark. Deliver a single high-resolution landscape image.

### Prompt 2 — Poetry in Details

Use case: ads-marketing. Asset: second campaign photograph for feminine luxury handbag ecommerce, wide 3:2 landscape. Photorealistic high-fashion still life. A sculptural wine-burgundy leather crescent shoulder bag with thin leather strap and refined small brushed gold hardware resting on draped pale rose silk on a low light dusty pink stone plinth on the RIGHT half. Airy muted pink plaster studio, soft sunlight coming from the left, elegant sculptural shadows, one softly out of focus cherry blossom branch at the far right. LEFT half mostly uncluttered pale rosy wall negative space for HTML heading. Extremely sophisticated luxury editorial, tactile realistic leather grain, delicate silk texture, cinematic soft 35mm film aesthetic, restrained artistic composition, bright luminous palette of powder pink, muted rose and rich burgundy. No lettering, no logo, no watermark. Single landscape image.

## Verification

- Production build: `npm run build`.
- Existing regression suite: `npm test` — 19 tests passed.
- TypeScript: `npx tsc --noEmit`.
- Visual review in Chrome: desktop campaign and collections; mobile viewport; Arabic; search overlay and results.
