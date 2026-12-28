# StreamMochi Official Website (v2.0)

Static Jamstack storefront, **Google Images SEO hub**, interactive preview showcase, **Post-Purchase StreamElements Setup Portal**, and **1-Command Publishing API** for all 6 StreamMochi interactive streaming categories:

- **Stream Pets & Avatars** (`stream-pets`)
- **Interactive Stream Villages** (`stream-villages`)
- **Chat Crowds & Avatars Armies** (`avatars-army`)
- **Chat Widgets, Alerts & Goal Bars** (`chat-widgets`)
- **Full Stream Overlays & Scenes** (`overlays`)
- **Creator Bundles** (`bundles`)

Zero custom live overlay hosting server and zero Twitch/YouTube/Kick OAuth backend — StreamElements hosts live widgets, settings panels, alerts, and cloud storage free on its own servers.

## Auto-Generated URL Structure

- **`/`** — Sky Mochi & Strawberry homepage with category filter pills (`All`, `Stream Pets`, `Stream Villages`, `Avatars Army`, `Chat Widgets`, `Overlays`, `Bundles`), featured grid, and compatibility strip.
- **`/<category>/`** — Dedicated SEO landing pages (`/stream-pets/`, `/stream-villages/`, `/avatars-army/`, `/chat-widgets/`, `/overlays/`, `/bundles/`) with `CollectionPage` JSON-LD.
- **`/p/<slug>/`** — Generalized product landing page with hero cover (plus optional promo `<video>` toggle), flexible `highlights[]` specs grid, escaped Markdown details, 1–10 keyword-named slide gallery + lightbox, live demo modal, Buy Direct + India UPI + optional Etsy button, and valid `schema.org` **Product + Offer + ImageObject[] JSON-LD**.
- **`/p/<slug>/setup/`** — Etsy-compliant post-purchase buyer hub (onboarding, 1-click StreamElements install, backup `.ZIP` & manual paste tabs, embedded live preview, cross-category discovery).
- **`/p/<slug>/demo.html`** — Interactive live preview (preserves uploaded/custom `public/p/<slug>/demo.html` verbatim).
- **`/p/<slug>/preview.mp4`** — Optional promo video clip (copied from `public/p/<slug>/preview.mp4`).
- **`/sitemap.xml`**, **`/image-sitemap.xml`** (`xmlns:image`), **`/robots.txt`**, **`/404.html`**.
- Legacy `/<pet>/` and `/<pet>/setup` redirect `301` → `/p/<pet>/` and `/p/<pet>/setup/` via `public/_redirects` and `scripts/serve.mjs`.

## Quick Start

```bash
# Build static /dist output (zero npm dependencies!)
npm run build

# Start local preview + Publishing API on http://localhost:4173
npm run serve

# Run automated Publishing API & private download security tests
npm test
```

On Windows PowerShell with script restrictions, use `npm.cmd`.

## Protected Publishing API (`POST /api/publish-product`)

Set environment variables before starting `scripts/serve.mjs`:

```bash
STREAMMOCHI_PUBLISH_TOKEN=your-strong-random-token
STREAMMOCHI_DOWNLOAD_SECRET=your-hmac-signing-secret
```

Upload or update any product category in one call:

```bash
curl -X POST http://127.0.0.1:4173/api/publish-product \
  -H "Authorization: Bearer $STREAMMOCHI_PUBLISH_TOKEN" \
  -F 'metadata={"slug":"clover-stream-pet","category":"stream-pets","name":"Clover","subtitle":"Cozy Knit Stream Pet","price_usd":14.99,"price_inr":699,"seo":{"title":"Clover | StreamMochi","meta_description":"Cozy knit pet","highlights":[{"label":"Outfits","value":"5 Evolving"}],"summary_bullets":["5 evolving outfits"]},"slides":[{"rank":1,"seo_filename":"clover-stream-pet-twitch.jpg","pin_title":"Clover","alt_text":"Clover cozy knit stream pet"}]}' \
  -F "slides[]=@./slide-01.jpg" \
  -F "demo_html=@./demo.html" \
  -F "promo_video=@./preview.mp4" \
  -F "buyer_zip=@./bundle.zip"
```

Security guarantees:
- `STREAMMOCHI_PUBLISH_TOKEN` compared with SHA-256 `crypto.timingSafeEqual` (`503` if unset, `401` if invalid/missing).
- Strict slug regex, category allowlist, sanitized filenames, and 100 MB bounded upload limit.
- **`buyer_zip` is stored ONLY in `private_assets/<slug>/bundle.zip`** (outside `public/` and `dist/`, git-ignored) and served exclusively via HMAC-signed expiring tokens:
  `GET /api/download/<slug>?token=<unix_exp>.<hmac_sha256_hex>`
- Automatically rebuilds `/p/<slug>/`, `/p/<slug>/setup/`, `/<category>/`, `/`, `/sitemap.xml`, and `/image-sitemap.xml`.

## Workspace Skills (`.agents/skills/`)

Project-specific runbooks are maintained under `.agents/skills/` (indexed by `.agents/rules/streammochi-architecture.md`) so every layer stays consistent as StreamMochi grows:

- `streammochi-frontend` — Sky Mochi UI, auto-forwarding carousels, Studio Simulator, `390×844` mobile layouts.
- `streammochi-backend` — Live zero-rebuild SSR, multipart uploads, caching, byte-range video, security.
- `streammochi-products` — 6-category lifecycle, video slots (`pos 2` & `pos 5`), add-ons, SEO, Etsy compliance.
- `streammochi-database` — Modular Mongoose schemas, typed `specs`, bidirectional `ProductRelation` graph.
- `streammochi-auth-admin` — `scrypt`, hashed cookie sessions, RBAC, OAuth, profiles, `/admin/`, audit logs.
- `streammochi-media-r2` — Cloudflare R2 SigV4 public/private buckets, `sync-r2.mjs`, placeholder generator.
- `streammochi-qa-deploy` — Test suites, SEO/Etsy audits, desktop/mobile QA, production deployment checklist.

## User Accounts, Login Methods, Roles & Admin Center

Backed by modular MongoDB collections (`users`, `sessions`, `site_settings`, `audit_logs`) with OWASP-aligned `crypto.scrypt` password hashing and `HttpOnly; SameSite=Lax` hashed opaque sessions:

```bash
# Create or promote an Owner / Superadmin account in MongoDB Atlas
npm run admin:create -- you@streammochi.com "StrongPassword123!" "StreamMochi Owner"
```

- **`/login/`** — Email/Password Sign In, Create Account, Forgot/Reset Password, and extensible **OAuth 2.0 Login Methods** (Google, Twitch, Discord, GitHub — auto-enabled once client ID/secret env vars are added to `.env`).
- **`/profile/`** — Display name, username, avatar, currency (`USD`/`INR`), creator streaming channel details, notifications, **Connected Login Methods** (link/unlink), **Active Sessions** (revoke devices), **Change Password**, **Wishlist & Owned Products**, Sign Out / Sign Out All.
- **`/admin/`** — RBAC-protected **Admin Control Center** (`user`, `creator`, `moderator`, `admin`, `superadmin`): Live overview & graph counts, **Users & Roles Manager** (search, filter, role updates, suspend/activate), **Persistent Admin Site Settings** (announcement banner, maintenance mode, registration toggle, add-on tiers, R2 provider, OAuth toggles), Catalog quick-delete, **Rebuild Relation Graph**, and **Audit Logs** (plus link to `/admin/addons.html`).

## MongoDB Atlas + Zero-Rebuild Live Storefront

Product listings, slides, video metadata, theme taxonomy, and manual add-ons live in **MongoDB** (via Mongoose ODM, schema in `scripts/lib/db.mjs`). Adding or updating products or add-ons is **live immediately with zero site rebuilds**.

```bash
# Set MONGODB_URI inside .env (git-ignored) and seed all 12 products idempotently
npm run db:seed

# Start live SSR server + Publishing/Admin APIs connected to MongoDB
npm run serve
```

- `GET /api/health` reports `{ status, database: "mongodb" | "local-json", media: "r2" | "local", product_count }`.
- `POST /api/publish-product`, `PUT /api/admin/products/:slug/addons`, and `DELETE /api/admin/products/:slug` update MongoDB directly and bust the in-memory catalog cache instantaneously.
- When `MONGODB_URI` is unset (offline/static exports), `serve.mjs` and `npm run build` seamlessly fall back to local `catalog/*.json`.

## Cloudflare R2 Image & Video Hosting (Zero Egress Fees)

1. Create a public bucket in Cloudflare R2 (e.g. `streammochi-media`) and attach a custom domain like `https://cdn.streammochi.com`.
2. *(Optional)* Create a **second strictly-private bucket** (e.g. `streammochi-private`) for paid `buyer_zip` archives. Never put `buyer_zip` in a public bucket.
3. Copy `.env.example` → `.env` (git-ignored) and fill in `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`, and optional `R2_PRIVATE_BUCKET`.
4. Preview & upload all existing slides/videos from `public/p/` in one command:

```bash
# Preview object keys & CDN URLs without touching Cloudflare
npm run r2:sync -- --dry-run

# Upload new/changed slides & MP4 videos (skips unchanged sizes)
npm run r2:sync
```

5. Set `site.config.json` → `"media": { "provider": "r2", "r2_public_base_url": "https://cdn.streammochi.com", "r2_prefix": "p" }` (or set `STREAMMOCHI_MEDIA_BASE_URL` in CI) and run `npm run build`.
   - Every `<img src>`, `<video src>`, lightbox trigger, `og:image`, JSON-LD `ImageObject.url`, and `/image-sitemap.xml` `<image:loc>` switches automatically to your R2 CDN domain.
   - Set `STREAMMOCHI_SKIP_LOCAL_MEDIA=1` during CI builds to keep `/dist` tiny (HTML/CSS/JS/demos only).
   - `.env` is auto-loaded by `npm run serve`, `npm run build`, and `npm run r2:sync` (existing shell env vars take precedence).
   - Set `"provider": "r2"` (or `R2_REQUIRED=1`) to strictly require R2 on every `POST /api/publish-product` call (returns `503` listing missing env vars instead of falling back to local disk).
   - When R2 env vars are set on `scripts/serve.mjs`, `POST /api/publish-product` uploads slides (JPEG/PNG/WebP) & `promo_video` (MP4/WebM) directly to `R2_BUCKET`, persists exact R2 URLs on every slide across partial updates, uploads `buyer_zip` to `R2_PRIVATE_BUCKET`, and `GET /api/download/:slug?token=...` responds with a `302` redirect to a 10-minute SigV4 presigned R2 GET URL.
   - Read-only listing endpoints: `GET /api/products` (supports `?category=<id>`) and `GET /api/products/:slug` return sanitized listings with every resolved R2 `image_urls`, `video_url`, `slides[].url`, `product_url`, `setup_url`, and `demo_url`.

## Deployment

- **GitHub Pages:** `.github/workflows/deploy.yml` builds and publishes `/dist`.
- **Cloudflare Pages / Netlify:** Build command `npm run build`, publish directory `dist` (`_headers` and `_redirects` included).
- **VPS / Node host:** Run `npm run build && npm run serve` behind HTTPS reverse proxy when exposing `POST /api/publish-product` or `GET /api/download/:slug`.
