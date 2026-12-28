---
name: streammochi-backend
description: >-
  Guides zero-rebuild server architecture, live SSR rendering, API routing,
  multipart uploads, HTTP byte-range streaming, cache invalidation, and Windows
  runtime conventions for StreamMochi. Use whenever modifying scripts/serve.mjs,
  scripts/build.mjs exports, scripts/lib/multipart.mjs, scripts/lib/env.mjs, or
  adding API endpoints.
---

# StreamMochi Backend & Live SSR Skill

## Architecture
- **Dual runtime (`scripts/serve.mjs`):**
  - **MongoDB connected (`useDb && isDbConnected()`):** Live zero-rebuild SSR renders `/`, `/<category>/`, `/p/<slug>/`, `/p/<slug>/setup`, `/p/<slug>/demo.html`, `/sitemap.xml`, `/image-sitemap.xml`, and `/robots.txt` straight from MongoDB via pure functions exported from `scripts/build.mjs` (`enrichCatalog`, `buildHomepage`, `buildCategoryPage`, `buildProductPage`, `buildSetupPage`, `buildDemoHtml`, etc.).
  - **No `MONGODB_URI`:** Gracefully falls back to local `catalog/*.json` + `/dist` (and runs `buildSite()` on mutations).
- **Caching:** `getAllRaw()` caches the catalog in memory for 30s in DB mode. Call **`invalidateCache()`** after every create, update, delete, or relation rebuild.
- **Static passthrough:** Always bypass SSR for `/assets/`, `/admin`, `/login`, `/profile`, and static file extensions (`.css`, `.js`, `.svg`, `.jpg`, `.jpeg`, `.png`, `.webp`, `.mp4`, `.webm`, `.ico`). Serve updated `assets/` and `public/` directly in DB mode.
- **Multipart uploads (`scripts/lib/multipart.mjs`):** Zero-dependency binary-safe RFC 7578 parser. Bounded to `100 MB`. Accepts `slides`, `slides[]`, `slides[0..9]`, `demo_html`, `promo_video` (`.mp4`/`.webm`), and `buyer_zip` (`.zip`).
- **Media byte ranges:** `serveStaticFile()` handles HTTP `206` range requests for `.mp4` and `.webm`.

## Route & Security Invariants
- Never expose `/api/*` via static fallback.
- Never allow raw user paths into filesystem ops; always validate slugs with `SLUG_RE`, filenames with `sanitizeFilename()`, and destinations with `assertInsideDir()`.
- Compare `STREAMMOCHI_PUBLISH_TOKEN` and HMAC tokens with SHA-256 `crypto.timingSafeEqual`.
- Return `503` when required secrets (`STREAMMOCHI_PUBLISH_TOKEN`, `STREAMMOCHI_DOWNLOAD_SECRET`, or R2 creds in strict mode) are missing — never silently downgrade security or disk isolation.
- Never add live Twitch/YouTube/Kick overlay WebSocket hosting (StreamElements hosts widgets free).

## Key Commands (Windows PowerShell 5.1)
- Use `npm.cmd` (not `npm`) and `;` with `$LASTEXITCODE` checks (not `&&`/`||`).
- Start server: `npm.cmd run serve` (auto-loads `.env` via `scripts/lib/env.mjs`).
- Health check: `GET http://127.0.0.1:4173/api/health` → `{ status, database, media, product_count }`.
- Tests: `npm.cmd test` (uses Node built-in `node --test tests/*.test.mjs`).

## Verification
After any backend edit:
1. Run `npm.cmd test` and confirm 100% pass.
2. Restart `node scripts/serve.mjs` and smoke-test `/api/health` + every modified route.
