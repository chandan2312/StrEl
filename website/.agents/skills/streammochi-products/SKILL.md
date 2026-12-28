---
name: streammochi-products
description: >-
  Guides the full product lifecycle across all 6 StreamMochi categories:
  publishing/updating listings, video gallery positioning (positions 2 and 5),
  SEO/Google Images schema, Etsy-compliant setup hubs, conversion blocks, and
  smart Add-ons & Taxonomy management. Use whenever adding, editing, auditing, or
  optimizing products, videos, add-ons, or product pages.
---

# StreamMochi Product Handling, Add-ons & SEO Skill

## Supported Categories (`site.config.json` & `constants.mjs`)
`stream-pets` · `stream-villages` · `avatars-army` · `chat-widgets` · `overlays` · `bundles`

## Publishing & Updating a Product
Use `POST /api/publish-product` (authorized via **Admin/Moderator session cookie** OR `Authorization: Bearer <STREAMMOCHI_PUBLISH_TOKEN>`):
- **Zero-effort auto-classify (`scripts/lib/autoClassify.mjs`):** Caller only needs `{ name, price_usd }` (+ optional `description`). Streamochi automatically infers `slug`, `category`, `product_type`, `subtitle`, `price_inr`, `compatibility[]`, `taxonomy`, `theme` palette, `seo`, and slide SEO stubs (`seo_filename`, `pin_title`, `alt_text`), matching uploaded `.jpg/.png/.webp` extensions. Any explicit field overrides defaults.
- **Keep `AI_PUBLISHER_SPEC.md` updated** whenever adding, renaming, or changing `POST /api/publish-product` fields, file slots, billing IDs, or endpoints so the external AI publisher agent always stays in sync.
- File parts: `slides[]` (max 10 images), optional `demo_html` (custom override preserved verbatim), optional `promo_video` (pos 2 `.mp4`/`.webm`), optional `promo_video_2` (pos 5 `.mp4`/`.webm`), optional `buyer_zip` (stored privately).
- Optional billing IDs: `dodo_product_id`, `dodo_addon_product_id`.
- Public read APIs: `GET /api/products` (optional `?category=<id>`), `GET /api/products/:slug`.
- Delete API: `DELETE /api/admin/products/:slug` (cascades relations & back-refs).

## Gallery Video Slot Rule
`buildOrderedGalleryItems()` in `scripts/build.mjs` places:
- **1st video at position 2** (index `1`), **2nd video at position 5** (index `4`).
- Real videos (`promo_video_url` / `preview.mp4` / `videos[]`) take those slots as `<video controls muted playsinline>`; missing videos display animated **15s preview reels** linking to the interactive Studio Simulator.
- Keep `image-sitemap.xml` and JSON-LD `Product.image` indexing **only** real image slides (never video-slot placeholders).

## High-Conversion Product Page & Add-ons Engine (`scripts/lib/addons.mjs`)
- Keep conversion elements honest: trust strip (`~2 min setup`, `No monthly fees`, `Free lifetime updates`, `60fps lightweight`), bundle teaser pill, `#addons` interactive bundle builder (unchecked by default with `Select All Recommended`), objection-handling `#faq`, and dismissible sticky buy bar.
- Auto-match weights: `themes (+4)`, `sub_tags (+2)`, `hidden_tags (+1)`, `seo.tags (+0.5)`, `different category (+5)`. Use `exclude-for:<slug>` inside `taxonomy.hidden_tags` to suppress bundles or redundant items.
- Admin manual override & custom standalone add-ons: `/admin/addons.html` (`GET`/`PUT /api/admin/products/:slug/addons`) supporting `hybrid` / `auto` / `manual` modes.

## Strict Etsy Policy & SEO Guardrails
- **On `/p/<slug>/setup/`:** Keep copy strictly focused on buyer onboarding, 1-click StreamElements install, backup `.ZIP`/manual tabs, live preview, free updates, and catalog discovery. **NEVER** write "buy cheaper off Etsy", "avoid Etsy", or fee-avoidance messaging.
- **SEO:** Every `/p/<slug>/` page must include unique `<title>`, meta description, canonical URL, OG/Twitter tags, valid `schema.org` `Product` + `Offer` + `ImageObject[]` JSON-LD, eager loading on Slides 1–2, `fetchpriority="high"` only on hero slide 1, and lazy loading on Slides 3–10.
- Legacy v1 URLs (`/<pet>/`, `/<pet>/setup`) must continue `301` redirecting to `/p/<pet>/` and `/p/<pet>/setup/`.

## Verification
1. Run `npm.cmd test` (`tests/addons.test.mjs`, `tests/publish-api.test.mjs`).
2. Confirm `/image-sitemap.xml` counts match real slide JPGs and zero Etsy violations appear in `/p/*/setup`.
