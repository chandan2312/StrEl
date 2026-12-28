---
trigger: always_on
---

# StreamMochi Project Architecture & Skills Map

StreamMochi is a Node ESM full-stack streaming digital storefront (MongoDB Atlas + Mongoose ODM zero-rebuild live SSR + Cloudflare R2 media + StreamElements widget previews + Auth/RBAC/Admin Center).

- **Do NOT** re-introduce a live Twitch/YouTube/Kick overlay WebSocket hosting server — StreamElements hosts live widgets free.
- **Strict Etsy Policy:** `/p/<slug>/setup` pages stay strictly focused on buyer onboarding, live previews, updates, and discovery — never add fee-avoidance or "buy cheaper off Etsy" messaging.
- **Windows shell:** Use `npm.cmd` (not `npm`) and `;` with `$LASTEXITCODE` checks (not `&&`/`||`).
- **Workspace Skills (`.agents/skills/`):** Read the matching skill before making non-trivial edits in that domain:
  - `streammochi-frontend` — CSS, `site.js`, carousels, Studio Simulator, mobile layouts.
  - `streammochi-backend` — `serve.mjs`, live SSR exports, multipart uploads, caching, security.
  - `streammochi-products` — Catalog lifecycle, video slots (pos 2 & 5), add-ons, SEO, Etsy compliance.
  - `streammochi-database` — Modular Mongoose schemas, typed `specs`, bidirectional `ProductRelation` graph.
  - `streammochi-auth-admin` — `scrypt`, sessions, RBAC, OAuth, profiles, `/admin/`, audit logs.
  - `streammochi-media-r2` — Cloudflare R2 SigV4 public/private buckets, `sync-r2.mjs`, placeholders.
  - `streammochi-qa-deploy` — Test suites, compliance audit, desktop/mobile QA, deployment.
