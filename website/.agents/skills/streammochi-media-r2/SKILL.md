---
name: streammochi-media-r2
description: >-
  Guides Cloudflare R2 zero-egress image and promo video hosting, AWS SigV4
  uploads, private paid buyer_zip bucket isolation, presigned download URLs,
  R2 sync CLI, and placeholder slide generation for StreamMochi. Use whenever
  editing scripts/lib/r2.mjs, scripts/sync-r2.mjs, scripts/make_placeholders.py,
  public/_headers, or media URL logic.
---

# StreamMochi Cloudflare R2 & Media Pipeline Skill

## Bucket Separation (Mandatory)
- **Public media bucket (`R2_BUCKET`):** Serves product slides (`.jpg/.jpeg/.png/.webp`) and promo videos (`.mp4/.webm`) via `R2_PUBLIC_BASE_URL` (e.g. `https://cdn.streammochi.com`), prefix `p/<slug>/...`.
- **Private archives bucket (`R2_PRIVATE_BUCKET`):** Holds paid `buyer_zip` archives at `private/<slug>/bundle.zip`. **NEVER** upload `buyer_zip` to `R2_BUCKET`, `public/`, or `dist/`.
  - Download exclusively via `GET /api/download/:slug?token=<unix_exp>.<hmac_sha256>` → `302` redirect to 10-minute SigV4 presigned GET URL (or local `private_assets/<slug>/bundle.zip` stream when R2 private bucket isn't set).

## Zero-Dependency SigV4 Client (`scripts/lib/r2.mjs`)
- Pure `node:crypto` + native `fetch`. Supports `uploadObjectToR2`, `headObjectInR2`, and `createPresignedGetUrl`.
- **Cache-Control policy:**
  - New image upload: `public, max-age=31536000, immutable`
  - New video upload: `public, max-age=604800`
  - Overwriting an existing filename: `public, max-age=3600, must-revalidate` (ensures updated artwork refreshes promptly).
- **Persistence on upsert:** Always keep per-slide `slide.url` and `promo_video_url` in MongoDB/JSON during metadata-only updates so partial API calls never drop media URLs.
- **Strict mode:** When `site.config.json -> media.provider === "r2"` (or `R2_REQUIRED=1`), `POST /api/publish-product` returns `503` listing missing R2 env vars instead of falling back silently to local disk.
- **Tiny CI deploys:** Set `STREAMMOCHI_SKIP_LOCAL_MEDIA=1` once media lives on R2 so `npm run build` skips copying `images/` and `.mp4`/`.webm` into `/dist`.

## Placeholder Artwork (`scripts/make_placeholders.py`)
- Outputs `2000×2000` JPG slides to `public/p/<slug>/images/<seo_filename>`.
- Skips existing files by default so final artwork is never clobbered — pass `--force` only when intentionally regenerating placeholders.
- Keep vector scenes clipped via Pillow mask (`img.paste(panel, ..., mask)`) so illustrations never bleed into subtitle text.

## Commands & Verification
- Preview sync: `npm.cmd run r2:sync -- --dry-run`
- Upload new/changed media: `npm.cmd run r2:sync` (`--force` re-uploads all)
- Tests: `npm.cmd test` (`tests/r2-storage.test.mjs`). Verify mock SigV4 PUT headers, public vs private bucket separation, overwrite `Cache-Control`, and `302` presigned GET redirect.
