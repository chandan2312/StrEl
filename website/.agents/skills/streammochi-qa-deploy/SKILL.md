---
name: streammochi-qa-deploy
description: >-
  Guides end-to-end verification, automated test suites, SEO/Etsy compliance
  audits, desktop and mobile browser QA, and deployment for StreamMochi. Use
  before shipping major features, releases, refactors, or production deploys.
---

# StreamMochi QA, Compliance & Deployment Skill

## 1. Automated Test Suite (Always Run First)
```powershell
npm.cmd test
```
Covers:
- `tests/publish-api.test.mjs` — Auth, traversal/extension rejection, binary round-trip, HTTP `206` range, XSS Markdown escape, private ZIP isolation, signed downloads, upsert deduplication, `301` legacy redirects.
- `tests/r2-storage.test.mjs` — R2 URL rewriting, SigV4 mock uploads, public vs private buckets, overwrite cache headers, upsert URL preservation, strict `503` mode.
- `tests/addons.test.mjs` — Cross-category match weights, `exclude-for`, Admin Add-ons API, standalone manual add-ons, `robots.txt` / `sitemap.xml` exclusion.
- `tests/mongodb-ssr.test.mjs` — Zero-rebuild live SSR publish → add-on update → `DELETE` → `404`.
- `tests/relations.test.mjs` — Typed per-category `specs` validation & symmetric inverse relation checks.
- `tests/auth-admin.test.mjs` — `scrypt`, RBAC, cookie/sanitizer, OAuth registry, live MongoDB register → profile → wishlist → `403` → admin `200` → logout cleanup.

## 2. Static Snapshot & Compliance Audit
```powershell
npm.cmd run build
```
Verify:
- Zero Etsy policy violations in `/p/*/setup` (never mention "buy cheaper off Etsy", "avoid Etsy", or fee avoidance).
- Zero `.zip` archives inside `public/` or `dist/`.
- `sitemap.xml` & `image-sitemap.xml` match active products and real JPG slides (no `/admin/`, `/login/`, `/profile/`, or video-slot placeholders).
- Every `/p/<slug>/` page has valid `schema.org` `Product` + `Offer` + `ImageObject[]` JSON-LD.

## 3. Live Browser QA (Desktop `1280×800` & Mobile `390×844`)
- Start server: `node scripts/serve.mjs` and check `GET /api/health`.
- Check `/`, `/stream-villages/`, `/p/clover/`, `/p/clover/setup/`, `/login/`, `/profile/` (signed-out redirect), `/admin/` (signed-out gate returning `401` on admin APIs), and `/admin/addons.html`.
- Confirm **0 console errors**, **0 unexpected 4xx/5xx responses**, zero horizontal overflow on `390×844`, auto-forwarding video hold (`pos 2` & `pos 5`, `15s`), sticky mobile Studio Simulator canvas, and clean sticky purchase bar truncation.

## 4. Production Deployment Checklist
1. **Rotate credentials** if ever pasted in chat/logs (`MONGODB_URI` password, `STREAMMOCHI_PUBLISH_TOKEN`, `STREAMMOCHI_DOWNLOAD_SECRET`).
2. Set `NODE_ENV=production` so session cookies automatically gain `Secure`.
3. Attach custom domain on Cloudflare R2 (`https://cdn.streammochi.com`), verify `streammochi.com` Domain property in Google Search Console, run `npm.cmd run r2:sync`, and configure optional OAuth provider keys.
4. Hosting:
   - **Full dynamic zero-rebuild platform (MongoDB + R2 + Auth + Admin + APIs):** Deploy `node scripts/serve.mjs` behind HTTPS reverse proxy (Render/Railway/Fly.io/VPS).
   - **Static storefront snapshot only:** `npm.cmd run build` → publish `dist/` to GitHub Pages (`.github/workflows/deploy.yml`), Cloudflare Pages, or Netlify (`public/_headers` and `public/_redirects` included).
