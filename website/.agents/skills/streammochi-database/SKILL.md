---
name: streammochi-database
description: >-
  Guides modular Mongoose ODM schemas, typed category-specific specs, normalized
  Categories and Tags, bidirectional ProductRelation graph sync, seeding, and
  safe MongoDB Atlas operations for StreamMochi. Use whenever modifying
  scripts/lib/models/*, scripts/lib/relations.mjs, scripts/lib/db.mjs, or
  scripts/seed-db.mjs.
---

# StreamMochi MongoDB & Relational Graph Skill

## Modular Collections (`scripts/lib/models/`)
- `constants.mjs` — Shared enums, `TAG_KIND_WEIGHTS`, `INVERSE_RELATION_MAP`, `SYMMETRIC_RELATIONS`, `COMPLEMENTARY_CATEGORIES`.
- `Category.mjs` (`categories`) — Normalized categories, `complementary_categories[]`, two-way `product_ids[]` + `product_count`.
- `Tag.mjs` (`tags`) — Unique `(kind, slug)` tags (`theme`, `sub_tag`, `hidden`, `seo`, `feature`, `compatibility`), `is_public`, two-way `product_ids[]` / `product_slugs[]`, co-occurring `related_tag_ids[]`.
- `specs.mjs` — Category-specific typed sub-schemas (`PetSpecSchema`, `VillageSpecSchema`, `ArmySpecSchema`, `ChatWidgetSpecSchema`, `OverlaySpecSchema`, `BundleSpecSchema`) + `buildDefaultSpecs()`.
- `Product.mjs` (`products`) — Core listing + validated `specs` + two-way refs (`category_id`, `tag_ids[]`, `theme_tag_ids[]`, `sub_tag_ids[]`, `hidden_tag_ids[]`, `addon_product_ids[]`, `addon_of_product_ids[]`, `related_product_ids[]`, `bundle_contains_ids[]`, `included_in_bundle_ids[]`).
- `ProductRelation.mjs` (`product_relations`) — First-class indexed graph edges storing both ObjectIds and denormalized slugs.
- `User.mjs`, `Session.mjs`, `SiteSetting.mjs`, `AuditLog.mjs` (see `streammochi-auth-admin`).
- Facade: `scripts/lib/db.mjs` re-exports every model and wraps CRUD (`upsertProductInDb` validates category `specs`; `deleteProductFromDb` cascades edges + back-refs).

## Two-Sided Relation Invariants (`scripts/lib/relations.mjs`)
Always write edges via `upsertBidirectionalRelation()` and delete via `removeBidirectionalRelation()` so inverse edges stay symmetric:
- `has_addon` ↔ `addon_of`
- `bundle_contains` ↔ `included_in_bundle`
- `upgrade_to` ↔ `upgrades_from`
- Symmetric self-inverses: `complements`, `same_theme`, `alternative_to`, `excludes`

`rebuildAllRelations(site)` deletes and recomputes **only** `direction_source: 'auto'` edges — manual admin edges are preserved! Run it after bulk changes or call `POST /api/admin/relations/rebuild`.

## Mongoose & Security Conventions
- Always use `{ returnDocument: 'after' }` (never deprecated `{ new: true }`).
- Keep `mongoose.set('strictQuery', true)` and `strict: true` on schemas.
- Never commit `MONGODB_URI` or real Atlas passwords; store strictly in `.env` (git-ignored) and keep placeholders in `.env.example`.
- Clean up any temporary test documents in `finally` blocks when running integration tests against Atlas.

## Commands & Verification
- Seed / rebuild graph: `npm.cmd run db:seed`
- Inspect live graph:
  - `GET /api/categories`
  - `GET /api/tags?kind=theme`
  - `GET /api/tags/cozy/products?kind=theme`
  - `GET /api/products/clover/relations?direction=both`
  - `GET /api/admin/graph/stats` (auth required)
- Tests: `npm.cmd test` (`tests/relations.test.mjs`, `tests/mongodb-ssr.test.mjs`).
