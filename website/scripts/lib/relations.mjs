/**
 * StreamMochi Bidirectional Relation Sync & Graph Query Engine.
 *
 * Keeps ALL two-sided relationships 100% consistent in MongoDB:
 *  1. Category <-> Product   (`Category.product_ids`  <-> `Product.category_id`)
 *  2. Tag      <-> Product   (`Tag.product_ids`       <-> `Product.tag_ids` / `theme_tag_ids` / `sub_tag_ids` / `hidden_tag_ids`)
 *  3. Tag      <-> Tag       (`Tag.related_tag_ids` co-occurrence graph)
 *  4. Product  <-> Product   (`product_relations` edges with BOTH forward & inverse records!)
 *       - `has_addon`        <-> `addon_of`
 *       - `bundle_contains`  <-> `included_in_bundle`
 *       - `upgrade_to`       <-> `upgrades_from`
 *       - `complements`      <-> `complements` (symmetric)
 *       - `same_theme`       <-> `same_theme` (symmetric)
 *       - `alternative_to`   <-> `alternative_to` (symmetric)
 *       - `excludes`         <-> `excludes` (symmetric)
 */
import {
  Category,
  Tag,
  Product,
  ProductRelation,
  INVERSE_RELATION_MAP,
  SYMMETRIC_RELATIONS,
  TAG_KIND_WEIGHTS,
  COMPLEMENTARY_CATEGORIES,
  slugifyTag,
  humanizeTag,
} from './models/index.mjs';
import { computeAutoMatches } from './addons.mjs';

function extractProductTags(prod) {
  const entries = [];
  const push = (kind, rawList, isPublic = true, group = kind) => {
    const seen = new Set();
    for (const raw of Array.isArray(rawList) ? rawList : []) {
      const slug = slugifyTag(raw);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      entries.push({
        key: `${kind}:${slug}`,
        slug,
        label: humanizeTag(raw),
        kind,
        group,
        weight: TAG_KIND_WEIGHTS[kind] ?? 1,
        is_public: isPublic,
      });
    }
  };

  push('theme', prod.taxonomy?.themes, true, 'themes');
  push('sub_tag', prod.taxonomy?.sub_tags, true, 'sub_tags');
  push('hidden', prod.taxonomy?.hidden_tags, false, 'internal');
  push('seo', prod.seo?.tags || prod.seo?.tags_13, true, 'seo');
  push('compatibility', prod.compatibility, true, 'compatibility');

  // Derive rich searchable feature tags from typed specs
  const specs = prod.specs || {};
  const featureCandidates = [
    ...(specs.biomes || []),
    ...(specs.minigames || []),
    ...(specs.included_widgets || []),
    ...(specs.scenes || []),
    ...(specs.voice_mode?.enabled ? ['pngtuber-auto-voice'] : []),
  ];
  push('feature', featureCandidates, true, 'features');
  return entries;
}

/**
 * Syncs Category records from site.config.json into MongoDB `categories` collection.
 */
export async function syncCategoriesFromSite(site) {
  const cats = Array.isArray(site?.categories) ? site.categories : [];
  for (let i = 0; i < cats.length; i += 1) {
    const c = cats[i];
    await Category.findOneAndUpdate(
      { id: c.id },
      {
        $setOnInsert: {
          id: c.id,
          slug: c.id,
          label: c.label,
          name: c.name,
          seo_title: c.seo_title || '',
          seo_description: c.seo_description || '',
          hero_blurb: c.hero_blurb || '',
          accent: c.accent || '#6BBDF6',
          display_order: i,
          complementary_categories: COMPLEMENTARY_CATEGORIES[c.id] || [],
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }
}

/**
 * Writes a typed edge AND its automatic inverse edge in `product_relations`.
 */
export async function upsertBidirectionalRelation({
  fromProduct,
  toProduct,
  relationType,
  directionSource = 'manual',
  weight = 1,
  discountPct = null,
  addonPriceUsd = null,
  discountBadge = '',
  reason = '',
  sharedTags = [],
}) {
  const inverseType = INVERSE_RELATION_MAP[relationType];
  if (!inverseType) {
    throw new Error(`Unsupported relation_type: ${relationType}`);
  }
  const isReciprocal = SYMMETRIC_RELATIONS.has(relationType);

  // Forward edge
  const forward = await ProductRelation.findOneAndUpdate(
    {
      from_product_id: fromProduct._id,
      to_product_id: toProduct._id,
      relation_type: relationType,
    },
    {
      $set: {
        from_slug: fromProduct.slug,
        to_slug: toProduct.slug,
        from_category: fromProduct.category,
        to_category: toProduct.category,
        direction_source: directionSource,
        is_reciprocal: isReciprocal,
        weight,
        discount_pct: discountPct,
        addon_price_usd: addonPriceUsd,
        discount_badge: discountBadge,
        reason,
        shared_tags: sharedTags,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();

  // Automatic inverse edge (skip duplicate write only if exact self-loop)
  const inverse = await ProductRelation.findOneAndUpdate(
    {
      from_product_id: toProduct._id,
      to_product_id: fromProduct._id,
      relation_type: inverseType,
    },
    {
      $set: {
        from_slug: toProduct.slug,
        to_slug: fromProduct.slug,
        from_category: toProduct.category,
        to_category: fromProduct.category,
        direction_source: directionSource,
        is_reciprocal: isReciprocal,
        weight,
        discount_pct: discountPct,
        addon_price_usd: addonPriceUsd,
        discount_badge: discountBadge,
        reason: isReciprocal ? reason : `${inverseType.replace(/_/g, ' ')} ${fromProduct.name}`,
        shared_tags: sharedTags,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();

  return { forward, inverse };
}

/**
 * Deletes BOTH the forward edge and its inverse edge.
 */
export async function removeBidirectionalRelation({ fromProduct, toProduct, relationType }) {
  const inverseType = INVERSE_RELATION_MAP[relationType];
  const r1 = await ProductRelation.deleteOne({
    from_product_id: fromProduct._id,
    to_product_id: toProduct._id,
    relation_type: relationType,
  });
  const r2 = inverseType
    ? await ProductRelation.deleteOne({
        from_product_id: toProduct._id,
        to_product_id: fromProduct._id,
        relation_type: inverseType,
      })
    : { deletedCount: 0 };
  return { deletedForward: r1.deletedCount, deletedInverse: r2.deletedCount };
}

/**
 * Full idempotent graph rebuild across Categories, Tags, Tag co-occurrence,
 * Products, and bidirectional `product_relations` edges.
 */
export async function rebuildAllRelations(site) {
  await syncCategoriesFromSite(site);

  const products = await Product.find({}).lean();
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const cats = await Category.find({}).lean();
  const catById = new Map(cats.map((c) => [c.id, c]));

  // 1. Rebuild Category <-> Product two-way refs
  const catProducts = new Map(cats.map((c) => [c.id, []]));
  for (const p of products) {
    if (catProducts.has(p.category)) catProducts.get(p.category).push(p._id);
  }
  for (const c of cats) {
    const ids = catProducts.get(c.id) || [];
    await Category.updateOne({ _id: c._id }, { $set: { product_ids: ids, product_count: ids.length } });
  }

  // 2. Rebuild Tag <-> Product two-way refs & Tag <-> Tag co-occurrence
  const tagMap = new Map();
  const prodTagRefs = new Map();

  for (const p of products) {
    const entries = extractProductTags(p);
    const allIds = [];
    const themeIds = [];
    const subIds = [];
    const hiddenIds = [];

    for (const e of entries) {
      let tagDoc = tagMap.get(e.key);
      if (!tagDoc) {
        tagDoc = await Tag.findOneAndUpdate(
          { key: e.key },
          {
            $set: {
              key: e.key,
              slug: e.slug,
              label: e.label,
              kind: e.kind,
              group: e.group,
              weight: e.weight,
              is_public: e.is_public,
            },
          },
          { upsert: true, returnDocument: 'after' },
        ).lean();
        tagMap.set(e.key, { ...tagDoc, _pids: [], _pslugs: [], _coKeys: new Set() });
      }
      const bucket = tagMap.get(e.key);
      bucket._pids.push(p._id);
      bucket._pslugs.push(p.slug);
      allIds.push(tagDoc._id);
      if (e.kind === 'theme') themeIds.push(tagDoc._id);
      if (e.kind === 'sub_tag') subIds.push(tagDoc._id);
      if (e.kind === 'hidden') hiddenIds.push(tagDoc._id);
    }

    // Track tag co-occurrence for public themes/sub_tags
    const pubKeys = entries.filter((e) => e.kind === 'theme' || e.kind === 'sub_tag').map((e) => e.key);
    for (const k1 of pubKeys) {
      for (const k2 of pubKeys) {
        if (k1 !== k2) tagMap.get(k1)._coKeys.add(k2);
      }
    }

    prodTagRefs.set(String(p._id), {
      tag_ids: allIds,
      theme_tag_ids: themeIds,
      sub_tag_ids: subIds,
      hidden_tag_ids: hiddenIds,
    });
  }

  for (const t of tagMap.values()) {
    const relatedIds = [...t._coKeys]
      .slice(0, 12)
      .map((k) => tagMap.get(k)?._id)
      .filter(Boolean);
    await Tag.updateOne(
      { _id: t._id },
      {
        $set: {
          product_ids: t._pids,
          product_slugs: t._pslugs,
          product_count: t._pids.length,
          related_tag_ids: relatedIds,
        },
      },
    );
  }

  // 3. Recompute ONLY auto-generated ProductRelation edges (preserve admin manual edges!)
  await ProductRelation.deleteMany({ direction_source: 'auto' });

  for (const p of products) {
    // 3a. Manual pinned add-ons -> `has_addon` <-> `addon_of`
    for (const m of p.addons_config?.manual_addons || []) {
      if (m.slug && bySlug.has(m.slug) && m.slug !== p.slug) {
        const target = bySlug.get(m.slug);
        await upsertBidirectionalRelation({
          fromProduct: p,
          toProduct: target,
          relationType: 'has_addon',
          directionSource: 'manual',
          weight: 100,
          addonPriceUsd: m.addon_price_usd ?? null,
          discountBadge: m.discount_badge || '',
          reason: m.reason || 'Curated manual add-on',
        });
      }
    }

    // 3b. Bundle contains -> `bundle_contains` <-> `included_in_bundle`
    if (p.category === 'bundles' && Array.isArray(p.specs?.included_slugs)) {
      for (const incSlug of p.specs.included_slugs) {
        if (bySlug.has(incSlug) && incSlug !== p.slug) {
          await upsertBidirectionalRelation({
            fromProduct: p,
            toProduct: bySlug.get(incSlug),
            relationType: 'bundle_contains',
            directionSource: 'auto',
            weight: 90,
            discountPct: p.specs?.savings_pct ?? 25,
            reason: `Included in ${p.name}`,
          });
        }
      }
    }

    // 3c. Explicit `exclude-for:<slug>` hidden tags -> symmetric `excludes`
    for (const h of p.taxonomy?.hidden_tags || []) {
      const m = String(h).match(/^exclude-for:([a-z0-9_-]+)$/i);
      if (m && bySlug.has(m[1])) {
        await upsertBidirectionalRelation({
          fromProduct: p,
          toProduct: bySlug.get(m[1]),
          relationType: 'excludes',
          directionSource: 'auto',
          weight: 0,
          reason: `Hidden exclusion rule (${h})`,
        });
      }
    }

    // 3d. Smart auto-matched cross-category `complements` & `has_addon` <-> `addon_of`
    const matches = computeAutoMatches(p, products, {
      maxCount: 6,
      hiddenSlugs: p.addons_config?.hidden_addons || [],
    });
    for (const match of matches) {
      const shared = [...match.matchedThemes, ...match.matchedSubs];
      await upsertBidirectionalRelation({
        fromProduct: p,
        toProduct: match.product,
        relationType: match.diffCategory ? 'complements' : 'same_theme',
        directionSource: 'auto',
        weight: match.score,
        discountPct: match.diffCategory ? Number(p.addons_config?.discount_pct ?? 15) : null,
        reason: match.reason,
        sharedTags: shared,
      });

      if (match.diffCategory && match.score >= 10) {
        await upsertBidirectionalRelation({
          fromProduct: p,
          toProduct: match.product,
          relationType: 'has_addon',
          directionSource: 'auto',
          weight: match.score,
          discountPct: Number(p.addons_config?.discount_pct ?? 15),
          reason: match.reason,
          sharedTags: shared,
        });
      }
    }
  }

  // 4. Mirror fast ObjectId lookup arrays back onto each Product document
  const allEdges = await ProductRelation.find({}).sort({ weight: -1 }).lean();
  const edgesByFrom = new Map();
  for (const e of allEdges) {
    const k = String(e.from_product_id);
    if (!edgesByFrom.has(k)) edgesByFrom.set(k, []);
    edgesByFrom.get(k).push(e);
  }

  const uniqIds = (arr) => {
    const seen = new Set();
    return arr.filter((id) => {
      const s = String(id);
      if (seen.has(s)) return false;
      seen.add(s);
      return true;
    });
  };

  for (const p of products) {
    const myEdges = edgesByFrom.get(String(p._id)) || [];
    const tagRefs = prodTagRefs.get(String(p._id)) || {
      tag_ids: [],
      theme_tag_ids: [],
      sub_tag_ids: [],
      hidden_tag_ids: [],
    };
    const catDoc = catById.get(p.category);

    await Product.updateOne(
      { _id: p._id },
      {
        $set: {
          category_id: catDoc?._id || null,
          ...tagRefs,
          addon_product_ids: uniqIds(
            myEdges.filter((e) => e.relation_type === 'has_addon').map((e) => e.to_product_id),
          ).slice(0, 8),
          addon_of_product_ids: uniqIds(
            myEdges.filter((e) => e.relation_type === 'addon_of').map((e) => e.to_product_id),
          ).slice(0, 12),
          related_product_ids: uniqIds(
            myEdges
              .filter((e) => e.relation_type === 'complements' || e.relation_type === 'same_theme')
              .map((e) => e.to_product_id),
          ).slice(0, 12),
          bundle_contains_ids: uniqIds(
            myEdges.filter((e) => e.relation_type === 'bundle_contains').map((e) => e.to_product_id),
          ),
          included_in_bundle_ids: uniqIds(
            myEdges.filter((e) => e.relation_type === 'included_in_bundle').map((e) => e.to_product_id),
          ),
        },
      },
    );
  }

  return getGraphStats();
}

export async function getGraphStats() {
  const [categories, tags, products, relations, byType] = await Promise.all([
    Category.countDocuments(),
    Tag.countDocuments(),
    Product.countDocuments(),
    ProductRelation.countDocuments(),
    ProductRelation.aggregate([{ $group: { _id: '$relation_type', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
  ]);
  const relation_counts = Object.fromEntries(byType.map((r) => [r._id, r.count]));
  return { categories, tags, products, relations, relation_counts };
}

/**
 * Retrieve any product's full bidirectional graph (outbound, inbound, or both!).
 */
export async function queryProductGraph(slug, { direction = 'both', type = '', limit = 30 } = {}) {
  const product = await Product.findOne({ slug: String(slug) })
    .populate('category_id', 'id label name accent complementary_categories')
    .populate('tag_ids', 'key slug label kind weight is_public')
    .lean();
  if (!product) return null;

  const baseFilter = {};
  if (type) baseFilter.relation_type = String(type);

  const [outboundRaw, inboundRaw] = await Promise.all([
    direction === 'inbound'
      ? []
      : ProductRelation.find({ ...baseFilter, from_product_id: product._id })
          .sort({ weight: -1 })
          .limit(limit)
          .populate('to_product_id', 'slug name subtitle category price_usd price_inr slides theme')
          .lean(),
    direction === 'outbound'
      ? []
      : ProductRelation.find({ ...baseFilter, to_product_id: product._id })
          .sort({ weight: -1 })
          .limit(limit)
          .populate('from_product_id', 'slug name subtitle category price_usd price_inr slides theme')
          .lean(),
  ]);

  const shape = (edge, otherDoc, dir) => ({
    direction: dir,
    relation_type: edge.relation_type,
    inverse_type: INVERSE_RELATION_MAP[edge.relation_type],
    direction_source: edge.direction_source,
    is_reciprocal: edge.is_reciprocal,
    weight: edge.weight,
    discount_pct: edge.discount_pct,
    addon_price_usd: edge.addon_price_usd,
    discount_badge: edge.discount_badge,
    reason: edge.reason,
    shared_tags: edge.shared_tags,
    product: otherDoc
      ? {
          slug: otherDoc.slug,
          name: otherDoc.name,
          subtitle: otherDoc.subtitle,
          category: otherDoc.category,
          price_usd: otherDoc.price_usd,
          price_inr: otherDoc.price_inr,
          hero_filename: otherDoc.slides?.[0]?.seo_filename || '',
        }
      : { slug: dir === 'outbound' ? edge.to_slug : edge.from_slug },
  });

  return {
    product: {
      slug: product.slug,
      name: product.name,
      category: product.category,
      category_meta: product.category_id || null,
      specs: product.specs || {},
      tags: (product.tag_ids || []).map((t) => ({
        key: t.key,
        slug: t.slug,
        label: t.label,
        kind: t.kind,
        is_public: t.is_public,
      })),
    },
    outbound: outboundRaw.map((e) => shape(e, e.to_product_id, 'outbound')),
    inbound: inboundRaw.map((e) => shape(e, e.from_product_id, 'inbound')),
  };
}

/**
 * Reverse lookup: Tag -> all Products linked via `Tag.product_ids`.
 */
export async function queryProductsByTag(tagSlug, { kind = '' } = {}) {
  const filter = { slug: slugifyTag(tagSlug) };
  if (kind) filter.kind = String(kind);
  const tags = await Tag.find(filter)
    .populate('product_ids', 'slug name subtitle category price_usd price_inr slides')
    .populate('related_tag_ids', 'key slug label kind product_count')
    .lean();
  return tags.map((t) => ({
    key: t.key,
    slug: t.slug,
    label: t.label,
    kind: t.kind,
    product_count: t.product_count,
    related_tags: (t.related_tag_ids || []).map((r) => ({
      slug: r.slug,
      label: r.label,
      kind: r.kind,
      product_count: r.product_count,
    })),
    products: (t.product_ids || []).map((p) => ({
      slug: p.slug,
      name: p.name,
      subtitle: p.subtitle,
      category: p.category,
      price_usd: p.price_usd,
      price_inr: p.price_inr,
    })),
  }));
}
