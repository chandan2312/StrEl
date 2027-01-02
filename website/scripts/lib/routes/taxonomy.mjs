/**
 * Dynamic Category & Tag Management Router + Helpers for AI Publishing Agents & Admins.
 *
 * Lets AI agents (via Bearer STREAMMOCHI_PUBLISH_TOKEN) or Admins (via session cookie)
 * create, update, and delete Categories and Tags on demand — and auto-create missing
 * categories seamlessly during `POST /api/publish-product`.
 *
 * Endpoints:
 *  - POST   /api/admin/categories            Create or upsert a category
 *  - PATCH  /api/admin/categories/:id        Update category metadata (PUT also accepted)
 *  - DELETE /api/admin/categories/:id        Delete empty category (409 if products exist)
 *  - POST   /api/admin/tags                  Create or upsert one tag (or batch `{ tags: [...] }`)
 *  - PATCH  /api/admin/tags/:slug            Update tag metadata (PUT also accepted)
 *  - DELETE /api/admin/tags/:slug            Delete tag and pull references from products/tags
 */
import fs from 'node:fs';
import {
  Category,
  Tag,
  Product,
  CATEGORY_SLUG_RE,
  RESERVED_CATEGORY_SLUGS,
  TAG_KINDS,
  TAG_KIND_WEIGHTS,
  COMPLEMENTARY_CATEGORIES,
  slugifyCategory,
  slugifyTag,
  humanizeTag,
} from '../models/index.mjs';
import { authorizeAdminOrBearer } from './authAdmin.mjs';
import { logAuditEvent } from '../auth/audit.mjs';

const DEFAULT_ACCENTS = ['#6BBDF6', '#FF6E8E', '#74C496', '#9E8CFC', '#F09B46', '#E66FA5'];

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function cleanHex(val, fallback = '#6BBDF6') {
  const t = String(val || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(t) ? t : fallback;
}

function pickAccent(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return DEFAULT_ACCENTS[hash % DEFAULT_ACCENTS.length];
}

export function validateCategoryId(raw) {
  const str = String(raw ?? '').trim();
  if (str.includes('..') || str.includes('/') || str.includes('\\')) {
    return { ok: false, error: 'Invalid category id: path characters are not allowed.' };
  }
  const id = slugifyCategory(str);
  if (!id || !CATEGORY_SLUG_RE.test(id)) {
    return { ok: false, error: 'Invalid category id: use lowercase letters, numbers, and hyphens (max 48 chars).' };
  }
  if (RESERVED_CATEGORY_SLUGS.has(id)) {
    return { ok: false, error: `Category id "${id}" is reserved for a system route.` };
  }
  return { ok: true, id };
}

export function buildCategoryDefaults(id, meta = {}, brandName = 'Streamochi', order = 99) {
  const human = humanizeTag(id);
  const label = String(meta.label || human).trim().slice(0, 60);
  const name = String(meta.name || `${label} for Twitch, YouTube & Kick`).trim().slice(0, 120);
  const heroBlurb = String(
    meta.hero_blurb ||
      `Interactive StreamElements ${label.toLowerCase()} compatible with Twitch, YouTube Live, Kick, OBS Studio, and Streamlabs Desktop.`,
  )
    .trim()
    .slice(0, 280);
  const seoTitle = String(meta.seo_title || `${name} | ${brandName}`).trim().slice(0, 140);
  const seoDesc = String(meta.seo_description || heroBlurb).trim().slice(0, 300);
  const accent = cleanHex(meta.accent, pickAccent(id));
  const compCats = Array.isArray(meta.complementary_categories)
    ? meta.complementary_categories.map((x) => slugifyCategory(x)).filter(Boolean)
    : COMPLEMENTARY_CATEGORIES[id] || ['overlays', 'chat-widgets', 'stream-pets'];
  const defaultTags = Array.isArray(meta.default_tags)
    ? [...new Set(meta.default_tags.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 20)
    : [];

  return {
    id,
    slug: id,
    label,
    name,
    seo_title: seoTitle,
    seo_description: seoDesc,
    hero_blurb: heroBlurb,
    accent,
    display_order: Number.isFinite(Number(meta.display_order)) ? Number(meta.display_order) : order,
    complementary_categories: compCats,
    default_tags: defaultTags,
  };
}

/**
 * Ensures a category exists in MongoDB (when connected) or site.config.json (local-json fallback).
 * Returns `{ category, created }`.
 */
export async function ensureCategoryExists({
  rawId,
  categoryMeta = {},
  site,
  useDb = false,
  siteConfigPath = '',
  overwriteExisting = false,
} = {}) {
  const check = validateCategoryId(rawId);
  if (!check.ok) {
    const err = new Error(check.error);
    err.statusCode = 400;
    throw err;
  }
  const id = check.id;
  const brand = site?.brand_name || 'Streamochi';

  if (useDb) {
    const existing = await Category.findOne({ id }).lean();
    if (existing && !overwriteExisting) {
      const { _id, __v, product_ids, ...rest } = existing;
      return { category: { ...rest, product_count: rest.product_count ?? (product_ids || []).length }, created: false };
    }
    const count = existing ? existing.display_order : await Category.countDocuments();
    const defaults = buildCategoryDefaults(id, { ...existing, ...categoryMeta }, brand, count);
    const updateOp = existing && overwriteExisting
      ? { $set: defaults }
      : { $setOnInsert: defaults };
    const saved = await Category.findOneAndUpdate(
      { id },
      updateOp,
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    const { _id, __v, product_ids, ...rest } = saved;
    return {
      category: { ...rest, product_count: rest.product_count ?? (product_ids || []).length },
      created: !existing,
    };
  }

  // Local-JSON fallback: update site.config.json cleanly
  const currentCats = Array.isArray(site?.categories) ? [...site.categories] : [];
  const idx = currentCats.findIndex((c) => c.id === id);
  if (idx !== -1 && !overwriteExisting) {
    return { category: currentCats[idx], created: false };
  }
  const built = buildCategoryDefaults(
    id,
    idx !== -1 ? { ...currentCats[idx], ...categoryMeta } : categoryMeta,
    brand,
    idx !== -1 ? idx : currentCats.length,
  );
  // Store compact public-facing fields inside site.config.json
  const entry = {
    id: built.id,
    label: built.label,
    name: built.name,
    seo_title: built.seo_title,
    seo_description: built.seo_description,
    hero_blurb: built.hero_blurb,
    accent: built.accent,
  };
  if (idx !== -1) currentCats[idx] = entry;
  else currentCats.push(entry);

  if (siteConfigPath && fs.existsSync(siteConfigPath)) {
    const rawSite = JSON.parse(fs.readFileSync(siteConfigPath, 'utf8'));
    rawSite.categories = currentCats;
    fs.writeFileSync(siteConfigPath, JSON.stringify(rawSite, null, 2) + '\n', 'utf8');
  }
  return { category: built, created: idx === -1 };
}

/**
 * Merges static `site.config.json` categories with dynamic MongoDB `categories` records
 * so every live SSR page, header/footer nav, sitemap, and feed reflects newly created categories.
 */
export function mergeSiteCategories(baseSite, dbCategories = []) {
  if (!Array.isArray(dbCategories) || dbCategories.length === 0) return baseSite;
  const byId = new Map();
  for (const c of Array.isArray(baseSite?.categories) ? baseSite.categories : []) {
    if (c?.id) byId.set(c.id, { ...c });
  }
  const ordered = [];
  const seen = new Set();
  const sortedDb = [...dbCategories].sort(
    (a, b) => Number(a.display_order ?? 999) - Number(b.display_order ?? 999),
  );
  for (const dc of sortedDb) {
    if (!dc?.id) continue;
    const base = byId.get(dc.id) || {};
    ordered.push({
      id: dc.id,
      label: dc.label || base.label || humanizeTag(dc.id),
      name: dc.name || base.name || dc.label || humanizeTag(dc.id),
      seo_title: dc.seo_title || base.seo_title || `${dc.name || humanizeTag(dc.id)} | ${baseSite.brand_name}`,
      seo_description: dc.seo_description || base.seo_description || dc.hero_blurb || '',
      hero_blurb: dc.hero_blurb || base.hero_blurb || '',
      accent: dc.accent || base.accent || '#6BBDF6',
    });
    seen.add(dc.id);
  }
  for (const [id, c] of byId.entries()) {
    if (!seen.has(id)) ordered.push(c);
  }
  return { ...baseSite, categories: ordered };
}

function normalizeTagInput(raw) {
  const kindRaw = String(raw?.kind || 'sub_tag').trim().toLowerCase();
  const kind = TAG_KINDS.includes(kindRaw) ? kindRaw : null;
  if (!kind) {
    const err = new Error(`Invalid tag "kind". Allowed values: ${TAG_KINDS.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  const slug = slugifyTag(raw?.slug || raw?.label || raw?.name || '');
  if (!slug) {
    const err = new Error('Tag "slug" or "label" is required.');
    err.statusCode = 400;
    throw err;
  }
  const label = String(raw?.label || raw?.name || humanizeTag(slug)).trim().slice(0, 80);
  const weight = Number.isFinite(Number(raw?.weight))
    ? Math.max(0, Number(raw.weight))
    : TAG_KIND_WEIGHTS[kind] ?? 1;
  return {
    key: `${kind}:${slug}`,
    slug,
    label,
    kind,
    group: String(raw?.group || (kind === 'hidden' ? 'rules' : kind === 'theme' ? 'theme' : 'general')).trim().slice(0, 40),
    weight,
    is_public: typeof raw?.is_public === 'boolean' ? raw.is_public : kind !== 'hidden',
    description: String(raw?.description || '').trim().slice(0, 300),
    color: raw?.color ? cleanHex(raw.color, '') : '',
  };
}

export async function handleTaxonomyAdminRoutes(req, res, parsedUrl, pathname, ctx) {
  const {
    dbReady = false,
    publishToken = '',
    siteConfigPath = '',
    getSite,
    invalidateCache,
    invalidateSiteCache,
    logger = console,
  } = ctx;

  const isCategoriesRoot = pathname === '/api/admin/categories';
  const catMatch = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
  const isTagsRoot = pathname === '/api/admin/tags';
  const tagMatch = pathname.match(/^\/api\/admin\/tags\/([^/]+)$/);

  if (!isCategoriesRoot && !catMatch && !isTagsRoot && !tagMatch) return false;

  const auth = await authorizeAdminOrBearer(req, {
    publishToken,
    permission: 'catalog:write',
    dbReady,
  });
  if (!auth.ok) {
    sendJson(res, auth.status, { error: auth.error });
    return true;
  }

  const bustAll = () => {
    if (typeof invalidateSiteCache === 'function') invalidateSiteCache();
    if (typeof invalidateCache === 'function') invalidateCache();
  };

  // ---- Categories CRUD ----
  if (isCategoriesRoot && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    const rawId = body.id || body.slug || body.label || body.name || '';
    if (!String(rawId).trim()) {
      sendJson(res, 400, { error: 'Category "id" (or "label"/"name") is required.' });
      return true;
    }
    try {
      const site = await getSite();
      const { category, created } = await ensureCategoryExists({
        rawId,
        categoryMeta: body,
        site,
        useDb: dbReady,
        siteConfigPath,
        overwriteExisting: true,
      });
      bustAll();
      if (dbReady) {
        await logAuditEvent({
          actor: auth.user,
          actorEmail: auth.user?.email || 'bearer',
          action: created ? 'category.created' : 'category.updated',
          targetType: 'category',
          targetId: category.id,
          details: { label: category.label, name: category.name },
          req,
        });
      }
      sendJson(res, created ? 201 : 200, {
        status: created ? 'created' : 'updated',
        database: dbReady ? 'mongodb' : 'local-json',
        category_url: `${String(site.domain || '').replace(/\/+$/, '')}/${category.id}/`,
        category,
      });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message || 'Category upsert failed' });
    }
    return true;
  }

  if (catMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    try {
      const site = await getSite();
      const { category, created } = await ensureCategoryExists({
        rawId: catMatch[1],
        categoryMeta: body,
        site,
        useDb: dbReady,
        siteConfigPath,
        overwriteExisting: true,
      });
      bustAll();
      sendJson(res, created ? 201 : 200, {
        status: created ? 'created' : 'updated',
        database: dbReady ? 'mongodb' : 'local-json',
        category,
      });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message || 'Category update failed' });
    }
    return true;
  }

  if (catMatch && req.method === 'DELETE') {
    const check = validateCategoryId(catMatch[1]);
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return true;
    }
    const id = check.id;
    if (dbReady) {
      const existing = await Category.findOne({ id }).lean();
      if (!existing) {
        sendJson(res, 404, { error: `Category "${id}" not found.` });
        return true;
      }
      const prodCount = await Product.countDocuments({ category: id });
      if (prodCount > 0) {
        sendJson(res, 409, {
          error: `Cannot delete category "${id}" while ${prodCount} product(s) still belong to it. Move or delete those products first.`,
          product_count: prodCount,
        });
        return true;
      }
      await Category.deleteOne({ _id: existing._id });
      await logAuditEvent({
        actor: auth.user,
        actorEmail: auth.user?.email || 'bearer',
        action: 'category.deleted',
        targetType: 'category',
        targetId: id,
        req,
      });
      bustAll();
      sendJson(res, 200, { status: 'deleted', id, database: 'mongodb' });
      return true;
    }

    if (siteConfigPath && fs.existsSync(siteConfigPath)) {
      const rawSite = JSON.parse(fs.readFileSync(siteConfigPath, 'utf8'));
      const before = (rawSite.categories || []).length;
      rawSite.categories = (rawSite.categories || []).filter((c) => c.id !== id);
      if (rawSite.categories.length === before) {
        sendJson(res, 404, { error: `Category "${id}" not found.` });
        return true;
      }
      fs.writeFileSync(siteConfigPath, JSON.stringify(rawSite, null, 2) + '\n', 'utf8');
      bustAll();
      sendJson(res, 200, { status: 'deleted', id, database: 'local-json' });
      return true;
    }
    sendJson(res, 404, { error: `Category "${id}" not found.` });
    return true;
  }

  // ---- Tags CRUD ----
  if (isTagsRoot && req.method === 'POST') {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Creating standalone tags requires MongoDB connection.' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    const items = Array.isArray(body.tags) ? body.tags : [body];
    if (items.length === 0 || items.length > 50) {
      sendJson(res, 400, { error: 'Provide 1 to 50 tag objects.' });
      return true;
    }
    try {
      const savedTags = [];
      for (const item of items) {
        const norm = normalizeTagInput(item);
        const doc = await Tag.findOneAndUpdate(
          { key: norm.key },
          { $set: norm },
          { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        ).lean();
        const { _id, __v, product_ids, related_tag_ids, ...rest } = doc;
        savedTags.push(rest);
      }
      bustAll();
      await logAuditEvent({
        actor: auth.user,
        actorEmail: auth.user?.email || 'bearer',
        action: 'tags.upserted',
        targetType: 'tag',
        targetId: savedTags.map((t) => t.key).join(',').slice(0, 120),
        details: { count: savedTags.length },
        req,
      });
      sendJson(res, 201, {
        status: 'saved',
        count: savedTags.length,
        tags: savedTags,
      });
    } catch (err) {
      if (logger && typeof logger.error === 'function') logger.error('[Tag Create]', err.message);
      sendJson(res, err.statusCode || 400, { error: err.message || 'Tag save failed' });
    }
    return true;
  }

  if (tagMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Updating tags requires MongoDB connection.' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    const slug = slugifyTag(tagMatch[1]);
    const kindQ = parsedUrl.searchParams.get('kind') || body.kind || '';
    const filter = kindQ ? { slug, kind: String(kindQ).trim().toLowerCase() } : { slug };
    const existing = await Tag.findOne(filter).lean();
    if (!existing) {
      sendJson(res, 404, { error: `Tag "${slug}" not found.` });
      return true;
    }
    const $set = {};
    if (body.label != null) $set.label = String(body.label).trim().slice(0, 80);
    if (body.group != null) $set.group = String(body.group).trim().slice(0, 40);
    if (body.weight != null && Number.isFinite(Number(body.weight))) $set.weight = Math.max(0, Number(body.weight));
    if (typeof body.is_public === 'boolean') $set.is_public = body.is_public;
    if (body.description != null) $set.description = String(body.description).trim().slice(0, 300);
    if (body.color != null) $set.color = cleanHex(body.color, '');

    const updated = await Tag.findOneAndUpdate({ _id: existing._id }, { $set }, { returnDocument: 'after' }).lean();
    const { _id, __v, product_ids, related_tag_ids, ...rest } = updated;
    bustAll();
    sendJson(res, 200, { status: 'updated', tag: rest });
    return true;
  }

  if (tagMatch && req.method === 'DELETE') {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Deleting tags requires MongoDB connection.' });
      return true;
    }
    const slug = slugifyTag(tagMatch[1]);
    const kindQ = parsedUrl.searchParams.get('kind') || '';
    const filter = kindQ ? { slug, kind: String(kindQ).trim().toLowerCase() } : { slug };
    const existing = await Tag.findOne(filter).lean();
    if (!existing) {
      sendJson(res, 404, { error: `Tag "${slug}" not found.` });
      return true;
    }
    await Promise.all([
      Tag.deleteOne({ _id: existing._id }),
      Tag.updateMany({}, { $pull: { related_tag_ids: existing._id } }),
      Product.updateMany(
        {},
        {
          $pull: {
            tag_ids: existing._id,
            theme_tag_ids: existing._id,
            sub_tag_ids: existing._id,
            hidden_tag_ids: existing._id,
          },
        },
      ),
    ]);
    await logAuditEvent({
      actor: auth.user,
      actorEmail: auth.user?.email || 'bearer',
      action: 'tag.deleted',
      targetType: 'tag',
      targetId: existing.key,
      req,
    });
    bustAll();
    sendJson(res, 200, { status: 'deleted', key: existing.key });
    return true;
  }

  res.setHeader('Allow', 'POST, PATCH, PUT, DELETE');
  sendJson(res, 405, { error: 'Method Not Allowed' });
  return true;
}
