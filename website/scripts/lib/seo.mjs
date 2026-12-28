/**
 * StreamMochi Visual SEO, Connected Entity Graph & Related-Images Clustering Engine.
 *
 * Powers:
 *  - Visual cluster scoring (taxonomy themes + sub_tags + hidden_tags + palette RGB proximity)
 *    so product pages interlink visually cohesive series (boosting "Related Images" co-occurrence).
 *  - Connected Schema.org JSON-LD (`Organization`, `WebSite`, `WebPage`, `BreadcrumbList`,
 *    `Product`, `ImageObject` with Licensable metadata, `VideoObject`, `FAQPage`, `ItemList`).
 *  - Public RSS 2.0 Product Catalog Feeds for Google Merchant Center (free Google Images listings)
 *    and Pinterest Catalogs (Shoppable Product Pins & item_group_id visual clustering).
 */
import { getTaxonomy } from './addons.mjs';

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normList(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const val = String(raw ?? '').trim().toLowerCase();
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

function titleCaseSlug(slug) {
  return String(slug || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function inferImageMime(urlOrPath) {
  const clean = String(urlOrPath || '').split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

function hexToRgb(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const raw = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const n = parseInt(raw, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function colorProximityBonus(a, b) {
  const rgbA = hexToRgb(a?.theme?.accent || a?.theme?.primary);
  const rgbB = hexToRgb(b?.theme?.accent || b?.theme?.primary);
  if (!rgbA || !rgbB) return 0;
  const dr = rgbA.r - rgbB.r;
  const dg = rgbA.g - rgbB.g;
  const db = rgbA.b - rgbB.b;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db); // 0..441.67
  const similarity = Math.max(0, 1 - dist / 240);
  return Number((similarity * 3).toFixed(2));
}

function slugifyId(val) {
  const s = String(val || 'streammochi')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'streammochi';
}

/**
 * Ranks sibling products by visual & semantic similarity to maximize legitimate
 * "Related Images" / "More like this" clustering across Google Images & Pinterest.
 */
export function computeVisualCluster(target, allItems, { maxCount = 6 } = {}) {
  const tTax = getTaxonomy(target);
  const tThemes = new Set(tTax.themes);
  const tSubs = new Set(tTax.sub_tags);
  const tHidden = new Set(tTax.hidden_tags.filter((x) => !x.startsWith('exclude-for:')));
  const tSeo = new Set(normList(target?.seo?.tags || target?.seo?.tags_13 || []));

  const primaryTheme = tTax.themes[0] || tTax.sub_tags[0] || target.category || 'cozy';
  const clusterId = slugifyId(primaryTheme);

  const scored = [];
  for (const cand of allItems || []) {
    if (!cand || cand.slug === target.slug) continue;
    const cTax = getTaxonomy(cand);
    const cSeo = normList(cand?.seo?.tags || cand?.seo?.tags_13 || []);

    const matchedThemes = cTax.themes.filter((t) => tThemes.has(t));
    const matchedSubs = cTax.sub_tags.filter((t) => tSubs.has(t));
    const matchedHidden = cTax.hidden_tags.filter((t) => !t.startsWith('exclude-for:') && tHidden.has(t));
    const matchedSeo = cSeo.filter((t) => tSeo.has(t));
    const colorScore = colorProximityBonus(target, cand);
    const sameCat = cand.category === target.category;

    const score =
      matchedThemes.length * 5 +
      matchedSubs.length * 2.5 +
      matchedHidden.length * 1.2 +
      matchedSeo.length * 0.8 +
      colorScore +
      (sameCat ? 2 : 0);

    const tags = [...matchedThemes, ...matchedSubs].slice(0, 3);
    scored.push({
      product: cand,
      slug: cand.slug,
      score: Number(score.toFixed(2)),
      sameCat,
      matchedThemes,
      matchedSubs,
      reason: tags.length > 0 ? `Matches ${tags.map(titleCaseSlug).join(' · ')}` : colorScore >= 1.5 ? 'Matching palette' : 'StreamMochi collection',
    });
  }

  scored.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));

  // Balance visual twins + cross-category style siblings so the cluster bridges categories
  const picked = [];
  const used = new Set();
  const sameCatPicks = scored.filter((s) => s.sameCat).slice(0, Math.min(2, maxCount));
  for (const s of sameCatPicks) {
    picked.push(s);
    used.add(s.slug);
  }
  const diffCatPicks = scored.filter((s) => !s.sameCat && !used.has(s.slug));
  const usedCats = new Set();
  for (const s of diffCatPicks) {
    if (picked.length >= maxCount) break;
    if (!usedCats.has(s.product.category)) {
      picked.push(s);
      used.add(s.slug);
      usedCats.add(s.product.category);
    }
  }
  for (const s of scored) {
    if (picked.length >= maxCount) break;
    if (!used.has(s.slug)) {
      picked.push(s);
      used.add(s.slug);
    }
  }

  return {
    primaryTheme,
    primaryThemeLabel: titleCaseSlug(primaryTheme),
    clusterThemes: tTax.themes.slice(0, 4),
    clusterId,
    related: picked.sort((a, b) => b.score - a.score),
  };
}

export function buildClusterKeywords(item, cat) {
  const tax = getTaxonomy(item);
  const seoTags = normList(item?.seo?.tags || item?.seo?.tags_13 || []);
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const clean = String(val || '').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key) && out.length < 14) {
      seen.add(key);
      out.push(clean);
    }
  };
  push(item.name);
  push(cat?.name || cat?.label);
  for (const t of tax.themes) push(titleCaseSlug(t));
  for (const t of tax.sub_tags) push(titleCaseSlug(t));
  for (const t of seoTags) push(t);
  push('StreamElements');
  push('OBS Studio');
  return out.join(', ');
}

export function buildOrganizationNode(site, domain) {
  const sameAs = Object.values(site.social || {}).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
  return {
    '@type': 'Organization',
    '@id': `${domain}/#organization`,
    name: site.brand_name,
    url: `${domain}/`,
    email: site.support_email || undefined,
    logo: {
      '@type': 'ImageObject',
      url: `${domain}/favicon.svg`,
      contentUrl: `${domain}/favicon.svg`,
      encodingFormat: 'image/svg+xml',
      width: 64,
      height: 64,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildWebSiteNode(site, domain) {
  return {
    '@type': 'WebSite',
    '@id': `${domain}/#website`,
    url: `${domain}/`,
    name: site.brand_name,
    description: site.tagline,
    inLanguage: 'en-US',
    publisher: { '@id': `${domain}/#organization` },
  };
}

export function buildBreadcrumbNode(entries, idUrl) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${idUrl}#breadcrumb`,
    itemListElement: entries.map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: e.name,
      item: e.url,
    })),
  };
}

function toFullIsoTimestamp(val, fallback) {
  if (val) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return `${fallback}T00:00:00.000Z`;
}

function inferVideoMime(urlOrPath) {
  const clean = String(urlOrPath || '').split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.webm')) return 'video/webm';
  if (clean.endsWith('.mov')) return 'video/quicktime';
  return 'video/mp4';
}

export function buildImageObject(item, slide, { site, domain, cat, canonical, year = new Date().getUTCFullYear() }) {
  const rank = Number(slide.rank || 1);
  const absUrl = slide.absoluteUrl;
  const w = Number(slide.width || 2000);
  const h = Number(slide.height || 2000);
  const smallestVariant = Array.isArray(slide.variants) && slide.variants.length > 0
    ? [...slide.variants].sort((a, b) => Number(a.w) - Number(b.w))[0]?.url
    : '';
  const absThumb = smallestVariant
    ? (/^https?:\/\//i.test(smallestVariant) ? smallestVariant : `${domain}${smallestVariant.startsWith('/') ? '' : '/'}${smallestVariant}`)
    : '';
  const keywords = buildClusterKeywords(item, cat);
  return {
    '@type': 'ImageObject',
    '@id': `${canonical}#image-${rank}`,
    url: absUrl,
    contentUrl: absUrl,
    ...(absThumb ? { thumbnailUrl: absThumb } : {}),
    encodingFormat: inferImageMime(absUrl),
    name: slide.pin_title,
    caption: slide.alt_text,
    description: slide.alt_text,
    width: w,
    height: h,
    representativeOfPage: rank === 1,
    creator: { '@id': `${domain}/#organization` },
    copyrightHolder: { '@id': `${domain}/#organization` },
    creditText: site.brand_name,
    copyrightNotice: `© ${year} ${site.brand_name}. All rights reserved.`,
    license: `${domain}/license/`,
    acquireLicensePage: canonical,
    about: { '@id': `${canonical}#product` },
    mainEntityOfPage: { '@id': `${canonical}#webpage` },
    keywords,
  };
}

function msToIsoDuration(ms) {
  const totalSec = Math.max(1, Math.round(Number(ms || 15000) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `PT${m > 0 ? `${m}M` : ''}${s}S`;
}

export function buildVideoObjects(item, { domain, canonical, uploadDate = new Date().toISOString().slice(0, 10) }) {
  const vids = item.resolvedVideos || [];
  const isoUpload = toFullIsoTimestamp(item.createdAt || item.updatedAt, uploadDate);
  return vids.map((v, i) => {
    const absContent = /^https?:\/\//i.test(v.url) ? v.url : `${domain}${v.url.startsWith('/') ? '' : '/'}${v.url}`;
    const posterRaw = v.poster || item.slides?.[0]?.absoluteUrl || `${domain}/favicon.svg`;
    const absPoster = /^https?:\/\//i.test(posterRaw)
      ? posterRaw
      : `${domain}${posterRaw.startsWith('/') ? '' : '/'}${posterRaw}`;
    return {
      '@type': 'VideoObject',
      '@id': `${canonical}#video-${i + 1}`,
      name: v.title || `${item.name} Preview Video ${i + 1}`,
      description: v.caption || `${item.name} — ${item.subtitle}`,
      thumbnailUrl: [absPoster],
      contentUrl: absContent,
      encodingFormat: inferVideoMime(absContent),
      uploadDate: isoUpload,
      duration: msToIsoDuration(v.duration_ms),
      inLanguage: 'en',
      isFamilyFriendly: true,
      ...(v.width && v.height ? { width: Number(v.width), height: Number(v.height) } : {}),
      publisher: { '@id': `${domain}/#organization` },
    };
  });
}

/**
 * Official Google Video Sitemap (`/video-sitemap.xml`) using `xmlns:video`.
 * Indexes every real uploaded product video clip for Google Video Search & Discovery.
 */
export function buildVideoSitemapXml(site, domain, items, today = new Date().toISOString().slice(0, 10)) {
  const cleanDomain = String(domain || site.domain || 'https://streamochi.com').replace(/\/+$/, '');
  const withVideos = (items || []).filter((i) => Array.isArray(i.resolvedVideos) && i.resolvedVideos.length > 0);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${withVideos
  .map((item) => {
    const pubDate = toFullIsoTimestamp(item.createdAt || item.updatedAt, today);
    const cat = (site.categories || []).find((c) => c.id === item.category);
    const tags = normList([...(item.taxonomy?.themes || []), ...(item.taxonomy?.sub_tags || []), ...(item.seo?.tags || [])]).slice(0, 10);
    return `  <url>
    <loc>${xmlEsc(`${cleanDomain}/p/${item.slug}/`)}</loc>
${item.resolvedVideos
  .map((v, i) => {
    const absContent = /^https?:\/\//i.test(v.url) ? v.url : `${cleanDomain}${v.url.startsWith('/') ? '' : '/'}${v.url}`;
    const posterRaw = v.poster || item.slides?.[0]?.absoluteUrl || `${cleanDomain}/favicon.svg`;
    const absPoster = /^https?:\/\//i.test(posterRaw) ? posterRaw : `${cleanDomain}${posterRaw.startsWith('/') ? '' : '/'}${posterRaw}`;
    const durSec = Math.max(1, Math.min(28800, Math.round(Number(v.duration_ms || 15000) / 1000)));
    const title = String(v.title || `${item.name} — Live Preview Video ${i + 1}`).slice(0, 100);
    const desc = String(v.caption || item.seo?.meta_description || item.subtitle || title).slice(0, 2000);
    return `    <video:video>
      <video:thumbnail_loc>${xmlEsc(absPoster)}</video:thumbnail_loc>
      <video:title>${xmlEsc(title)}</video:title>
      <video:description>${xmlEsc(desc)}</video:description>
      <video:content_loc>${xmlEsc(absContent)}</video:content_loc>
      <video:duration>${durSec}</video:duration>
      <video:publication_date>${xmlEsc(pubDate)}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:category>${xmlEsc(cat?.label || item.category)}</video:category>
${tags.map((t) => `      <video:tag>${xmlEsc(t)}</video:tag>`).join('\n')}
    </video:video>`;
  })
  .join('\n')}
  </url>`;
  })
  .join('\n')}
</urlset>
`;
}

/**
 * Returns TWO cleanly linked JSON-LD blocks:
 *  1) `productJsonLd` — standalone Product node with inline `ImageObject[]` (compatible with
 *     Google Rich Results, Pinterest Rich Pins parser, and existing test assertions on `ld.image[0]`).
 *  2) `graphJsonLd` — connected `@graph` uniting Organization, WebSite, WebPage, BreadcrumbList,
 *     FAQPage, and VideoObject[] via matching `@id` references.
 */
export function buildProductJsonLdBundle(site, domain, item, cat, cluster, faqs = [], today = new Date().toISOString().slice(0, 10)) {
  const canonical = `${domain}/p/${item.slug}/`;
  const year = Number(today.slice(0, 4)) || new Date().getUTCFullYear();
  const imageObjects = (item.slides || []).map((s) =>
    buildImageObject(item, s, { site, domain, cat, canonical, year }),
  );
  const relatedUrls = (cluster?.related || []).map((r) => `${domain}/p/${r.product.slug}/`);
  const videoObjects = buildVideoObjects(item, { domain, canonical, uploadDate: today });
  const keywords = buildClusterKeywords(item, cat);

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonical}#product`,
    name: `${item.name} — ${item.subtitle}`,
    description: item.seo.meta_description,
    category: cat.name,
    sku: `streamochi-${item.slug}`,
    mpn: `SM-${String(item.slug).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`,
    url: canonical,
    keywords,
    brand: { '@type': 'Brand', name: site.brand_name },
    manufacturer: { '@id': `${domain}/#organization` },
    audience: {
      '@type': 'Audience',
      audienceType: 'Streamers, VTubers, Content Creators',
    },
    ...(imageObjects.length > 0 ? { image: imageObjects } : {}),
    ...(Array.isArray(item.seo?.highlights) && item.seo.highlights.length > 0
      ? {
          additionalProperty: item.seo.highlights.map((h) => ({
            '@type': 'PropertyValue',
            name: String(h.label),
            value: String(h.value),
          })),
        }
      : {}),
    ...(relatedUrls.length > 0
      ? {
          isRelatedTo: relatedUrls.map((url, i) => ({
            '@type': 'Product',
            name: cluster.related[i].product.name,
            url,
          })),
          isSimilarTo: relatedUrls.slice(0, 3).map((url, i) => ({
            '@type': 'Product',
            name: cluster.related[i].product.name,
            url,
          })),
        }
      : {}),
    offers: {
      '@type': 'Offer',
      url: item.gumroad_url || item.etsy_url || canonical,
      price: Number(item.price_usd).toFixed(2),
      priceCurrency: site.default_currency || 'USD',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': `${domain}/#organization` },
    },
  };

  const graph = [
    buildOrganizationNode(site, domain),
    buildWebSiteNode(site, domain),
    buildBreadcrumbNode(
      [
        { name: 'Home', url: `${domain}/` },
        { name: cat.label, url: `${domain}/${cat.id}/` },
        { name: item.name, url: canonical },
      ],
      canonical,
    ),
    {
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: item.seo.title,
      description: item.seo.meta_description,
      inLanguage: 'en-US',
      isPartOf: { '@id': `${domain}/#website` },
      about: { '@id': `${canonical}#product` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
      ...(imageObjects[0] ? { primaryImageOfPage: { '@id': imageObjects[0]['@id'] } } : {}),
      ...(relatedUrls.length > 0 ? { relatedLink: relatedUrls } : {}),
    },
    ...videoObjects,
  ];

  if (Array.isArray(faqs) && faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }

  const graphJsonLd = { '@context': 'https://schema.org', '@graph': graph };
  return { productJsonLd, graphJsonLd };
}

export function buildHomeJsonLd(site, domain, items) {
  const canonical = `${domain}/`;
  const firstHero = items[0]?.slides?.[0];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `${site.brand_name} — StreamElements Pets, Villages, Widgets & Cozy Overlays`,
        description: site.tagline,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        ...(firstHero ? { primaryImageOfPage: { '@type': 'ImageObject', url: firstHero.absoluteUrl, contentUrl: firstHero.absoluteUrl } } : {}),
      },
      {
        '@type': 'ItemList',
        '@id': `${canonical}#catalog`,
        name: `${site.brand_name} Interactive Streaming Catalog`,
        numberOfItems: items.length,
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${domain}/p/${item.slug}/`,
          name: `${item.name} — ${item.subtitle}`,
          ...(item.slides?.[0]
            ? {
                image: {
                  '@type': 'ImageObject',
                  url: item.slides[0].absoluteUrl,
                  contentUrl: item.slides[0].absoluteUrl,
                  caption: item.slides[0].alt_text,
                  width: Number(item.slides[0].width || 2000),
                  height: Number(item.slides[0].height || 2000),
                },
              }
            : {}),
        })),
      },
    ],
  };
}

export function buildCategoryJsonLd(site, domain, cat, catItems) {
  const canonical = `${domain}/${cat.id}/`;
  const firstHero = catItems[0]?.slides?.[0];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode(
        [
          { name: 'Home', url: `${domain}/` },
          { name: cat.label, url: canonical },
        ],
        canonical,
      ),
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#webpage`,
        name: cat.name,
        description: cat.seo_description,
        url: canonical,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
        ...(firstHero ? { primaryImageOfPage: { '@type': 'ImageObject', url: firstHero.absoluteUrl, contentUrl: firstHero.absoluteUrl } } : {}),
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: catItems.length,
          itemListElement: catItems.map((item, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${domain}/p/${item.slug}/`,
            name: `${item.name} — ${item.subtitle}`,
            ...(item.slides?.[0]
              ? {
                  image: {
                    '@type': 'ImageObject',
                    url: item.slides[0].absoluteUrl,
                    contentUrl: item.slides[0].absoluteUrl,
                    caption: item.slides[0].alt_text,
                    width: Number(item.slides[0].width || 2000),
                    height: Number(item.slides[0].height || 2000),
                  },
                }
              : {}),
          })),
        },
      },
    ],
  };
}

export function buildSetupJsonLd(site, domain, item, cat) {
  const canonical = `${domain}/p/${item.slug}/setup/`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode(
        [
          { name: 'Home', url: `${domain}/` },
          { name: cat.label, url: `${domain}/${cat.id}/` },
          { name: item.name, url: `${domain}/p/${item.slug}/` },
          { name: 'Setup Hub', url: canonical },
        ],
        canonical,
      ),
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `${item.name} Setup Hub — StreamElements Install Guide`,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
        about: { '@id': `${domain}/p/${item.slug}/#product` },
      },
    ],
  };
}

export function buildPolicyJsonLd(site, domain, { slug, title }) {
  const canonical = `${domain}/${slug}/`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode(
        [
          { name: 'Home', url: `${domain}/` },
          { name: title, url: canonical },
        ],
        canonical,
      ),
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `${title} | ${site.brand_name}`,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
      },
    ],
  };
}

export function buildLicenseJsonLd(site, domain) {
  return buildPolicyJsonLd(site, domain, { slug: 'license', title: 'License & Image Rights' });
}

export function buildFaqPageJsonLd(site, domain, faqs = []) {
  const canonical = `${domain}/faq/`;
  const graph = [
    buildOrganizationNode(site, domain),
    buildWebSiteNode(site, domain),
    buildBreadcrumbNode(
      [
        { name: 'Home', url: `${domain}/` },
        { name: 'Help & FAQ', url: canonical },
      ],
      canonical,
    ),
    {
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: `Help & FAQ | ${site.brand_name}`,
      inLanguage: 'en-US',
      isPartOf: { '@id': `${domain}/#website` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
    },
  ];
  if (Array.isArray(faqs) && faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

function buildProductFeedXml(site, domain, items, { channelTitle, channelDesc, utmSuffix = '' }) {
  const currency = site.default_currency || 'USD';
  const catLabel = (catId) =>
    (site.categories || []).find((c) => c.id === catId)?.name || titleCaseSlug(catId);

  const itemXml = (items || [])
    .filter((item) => item.slides && item.slides.length > 0)
    .map((item) => {
      const cluster = computeVisualCluster(item, items, { maxCount: 4 });
      const tax = getTaxonomy(item);
      const link = `${domain}/p/${item.slug}/${utmSuffix ? `?${utmSuffix}&utm_campaign=${cluster.clusterId}` : ''}`;
      const mainImg = item.slides[0].absoluteUrl;
      const extraImgs = item.slides.slice(1, 10).map((s) => s.absoluteUrl);
      const title = `${item.name} — ${item.subtitle}`.slice(0, 150);
      const desc = String(item.seo?.meta_description || item.subtitle || site.tagline).slice(0, 5000);
      const price = `${Number(item.price_usd || 0).toFixed(2)} ${currency}`;

      return `    <item>
      <g:id>${xmlEsc(`streamochi-${item.slug}`)}</g:id>
      <g:item_group_id>${xmlEsc(`sm-cluster-${cluster.clusterId}`)}</g:item_group_id>
      <g:title>${xmlEsc(title)}</g:title>
      <g:description>${xmlEsc(desc)}</g:description>
      <g:link>${xmlEsc(link)}</g:link>
      <g:image_link>${xmlEsc(mainImg)}</g:image_link>
${extraImgs.map((u) => `      <g:additional_image_link>${xmlEsc(u)}</g:additional_image_link>`).join('\n')}
      <g:availability>in stock</g:availability>
      <g:condition>new</g:condition>
      <g:price>${xmlEsc(price)}</g:price>
      <g:brand>${xmlEsc(site.brand_name)}</g:brand>
      <g:google_product_category>${xmlEsc('Software > Computer Software > Multimedia & Design Software')}</g:google_product_category>
      <g:product_type>${xmlEsc(`${catLabel(item.category)} > ${cluster.primaryThemeLabel}`)}</g:product_type>
      <g:identifier_exists>false</g:identifier_exists>
      <g:custom_label_0>${xmlEsc(item.category)}</g:custom_label_0>
      <g:custom_label_1>${xmlEsc(cluster.primaryTheme)}</g:custom_label_1>
      <g:custom_label_2>${xmlEsc(tax.themes[1] || tax.sub_tags[0] || 'kawaii')}</g:custom_label_2>
      <g:custom_label_3>${xmlEsc(item.hasVideo ? 'video-preview' : 'image-showcase')}</g:custom_label_3>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${xmlEsc(channelTitle)}</title>
    <link>${xmlEsc(`${domain}/`)}</link>
    <description>${xmlEsc(channelDesc)}</description>
${itemXml}
  </channel>
</rss>
`;
}

export function buildGoogleMerchantFeedXml(site, domain, items) {
  return buildProductFeedXml(site, domain, items, {
    channelTitle: `${site.brand_name} — Google Merchant & Images Product Feed`,
    channelDesc: site.tagline,
  });
}

export function buildPinterestCatalogFeedXml(site, domain, items) {
  return buildProductFeedXml(site, domain, items, {
    channelTitle: `${site.brand_name} — Pinterest Product Catalog Feed`,
    channelDesc: site.tagline,
    utmSuffix: 'utm_source=pinterest&utm_medium=catalog',
  });
}
