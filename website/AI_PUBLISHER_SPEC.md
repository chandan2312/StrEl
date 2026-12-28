# Streamochi AI Publisher API Specification (`AI_PUBLISHER_SPEC.md`)

> **Version:** `2.8` (Fully Isolated `streamochi.com/icons/` Sub-Branch: `IconPack` + Single `Icon` Collections, `/icons/browse/`, `/icons/icon/<slug>/`, Dedicated Icon Sitemaps)
> **Live Base URL:** `https://streamochi.com`
> **Rule:** Keep this file updated whenever publishing endpoints, fields, or automation rules change so your AI publisher agent always has the exact source of truth.

---

## 1. Zero-Effort Publishing Guarantee
You do **NOT** need to manually manage categories, product types, tags, hidden tags, themes, color palettes, SEO meta descriptions, highlights, summary bullets, `price_inr`, slide SEO filenames, `alt_text`, related products, `#addons` bundles, sitemaps, or product feeds.

Streamochi **auto-generates every omitted field upfront** on `POST /api/publish-product`, rebuilds the two-sided **Category ↔ Tag ↔ Product ↔ ProductRelation** graph immediately, and serves every page live from MongoDB Atlas with **zero rebuilds and zero restarts**.

*(Anything you pass explicitly always overrides the auto-generated default.)*

---

## 2. Authentication
Pass the Bearer token stored in `/var/www/streamochi/.env` (`STREAMMOCHI_PUBLISH_TOKEN`):

```http
Authorization: Bearer <STREAMMOCHI_PUBLISH_TOKEN>
```

*(Never commit or hardcode this token in public repos.)*

---

## 3. Publish or Update Any Listing (1 API Call)

- **Endpoint:** `POST https://streamochi.com/api/publish-product`
- **Content-Type:** `multipart/form-data`
- **Max Total Upload:** `100 MB`
- **Behavior:** Idempotent upsert (creates if new `slug`, updates cleanly if `slug` already exists while preserving existing R2/video/ZIP/Dodo fields unless overwritten).

### A. Minimal Required Payload (Fastest Way!)
Your AI agent only needs **2 required fields** inside `metadata`:

```json
{
  "name": "Matcha Frog",
  "price_usd": 14.99,
  "description": "Cozy matcha frog stream pet with 5 evolving outfits, dances, and PNGTuber+ auto voice mode for Twitch, YouTube Live, and Kick."
}
```

Streamochi automatically generates:
- `slug` → `"matcha-frog"`
- `category` & `product_type` → auto-detected (`stream-pets` | `stream-villages` | `avatars-army` | `chat-widgets` | `overlays` | `bundles`)
- `price_inr` → automatic INR estimate (`Math.round(price_usd * 47)`)
- `subtitle`, `compatibility[]`, `theme` (cluster hex palette)
- `taxonomy` (`themes[]`, `sub_tags[]`, `hidden_tags[]`) → drives `#addons` cross-sells & Google Images visual clustering
- `seo` (`title`, `short_title`, `meta_description`, up to 13 `tags[]`, `highlights[]`, `summary_bullets[]`, `description_markdown`)
- `slides[]` SEO metadata (`seo_filename`, `pin_title`, natural `alt_text`) matching each uploaded image's real extension (`.jpg`, `.png`, `.webp`)
- `Product.specs` typed schema validated for the detected category
- Live routes & feeds updated instantly:
  - `/` (homepage + lazy-on-hover card carousel)
  - `/<category>/`
  - `/p/<slug>/` (with JSON-LD `Product`, `ImageObject[]` licensable metadata, `VideoObject[]`, `FAQPage`, Rich Pin tags)
  - `/p/<slug>/setup/` (strictly Etsy-compliant buyer onboarding hub)
  - `/p/<slug>/demo.html` (custom uploaded demo OR auto-built StreamElements Split Studio Simulator)
  - `/sitemap.xml`, `/image-sitemap.xml` & `/video-sitemap.xml` (all listed in `/robots.txt`)
  - `/feeds/google-merchant.xml` & `/feeds/pinterest-catalog.xml`

### B. Full Optional Fields in `metadata` (Pass Only What You Have)
| Field | Type | Notes |
| --- | --- | --- |
| `name` | `string` *(required)* | Product display name (e.g., `"Clover"`) |
| `price_usd` | `number` *(required)* | Non-negative USD price (e.g., `14.99`) |
| `description` | `string` | Plain text description (used for auto-classification, SEO & markdown if `seo.*` omitted) |
| `slug` | `string` | Optional (`a-z`, `0-9`, `-`, `_`, max 64). Auto-generated from `name` if omitted. |
| `category` | `string` | Optional (`auto` or omit for auto-detection). Explicit values: `stream-pets`, `stream-villages`, `avatars-army`, `chat-widgets`, `overlays`, `bundles`. |
| `subtitle` | `string` | Short tagline under title |
| `price_inr` | `number` | Optional INR price |
| `etsy_url` | `string` | Real Etsy listing URL *(never send `PLACEHOLDER` URLs!)* |
| `gumroad_url` | `string` | Optional external checkout backup URL |
| `india_upi_url` | `string` | Optional external UPI checkout URL |
| `streamelements_share_url` | `string` | 1-click StreamElements duplicate/share overlay URL (shown on `/p/<slug>/setup/`) |
| `drive_zip_url` | `string` | Optional backup `.ZIP` URL (shown on `/p/<slug>/setup/`) |
| `dodo_product_id` | `string` | Optional Dodo Payments `pdt_...` ID. **If omitted and `DODO_PAYMENTS_API_KEY` is configured**, Streamochi auto-creates the product inside Dodo (`POST /products`) and saves its `pdt_...` ID! Pass `"auto_create_dodo": false` to skip. |
| `dodo_addon_product_id` | `string` | Optional discounted Dodo `pdt_...` ID when purchased as an `#addons` bundle item |
| `demo_available` | `boolean` | Default `true` (auto-generates StreamElements Split Studio Simulator when no custom `demo_html` uploaded) |
| `taxonomy` | `object` | Optional `{ themes: [], sub_tags: [], hidden_tags: [] }` (auto-inferred when omitted) |
| `theme` | `object` | Optional `{ primary, accent, soft, sky, dark }` hex palette |
| `seo` | `object` | Optional `{ title, short_title, meta_description, tags[], highlights[], summary_bullets[], description_markdown }` |
| `slides` | `array` | Optional `[{ rank, seo_filename, pin_title, alt_text }]` (max 10; auto-generated when omitted) |
| `videos` | `array` | Optional `[{ title, caption, url, poster, duration_ms }]` |
| `promo_video_url` | `string` | Optional external URL for **Video 1 (gallery position 2)** |
| `promo_video_poster` | `string` | Optional pre-built poster image URL for **Video 1** (zero VPS CPU) |
| `promo_video_duration_ms` / `promo_video_width` / `promo_video_height` | `number` | Optional exact duration/resolution for **Video 1** (avoids VPS `ffprobe`) |
| `promo_video_2_url` | `string` | Optional external URL for **Video 2 (gallery position 5)** |
| `features` | `object` | Optional pet lists `{ outfits[], animations[], expressions[], gags[] }` |
| `is_published` | `boolean` | Default `true` (set `false` to stage without showing publicly) |

### C. Multipart File Fields
| Form Field | Accepted Types | Placement / Security |
| --- | --- | --- |
| `slides[]` (up to 10) | `.jpg`, `.jpeg`, `.png`, `.webp` | Automatically inspects real pixel `width`/`height`, embeds **Adobe XMP/IPTC ownership metadata** (`Streamochi`, copyright, `https://streamochi.com/license/`, keywords) inside JPEGs, generates responsive **WebP `srcset` variants (`480w`, `960w`, `1600w`, no upscale)** via Pillow when available, uploads to public Cloudflare R2 (`R2_BUCKET`) or `/public/p/<slug>/images/`, and indexes in `/image-sitemap.xml`. |
| `promo_video` | `.mp4`, `.webm` | **Gallery Position 2 (index 1)** + hover preview + Video Showcase (`preview.<ext>`). Automatically runs `ffprobe` for exact `duration_ms`, `width`, `height` and `ffmpeg` to extract an XMP-tagged sharp poster (`preview-poster.jpg`), indexed in `/video-sitemap.xml` & `VideoObject` JSON-LD. |
| `promo_video_poster` | `.jpg`, `.jpeg`, `.png`, `.webp` | Optional pre-built sharp poster for **Video 1** (stored straight to R2/disk with XMP injected in `<2ms` — avoids VPS `ffmpeg`). |
| `promo_video_2` | `.mp4`, `.webm` | **Gallery Position 5 (index 4)** + hover preview + Video Showcase (`preview-2.<ext>`). Automatically probed (`ffprobe`) + XMP-tagged poster (`preview-2-poster.jpg`) only when `VPS_MEDIA_PROCESSING=1`. |
| `promo_video_2_poster` | `.jpg`, `.jpeg`, `.png`, `.webp` | Optional pre-built sharp poster for **Video 2** (stored straight to R2/disk with XMP injected in `<2ms` — avoids VPS `ffmpeg`). |
| `demo_html` | `.html`, `.htm` | Standalone live simulator served verbatim at `/p/<slug>/demo.html` (same-origin). |
| `buyer_zip` | `.zip` | **Strictly private!** Stored in `R2_PRIVATE_BUCKET` (or `/private_assets/<slug>/bundle.zip`), never exposed in `/public` or `/dist`. Delivered only via signed expiring `/api/download/:slug?token=...` links. |

---

## 4. Example `curl` (Zero-Effort Publish)

```bash
curl -X POST https://streamochi.com/api/publish-product \
  -H "Authorization: Bearer $STREAMMOCHI_PUBLISH_TOKEN" \
  -F 'metadata={"name":"Matcha Frog","price_usd":14.99,"description":"Cozy matcha frog stream pet with 5 evolving outfits, cute dances, and PNGTuber+ auto voice mode.","etsy_url":"https://www.etsy.com/listing/1234567890","streamelements_share_url":"https://streamelements.com/dashboard?overlay=share-..."}' \
  -F "slides[]=@./01-hero.jpg" \
  -F "slides[]=@./02-outfits.jpg" \
  -F "slides[]=@./03-obs-scene.jpg" \
  -F "promo_video=@./video-01.mp4" \
  -F "promo_video_2=@./video-02.mp4" \
  -F "demo_html=@./simulator.html" \
  -F "buyer_zip=@./matcha-frog-pack.zip"
```

### Example JSON Response (`200 OK`)
```json
{
  "status": "published",
  "slug": "matcha-frog",
  "category": "stream-pets",
  "auto_generated_fields": ["slug", "category", "product_type", "subtitle", "price_inr", "compatibility", "taxonomy", "theme", "seo", "slides"],
  "taxonomy": {
    "themes": ["cozy"],
    "sub_tags": ["frog", "voice", "pngtuber", "outfits"],
    "hidden_tags": ["streamelements", "no-code", "obs-studio", "twitch", "youtube-live", "kick", "stream-pets", "cozy"]
  },
  "database": "mongodb",
  "storage": "local",
  "product_url": "https://streamochi.com/p/matcha-frog/",
  "setup_url": "https://streamochi.com/p/matcha-frog/setup",
  "demo_url": "https://streamochi.com/p/matcha-frog/demo.html",
  "image_urls": [
    "https://streamochi.com/p/matcha-frog/images/matcha-frog-cozy-hero-streamelements.jpg"
  ],
  "video_url": "https://streamochi.com/p/matcha-frog/preview.mp4",
  "videos": [
    {
      "title": "Matcha Frog Feature Showcase Reel",
      "caption": "Feature reel preview for Matcha Frog",
      "url": "/p/matcha-frog/preview-2.mp4",
      "duration_ms": 15000
    }
  ]
}
```

---

## 5. Related Management Endpoints (All Automated)

| Action | Method & Endpoint | Auth |
| --- | --- | --- |
| Health check | `GET /api/health` | Public |
| List all products (JSON) | `GET /api/products` *(optional `?category=<id>`)* | Public |
| Get single product (JSON) | `GET /api/products/:slug` | Public |
| Get Etsy / Pinterest / Social / PDF / IPTC Kit | `GET /api/products/:slug/kit` | Bearer or Admin session |
| Audit entire catalog readiness (0–100%) | `GET /api/admin/audit-content` | Bearer or Admin session |
| IndexNow ownership key file | `GET /<INDEXNOW_KEY>.txt` | Public |
| Delete product (cascades graph edges) | `DELETE /api/admin/products/:slug` | Bearer or Admin session |
| Update Dodo Product IDs | `PUT /api/admin/billing/products/:slug` | Bearer or Admin session |
| Override add-ons / taxonomy | `PUT /api/admin/products/:slug/addons` | Bearer or Admin session |
| Force full relation graph rebuild | `POST /api/admin/relations/rebuild` | Bearer or Admin session |

---

## 6. Guardrails for Your AI Publisher Agent
1. **Never send fake/placeholder URLs** (`PLACEHOLDER`, `example.com`, uncreated `gumroad.com/l/`). Omit the field until a real URL exists — Streamochi automatically hides unused buttons.
2. **Etsy Policy:** Never include "buy cheaper off Etsy" or fee-avoidance copy inside descriptions, slides, or setup instructions.
3. **Pinterest vs Website Images:** Keep clean `1:1` (`2000×2000`) & `16:9` (`1920×1080`) slides for Streamochi; generate separate `2:3` (`1000×1500`) graphics for Pinterest API pins so Pinterest doesn't outrank `streamochi.com` in Google Images.
4. **Video Slot Rules:** Always pass the main motion demo as `promo_video` (maps to **position 2**) and the secondary feature reel as `promo_video_2` (maps to **position 5**).
5. **No Duplicate Uploads:** Use the same `slug` (or exact same `name`) when updating an existing listing — Streamochi updates cleanly without creating duplicates.
6. **Before Pushing Real Media at Scale:** Enable Cloudflare R2 keys in `/var/www/streamochi/.env` so images/videos host off zero-egress R2 (`cdn.streamochi.com`) rather than VPS disk.
7. **Never Upload Raw Widget Source for Public Preview (IP Protection):** Do **not** send real StreamElements `html`/`css`/`js`/`fields`/`data` files for public simulation (anything executed in a browser can be extracted via DevTools). Keep full widget source strictly inside **`buyer_zip`**, and showcase listings via **10 slides**, **`promo_video` (pos 2)**, **`promo_video_2` (pos 5)**, and Streamochi's built-in source-free mockup simulator.

---

## 7. Automatic Zero-VPS-CPU Media SEO Pipeline (v2.4 — R2 + Cloudflare Edge)
To keep the 2-core VPS completely free for co-hosted apps (`mt5-bridge`, `tradespace-web`), **heavy image/video encoding defaults OFF when R2 is active** (and can be explicitly pinned via `VPS_MEDIA_PROCESSING=0`):
- **Exact Dimensions & XMP/IPTC (Always ON, pure Node `<2ms`, ~0% CPU):** Reads real pixel `width`/`height` for JPEG, PNG, and WebP, and embeds Adobe XMP `APP1` packets directly inside uploaded JPEGs (`dc:creator`, `photoshop:Credit`, `photoshop:Headline`, `dc:description`, `dc:rights`, `dc:subject` keywords, `xmpRights:WebStatement: https://streamochi.com/license/`) before streaming to R2.
- **Cloudflare Image Transformations (`CF_IMAGE_TRANSFORMS=1`):** Rewrites custom-domain R2 image URLs (`https://cdn.streamochi.com/...`, skipping `.r2.dev` and `.svg`) into edge-cached `/cdn-cgi/image/width=480|960|1600,quality=82,format=auto,metadata=copyright/...` `srcset` URLs and `ImageObject.thumbnailUrl` — **0 VPS CPU, 0 extra R2 storage, WebP/AVIF auto, XMP copyright preserved.**
- **Zero-VPS Video Posters:** Send optional `promo_video_poster` / `promo_video_2_poster` files plus `promo_video_duration_ms`/`promo_video_width`/`promo_video_height` from your AI publisher straight to R2.
- **Guarded Async Fallback (`VPS_MEDIA_PROCESSING=1` only):** Non-blocking `execFile` + `nice -n 19 ionice -c3` + `-threads 1` + `OMP_NUM_THREADS=1` + 1-at-a-time publish lock queue so co-hosted apps never feel jitter.
- **Official Video Sitemap & Schema:** Serves `/video-sitemap.xml` (`xmlns:video`), lists it in `/robots.txt`, and emits enriched `VideoObject`/`ImageObject` JSON-LD across Home, Category, and Product pages.
- **Status Visibility:** Both `GET /api/health` and `POST /api/publish-product` return `"media_processing": "r2-cf-transforms" | "r2-direct" | "vps-guarded" | "none"`.

---

## 8. Automatic Post-Publish Kit (`publish_kit` & `GET /api/products/:slug/kit`)
Every successful `POST /api/publish-product` response automatically includes (and `GET /api/products/:slug/kit` serves on demand):
- **`etsy_copy`**: SEO Title (`<=140` chars), **13 Etsy tags** (strictly `<=20` chars each), Shop Section name, and clean description.
- **`pinterest_pins[]`**: 5 visually distinct `2:3` (`1000×1500`) pin blueprints (`hook-hero`, `in-use-mockup`, `feature-collage`, `series-bundle`, `lens-clean`), exact keyword board name, title, description, and UTM link (`?utm_source=pinterest&utm_medium=pin&utm_campaign=<cluster>&utm_content=<variant>`).
- **`social_posts`**: Ready X/Twitter post, TikTok/Reels hook, Discord drop announcement, and hashtags.
- **`buyer_pdf_card`**: Strictly Etsy-policy-compliant Setup Hub PDF block (thank-you note, Setup Hub URL with `utm_source=etsy_pdf`, 1-click SE link, 3-step OBS guide, support email).
- **`iptc_template`**: Ready-to-embed IPTC/XMP copyright & keyword metadata referencing `https://streamochi.com/license/`.
- **`indexnow`**: Instant free indexing ping result for Bing, Yandex, DuckDuckGo, Yahoo, and Naver (requires `INDEXNOW_KEY` in `.env`).

---

## 9. Streamochi Icons Sub-Branch (`https://streamochi.com/icons/` — Strictly Isolated v2.8)
Dedicated, **strictly isolated** sub-branch for Android & iOS icon packs + individual single icons:
- **Zero Cross-Contamination:** Uses separate MongoDB collections (`icon_packs` and `icons`, both tagged `branch: 'icons'`), separate navigation (`Icon Packs` · `Single Icons`), and separate sitemaps (`/icons/sitemap.xml`, `/icons/image-sitemap.xml`, `/icons/video-sitemap.xml`). Streamochi main pages (`/`, `/<category>/`, `/p/<slug>/`, `/sitemap.xml`) never include icons, and `/icons/*` pages never include streaming widgets or overlays.
- **Two-Way Relational Links:** `IconPack.icon_ids` ↔ `Icon.pack_id`, plus `IconPack.related_pack_ids` and `Icon.related_icon_ids` (auto-rebuilt on every publish!).

- **Icon Packs Listing:** `GET https://streamochi.com/icons/`
- **Single Icons Listing:** `GET https://streamochi.com/icons/browse/` (app category filters, search, live Light/Dark/Pastel/Sunset wallpaper backdrop switcher)
- **Icon Pack Detail:** `GET https://streamochi.com/icons/<slug>/` (Play Store + Direct + Etsy + UPI CTAs, clickable wallpaper preview wall linking straight to each `/icons/icon/<slug>/` page, `MobileApplication` + `Product` + `ImageObject[]` + `VideoObject[]` JSON-LD)
- **Single Icon Detail:** `GET https://streamochi.com/icons/icon/<slug>/` (4 live wallpaper previews, dominant color swatches, parent pack CTA, Play Store/Direct/Etsy buttons, related icons across packs, licensable `ImageObject` JSON-LD)
- **Setup Hub:** `GET https://streamochi.com/icons/<slug>/setup/` (strictly Etsy-policy-compliant Android launcher + iOS Shortcuts guide)
- **Pack Publish API:** `POST https://streamochi.com/api/publish-icon-pack` — every uploaded `icon_previews[]` thumbnail **auto-creates/updates a linked Single `Icon` page** and returns `single_icon_urls[]`!
- **Standalone Single Icon API:** `POST https://streamochi.com/api/publish-icon` (`metadata` + optional `icon_image`, auto-detects app category & links to `pack_slug` when provided)
- **Companion Endpoints:** `GET /api/icons`, `GET /api/icons/:slug`, `GET /api/icons/:slug/kit` (Bearer), `DELETE /api/admin/icons/:slug` (Bearer), `GET /api/icons/items` (`?category=&style=&pack=`), `GET /api/icons/items/:slug`, `DELETE /api/admin/icons/items/:slug` (Bearer).

```bash
curl -X POST https://streamochi.com/api/publish-icon-pack \
  -H "Authorization: Bearer $STREAMMOCHI_PUBLISH_TOKEN" \
  -F 'metadata={"name":"Pastel Mochi Icons","price_usd":2.99,"icon_count":320,"wallpapers_included":10,"play_store_url":"https://play.google.com/store/apps/details?id=com.streamochi.pastelmochi","etsy_url":"https://www.etsy.com/listing/1234567890","description":"320+ pastel kawaii icons for Android launchers and iPhone Shortcuts."}' \
  -F "slides[]=@./01-hero.jpg" \
  -F "slides[]=@./02-grid.jpg" \
  -F "icon_previews[]=@./camera.png" \
  -F "icon_previews[]=@./discord.png" \
  -F "buyer_zip=@./pastel-mochi-icons.zip"
```

---

## 10. Changelog
- **v2.8 (2026-12-28):** Added dedicated `Icon` MongoDB schema (`icons` collection, two-way `pack_id` ↔ `IconPack.icon_ids` + `related_pack_ids`/`related_icon_ids`, immutable `branch: 'icons'`), **Single Icons listing (`/icons/browse/`)**, **Single Icon detail page (`/icons/icon/<slug>/`)**, standalone `POST /api/publish-icon` + `/api/icons/items*` endpoints, auto-creation of linked single icon docs from `icon_previews[]`, dedicated `/icons/sitemap.xml` · `/icons/image-sitemap.xml` · `/icons/video-sitemap.xml`, and **strict cross-branch isolation** (zero icons in main pages/nav/sitemaps; zero widgets/overlays in `/icons/*` pages/nav/sitemaps).
- **v2.7 (2026-12-28):** Added the dedicated **`streamochi.com/icons/`** sub-branch (`IconPack` model, `iconsAutoClassify.mjs`, `iconsRenderer.mjs`, `icons.css`, `icons.js`), `POST /api/publish-icon-pack`, `GET /api/icons`, `GET /api/icons/:slug`, `GET /api/icons/:slug/kit`, `DELETE /api/admin/icons/:slug`, dual Play Store + Direct + Etsy CTAs, interactive Light/Dark/Pastel/Sunset icon wallpaper preview wall, `MobileApplication` JSON-LD, and automatic merging into `/sitemap.xml`, `/image-sitemap.xml`, and `/video-sitemap.xml`.
- **v2.6 (2026-12-28):** Removed the raw StreamElements widget runtime runner (`scripts/lib/seWidgetRuntime.mjs`, `/api/simulator/:slug/runtime`, `widget_html`/`widget_css`/`widget_js`/`widget_fields`/`widget_data` upload parts, and `has_se_widget`/`se_field_count`/`se_groups` schema fields) so real widget source code never leaves the server. Kept the safe, source-free mockup simulator (`simulator.mjs`) with **1-tap Fullscreen Mobile Split Mode** (`Compact` / `Full 16:9` + search filter + `overscroll-behavior: contain` modal scroll lock).
- **v2.4 (2026-12-28):** Offloaded heavy media processing off the 2-core VPS: added Cloudflare Image Transformations edge `srcset` (`CF_IMAGE_TRANSFORMS=1`, `metadata=copyright,format=auto`), `VPS_MEDIA_PROCESSING=0` default in R2 mode, non-blocking `nice -n 19 ionice -c3` + `-threads 1` + serial queue fallback, pre-built `promo_video_poster` / `promo_video_2_poster` uploads + `promo_video_duration_ms`/`width`/`height` fields, and `media_processing` field in `/api/health` & publish responses.
- **v2.3 (2026-12-28):** Added `scripts/lib/mediaSeo.mjs` + `scripts/lib/media_process.py`: pure-Node JPEG/PNG/WebP dimension detection, Adobe XMP/IPTC APP1 auto-embedding on uploaded JPEGs, automatic `480w`/`960w`/`1600w` WebP `srcset` variant generation (cards, hero carousel, gallery, `120px` thumbs, `ImageObject.thumbnailUrl`), `ffprobe`/`ffmpeg` exact video duration + resolution + XMP-tagged auto poster extraction for `promo_video` (pos 2) and `promo_video_2` (pos 5), official `/video-sitemap.xml` (listed in `/robots.txt`), and enriched `VideoObject`/`ImageObject` JSON-LD across Home, Category, and Product pages.
- **v2.2 (2026-12-28):** Added `automation.mjs` (`publish_kit` with 13 Etsy tags `<=20` chars, 5 Pinterest `2:3` pin blueprints, social posts, Etsy-safe `buyer_pdf_card`, IPTC template), `GET /api/products/:slug/kit`, `GET /api/admin/audit-content`, real per-URL `<lastmod>` in `/sitemap.xml`, `IndexNow` auto-ping + `/<INDEXNOW_KEY>.txt`, opt-in Dodo Payments auto-product creation (`POST /products`), and VPS `scripts/health-watch.sh` cron watchdog.
- **v2.1 (2026-12-28):** Added zero-effort `autoClassify.mjs` (auto-generates `slug`, `category`, `product_type`, `subtitle`, `price_inr`, `compatibility`, `taxonomy`, `theme`, `seo`, and slide SEO stubs), `promo_video_2` upload for gallery **position 5**, `dodo_product_id` / `dodo_addon_product_id` passthrough, and `auto_generated_fields[]` response summary.
- **v2.0:** MongoDB Atlas zero-rebuild live SSR, two-sided `ProductRelation` graph rebuild on publish, Cloudflare R2 SigV4 public/private buckets, SEO feeds, Dodo Payments billing.
