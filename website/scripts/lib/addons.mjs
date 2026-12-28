/**
 * StreamMochi Taxonomy & Smart Add-on Matching Engine.
 *
 * Scores complementary products across DIFFERENT categories using:
 *  - Shared `taxonomy.themes`      (+4 each)
 *  - Shared `taxonomy.sub_tags`    (+2 each)
 *  - Shared `taxonomy.hidden_tags` (+1 each)
 *  - Shared `seo.tags`             (+0.5 each)
 *  - Different-category bonus      (+5)
 *
 * Supports three curation modes per product via `addons_config.mode`:
 *  - "auto"   — pure tag-matched suggestions
 *  - "manual" — strictly `addons_config.manual_addons`
 *  - "hybrid" — manual pinned add-ons first, auto-matches fill remaining slots (default)
 */

function normList(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const val = String(item ?? '').trim().toLowerCase();
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

export function getTaxonomy(product) {
  const tx = product?.taxonomy || {};
  return {
    category: String(product?.category || 'stream-pets').trim().toLowerCase(),
    themes: normList(tx.themes),
    sub_tags: normList(tx.sub_tags),
    hidden_tags: normList(tx.hidden_tags),
  };
}

export function getAddonDiscountPct(selectedCount, cfg = {}) {
  const override = Number(cfg.overridePct);
  if (Number.isFinite(override) && override > 0 && selectedCount >= 1) {
    return Math.min(70, Math.max(0, Math.round(override)));
  }
  const tiers = cfg.tiers || { 1: 10, 2: 15, 3: 20 };
  if (selectedCount >= 3) return Number(tiers[3] ?? 20);
  if (selectedCount === 2) return Number(tiers[2] ?? 15);
  if (selectedCount === 1) return Number(tiers[1] ?? 10);
  return 0;
}

export function computeAutoMatches(target, allProducts, { maxCount = 4, hiddenSlugs = [] } = {}) {
  const tTax = getTaxonomy(target);
  const tThemeSet = new Set(tTax.themes);
  const tSubSet = new Set(tTax.sub_tags);
  const tHiddenSet = new Set(tTax.hidden_tags);
  const tSeoSet = new Set(normList(target?.seo?.tags || target?.seo?.tags_13 || []));
  const excluded = new Set([target.slug, ...normList(hiddenSlugs)]);

  const scored = [];
  for (const cand of allProducts) {
    if (excluded.has(cand.slug)) continue;
    const cTax = getTaxonomy(cand);
    // Respect explicit hidden-tag exclusion rule (e.g. "exclude-for:clover")
    if (cTax.hidden_tags.includes(`exclude-for:${target.slug.toLowerCase()}`)) continue;

    const matchedThemes = cTax.themes.filter((t) => tThemeSet.has(t));
    const matchedSubs = cTax.sub_tags.filter((t) => tSubSet.has(t));
    const matchedHidden = cTax.hidden_tags.filter((t) => tHiddenSet.has(t));
    const cSeoTags = normList(cand?.seo?.tags || cand?.seo?.tags_13 || []);
    const matchedSeo = cSeoTags.filter((t) => tSeoSet.has(t));
    const diffCategory = cand.category !== target.category;

    const tagScore =
      matchedThemes.length * 4 +
      matchedSubs.length * 2 +
      matchedHidden.length * 1 +
      matchedSeo.length * 0.5;

    // Require at least some thematic overlap (or fallback score > 0)
    if (tagScore === 0) continue;

    const score = tagScore + (diffCategory ? 5 : 0);
    const reasonParts = [...matchedThemes, ...matchedSubs].slice(0, 3).map((x) =>
      x.replace(/(^|-)\w/g, (m) => m.toUpperCase()).replace(/-/g, ' '),
    );

    scored.push({
      product: cand,
      slug: cand.slug,
      score,
      diffCategory,
      matchedThemes,
      matchedSubs,
      matchedHidden,
      reason: reasonParts.length > 0 ? `Matches: ${reasonParts.join(' · ')}` : 'Matching StreamMochi theme',
    });
  }

  scored.sort((a, b) => b.score - a.score || Number(a.product.price_usd) - Number(b.product.price_usd));

  // First pass: pick up to 1 top match from each complementary category for a complete setup
  const picked = [];
  const usedCats = new Set();
  const usedSlugs = new Set();
  for (const s of scored) {
    if (s.diffCategory && !usedCats.has(s.product.category)) {
      picked.push(s);
      usedCats.add(s.product.category);
      usedSlugs.add(s.slug);
    }
    if (picked.length >= maxCount) return picked;
  }
  // Second pass: fill remaining slots with next highest-scoring matches
  for (const s of scored) {
    if (!usedSlugs.has(s.slug)) {
      picked.push(s);
      usedSlugs.add(s.slug);
    }
    if (picked.length >= maxCount) break;
  }
  return picked;
}

export function resolveProductAddons(target, allProducts, site = {}) {
  const addonsSiteCfg = site.addons || {};
  const maxAddons = Number(addonsSiteCfg.max_addons || 4);
  const defaultTiers = addonsSiteCfg.tiers || { 1: 10, 2: 15, 3: 20 };
  const conf = target?.addons_config || {};
  const mode = ['auto', 'manual', 'hybrid'].includes(conf.mode) ? conf.mode : 'hybrid';
  const overridePct = Number(conf.discount_pct || 0);
  const hiddenSlugs = Array.isArray(conf.hidden_addons) ? conf.hidden_addons : [];
  const manualList = Array.isArray(conf.manual_addons) ? conf.manual_addons : [];
  const bySlug = new Map(allProducts.map((p) => [p.slug, p]));

  const defaultPct = overridePct > 0 ? overridePct : Number(defaultTiers[2] ?? 15);
  const resolved = [];
  const usedSlugs = new Set([target.slug]);

  const toAddonEntryFromProduct = (prod, extra = {}) => {
    const regularPrice = Number(extra.price_usd ?? prod.price_usd ?? 0);
    const hasCustomPrice = Number.isFinite(Number(extra.addon_price_usd)) && Number(extra.addon_price_usd) >= 0 && extra.addon_price_usd !== '' && extra.addon_price_usd != null;
    const addonPrice = hasCustomPrice
      ? Number(extra.addon_price_usd)
      : Number((regularPrice * (1 - defaultPct / 100)).toFixed(2));
    const pct = regularPrice > 0 ? Math.max(0, Math.round((1 - addonPrice / regularPrice) * 100)) : 0;
    const heroImg = prod.slides?.[0]?.resolvedUrl || (prod.slides?.[0]?.seo_filename ? `/p/${prod.slug}/images/${prod.slides[0].seo_filename}` : '/favicon.svg');

    return {
      id: extra.id || `prod-${prod.slug}`,
      slug: prod.slug,
      isCustom: false,
      source: extra.source || 'auto',
      category: prod.category,
      title: String(extra.title || prod.name),
      subtitle: String(extra.subtitle || prod.subtitle || ''),
      price_usd: regularPrice,
      addon_price_usd: addonPrice,
      discount_pct: pct,
      discount_badge: String(extra.discount_badge || (pct > 0 ? `Save ${pct}%` : 'Add-on')),
      url: String(extra.url || `/p/${prod.slug}/`),
      buy_url: String(extra.buy_url || prod.gumroad_url || prod.etsy_url || `/p/${prod.slug}/`),
      image_url: String(extra.image_url || heroImg),
      reason: String(extra.reason || 'Curated match'),
      score: extra.score ?? null,
    };
  };

  // 1. Add manual pinned/custom add-ons (in "manual" or "hybrid" mode)
  if (mode === 'manual' || mode === 'hybrid') {
    for (let i = 0; i < manualList.length; i += 1) {
      const m = manualList[i];
      if (!m || typeof m !== 'object') continue;
      if (m.slug && bySlug.has(m.slug) && !usedSlugs.has(m.slug)) {
        usedSlugs.add(m.slug);
        resolved.push(toAddonEntryFromProduct(bySlug.get(m.slug), { ...m, source: 'manual', id: `man-${m.slug}` }));
      } else if (m.title) {
        // Standalone custom manual add-on (not a separate catalog page)
        const regularPrice = Number(m.price_usd ?? 0);
        const hasCustom = m.addon_price_usd !== '' && m.addon_price_usd != null && Number.isFinite(Number(m.addon_price_usd));
        const addonPrice = hasCustom ? Number(m.addon_price_usd) : regularPrice;
        const pct = regularPrice > 0 ? Math.max(0, Math.round((1 - addonPrice / regularPrice) * 100)) : 0;
        resolved.push({
          id: `custom-${i}`,
          slug: m.slug || '',
          isCustom: true,
          source: 'manual',
          category: String(m.category || 'add-on'),
          title: String(m.title),
          subtitle: String(m.subtitle || 'Optional setup add-on'),
          price_usd: regularPrice,
          addon_price_usd: addonPrice,
          discount_pct: pct,
          discount_badge: String(m.discount_badge || (pct > 0 ? `Save ${pct}%` : 'Optional')),
          url: String(m.url || ''),
          buy_url: String(m.buy_url || m.url || ''),
          image_url: String(m.image_url || '/favicon.svg'),
          reason: String(m.reason || 'Admin curated add-on'),
          score: null,
        });
      }
      if (resolved.length >= maxAddons) break;
    }
  }

  // 2. Auto-fill remaining slots from taxonomy matches (in "auto" or "hybrid" mode)
  if ((mode === 'auto' || mode === 'hybrid') && resolved.length < maxAddons) {
    const auto = computeAutoMatches(target, allProducts, {
      maxCount: maxAddons,
      hiddenSlugs: [...hiddenSlugs, ...usedSlugs],
    });
    for (const match of auto) {
      if (resolved.length >= maxAddons) break;
      usedSlugs.add(match.slug);
      resolved.push(
        toAddonEntryFromProduct(match.product, {
          source: 'auto',
          reason: match.reason,
          score: match.score,
        }),
      );
    }
  }

  const autoCandidates = computeAutoMatches(target, allProducts, {
    maxCount: 8,
    hiddenSlugs,
  }).map((m) => ({
    slug: m.slug,
    name: m.product.name,
    category: m.product.category,
    price_usd: Number(m.product.price_usd || 0),
    score: m.score,
    reason: m.reason,
    matchedThemes: m.matchedThemes,
    matchedSubs: m.matchedSubs,
  }));

  return {
    mode,
    bundle_label: String(conf.bundle_label || `Complete your ${target.name} setup`),
    discount_pct: overridePct > 0 ? overridePct : Number(defaultTiers[2] ?? 15),
    tiers: defaultTiers,
    hidden_addons: normList(hiddenSlugs),
    addons: resolved,
    auto_candidates: autoCandidates,
  };
}
