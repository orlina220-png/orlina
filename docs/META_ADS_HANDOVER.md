# ORLINA: Meta Ads Tracking Handover (for the Media Buyer)

Prepared 26 November 2026. Covers Meta Pixel, Conversions API (CAPI), product catalog and domain readiness for Facebook and Instagram ads.

> **Status at a glance**
>
> | Item | Code | Tested locally | Tested in production | Confirmed by Meta |
> |---|---|---|---|---|
> | Meta Pixel (1832623447982579) | ✅ Done | ✅ Real requests to `facebook.com/tr` observed | ⏳ After deploy | ⏳ Check Events Manager |
> | Standard events (browser) | ✅ Done | ✅ PageView, ViewContent, AddToCart, Search, InitiateCheckout, AddPaymentInfo verified in a browser. Purchase and Lead verified by automated tests | ⏳ | ⏳ |
> | Conversions API (server) | ✅ Done | ✅ Automated tests with a mocked Meta API | ⏳ Needs access token | ⏳ Needs access token |
> | Browser/server deduplication | ✅ Shared `event_id` | ✅ Automated tests | ⏳ | ⏳ Check "Deduplication" in Events Manager |
> | Product catalog feed | ✅ `/feeds/meta-catalog.csv` | ✅ 399 items generated from the dev database | ⏳ | ⏳ Connect in Commerce Manager |
> | Domain verification | ✅ Meta-tag support ready | n/a | ⏳ | ⏳ Needs code or DNS from Business Manager |
>
> "Confirmed by Meta" means the event is visible in Events Manager. Nothing in this document claims that yet.

---

## Production audit (27 Nov 2026)

The live site `orlina-store.vercel.app` runs the latest tracking code (all fixes present in its JavaScript bundle) and sends browser events to Pixel **1832623447982579** only. Server events (CAPI) are **off**: the live page reports `relayEnabled:false`, meaning no `META_ACCESS_TOKEN` in production.

| Source | Pixel / Dataset ID | Status |
|---|---|---|
| Browser Pixel | 1832623447982579 | Verified on live: one `init`, one SDK script, requests sent to `facebook.com/tr` |
| Server CAPI | 1832623447982579 (same ID, Graph API v27.0) | Not active: no access token in production |
| GTM | none | Not found (no GTM, `gtag` or `dataLayer` anywhere) |
| Other integrations | none | Not found (no other Pixel ID in code, env, build or live HTML) |
| 1632921711291689 | not referenced anywhere | Meta's public Pixel config for it is byte-identical to a made-up ID's, so it is not an active website Pixel |

**What 1632921711291689 most likely is:** a Business Portfolio ID (it appears as `business_id=` in Events Manager links) or a dataset in another portfolio. It is not the site's Pixel. Meta's config for 1832623447982579 is a full 480 KB configuration with no domain blocks or restricted events. Confirm in Events Manager > Data sources that 1832623447982579 is listed. Do not swap the IDs without that confirmation.

**Verified on live:** PageView (first load, navigation, Back, Forward), ViewContent, Search, AddToCart, InitiateCheckout and AddPaymentInfo each fired exactly once with correct IDs and EGP values. `/track` sent nothing and no order token reached Meta. Purchase was not placed on live, because it would create a real order. "Request sent" is proven; "received by Meta" needs Events Manager.

**Fixed in this audit:** the live catalog feed linked all 399 items to `http://localhost:3000`, because production has no real `NEXT_PUBLIC_SITE_URL` and the code defaulted to localhost. Links (and CAPI fallback URLs) now use the domain the request arrived on whenever the setting is missing or local. Deployed 27 Nov 2026 and verified on live: all 399 links use `https://orlina-store.vercel.app`. Setting `NEXT_PUBLIC_SITE_URL` on Vercel is still recommended (it also fixes Open Graph images, sitemap and robots).

**Unrelated finding:** the live homepage logs React hydration error #418 on every full load. It also happens with consent declined (no Meta code running), and the shared layout with the Meta code hydrates cleanly on `/terms`, so it comes from homepage content, not tracking.

---

## 1. Website information

| | |
|---|---|
| Production URL | **To confirm.** The repository does not record it. `orlina-store.vercel.app` appears in older notes but is not confirmed. |
| Framework | Next.js 16.4 (App Router), React 19, TypeScript |
| Hosting | Vercel (project `orlina`, region `dub1`) |
| Database | PostgreSQL (Supabase) via Prisma 5 |
| Checkout | Guest checkout only, no customer accounts. Payment methods: Cash on Delivery, InstaPay, Mobile Wallet (manual transfer with a receipt upload) |
| Currency | EGP |

### Tracking architecture

```
Browser                                         Server (Vercel)
───────                                         ───────────────
MetaPixelProvider (root layout)                 /api/orders/create ─► Purchase  ─┐
 ├─ consent banner (opt-in)                     /api/contact       ─► Lead      ─┤
 ├─ loads fbevents.js once, after consent       /api/meta/events   ─► relayed   ─┼─► Meta Conversions API
 └─ PageView per URL change                         (ViewContent, Search,         │    graph.facebook.com/v27.0
lib/analytics/meta-events.ts                         AddToCart, InitiateCheckout, │
 ├─ fbq('track', …, {eventID}) ──────────────►       AddPaymentInfo, Contact)    ─┘
 └─ same event_id posted to /api/meta/events
```

| File | Purpose |
|---|---|
| `lib/analytics/meta-config.ts` | Pixel ID, event names, ID rules, private-page rules (browser and server) |
| `lib/analytics/meta-pixel.ts` | Official base code: single init, no automatic PageView |
| `lib/analytics/meta-events.ts` | The only place storefront code sends events from |
| `lib/analytics/meta-capi.ts` | Conversions API: hashing, normalisation, retries, safe logging (server only) |
| `lib/analytics/consent.ts` | Consent cookie, shared by browser and server |
| `lib/analytics/meta-catalog.ts` | Catalog feed builder |
| `components/analytics/MetaPixelProvider.tsx` | Loads the Pixel, sends PageViews, shows the consent banner |
| `app/api/meta/events/route.ts` | Browser → CAPI relay (validated, rate-limited, consent-checked) |
| `app/feeds/meta-catalog.csv/route.ts` | Catalog feed URL |

There was no previous Pixel, Google Tag Manager or analytics script in the project. Nothing was removed.

---

## 2. Meta configuration

| | |
|---|---|
| Pixel / Dataset ID | **1832623447982579** |
| Graph API version | **v27.0** (latest on Meta's changelog, released 4 Nov 2026). Override with `META_GRAPH_API_VERSION`. |
| Dataset / CAPI | Code ready. **Live delivery is pending `META_ACCESS_TOKEN`.** Without it the Pixel still works and the server simply skips CAPI. |
| Domain verification | **Pending.** Supports the meta-tag method via `META_DOMAIN_VERIFICATION_CODE`. DNS TXT also works and needs no code. |
| Catalog | Feed ready at `https://<domain>/feeds/meta-catalog.csv`. **Not yet connected.** |
| Automatic events (`autoConfig`) | **Off by design.** Button-click auto events would report pages that carry private order links. Every event below is sent explicitly. |

---

## 3. Supported events

All values are in **EGP**. Content IDs match the catalog: a **colour variant ID** for a specific item (`content_type: product`), a **product ID** for a product page (`content_type: product_group`, matching `item_group_id`).

| Event | When it fires | Main parameters | Sent from | Testing status |
|---|---|---|---|---|
| **PageView** | First load, every client-side navigation, Back, Forward, refresh. Once per URL (path + query). Never on private pages. | page URL | Browser | ✅ Browser verified, exactly one per navigation |
| **ViewContent** | A product page opens (once per view) | `content_ids` [product ID], `content_type: product_group`, `content_name`, `content_category`, `value`, `currency` | Browser + CAPI relay | ✅ Browser verified |
| **Search** | A search in the search panel returns results. Once per distinct settled query, never per keystroke. | `search_string`, `content_ids` (up to 10 result product IDs) | Browser + CAPI relay | ✅ Browser verified |
| **AddToCart** | After an item is actually added to the bag. Stock caps are respected; nothing fires if nothing was added. Covers the product page and the shop quick-add. | `content_ids`, `contents` [{id, quantity, item_price}], `content_type: product`, `content_name`, `value`, `currency`, `num_items` | Browser + CAPI relay | ✅ Browser verified |
| **InitiateCheckout** | Checkout page opens with items, once per visit, after prices are verified | `content_ids`, `contents`, `num_items`, `value` (products after offers, no shipping), `currency` | Browser + CAPI relay | ✅ Browser verified |
| **AddPaymentInfo** | Once per payment method: COD when chosen or submitted; InstaPay/Wallet when the transfer receipt finishes uploading | as InitiateCheckout + `payment_method` (`COD` / `INSTAPAY` / `WALLET`). **Never** account numbers, wallet numbers, names or receipts. | Browser + CAPI relay | ✅ Browser verified (COD) |
| **Purchase** | A **new** order is created in the database (see policy below) | `value`, `currency`, `content_ids`, `contents`, `num_items`, `order_id` (order number), `payment_method` | **Server (authoritative)** + browser copy, same `event_id` | ✅ Automated tests. Not placed in a browser (see §6). |
| **Lead** | The contact form is stored successfully on the server | `event_id` per stored message | **Server** + browser copy, same `event_id` | ✅ Automated tests |
| **Contact** | Tap on a WhatsApp or phone link (contact page, footer). Repeats within 3 s count once. | `contact_channel` (`whatsapp` / `phone`) | Browser + CAPI relay | Code only |
| CompleteRegistration | **Not applicable.** The store has no customer accounts (guest checkout only). | n/a | n/a | n/a |

### Purchase policy (confirmed 26 Nov 2026)

A Purchase means **"order successfully placed"**, not "payment collected". It fires once per order saved in the database, for **every payment method** the store offers (Cash on Delivery, InstaPay, Mobile Wallet / Vodafone Cash). It never waits for delivery or payment, and orders keep their normal unpaid status (`orderStatus PENDING`; `paymentStatus NOT_REQUIRED` for COD, `PENDING` for transfers).

* **Trigger point:** `app/api/orders/create/route.ts`, after `prisma.$transaction` commits the order. The server Purchase is sent in the same post-response `after()` task as the admin push and WhatsApp confirmation, and the browser copy is returned in the API response as `metaPurchase`. `CheckoutForm` fires it before redirecting to the confirmation page.
* **Single source:** confirmation, tracking and receipt pages, admin status changes, payment review and order edits contain no Meta code. A test scans those files to keep it that way.
* **Never counted:** invalid checkouts, failed orders (validation, stock, price change, database error), visits or revisits to the confirmation page.
* **Idempotency:**
  * `event_id = purchase.<database order ID>`, deterministic per order.
  * A repeated request with the same checkout `idempotencyKey` returns the existing order early, with no `metaPurchase` and no server event.
  * Conversions API retries resend the same `event_id`; Meta keeps the first copy.
  * The browser fires a given `event_id` at most once per session (memory + `sessionStorage`), even after a refresh.
  * A synchronous guard sends one order request on a double tap.
* **Deduplication:** the Pixel copy (`eventID`) and the Conversions API copy (`event_id`) are identical. The browser copy is never relayed again.
* **Value:** products after all offers and discounts, **excluding shipping** (`subtotal − discountTotal`). Example: 2 bags at 1,000 EGP with a 250 EGP offer and 65 EGP shipping → `value = 1750`.
* **Not retracted:** later cancellations, returns and refunds stay in Meta. Monitor the cancellation rate alongside Meta results.
* **Card payments:** the store has none today. A future gateway needs no Purchase change, but its `payment_method` label must be added to `MetaPaymentMethod` in `lib/analytics/meta-config.ts` (until then the event is still sent, without that label).

---

## 4. Privacy, consent and what Meta receives

* **Opt-in by default.** Nothing from Meta loads, and no server event is sent, until the visitor taps **Accept** on the advertising-cookie banner. Declining changes nothing about the store. Visitors can change their choice from the footer ("Cookie preferences") or the Privacy Policy page. The browser and the server read the same first-party cookie (`orlina_ad_consent`), so they always agree.
* **Impact:** expect fewer tracked visitors than raw traffic. To run without a banner, set `NEXT_PUBLIC_META_CONSENT_REQUIRED=false`. **Only do this after the business confirms with a lawyer** that consent is not required for its audience, and update the Privacy Policy wording ("With your permission…") at the same time.
* **Private pages never reach Meta:** `/order-confirmation`, `/track`, `/receipt` (their URLs carry private order tokens) and all of `/admin`. The Pixel does not even load if a visit starts on one of them. Meta's own automatic History API PageView is switched off, because it would otherwise report those URLs.
* **Sent hashed (SHA-256) from the server:** phone (as `20…`), first and last name, city, governorate, country `eg`, customer ID (Purchase), email (Lead, only if the customer typed one).
* **Sent unhashed (as Meta requires):** IP address, browser user agent, `_fbp` / `_fbc` cookies.
* **Never sent:** street address, building details, delivery notes, payment receipts, sender account or wallet numbers, order-tracking tokens, passwords, admin activity.
* The Privacy Policy page now has a section describing this (section 4). **It should be reviewed by the business or its lawyer.** This document does not claim legal compliance.

---

## 5. What the Media Buyer needs to provide or do

### 5a. Needs Media Buyer / Business Manager access

1. **Business Portfolio access:** the business owner adds the agency or media buyer as a **Partner** in Business Settings → Users → Partners, or invites a person under Users → People. **Never share personal Facebook passwords.**
2. **Pixel / Dataset permissions:** Business Settings → Data sources → Datasets → *1832623447982579* → assign the partner or person with *Manage* (or *Use* for campaigns only).
3. **Ad account access:** Business Settings → Accounts → Ad accounts → assign the partner or person. Make sure the dataset is connected to the ad account (Dataset → Connected assets).
4. **Conversions API access token:** Events Manager → Dataset *1832623447982579* → Settings → Conversions API → **Generate access token**. Send it to the developer **through a secure channel** (password manager share, not chat or email). It goes only into Vercel as `META_ACCESS_TOKEN`.
5. **Test Event Code:** Events Manager → Dataset → **Test events** → copy the code (e.g. `TEST12345`). The developer sets `META_TEST_EVENT_CODE` temporarily.
6. **Domain verification:** Business Settings → Brand safety → **Domains** → Add the production domain, then pick one method:
   * **DNS TXT** (recommended for a custom domain): add the TXT record at the domain's DNS provider. No code change.
   * **Meta-tag:** copy only the `content` value from `<meta name="facebook-domain-verification" content="…">` and give it to the developer (`META_DOMAIN_VERIFICATION_CODE`), then press **Verify** after the deploy.
   * A `*.vercel.app` address cannot take DNS records; use the meta-tag method there, or (better for ads) a custom domain.
7. **Catalog:** Commerce Manager → create or open a catalog (E-commerce) → Data sources → **Data feed** → **Scheduled feed** → URL `https://<domain>/feeds/meta-catalog.csv` (append `?key=…` if the developer set `META_CATALOG_FEED_TOKEN`), currency EGP, hourly or daily. Optional Arabic text: add a **language feed** with `https://<domain>/feeds/meta-catalog.csv?lang=ar` (locale `ar_AR`). Then connect the catalog to the Pixel (Catalog → Settings → Event data sources) so Meta can check that content IDs match.
8. **After launch:** check Events Manager → Overview for each event's *Browser* and *Server* counts, deduplication and *Event match quality*.

### 5b. Developer tasks (no Meta access needed)

1. Since 27 Nov 2026 production reads **every** setting from Vercel (Project Settings > Environment Variables); `.vercelignore` stops deploys from uploading `.env` files and `uploads/`. `NEXT_PUBLIC_META_PIXEL_ID` and `NEXT_PUBLIC_SITE_URL` (`https://orlina-store.vercel.app`) are already set there. Add any new setting (the access token first) in Vercel Production, never only in `.env`, then redeploy. `NEXT_PUBLIC_*` values only take effect after a new build.
2. `NEXT_PUBLIC_SITE_URL` is set on Vercel; change it there if a custom domain is added. The local `.env` keeps `http://localhost:3000` for development.
3. Run the production test (§6) with the Test Event Code, then remove `META_TEST_EVENT_CODE` and redeploy.

### Environment variables

| Variable | Where | Value |
|---|---|---|
| `NEXT_PUBLIC_META_PIXEL_ID` | Vercel (all envs) | `1832623447982579` |
| `META_ACCESS_TOKEN` | Vercel Production only, **secret** | from step 4 |
| `META_TEST_EVENT_CODE` | Vercel, temporarily | from step 5. Remove after testing. |
| `META_GRAPH_API_VERSION` | optional | `v27.0` (default) |
| `NEXT_PUBLIC_META_CONSENT_REQUIRED` | optional | `true` (default) |
| `META_DOMAIN_VERIFICATION_CODE` | optional | from step 6 (meta-tag method) |
| `META_CATALOG_FEED_TOKEN` | optional | random string to protect the feed URL |
| `META_CATALOG_BRAND` | optional | `ORLINA` (default) |
| `META_PIXEL_ID` | optional | defaults to `NEXT_PUBLIC_META_PIXEL_ID` |

Never prefix the access token with `NEXT_PUBLIC_`. Only a yes/no "CAPI enabled" flag reaches the browser.

---

## 6. Testing record

**Automated (local):** 70 test files, 401 tests pass (58 new tracking tests, 18 of them for the Purchase policy). Production build passes and static pages stay static. TypeScript passes. ESLint reports no issues in new or changed code; two earlier lint errors remain in the checkout form and search panel, untouched.

**In a real browser (local production build, real requests to Meta's Pixel endpoint):**

| Check | Result |
|---|---|
| Before consent | No `fbq`, no script, **zero** requests to Facebook |
| After Accept | `fbevents.js` loaded once, one `init`, `_fbp` set, one PageView |
| Client navigation, Back, Forward | Exactly one PageView each, no full reloads |
| ViewContent → AddToCart → InitiateCheckout → AddPaymentInfo | One each, correct IDs, EGP, values; IDs equal to the bag's variant IDs |
| AddPaymentInfo when COD is chosen twice | Fires once |
| Search "bag", then "bags" | Two events (one per settled query), not one per keystroke |
| `/track` and `/order-confirmation` with a token, by navigation or direct landing | Nothing sent; token never in any request to Meta |
| Mobile layout | Banner above the bottom nav and above the promo popup |

**Bug found and fixed during testing:** Meta's library sends its own PageView on every client-side navigation. That double counted pages and sent the private `/track?token=…` URL to Meta. It is now switched off (`fbq.disablePushState`), and PageViews come only from the provider.

**Not done (needs credentials or production):**
* Purchase and Lead were **not** placed in the browser. The local environment has live WhatsApp credentials and a real database, so a test order would message a real phone and reduce real stock. They are covered by automated route tests.
* No Conversions API event has reached Meta yet (no token).

**Production test plan (with the Test Event Code set):**
1. Open the site from Events Manager → Test events → "Open website", tap **Accept**.
2. Browse: home → shop → product → add to bag → checkout → pick COD. Each event should appear twice (Browser + Server) and be marked *Deduplicated*.
3. Place **one** real, small COD order with an internal phone number, then cancel it in the admin. Purchase should appear once with the right value and `order_id`.
4. Send one contact form → Lead (Browser + Server).
5. Remove `META_TEST_EVENT_CODE`, redeploy.

---

## 7. Notes and known limitations

* **Brand name inconsistency:** the site uses both **ORLINA** (layout, footer) and **ORLINO** (product structured data, privacy page, some titles). The feed uses `ORLINA`; change `META_CATALOG_BRAND` if needed, and consider aligning the site text.
* **Catalog items** are colour variants (`id` = variant ID, `item_group_id` = product ID) so ads show the right colour's photo. Items without a real photo or price are left out, never filled with placeholders. Archived or unpublished products are excluded; sold-out or disabled colours are listed as `out of stock`. Edits show in the feed within 15 minutes.
* **Relay limits:** at most 60 events per minute per IP, per server instance (best effort). Known bots are ignored. Purchase and Lead can never be sent through the public relay.
* **CAPI delivery** runs after the response is sent, with up to 3 attempts (timeouts, 5xx, throttling). Failures are logged with event name, ID, Meta error code and `fbtrace_id`, never with the token or customer data.
* **Dynamic product ads:** ViewContent sends the product (group) ID and cart events send variant IDs. Both resolve against the catalog once it is connected.
