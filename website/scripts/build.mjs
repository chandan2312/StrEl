/**
 * StreamMochi v2.0 Static Jamstack Generator (zero external dependencies).
 *
 * Reads /site.config.json and every JSON file in /catalog/*.json, then builds /dist:
 *  - /index.html                   Homepage with category filter pills & featured catalog
 *  - /<category>/index.html        Auto-generated SEO category landing pages
 *  - /p/<slug>/index.html          Generalized product page (JSON-LD Product + ImageObject[])
 *  - /p/<slug>/setup/index.html    Post-Purchase Setup Hub (strictly Etsy-policy compliant)
 *  - /p/<slug>/demo.html           Interactive live preview (preserves custom uploaded demo.html)
 *  - /p/<slug>/preview.mp4         Optional promo video (copied from public/p/<slug>/preview.mp4)
 *  - /sitemap.xml                  Home + categories + product + setup pages
 *  - /image-sitemap.xml            All keyword-named showcase slides for Google Images
 *  - /robots.txt & /404.html
 *
 * Exports buildSite({ rootDir, domain, logger }) for reuse by scripts/serve.mjs and tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
import { buildStudioSimulatorHtml } from './lib/simulator.mjs';
import { resolveProductAddons } from './lib/addons.mjs';
import {
  computeVisualCluster,
  inferImageMime,
  buildProductJsonLdBundle,
  buildHomeJsonLd,
  buildCategoryJsonLd,
  buildSetupJsonLd,
  buildLicenseJsonLd,
  buildPolicyJsonLd,
  buildGoogleMerchantFeedXml,
  buildPinterestCatalogFeedXml,
  buildVideoSitemapXml,
} from './lib/seo.mjs';
import { buildCfVariantList } from './lib/mediaSeo.mjs';
import {
  enrichIconPacks,
  enrichSingleIcons,
  buildIconsHubPage,
  buildIconPackPage,
  buildIconSetupPage,
  buildSingleIconsListingPage,
  buildSingleIconPage,
  buildIconsSitemapXml,
  buildIconsImageSitemapXml,
  buildIconsVideoSitemapXml,
} from './lib/iconsRenderer.mjs';

export { buildGoogleMerchantFeedXml, buildPinterestCatalogFeedXml, buildVideoSitemapXml };

const THIS_FILE = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(THIS_FILE), '..');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeHex(val, fallback) {
  return typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;
}

function safeHref(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') {
      return trimmed;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

/**
 * Escapes all HTML first, then converts a focused safe subset of Markdown:
 * ## / ### headings, - bullet lists, **bold**, `inline code`, and paragraphs.
 */
function renderSafeMarkdown(md) {
  const raw = String(md ?? '').trim();
  if (!raw) return '';

  const formatInline = (text) =>
    esc(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (trimmed.startsWith('### ')) {
      closeList();
      out.push(`<h4>${formatInline(trimmed.slice(4))}</h4>`);
    } else if (trimmed.startsWith('## ')) {
      closeList();
      out.push(`<h3>${formatInline(trimmed.slice(3))}</h3>`);
    } else if (trimmed.startsWith('# ')) {
      closeList();
      out.push(`<h3>${formatInline(trimmed.slice(2))}</h3>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
    } else {
      closeList();
      out.push(`<p>${formatInline(trimmed)}</p>`);
    }
  }
  closeList();
  return out.join('\n');
}

function copyDirRecursive(src, dest, { skipMedia = false } = {}) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      if (skipMedia && entry.name === 'images' && from.includes(`${path.sep}p${path.sep}`)) {
        continue;
      }
      copyDirRecursive(from, to, { skipMedia });
    } else {
      if (skipMedia && /\.(mp4|webm)$/i.test(entry.name) && from.includes(`${path.sep}p${path.sep}`)) {
        continue;
      }
      fs.copyFileSync(from, to);
    }
  }
}

function getSlideMediaUrl(item, slide, mediaBaseUrl, r2Prefix) {
  if (slide?.url) {
    const explicit = safeHref(slide.url, '');
    if (explicit) return explicit;
  }
  const base = safeHref(item.media_base_url || '', '').replace(/\/+$/, '') || mediaBaseUrl;
  if (base) {
    return `${base}/${r2Prefix}/${item.slug}/images/${slide.seo_filename}`;
  }
  return `/p/${item.slug}/images/${slide.seo_filename}`;
}

function toAbsoluteUrl(urlOrPath, domain) {
  if (!urlOrPath) return '';
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  return `${domain}${urlOrPath.startsWith('/') ? '' : '/'}${urlOrPath}`;
}

function normalizeProduct(raw, site) {
  const validCatIds = new Set((site.categories || []).map((c) => c.id));
  const category = validCatIds.has(raw.category) ? raw.category : 'stream-pets';
  const theme = raw.theme || {};
  const primary = safeHex(theme.primary || theme.accent, '#74C496');
  const accent = safeHex(theme.accent || theme.primary, '#FF6E8E');
  const soft = safeHex(theme.soft, '#FFF4EC');
  const sky = safeHex(theme.sky, '#E3F4FF');
  const dark = safeHex(theme.dark || theme.ink, '#1A1A22');
  const seo = raw.seo || {};
  const slides = Array.isArray(raw.slides)
    ? [...raw.slides]
        .sort((a, b) => Number(a.rank || 0) - Number(b.rank || 0))
        .map((s, idx) => ({
          rank: Number(s.rank || idx + 1),
          seo_filename: path.basename(String(s.seo_filename || `slide-${idx + 1}.jpg`)),
          pin_title: String(s.pin_title || `${raw.name} Slide ${idx + 1}`),
          alt_text: String(s.alt_text || `${raw.name} — ${raw.subtitle || 'Streamochi overlay'}`),
          url: safeHref(s.url, ''),
          width: Number(s.width || 2000),
          height: Number(s.height || 2000),
          xmp_embedded: Boolean(s.xmp_embedded),
          variants: Array.isArray(s.variants)
            ? s.variants.filter((v) => v && Number(v.w) > 0 && safeHref(v.url, '')).map((v) => ({ w: Number(v.w), url: safeHref(v.url, '') }))
            : [],
        }))
    : [];

  const tags = Array.isArray(seo.tags)
    ? seo.tags
    : Array.isArray(seo.tags_13)
      ? seo.tags_13
      : [];

  const videos = Array.isArray(raw.videos)
    ? raw.videos
        .filter((v) => v && typeof v.url === 'string' && safeHref(v.url, ''))
        .map((v, idx) => ({
          title: String(v.title || `${raw.name} Video ${idx + 1}`),
          caption: String(v.caption || `${raw.name} live preview clip`),
          url: safeHref(v.url, ''),
          poster: safeHref(v.poster || '', ''),
          duration_ms: Number(v.duration_ms || 15000),
        }))
    : [];

  return {
    ...raw,
    slug: String(raw.slug),
    category,
    name: String(raw.name || raw.slug),
    subtitle: String(raw.subtitle || ''),
    price_usd: Number(raw.price_usd ?? 0),
    price_inr: raw.price_inr != null && raw.price_inr !== '' ? Number(raw.price_inr) : null,
    etsy_url: safeHref(raw.etsy_url, ''),
    gumroad_url: safeHref(raw.gumroad_url, ''),
    india_upi_url: safeHref(raw.india_upi_url, ''),
    streamelements_share_url: safeHref(raw.streamelements_share_url, ''),
    drive_zip_url: safeHref(raw.drive_zip_url, ''),
    compatibility:
      Array.isArray(raw.compatibility) && raw.compatibility.length > 0
        ? raw.compatibility
        : site.compatibility || [],
    media_base_url: safeHref(raw.media_base_url, '').replace(/\/+$/, ''),
    promo_video_url: safeHref(raw.promo_video_url, ''),
    videos,
    theme: { primary, accent, soft, sky, dark, ink: dark },
    demo_available: raw.demo_available !== false,
    seo: {
      title: String(seo.title || `${raw.name} — ${raw.subtitle || 'StreamMochi'} | ${site.brand_name}`),
      short_title: String(seo.short_title || raw.name),
      meta_description: String(seo.meta_description || raw.subtitle || site.tagline),
      tags,
      highlights: Array.isArray(seo.highlights) ? seo.highlights : [],
      summary_bullets: Array.isArray(seo.summary_bullets) ? seo.summary_bullets : [],
      description_markdown: String(seo.description_markdown || ''),
    },
    slides,
  };
}

const PRIORITY_ORDER = [
  'clover',
  'mochi-meadow-village',
  'chibi-chat-army',
  'strawberry-chat-goal-pack',
  'sky-mochi-overlay-pack',
  'ultimate-mochi-starter-bundle',
  'boonya',
  'catangel',
  'bao',
  'tigo',
  'ruby_hare',
  'beatcat',
];

export function sortAndNormalizeCatalog(rawItems, site) {
  const items = (Array.isArray(rawItems) ? rawItems : []).map((raw) => normalizeProduct(raw, site));
  return items.sort((a, b) => {
    const ia = PRIORITY_ORDER.indexOf(a.slug);
    const ib = PRIORITY_ORDER.indexOf(b.slug);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name);
  });
}

function loadCatalog(catalogDir, site) {
  const rawItems = fs
    .readdirSync(catalogDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(catalogDir, f), 'utf8')));
  return sortAndNormalizeCatalog(rawItems, site);
}

export function enrichCatalog(
  rawItems,
  site,
  { publicDir, domain, mediaBaseUrl = '', r2Prefix = 'p', cfImageTransforms } = {},
) {
  const normalized = sortAndNormalizeCatalog(rawItems, site);
  const cleanDomain = String(domain || site.domain).replace(/\/$/, '');
  const cleanBase = String(mediaBaseUrl || '').trim().replace(/\/+$/, '');
  const cleanPrefix = String(r2Prefix || site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
  const useCfTransforms = Boolean(
    cfImageTransforms ?? (process.env.CF_IMAGE_TRANSFORMS === '1' || site.media?.cf_image_transforms === true),
  );

  return normalized.map((item) => {
    const prodPubDir = publicDir ? path.join(publicDir, 'p', item.slug) : null;
    const customDemo = Boolean(prodPubDir && fs.existsSync(path.join(prodPubDir, 'demo.html')));
    const hasLocalVideo = Boolean(prodPubDir && fs.existsSync(path.join(prodPubDir, 'preview.mp4')));
    const itemBase = item.media_base_url || cleanBase;
    const videoUrl =
      item.promo_video_url ||
      (hasLocalVideo
        ? itemBase
          ? `${itemBase}/${cleanPrefix}/${item.slug}/preview.mp4`
          : `/p/${item.slug}/preview.mp4`
        : '');
    const hasVideo = Boolean(videoUrl);
    const hasDemo = customDemo || item.demo_available !== false;
    const resolvedSlides = item.slides.map((s) => {
      const resolvedUrl = getSlideMediaUrl(item, s, cleanBase, cleanPrefix);
      const absoluteUrl = toAbsoluteUrl(resolvedUrl, cleanDomain);
      const variants = Array.isArray(s.variants) && s.variants.length > 0
        ? s.variants
        : useCfTransforms
          ? buildCfVariantList(absoluteUrl, s.width || 2000)
          : [];
      return { ...s, resolvedUrl, absoluteUrl, variants };
    });
    const resolvedVideos = [];
    if (videoUrl) {
      resolvedVideos.push({
        title: `${item.name} Promo Clip`,
        caption: `Official preview clip for ${item.name}`,
        url: videoUrl,
        poster: safeHref(item.promo_video_poster || '', '') || resolvedSlides[0]?.resolvedUrl || '',
        duration_ms: Number(item.promo_video_duration_ms || 15000),
        width: item.promo_video_width ? Number(item.promo_video_width) : null,
        height: item.promo_video_height ? Number(item.promo_video_height) : null,
      });
    }
    for (const v of item.videos || []) {
      if (!resolvedVideos.some((x) => x.url === v.url)) {
        resolvedVideos.push({
          ...v,
          poster: v.poster || resolvedSlides[0]?.resolvedUrl || '',
          duration_ms: Number(v.duration_ms || 15000),
        });
      }
    }
    return { ...item, slides: resolvedSlides, resolvedVideos, customDemo, hasVideo, videoUrl, hasDemo };
  });
}

function getCategoryMeta(site, catId) {
  return (
    (site.categories || []).find((c) => c.id === catId) || {
      id: catId,
      label: catId,
      name: catId,
      seo_title: `${catId} | ${site.brand_name}`,
      seo_description: site.tagline,
      hero_blurb: site.tagline,
      accent: '#6BBDF6',
    }
  );
}

function buildSrcsetAttr(slide, sizes) {
  if (!slide || !Array.isArray(slide.variants) || slide.variants.length === 0) return '';
  const origW = Number(slide.width || 2000);
  const parts = slide.variants
    .filter((v) => v && v.w > 0 && v.w < origW && v.url)
    .sort((a, b) => a.w - b.w)
    .map((v) => `${esc(v.url)} ${v.w}w`);
  if (parts.length === 0) return '';
  parts.push(`${esc(slide.resolvedUrl)} ${origW}w`);
  return `srcset="${parts.join(', ')}" sizes="${esc(sizes)}"`;
}

function getThumbUrl(slide) {
  if (!slide) return '/favicon.svg';
  const v = Array.isArray(slide.variants) && slide.variants.length > 0
    ? [...slide.variants].sort((a, b) => a.w - b.w)[0]
    : null;
  return v?.url || slide.resolvedUrl || '/favicon.svg';
}

function renderHead({
  site,
  title,
  description,
  canonical,
  ogImage,
  ogImageAlt,
  ogImageWidth = 2000,
  ogImageHeight = 2000,
  jsonLd,
  extraJsonLd,
  ogType = 'website',
  robots = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  productMeta = null,
  seeAlso = [],
  domain = '',
}) {
  const fontsLink =
    'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  const isIndexable = !String(robots).toLowerCase().includes('noindex');
  const cleanDomain = String(domain || site.domain || '').replace(/\/+$/, '');
  const imgMime = ogImage ? inferImageMime(ogImage) : '';
  const isSvg = imgMime === 'image/svg+xml';
  const imgAlt = ogImageAlt || title;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${esc(robots)}">
  ${isIndexable ? '<meta name="googlebot-image" content="index, follow, max-image-preview:large">' : ''}
  <meta name="author" content="${esc(site.brand_name)}">
  <meta name="theme-color" content="#FF6E8E">
  <meta name="pinterest-rich-pin" content="true">
  <link rel="canonical" href="${esc(canonical)}">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  ${cleanDomain ? `<link rel="alternate" type="application/rss+xml" title="${esc(site.brand_name)} Product Catalog" href="${esc(cleanDomain)}/feeds/pinterest-catalog.xml">` : ''}
  <meta property="og:type" content="${esc(ogType)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:site_name" content="${esc(site.brand_name)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  ${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">
  <meta property="og:image:secure_url" content="${esc(ogImage)}">
  <meta property="og:image:type" content="${esc(imgMime)}">
  ${isSvg ? '' : `<meta property="og:image:width" content="${Number(ogImageWidth) || 2000}">\n  <meta property="og:image:height" content="${Number(ogImageHeight) || 2000}">`}
  <meta property="og:image:alt" content="${esc(imgAlt)}">` : ''}
  ${
    productMeta
      ? `<meta property="product:price:amount" content="${esc(productMeta.price)}">
  <meta property="product:price:currency" content="${esc(productMeta.currency || 'USD')}">
  <meta property="product:availability" content="in stock">
  <meta property="product:condition" content="new">
  <meta property="product:retailer_item_id" content="${esc(productMeta.sku)}">
  <meta property="product:brand" content="${esc(site.brand_name)}">
  <meta property="product:category" content="${esc(productMeta.category)}">`
      : ''
  }
  ${(seeAlso || []).slice(0, 3).map((u) => `<meta property="og:see_also" content="${esc(u)}">`).join('\n  ')}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  ${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">
  <meta name="twitter:image:alt" content="${esc(imgAlt)}">` : ''}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="${fontsLink}" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/style.css">
  ${jsonLd ? `<script type="application/ld+json">${safeJsonScript(jsonLd)}</script>` : ''}
  ${extraJsonLd ? `<script type="application/ld+json">${safeJsonScript(extraJsonLd)}</script>` : ''}
</head>`;
}

function renderHeader(site, currentPath = '/') {
  const isHome = currentPath === '/';
  const isSetup = currentPath.includes('/setup');
  const isPets = currentPath.startsWith('/stream-pets/');
  const isOverlays = currentPath.startsWith('/overlays/') || currentPath.startsWith('/chat-widgets/');
  return `
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/" data-track-utm="true">
        <img class="brand-mark" src="/favicon.svg" alt="" width="34" height="34">
        <span>${esc(site.brand_name)}</span>
      </a>
      <nav class="header-nav" aria-label="Primary">
        <a href="/" ${isHome ? 'aria-current="page"' : ''} data-track-utm="true">Catalog</a>
        <a href="/stream-pets/" class="hide-xs" ${isPets ? 'aria-current="page"' : ''} data-track-utm="true">Pets</a>
        <a href="/overlays/" class="hide-xs" ${isOverlays ? 'aria-current="page"' : ''} data-track-utm="true">Overlays</a>
        <a href="/p/clover/setup/" class="hide-xs" ${isSetup ? 'aria-current="page"' : ''} data-track-utm="true">Setup Hub</a>
        <a href="/login/" id="nav-account-link">Sign In</a>
        ${
          site.social?.etsy_shop
            ? `<a class="btn btn-dark btn-sm" href="${esc(safeHref(site.social.etsy_shop))}" target="_blank" rel="noopener noreferrer">Etsy Shop</a>`
            : ''
        }
      </nav>
    </div>
  </header>`;
}

function renderFooter(site, { includeCheckout = false } = {}) {
  return `
  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>${esc(site.brand_name)}</strong> · Interactive StreamElements pets, villages, widgets &amp; overlays
      </div>
      <nav class="footer-links" aria-label="Footer">
        <a href="/" data-track-utm="true">Catalog</a>
        ${(site.categories || [])
          .slice(0, 4)
          .map((c) => `<a href="/${esc(c.id)}/" data-track-utm="true">${esc(c.label)}</a>`)
          .join('\n        ')}
        <a href="/privacy/">Privacy</a>
        <a href="/terms/">Terms</a>
        <a href="/refunds/">Refunds</a>
        <a href="/license/">License</a>
        <a href="/contact/">Contact</a>
        <a href="/sitemap.xml">Sitemap</a>
      </nav>
    </div>
  </footer>
  <script src="/assets/js/site.js" defer></script>
  ${includeCheckout ? '<script src="/assets/js/checkout.js" defer></script>' : ''}
</body>
</html>`;
}

function renderCategoryPills(site, items, { activeCategory = 'all', mode = 'filter' } = {}) {
  const counts = { all: items.length };
  for (const c of site.categories || []) counts[c.id] = 0;
  for (const item of items) counts[item.category] = (counts[item.category] || 0) + 1;

  if (mode === 'filter') {
    return `
      <div class="filter-pills" role="tablist" aria-label="Filter by product category">
        <button type="button" class="filter-pill" role="tab" aria-selected="${activeCategory === 'all' ? 'true' : 'false'}" data-filter-cat="all">
          All <span class="pill-count">${counts.all}</span>
        </button>
        ${(site.categories || [])
          .map(
            (c) => `
          <button type="button" class="filter-pill" role="tab" aria-selected="${activeCategory === c.id ? 'true' : 'false'}" data-filter-cat="${esc(c.id)}" style="--pill-accent:${safeHex(c.accent, '#6BBDF6')}">
            ${esc(c.label)} <span class="pill-count">${counts[c.id] || 0}</span>
          </button>`,
          )
          .join('')}
      </div>`;
  }

  return `
    <nav class="filter-pills" aria-label="Browse categories">
      <a class="filter-pill" href="/" ${activeCategory === 'all' ? 'aria-current="page"' : ''} data-track-utm="true">
        All <span class="pill-count">${counts.all}</span>
      </a>
      ${(site.categories || [])
        .map(
          (c) => `
        <a class="filter-pill" href="/${esc(c.id)}/" ${activeCategory === c.id ? 'aria-current="page"' : ''} data-track-utm="true" style="--pill-accent:${safeHex(c.accent, '#6BBDF6')}">
          ${esc(c.label)} <span class="pill-count">${counts[c.id] || 0}</span>
        </a>`,
        )
        .join('')}
    </nav>`;
}

function buildCardPreviewManifest(item) {
  const slides = (item.slides || []).map((s) => ({
    k: 'i',
    u: s.resolvedUrl,
    a: s.pin_title || item.name,
  }));
  const vids = (item.resolvedVideos || []).map((v, i) => ({
    k: 'v',
    u: v.url,
    p: v.poster || slides[0]?.u || '',
    d: Number(v.duration_ms || 15000),
    a: v.title || `${item.name} Video ${i + 1}`,
  }));
  const ordered = [...slides];
  if (vids[0]) ordered.splice(Math.min(1, ordered.length), 0, vids[0]);
  if (vids[1]) ordered.splice(Math.min(4, ordered.length), 0, vids[1]);
  for (let i = 2; i < vids.length; i += 1) ordered.push(vids[i]);
  return ordered;
}

function renderProductCard(item, site, idx, { isPrimaryGrid = false, clusterTag = '' } = {}) {
  const cat = getCategoryMeta(site, item.category);
  const hero = item.slides[0];
  const imgSrc = hero ? hero.resolvedUrl : '/favicon.svg';
  const alt = hero ? hero.alt_text : `${item.name} — ${item.subtitle}`;
  const isPriority = isPrimaryGrid && idx === 0;
  const quickHighlights = (item.seo.highlights || []).slice(0, 2);
  const previewItems = buildCardPreviewManifest(item);
  const hasPreview = previewItems.length > 1;
  const visualCluster = clusterTag || item.taxonomy?.themes?.[0] || item.category;

  return `
    <article class="product-card" data-product-cat="${esc(item.category)}" data-visual-cluster="${esc(visualCluster)}" style="--card-accent:${safeHex(item.theme?.accent || cat.accent, '#6BBDF6')}">
      <div class="product-card-media-wrap"${hasPreview ? ` data-hover-preview='${esc(JSON.stringify(previewItems))}'` : ''}>
        <a class="product-card-media" href="/p/${esc(item.slug)}/" data-track-utm="true">
          <span class="cat-badge">${esc(cat.label)}</span>
          <img
            class="card-cover-img"
            src="${esc(imgSrc)}"
            ${buildSrcsetAttr(hero, '(max-width: 600px) 100vw, (max-width: 960px) 50vw, 380px')}
            alt="${esc(alt)}"
            width="${Number(hero?.width || 2000)}"
            height="${Number(hero?.height || 2000)}"
            ${isPriority ? 'fetchpriority="high"' : idx >= 3 ? 'loading="lazy" decoding="async"' : 'decoding="async"'}
          >
        </a>
        ${hasPreview ? `<span class="card-slide-hint" aria-hidden="true">${previewItems.length} slides</span>` : ''}
      </div>
      <div class="product-card-body">
        <div class="product-card-top">
          <h3 class="product-card-title">${esc(item.name)}</h3>
          <span class="price-pill">$${Number(item.price_usd).toFixed(2)} USD</span>
        </div>
        <p class="product-card-sub">${esc(item.subtitle)}</p>
        <div class="chip-row">
          ${quickHighlights
            .map((h, i) => `<span class="chip ${i === 1 ? 'berry' : ''}">${esc(h.value)}</span>`)
            .join('')}
          ${item.hasDemo ? '<span class="chip mint">Live Demo</span>' : ''}
        </div>
        <div class="product-card-cta">
          <a class="btn btn-dark btn-sm" style="width:100%" href="/p/${esc(item.slug)}/" data-track-utm="true">
            ${item.hasDemo ? 'View &amp; Try Demo' : 'View Details'}
          </a>
        </div>
      </div>
    </article>`;
}

function renderModals() {
  return `
  <dialog id="simulator-dialog" class="sm-modal" closedby="any" aria-label="Interactive Live Preview">
    <div class="modal-bar">
      <strong>Live Interactive Preview</strong>
      <button type="button" class="btn btn-outline btn-sm" data-close-dialog>Close</button>
    </div>
    <iframe id="simulator-frame" class="modal-iframe" title="Streamochi Live Interactive Preview" allow="microphone; autoplay; fullscreen"></iframe>
  </dialog>

  <dialog id="lightbox-dialog" class="sm-modal lightbox" closedby="any" aria-label="Slide preview">
    <div class="modal-bar">
      <strong>Showcase Slide</strong>
      <button type="button" class="btn btn-outline btn-sm" data-close-dialog>Close</button>
    </div>
    <img id="lightbox-img" class="lightbox-img" src="" alt="">
    <div id="lightbox-cap" class="lightbox-cap"></div>
  </dialog>

  <dialog id="checkout-dialog" class="sm-modal checkout-modal" closedby="any" aria-label="Secure checkout">
    <div class="modal-bar">
      <strong>Secure Checkout · Dodo Payments</strong>
      <button type="button" class="btn btn-outline btn-sm" data-close-dialog>Close</button>
    </div>
    <div id="checkout-form-view" class="checkout-body">
      <div id="checkout-summary" class="checkout-summary"></div>
      <div class="checkout-methods">
        <span class="chip mint">Visa</span>
        <span class="chip mint">Mastercard</span>
        <span class="chip">India UPI</span>
        <span>Global VAT/tax handled</span>
      </div>
      <div id="checkout-msg" class="checkout-alert" hidden></div>
      <form id="checkout-form" class="checkout-form">
        <label class="checkout-field">Delivery Email
          <input type="email" id="checkout-email" placeholder="you@example.com" required autocomplete="email">
        </label>
        <label class="checkout-field">Name (optional)
          <input type="text" id="checkout-name" placeholder="Creator name" maxlength="80" autocomplete="name">
        </label>
        <button type="submit" id="checkout-submit" class="btn btn-strawberry btn-lg" style="width:100%">Continue to Secure Payment</button>
      </form>
      <div id="checkout-fallbacks" class="checkout-fallbacks"></div>
    </div>
    <div id="checkout-frame-view" hidden>
      <div class="checkout-frame-bar">
        <button type="button" id="checkout-back-btn" class="btn btn-outline btn-sm">← Back</button>
        <a id="checkout-ext-link" class="btn btn-soft btn-sm" href="#" target="_blank" rel="noopener noreferrer">Open in New Tab</a>
      </div>
      <iframe id="checkout-iframe" class="checkout-iframe" title="Dodo Payments Secure Checkout" allow="payment"></iframe>
    </div>
  </dialog>`;
}

function selectRelated(item, allItems, maxCount = 6) {
  return computeVisualCluster(item, allItems, { maxCount }).related.map((r) => r.product);
}

export function buildHomepage(site, domain, items) {
  const firstSlide = items[0]?.slides[0];
  const firstHero = firstSlide ? firstSlide.absoluteUrl : `${domain}/favicon.svg`;
  const jsonLd = buildHomeJsonLd(site, domain, items);

  return (
    renderHead({
      site,
      title: `${site.brand_name} — StreamElements Pets, Villages, Widgets & Cozy Overlays`,
      description: site.tagline,
      canonical: `${domain}/`,
      ogImage: firstHero,
      ogImageAlt: firstSlide?.alt_text || `${site.brand_name} interactive stream pets, widgets, and cozy overlays`,
      jsonLd,
      domain,
    }) +
    renderHeader(site, '/') +
    `
  <main class="container">
    <section class="hero">
      <span class="hero-eyebrow">Sky Mochi &amp; Strawberry Storefront · Hosted Free on StreamElements</span>
      <h1>Interactive pets, villages, widgets &amp; overlays for cozy streams.</h1>
      <p class="hero-lead">${esc(site.tagline)}</p>
      <div class="hero-actions">
        <a class="btn btn-dark btn-lg" href="#catalog">Explore All ${items.length} Products</a>
        <a class="btn btn-outline btn-lg" href="/p/clover/" data-track-utm="true">Try Clover Live Demo</a>
      </div>

      <div class="compat-bar" id="compatibility">
        <strong>Works with</strong>
        ${(site.compatibility || []).map((c) => `<span>${esc(c)}</span>`).join('<span class="compat-dot">·</span>')}
      </div>
    </section>

    <section class="section" id="catalog">
      <div class="section-head">
        <div>
          <h2>Browse the full Streamochi catalog</h2>
          <p id="catalog-status">Showing all ${items.length} products across ${(site.categories || []).length} categories. Click any card for slides and live previews.</p>
        </div>
        <a class="btn btn-outline btn-sm" id="category-page-link" href="/stream-pets/" hidden data-track-utm="true">Open Category Page</a>
      </div>

      ${renderCategoryPills(site, items, { activeCategory: 'all', mode: 'filter' })}

      <div class="product-grid" id="catalog-grid">
        ${items.map((item, idx) => renderProductCard(item, site, idx, { isPrimaryGrid: true })).join('\n')}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div>
          <h2>Browse by category</h2>
          <p>Dedicated landing pages for pets, villages, avatar armies, chat widgets, full scene overlays, and bundles.</p>
        </div>
      </div>
      <div class="category-grid">
        ${(site.categories || [])
          .map((cat) => {
            const count = items.filter((x) => x.category === cat.id).length;
            return `
          <a class="category-card" href="/${esc(cat.id)}/" data-track-utm="true" style="--cat-accent:${safeHex(cat.accent, '#6BBDF6')}">
            <div class="category-card-top">
              <h3>${esc(cat.label)}</h3>
              <span class="chip">${count} ${count === 1 ? 'item' : 'items'}</span>
            </div>
            <p>${esc(cat.hero_blurb)}</p>
            <span class="category-card-cta">Explore ${esc(cat.label)} →</span>
          </a>`;
          })
          .join('\n')}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div>
          <h2>Zero hosting bills. Zero coding.</h2>
          <p>Every Streamochi widget runs directly on StreamElements' free servers using a 1-click install link.</p>
        </div>
      </div>
      <div class="steps-grid">
        <div class="step-card">
          <span class="step-num">1</span>
          <h3>Test live in your browser</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Open interactive previews for pets, villages, chat widgets, and scenes before you checkout.</p>
        </div>
        <div class="step-card">
          <span class="step-num">2</span>
          <h3>1-Click StreamElements install</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Duplicate straight into your free StreamElements account — plus a backup manual .ZIP pack for offline control.</p>
        </div>
        <div class="step-card">
          <span class="step-num">3</span>
          <h3>Paste into any studio app</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Add your Browser Source URL inside OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, or Meld Studio.</p>
        </div>
      </div>
    </section>
  </main>` +
    renderFooter(site)
  );
}

export function buildCategoryPage(site, domain, cat, allItems) {
  const catItems = allItems.filter((x) => x.category === cat.id);
  const firstSlide = catItems[0]?.slides[0];
  const firstHero = firstSlide ? firstSlide.absoluteUrl : `${domain}/favicon.svg`;
  const canonical = `${domain}/${cat.id}/`;
  const jsonLd = buildCategoryJsonLd(site, domain, cat, catItems);

  return (
    renderHead({
      site,
      title: cat.seo_title,
      description: cat.seo_description,
      canonical,
      ogImage: firstHero,
      ogImageAlt: firstSlide?.alt_text || cat.name,
      jsonLd,
      domain,
    }) +
    renderHeader(site, `/${cat.id}/`) +
    `
  <main class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/" data-track-utm="true">Home</a>
      <span>/</span>
      <span aria-current="page">${esc(cat.label)}</span>
    </nav>

    <section class="category-hero" style="--cat-accent:${safeHex(cat.accent, '#6BBDF6')}">
      <span class="hero-eyebrow">${esc(cat.label)} Collection · StreamElements Ready</span>
      <h1>${esc(cat.name)}</h1>
      <p class="hero-lead">${esc(cat.hero_blurb)}</p>
      ${renderCategoryPills(site, allItems, { activeCategory: cat.id, mode: 'links' })}
    </section>

    <section class="section" style="padding-top:16px">
      ${
        catItems.length > 0
          ? `<div class="product-grid">
        ${catItems.map((item, idx) => renderProductCard(item, site, idx, { isPrimaryGrid: true })).join('\n')}
      </div>`
          : `<div class="setup-hero-card">
        <h3>More ${esc(cat.label)} drops arriving soon</h3>
        <p style="margin:0;color:var(--ink-soft)">Explore our full lineup of pets, villages, chat widgets, and overlay packs in the meantime.</p>
        <a class="btn btn-dark" href="/">Browse Full Catalog</a>
      </div>`
      }
    </section>
  </main>` +
    renderFooter(site)
  );
}

function buildOrderedGalleryItems(imageSlides, videos, heroPoster, itemName) {
  const imgs = imageSlides.map((s) => ({ kind: 'image', durationMs: 4500, ...s }));
  const vids = videos.map((v, i) => ({
    kind: 'video',
    title: v.title,
    caption: v.caption,
    url: v.url,
    poster: v.poster || heroPoster,
    durationMs: Number(v.duration_ms || 15000),
    index: i + 1,
  }));

  const slot1 = vids[0] || {
    kind: 'video-slot',
    title: `${itemName} — Live Preview Reel`,
    caption: '15s motion preview · tap to open interactive studio',
    poster: imgs[0]?.resolvedUrl || heroPoster,
    altPoster: imgs[2]?.resolvedUrl || imgs[1]?.resolvedUrl || heroPoster,
    durationMs: 15000,
    index: 1,
  };
  const slot2 = vids[1] || {
    kind: 'video-slot',
    title: `${itemName} — Feature Showcase Reel`,
    caption: '15s feature reel · tap to test every setting live',
    poster: imgs[1]?.resolvedUrl || heroPoster,
    altPoster: imgs[4]?.resolvedUrl || imgs[3]?.resolvedUrl || heroPoster,
    durationMs: 15000,
    index: 2,
  };

  const ordered = [...imgs];
  // 1st video strictly at 2nd position (index 1)
  ordered.splice(Math.min(1, ordered.length), 0, slot1);
  // 2nd video strictly at 5th position (index 4)
  ordered.splice(Math.min(4, ordered.length), 0, slot2);
  for (let i = 2; i < vids.length; i += 1) ordered.push(vids[i]);
  return ordered;
}

export function buildProductPage(site, domain, item, allItems) {
  const cat = getCategoryMeta(site, item.category);
  const hero = item.slides[0];
  const heroRel = hero ? hero.resolvedUrl : '/favicon.svg';
  const heroUrl = hero ? hero.absoluteUrl : `${domain}/favicon.svg`;
  const canonical = `${domain}/p/${item.slug}/`;
  const demoRel = `/p/${item.slug}/demo.html`;
  const videoRel = item.videoUrl || `/p/${item.slug}/preview.mp4`;
  const cluster = computeVisualCluster(item, allItems, { maxCount: 6 });
  const related = cluster.related.map((r) => r.product);
  const seeAlso = related.slice(0, 3).map((r) => `${domain}/p/${r.slug}/`);
  const hasPetFeatures =
    item.features &&
    (item.features.outfits || item.features.animations || item.features.expressions || item.features.gags);

  const faqs = [
    {
      q: 'Are there any monthly subscription or hosting fees?',
      a: `No. You pay once and own ${item.name} forever. Everything runs directly on StreamElements' free cloud servers — zero external software or hosting bills.`,
    },
    {
      q: `Will ${item.name} slow down my games or stream FPS?`,
      a: 'No. It is built with lightweight HTML, CSS, and JavaScript tuned for smooth 60fps rendering inside OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio.',
    },
    {
      q: 'Can I customize colors, size, and commands without coding?',
      a: 'Yes. Click the widget layer inside StreamElements to open its no-code Settings panel — adjust position, scale, colors, alerts, and commands visually in seconds.',
    },
    {
      q: 'Does it work on Twitch, YouTube Live, and Kick?',
      a: 'Yes! Connect your preferred streaming platform to your free StreamElements account, click the 1-click install link in your Setup Hub, and paste the Browser Source URL into your streaming app.',
    },
    {
      q: 'Do I get free future updates?',
      a: `Yes. Every purchase includes free updates and full access to the ${item.name} Setup Hub whenever new refinements ship.`,
    },
  ];

  const { productJsonLd, graphJsonLd } = buildProductJsonLdBundle(
    site,
    domain,
    item,
    cat,
    cluster,
    faqs,
  );

  const primaryBuyHref = item.gumroad_url || site.social?.gumroad || '';
  const addonBundle = resolveProductAddons(item, allItems, site);
  const addonList = addonBundle.addons || [];
  const inrRate =
    item.price_usd > 0 && item.price_inr != null ? Number(item.price_inr) / Number(item.price_usd) : 47;
  const maxTierPct = Number(addonBundle.tiers?.[3] ?? 20);
  const videoList = item.resolvedVideos || [];
  const heroItems = buildOrderedGalleryItems(item.slides, videoList, heroRel, item.name);
  const heroTotal = heroItems.length;
  const galleryTotal = heroItems.length;

  return (
    renderHead({
      site,
      title: item.seo.title,
      description: item.seo.meta_description,
      canonical,
      ogImage: heroUrl,
      ogImageAlt: hero?.alt_text || `${item.name} — ${item.subtitle}`,
      ogImageWidth: hero?.width || 2000,
      ogImageHeight: hero?.height || 2000,
      ogType: 'product',
      jsonLd: productJsonLd,
      extraJsonLd: graphJsonLd,
      productMeta: {
        price: Number(item.price_usd).toFixed(2),
        currency: site.default_currency || 'USD',
        sku: `streamochi-${item.slug}`,
        category: cat.name,
      },
      seeAlso,
      domain,
    }) +
    renderHeader(site, `/p/${item.slug}/`) +
    `
  <main class="container" style="--product-accent:${safeHex(item.theme?.accent, '#FF6E8E')};--product-soft:${safeHex(item.theme?.soft, '#FFF4EC')};--product-dark:${safeHex(item.theme?.dark, '#1A1A22')}">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/" data-track-utm="true">Home</a>
      <span>/</span>
      <a href="/${esc(cat.id)}/" data-track-utm="true">${esc(cat.label)}</a>
      <span>/</span>
      <span aria-current="page">${esc(item.name)}</span>
    </nav>

    <section class="product-hero">
      <div class="product-media-col">
        <section class="hero-carousel carousel" id="hero-carousel" data-carousel="hero" data-autoplay="true" aria-roledescription="carousel" aria-label="${esc(item.name)} showcase gallery">
          <div class="carousel-stage">
            <div class="carousel-hud-top">
              <button type="button" class="carousel-pause-btn" data-carousel-pause aria-label="Pause auto-advance" aria-pressed="false">❚❚</button>
              <span class="carousel-counter" data-carousel-counter aria-hidden="true">1 / ${heroTotal}</span>
            </div>
            ${
              heroTotal > 1
                ? `<div class="carousel-controls">
              <button type="button" class="carousel-btn" data-direction="previous" aria-label="Previous slide">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
              <button type="button" class="carousel-btn" data-direction="next" aria-label="Next slide">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
              </button>
            </div>`
                : ''
            }
            <div class="carousel-track hero-track" id="hero-track" tabindex="0" role="group" aria-label="Slides">
              ${heroItems
                .map((entry, idx) =>
                  entry.kind === 'video'
                    ? `<div class="hero-slide video-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${heroTotal}" data-slide-kind="video" data-duration-ms="${entry.durationMs}" data-marker-name="Video ${entry.index}: ${esc(entry.title)}">
                <video ${entry.index === 1 ? 'id="hero-promo-video"' : ''} src="${esc(entry.url)}" poster="${esc(entry.poster)}" controls muted playsinline preload="metadata"></video>
              </div>`
                    : entry.kind === 'video-slot'
                      ? `<div class="hero-slide video-slot-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${heroTotal}" data-slide-kind="video-slot" data-duration-ms="${entry.durationMs}" data-marker-name="Preview reel ${entry.index}: ${esc(entry.title)}">
                <button type="button" class="video-slot-btn" data-scroll-preview aria-label="Open interactive preview for ${esc(entry.title)}">
                  <img class="reel-img-a" src="${esc(entry.poster)}" alt="" width="2000" height="2000" loading="${idx < 2 ? 'eager' : 'lazy'}">
                  <img class="reel-img-b" src="${esc(entry.altPoster)}" alt="" width="2000" height="2000" loading="lazy">
                  <span class="video-slot-scrim">
                    <span class="reel-pill">VIDEO ${entry.index} · 15s REEL</span>
                    <span class="motion-play" aria-hidden="true">▶</span>
                    <strong>${esc(entry.title)}</strong>
                    <span class="reel-sub">${esc(entry.caption)}</span>
                  </span>
                </button>
              </div>`
                      : `<div class="hero-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${heroTotal}" data-slide-kind="image" data-duration-ms="${entry.durationMs}" data-marker-name="Go to slide ${idx + 1}: ${esc(entry.pin_title)}">
                <button
                  type="button"
                  class="hero-slide-zoom"
                  data-lightbox-src="${esc(entry.resolvedUrl)}"
                  data-lightbox-alt="${esc(entry.alt_text)}"
                  data-lightbox-cap="${esc(entry.pin_title)}"
                  aria-label="Zoom slide ${idx + 1}: ${esc(entry.pin_title)}"
                >
                  <img
                    src="${esc(entry.resolvedUrl)}"
                    ${buildSrcsetAttr(entry, '(max-width: 900px) 100vw, 560px')}
                    alt="${esc(entry.alt_text)}"
                    width="${Number(entry.width || 2000)}"
                    height="${Number(entry.height || 2000)}"
                    ${idx === 0 ? 'fetchpriority="high" loading="eager"' : idx <= 2 ? 'loading="eager"' : 'loading="lazy" decoding="async"'}
                  >
                </button>
              </div>`,
                )
                .join('\n              ')}
            </div>
            <div class="carousel-progress" aria-hidden="true"><span class="carousel-progress-fill" data-carousel-progress></span></div>
            ${
              item.hasDemo
                ? `<iframe id="hero-demo-frame" class="hero-demo-overlay" data-src="${esc(demoRel)}" title="${esc(item.name)} Interactive Live Preview" allow="microphone; autoplay" hidden></iframe>`
                : ''
            }
          </div>

          <p class="visually-hidden" role="status" aria-live="polite" data-carousel-status></p>

          ${
            heroTotal > 1
              ? `<nav class="hero-thumbs" aria-label="Choose a slide" data-carousel-markers>
            ${heroItems
              .map((entry, idx) =>
                entry.kind === 'video' || entry.kind === 'video-slot'
                  ? `<button type="button" class="thumb-btn thumb-video" aria-label="Go to video ${entry.index}: ${esc(entry.title)}" aria-current="${idx === 0 ? 'true' : 'false'}" data-slide-to="${idx}">
              <img src="${esc(entry.poster)}" alt="" width="120" height="120" loading="${idx < 5 ? 'eager' : 'lazy'}">
              <span class="thumb-play" aria-hidden="true">▶<small>15s</small></span>
            </button>`
                  : `<button type="button" class="thumb-btn" aria-label="Go to slide ${idx + 1}: ${esc(entry.pin_title)}" aria-current="${idx === 0 ? 'true' : 'false'}" data-slide-to="${idx}">
              <img src="${esc(getThumbUrl(entry))}" alt="" width="120" height="120" loading="${idx < 5 ? 'eager' : 'lazy'}" decoding="async">
            </button>`,
              )
              .join('\n            ')}
          </nav>`
              : ''
          }
        </section>

        ${
          item.hasDemo
            ? `<div class="hero-media-toggle" role="group" aria-label="Hero preview mode">
            <button type="button" class="tab-btn" aria-pressed="true" data-hero-mode="slides">Carousel (${heroTotal})</button>
            <button type="button" class="tab-btn" aria-pressed="false" data-hero-mode="demo">Interactive Studio</button>
          </div>`
            : ''
        }
      </div>

      <div class="product-info">
        <div class="chip-row">
          <a class="chip" href="/${esc(cat.id)}/" data-track-utm="true">${esc(cat.label)}</a>
          ${item.hasDemo ? '<span class="chip mint">Live Interactive Demo</span>' : ''}
          <span class="chip berry">Instant Digital Setup</span>
        </div>
        <h1>${esc(item.name)} — ${esc(item.subtitle)}</h1>
        <p style="margin:0;color:var(--ink-soft);font-size:1rem">${esc(item.seo.meta_description)}</p>

        <div class="product-price-row">
          <span class="product-price">$${Number(item.price_usd).toFixed(2)} USD</span>
          ${item.price_inr != null ? `<span class="product-inr">≈ ₹${esc(item.price_inr)} INR for India UPI</span>` : ''}
        </div>

        <div class="trust-strip" aria-label="Included guarantees">
          <span class="trust-pill">~2 min setup</span>
          <span class="trust-pill">No monthly fees</span>
          <span class="trust-pill">Free lifetime updates</span>
          <span class="trust-pill">60fps lightweight</span>
        </div>

        <ul class="check-list">
          ${item.seo.summary_bullets.map((b) => `<li><span class="check-icon" aria-hidden="true">✓</span><span>${esc(b)}</span></li>`).join('\n          ')}
        </ul>

        ${
          addonList.length > 0
            ? `<a class="bundle-teaser" href="#addons">
          <span class="bundle-teaser-badge">Save up to ${maxTierPct}%</span>
          <span>Complete your setup with ${addonList.length} matching ${addonList.length === 1 ? 'add-on' : 'add-ons'} →</span>
        </a>`
            : ''
        }

        <div class="cta-stack">
          ${
            primaryBuyHref
              ? `<a class="btn btn-strawberry btn-lg" href="${esc(primaryBuyHref)}" target="_blank" rel="noopener noreferrer" data-track-utm="true" data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}" data-gumroad-fallback="${esc(primaryBuyHref)}">
            Buy Now — $${Number(item.price_usd).toFixed(2)} USD
          </a>`
              : `<button type="button" class="btn btn-strawberry btn-lg" data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}">
            Buy Now — $${Number(item.price_usd).toFixed(2)} USD
          </button>`
          }
          <div class="cta-row-2 ${!item.etsy_url || !item.hasDemo ? 'single' : ''}">
            ${
              item.hasDemo
                ? `<a class="btn btn-dark" href="#live-preview" data-scroll-preview>
              Try Live Studio Preview
            </a>`
                : ''
            }
            ${
              item.etsy_url
                ? `<a class="btn btn-outline" href="${esc(item.etsy_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">
              Buy on Etsy
            </a>`
                : ''
            }
          </div>
          <div class="upi-note">
            ${
              item.india_upi_url
                ? `Paying from India? <a href="${esc(item.india_upi_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Use India UPI checkout</a> · `
                : ''
            }
            ${
              item.hasDemo
                ? `<button type="button" class="link-btn" data-open-sim="${esc(demoRel)}">Fullscreen preview</button> · `
                : ''
            }
            <a href="/p/${esc(item.slug)}/setup/" data-track-utm="true">Already bought? Setup hub</a>
          </div>
        </div>

        <div class="compat-inline" aria-label="Compatibility">
          <span class="compat-inline-label">Compatible:</span>
          ${item.compatibility.map((c) => `<span class="compat-tag">${esc(c)}</span>`).join('')}
        </div>
      </div>
    </section>

    ${
      item.hasDemo
        ? `<section class="section live-preview-section" id="live-preview" style="padding-top:14px">
      <div class="section-head">
        <div>
          <h2>Try ${esc(item.name)} live right on this page</h2>
          <p>Click controls directly below to test the interactive StreamElements preview — no account, no downloads, never leave ${esc(site.brand_name)}.</p>
        </div>
        <div class="live-preview-actions">
          <button type="button" class="btn btn-outline btn-sm" data-open-sim="${esc(demoRel)}">Expand Full Screen</button>
          <button type="button" class="btn btn-soft btn-sm" data-reload-preview>Reset</button>
        </div>
      </div>
      <div class="live-stage-shell">
        <div class="live-stage-bar">
          <span class="live-stage-title"><span class="live-dot" aria-hidden="true"></span>Live Widget Preview · ${esc(cat.label)}</span>
          <span class="live-stage-hint">Interactive sandbox</span>
        </div>
        <iframe
          id="inline-demo-frame"
          src="${esc(demoRel)}"
          title="${esc(item.name)} Interactive StreamElements Widget Preview"
          allow="microphone; autoplay; fullscreen"
          loading="lazy"
        ></iframe>
      </div>
    </section>`
        : ''
    }

    ${
      addonList.length > 0
        ? `<section class="section addons-section" id="addons" data-bundle-builder data-base-price="${Number(item.price_usd).toFixed(2)}" data-inr-rate="${inrRate.toFixed(2)}" data-base-buy="${esc(primaryBuyHref)}" data-tier-1="${Number(addonBundle.tiers?.[1] ?? 10)}" data-tier-2="${Number(addonBundle.tiers?.[2] ?? 15)}" data-tier-3="${Number(addonBundle.tiers?.[3] ?? 20)}">
      <div class="section-head">
        <div>
          <h2>${esc(addonBundle.bundle_label)}</h2>
          <p>Pair ${esc(item.name)} with matching overlays, widgets &amp; worlds across Streamochi categories. Select add-ons to unlock bundle savings.</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-select-all-addons>Select All Recommended</button>
      </div>

      <div class="addons-layout">
        <div class="addons-list">
          <div class="addon-row is-base">
            <span class="addon-check-static" aria-hidden="true">✓</span>
            <img class="addon-thumb" src="${esc(heroRel)}" alt="" width="76" height="76" loading="lazy">
            <div class="addon-meta">
              <div class="addon-badges">
                <span class="chip">This item</span>
                <span class="chip mint">${esc(cat.label)}</span>
              </div>
              <strong>${esc(item.name)} — ${esc(item.subtitle)}</strong>
              <span class="addon-reason">Included in your setup</span>
            </div>
            <div class="addon-price">
              <strong>$${Number(item.price_usd).toFixed(2)}</strong>
            </div>
          </div>

          ${addonList
            .map(
              (a) => `<label class="addon-row" for="addon-${esc(a.id)}">
            <input
              type="checkbox"
              class="addon-checkbox"
              id="addon-${esc(a.id)}"
              data-addon-slug="${esc(a.slug || '')}"
              data-addon-price="${Number(a.price_usd).toFixed(2)}"
              data-addon-discounted="${Number(a.addon_price_usd).toFixed(2)}"
              data-addon-title="${esc(a.title)}"
              data-addon-buy="${esc(a.buy_url || a.url || primaryBuyHref)}"
            >
            <img class="addon-thumb" src="${esc(a.image_url)}" alt="${esc(`${a.title} — matching ${getCategoryMeta(site, a.category).label} add-on`)}" width="76" height="76" loading="lazy" decoding="async">
            <div class="addon-meta">
              <div class="addon-badges">
                <span class="chip ${a.source === 'manual' ? 'berry' : ''}">${a.source === 'manual' ? 'Curated Add-on' : esc(getCategoryMeta(site, a.category).label)}</span>
                ${a.discount_badge ? `<span class="chip mint">${esc(a.discount_badge)}</span>` : ''}
              </div>
              <strong>${esc(a.title)}</strong>
              <span class="addon-reason">${esc(a.reason)}${a.url ? ` · <a href="${esc(a.url)}" data-track-utm="true">View details</a>` : ''}</span>
            </div>
            <div class="addon-price">
              ${Number(a.addon_price_usd) < Number(a.price_usd) ? `<del>$${Number(a.price_usd).toFixed(2)}</del>` : ''}
              <strong>$${Number(a.addon_price_usd).toFixed(2)}</strong>
            </div>
          </label>`,
            )
            .join('\n          ')}
        </div>

        <aside class="bundle-summary" aria-label="Bundle summary">
          <div class="bundle-summary-head">
            <span class="chip berry" data-bundle-tier-badge>Add 1+ to save ${Number(addonBundle.tiers?.[1] ?? 10)}%–${maxTierPct}%</span>
            <h3 data-bundle-count>1 item selected</h3>
          </div>
          <div class="bundle-math">
            <div class="math-row"><span>Regular total</span><span data-bundle-regular>$${Number(item.price_usd).toFixed(2)} USD</span></div>
            <div class="math-row savings" data-bundle-savings-row hidden><span>Add-on savings</span><strong data-bundle-savings>−$0.00 USD</strong></div>
            <div class="math-row total"><span>Your total</span><strong data-bundle-total>$${Number(item.price_usd).toFixed(2)} USD</strong></div>
            <div class="math-inr" data-bundle-inr>≈ ₹${Math.round(Number(item.price_usd) * inrRate)} INR for India UPI</div>
          </div>
          ${
            primaryBuyHref
              ? `<a class="btn btn-strawberry btn-lg" style="width:100%" href="${esc(primaryBuyHref)}" target="_blank" rel="noopener noreferrer" data-bundle-cta data-track-utm="true" data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}" data-gumroad-fallback="${esc(primaryBuyHref)}">
            Get ${esc(item.name)} Now
          </a>`
              : `<button type="button" class="btn btn-strawberry btn-lg" style="width:100%" data-bundle-cta data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}">
            Get ${esc(item.name)} Now
          </button>`
          }
          <p class="bundle-note" data-bundle-note>Select any add-ons on the left to calculate your matching setup discount instantly.</p>
          <div class="bundle-links" id="bundle-selected-links" hidden></div>
        </aside>
      </div>
    </section>`
        : ''
    }

    ${
      item.seo.highlights.length > 0
        ? `<section class="section" id="specs" style="padding-top:16px">
      <div class="section-head">
        <div>
          <h2>At-a-glance specs</h2>
          <p>Quick highlights for ${esc(item.name)} inside StreamElements.</p>
        </div>
      </div>
      <div class="specs-grid">
        ${item.seo.highlights
          .map(
            (h) => `
          <div class="spec-item">
            <span class="spec-label">${esc(h.label)}</span>
            <strong class="spec-value">${esc(h.value)}</strong>
          </div>`,
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      item.slides.length > 0
        ? `<section class="section" id="gallery">
      <div class="section-head">
        <div>
          <h2>Sliding showcase gallery (${galleryTotal} items)</h2>
          <p>Swipe or use arrows to slide through every image and video clip. Click any slide to zoom full size.</p>
        </div>
      </div>

      <section class="gallery-carousel carousel" id="gallery-carousel" data-carousel="strip" data-autoplay="true" aria-roledescription="carousel" aria-label="${esc(item.name)} detailed slides and videos">
        <div class="carousel-stage strip-stage">
          <div class="carousel-controls strip-controls">
            <button type="button" class="carousel-btn" data-direction="previous" aria-label="Previous gallery slide">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
            <button type="button" class="carousel-btn" data-direction="next" aria-label="Next gallery slide">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
            </button>
          </div>
          <div class="carousel-track gallery-strip-track" tabindex="0" role="group" aria-label="Gallery slides">
            ${heroItems
              .map((entry, idx) =>
                entry.kind === 'video'
                  ? `<figure class="gallery-figure strip-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${galleryTotal}" data-slide-kind="video" data-duration-ms="${entry.durationMs}" data-marker-name="Go to video ${entry.index}">
              <div class="gallery-video-frame">
                <video src="${esc(entry.url)}" poster="${esc(entry.poster)}" controls muted playsinline preload="metadata"></video>
              </div>
              <figcaption><strong>Video ${String(entry.index).padStart(2, '0')} (pos ${idx + 1}):</strong> ${esc(entry.title)}</figcaption>
            </figure>`
                  : entry.kind === 'video-slot'
                    ? `<figure class="gallery-figure strip-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${galleryTotal}" data-slide-kind="video-slot" data-duration-ms="${entry.durationMs}" data-marker-name="Go to preview reel ${entry.index}">
              <button type="button" class="gallery-video-frame video-slot-btn" data-scroll-preview aria-label="Open interactive preview for ${esc(entry.title)}">
                <img class="reel-img-a" src="${esc(entry.poster)}" alt="" width="2000" height="2000" loading="lazy">
                <img class="reel-img-b" src="${esc(entry.altPoster)}" alt="" width="2000" height="2000" loading="lazy">
                <span class="video-slot-scrim">
                  <span class="reel-pill">VIDEO ${entry.index} · 15s REEL</span>
                  <span class="motion-play" aria-hidden="true">▶</span>
                  <strong>${esc(entry.title)}</strong>
                </span>
              </button>
              <figcaption><strong>Video ${String(entry.index).padStart(2, '0')} (pos ${idx + 1}):</strong> ${esc(entry.title)}</figcaption>
            </figure>`
                    : `<figure class="gallery-figure strip-slide" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${galleryTotal}" data-slide-kind="image" data-duration-ms="${entry.durationMs}" data-marker-name="Go to slide ${idx + 1}">
              <button
                type="button"
                class="gallery-trigger"
                data-lightbox-src="${esc(entry.resolvedUrl)}"
                data-lightbox-alt="${esc(entry.alt_text)}"
                data-lightbox-cap="${esc(entry.pin_title)}"
                aria-label="Enlarge slide ${entry.rank}: ${esc(entry.pin_title)}"
              >
                <img
                  src="${esc(entry.resolvedUrl)}"
                  ${buildSrcsetAttr(entry, '(max-width: 520px) 90vw, (max-width: 820px) 78vw, 440px')}
                  alt="${esc(entry.alt_text)}"
                  width="${Number(entry.width || 2000)}"
                  height="${Number(entry.height || 2000)}"
                  loading="${entry.rank <= 2 ? 'eager' : 'lazy'}"
                  decoding="async"
                >
              </button>
              <figcaption><strong>Slide ${String(entry.rank).padStart(2, '0')}:</strong> ${esc(entry.pin_title)}</figcaption>
            </figure>`,
              )
              .join('\n            ')}
          </div>
          <div class="carousel-progress strip-progress" aria-hidden="true"><span class="carousel-progress-fill" data-carousel-progress></span></div>
        </div>
        <div class="carousel-footer">
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="carousel-pause-inline" data-carousel-pause aria-label="Pause gallery auto-advance" aria-pressed="false">❚❚ Pause</button>
            <span class="carousel-counter-inline" data-carousel-counter>1 / ${galleryTotal}</span>
          </div>
          <nav class="carousel-dots" aria-label="Choose a gallery slide" data-carousel-markers>
            ${heroItems
              .map(
                (entry, idx) => `<button type="button" class="dot-btn ${entry.kind !== 'image' ? 'dot-video' : ''}" aria-label="Go to ${entry.kind !== 'image' ? `video ${entry.index}` : `slide ${idx + 1}`}" aria-current="${idx === 0 ? 'true' : 'false'}" data-slide-to="${idx}"></button>`,
              )
              .join('')}
          </nav>
        </div>
        <p class="visually-hidden" role="status" aria-live="polite" data-carousel-status></p>
      </section>

      <div class="video-showcase" id="videos">
        <div class="video-showcase-head">
          <h3>Videos &amp; motion previews</h3>
          <span class="chip ${videoList.length > 0 ? 'mint' : ''}">${videoList.length > 0 ? `${videoList.length} ${videoList.length === 1 ? 'Video Clip' : 'Video Clips'}` : 'Interactive Motion Slots'}</span>
        </div>
        ${
          videoList.length > 0
            ? `<div class="video-grid">
          ${videoList
            .map(
              (v) => `<figure class="video-card">
            <video src="${esc(v.url)}" poster="${esc(v.poster || heroRel)}" controls muted loop playsinline preload="metadata"></video>
            <figcaption><strong>${esc(v.title)}</strong><span>${esc(v.caption)}</span></figcaption>
          </figure>`,
            )
            .join('\n          ')}
        </div>`
            : `<div class="video-grid">
          <button type="button" class="motion-card" data-scroll-preview>
            <img src="${esc(heroRel)}" alt="" width="2000" height="2000" loading="lazy">
            <span class="motion-scrim">
              <span class="motion-play" aria-hidden="true">▶</span>
              <strong>Watch ${esc(item.name)} Live on Stream</strong>
              <span>Interactive StreamElements Studio Simulator</span>
            </span>
          </button>
          <button type="button" class="motion-card" data-open-sim="${esc(demoRel)}">
            <img src="${esc(item.slides[1]?.resolvedUrl || heroRel)}" alt="" width="2000" height="2000" loading="lazy">
            <span class="motion-scrim">
              <span class="motion-play" aria-hidden="true">▶</span>
              <strong>Test Events, Alerts &amp; Settings</strong>
              <span>Open Full-Screen Studio Preview</span>
            </span>
          </button>
        </div>`
        }
      </div>
    </section>`
        : ''
    }

    ${
      item.seo.description_markdown || hasPetFeatures
        ? `<section class="section" id="features">
      <div class="section-head">
        <div>
          <h2>Details &amp; what's included</h2>
          <p>Designed for Twitch, YouTube Live, and Kick creators using StreamElements, OBS Studio, Streamlabs, TikTok LIVE Studio, or Meld Studio.</p>
        </div>
      </div>

      ${
        item.seo.description_markdown
          ? `<div class="prose-card prose">${renderSafeMarkdown(item.seo.description_markdown)}</div>`
          : ''
      }

      ${
        hasPetFeatures
          ? `<div class="feature-grid" style="margin-top:18px">
        ${item.features.outfits ? `<div class="feature-card"><h3>5 evolving rank outfits</h3><div class="chip-row">${item.features.outfits.map((x) => `<span class="chip mint">${esc(x)}</span>`).join('')}</div></div>` : ''}
        ${item.features.animations ? `<div class="feature-card"><h3>Live animations &amp; dances</h3><div class="chip-row">${item.features.animations.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>` : ''}
        ${item.features.expressions ? `<div class="feature-card"><h3>Expressions &amp; mood states</h3><div class="chip-row">${item.features.expressions.map((x) => `<span class="chip berry">${esc(x)}</span>`).join('')}</div></div>` : ''}
        ${item.features.gags ? `<div class="feature-card"><h3>Visual gags &amp; alerts</h3><div class="chip-row">${item.features.gags.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>` : ''}
      </div>`
          : ''
      }
    </section>`
        : ''
    }

    <section class="section" id="faq">
      <div class="section-head">
        <div>
          <h2>Quick buyer questions</h2>
          <p>Everything streamers ask before adding ${esc(item.name)} to OBS or Streamlabs.</p>
        </div>
      </div>
      <div class="faq-list">
        ${faqs
          .map(
            (f) => `<details>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`,
          )
          .join('\n        ')}
      </div>
    </section>

    <section class="section" id="related-cluster" data-visual-cluster="${esc(cluster.clusterId)}">
      <div class="section-head">
        <div>
          <h2>More ${esc(cluster.primaryThemeLabel)} &amp; matching ${esc(site.brand_name)} styles</h2>
          <p>Visually matched companions across pets, villages, avatar armies, chat widgets, overlays, and bundles.</p>
        </div>
        <a class="btn btn-outline btn-sm" href="/" data-track-utm="true">View Full Catalog</a>
      </div>
      <div class="product-grid">
        ${related.map((o, idx) => renderProductCard(o, site, idx, { clusterTag: cluster.clusterId })).join('\n')}
      </div>
    </section>
  </main>

  <div class="sticky-buy-bar" id="sticky-buy-bar" hidden aria-label="Quick purchase bar">
    <div class="sticky-buy-inner container">
      <div class="sticky-buy-info">
        <img src="${esc(heroRel)}" alt="" width="42" height="42">
        <div>
          <strong>${esc(item.name)}</strong>
          <span>$${Number(item.price_usd).toFixed(2)} USD${addonList.length > 0 ? ` · Save up to ${maxTierPct}% with add-ons` : ''}</span>
        </div>
      </div>
      <div class="sticky-buy-actions">
        ${item.hasDemo ? '<a class="btn btn-outline btn-sm hide-xs" href="#live-preview" data-scroll-preview>Try Live</a>' : ''}
        ${addonList.length > 0 ? '<a class="btn btn-soft btn-sm hide-xs" href="#addons">Add-ons</a>' : ''}
        ${primaryBuyHref ? `<a class="btn btn-strawberry btn-sm" href="${esc(primaryBuyHref)}" target="_blank" rel="noopener noreferrer" data-track-utm="true" data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}" data-gumroad-fallback="${esc(primaryBuyHref)}">Buy Now</a>` : `<button type="button" class="btn btn-strawberry btn-sm" data-dodo-buy="${esc(item.slug)}" data-dodo-name="${esc(item.name)}" data-dodo-price="${Number(item.price_usd).toFixed(2)}" data-etsy-fallback="${esc(item.etsy_url || '')}">Buy Now</button>`}
        <button type="button" class="sticky-dismiss" aria-label="Dismiss quick purchase bar" data-dismiss-sticky>×</button>
      </div>
    </div>
  </div>` +
    renderModals() +
    renderFooter(site, { includeCheckout: true })
  );
}

/**
 * Post-Purchase Setup & Buyer Hub (`/p/<slug>/setup/index.html`)
 * STRICT Etsy Policy Guardrail: onboarding, demos, updates, and brand discovery only.
 * Never add "buy cheaper off Etsy" or fee-avoidance copy.
 */
export function buildSetupPage(site, domain, item, allItems) {
  const cat = getCategoryMeta(site, item.category);
  const hero = item.slides[0];
  const heroUrl = hero ? hero.absoluteUrl : `${domain}/favicon.svg`;
  const canonical = `${domain}/p/${item.slug}/setup/`;
  const demoRel = `/p/${item.slug}/demo.html`;
  const related = selectRelated(item, allItems, 6);

  return (
    renderHead({
      site,
      title: `${item.name} Setup Hub — Quick StreamElements Install Guide | ${site.brand_name}`,
      description: `Thank you for picking up ${item.name}! Follow this quick guide to install in StreamElements, access backup files, test the live preview, and go live on OBS, Streamlabs, TikTok LIVE Studio, or Meld Studio.`,
      canonical,
      ogImage: heroUrl,
      ogImageAlt: hero?.alt_text || `${item.name} StreamElements setup hub`,
      jsonLd: buildSetupJsonLd(site, domain, item, cat),
      domain,
    }) +
    renderHeader(site, `/p/${item.slug}/setup/`) +
    `
  <main class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/" data-track-utm="true">Home</a>
      <span>/</span>
      <a href="/${esc(cat.id)}/" data-track-utm="true">${esc(cat.label)}</a>
      <span>/</span>
      <a href="/p/${esc(item.slug)}/" data-track-utm="true">${esc(item.name)}</a>
      <span>/</span>
      <span aria-current="page">Setup Hub</span>
    </nav>

    <section class="setup-hero-card">
      <div class="chip-row">
        <span class="chip mint">Buyer Setup Portal</span>
        <span class="chip">${esc(cat.label)}</span>
        <span class="chip berry">Free Updates Included</span>
      </div>
      <h1 style="font-size:clamp(1.85rem,3.4vw,2.55rem)">Welcome! Let's get ${esc(item.name)} live.</h1>
      <p style="margin:0;color:var(--ink-soft);max-width:680px">
        Thank you for supporting ${esc(site.brand_name)}! Use the quick actions below to add <strong>${esc(item.name)}</strong> to your free StreamElements account — zero coding or external hosting required.
      </p>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        ${
          item.streamelements_share_url
            ? `<a class="btn btn-dark btn-lg" href="${esc(item.streamelements_share_url)}" target="_blank" rel="noopener noreferrer">
          1-Click StreamElements Install
        </a>`
            : ''
        }
        ${
          item.drive_zip_url
            ? `<a class="btn btn-outline btn-lg" href="${esc(item.drive_zip_url)}" target="_blank" rel="noopener noreferrer">
          Download Files (.ZIP)
        </a>`
            : `<a class="btn btn-outline btn-lg" href="#manual-install">
          View Manual Setup Steps
        </a>`
        }
      </div>
      <span style="font-size:.82rem;color:var(--ink-soft)">Need a hand? Email <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline">${esc(site.support_email)}</a> and we'll help you get live quickly.</span>
    </section>

    <section class="section">
      <div class="section-head">
        <div>
          <h2>3-step quick setup</h2>
          <p>Works across ${esc(item.compatibility.join(', '))}.</p>
        </div>
      </div>
      <div class="steps-grid">
        <div class="step-card">
          <span class="step-num">1</span>
          <h3>Add to StreamElements</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Sign into your free StreamElements account and click <strong>1-Click Install</strong> above (or paste files manually using the tabs below).</p>
        </div>
        <div class="step-card">
          <span class="step-num">2</span>
          <h3>Customize your settings</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Open the overlay editor, select the ${esc(item.name)} layer, adjust size, colors, commands, or alerts, and click <strong>Save</strong>.</p>
        </div>
        <div class="step-card">
          <span class="step-num">3</span>
          <h3>Paste Browser Source URL</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Copy the overlay link from StreamElements and add a 1920×1080 Browser Source inside OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, or Meld Studio.</p>
        </div>
      </div>
    </section>

    ${
      item.hasDemo
        ? `<section class="section">
      <div class="section-head">
        <div>
          <h2>Preview ${esc(item.name)} live right here</h2>
          <p>Test settings and visual themes before configuring your stream scene.</p>
        </div>
        <a class="btn btn-outline btn-sm" href="${esc(demoRel)}" target="_blank" rel="noopener noreferrer">Open Full Screen</a>
      </div>
      <div class="sim-embed-shell">
        <iframe src="${esc(demoRel)}" title="${esc(item.name)} Live Interactive Preview" allow="microphone"></iframe>
      </div>
    </section>`
        : ''
    }

    <section class="section" id="manual-install">
      <div class="section-head">
        <div>
          <h2>Fallback manual install (copy-paste tabs)</h2>
          <p>Prefer adding files manually inside a StreamElements Custom Widget? Use your backup .ZIP pack with these five tabs.</p>
        </div>
      </div>

      <div data-tab-group>
        <div class="tabs-bar" role="tablist" aria-label="Manual install files">
          <button type="button" role="tab" class="tab-btn" aria-selected="true" data-target="tab-html">HTML</button>
          <button type="button" role="tab" class="tab-btn" aria-selected="false" data-target="tab-css">CSS</button>
          <button type="button" role="tab" class="tab-btn" aria-selected="false" data-target="tab-js">JS</button>
          <button type="button" role="tab" class="tab-btn" aria-selected="false" data-target="tab-fields">Fields</button>
          <button type="button" role="tab" class="tab-btn" aria-selected="false" data-target="tab-data">Data</button>
        </div>
        <div id="tab-html" role="tabpanel" class="tab-panel">
          In StreamElements Overlay Editor → <strong>+ → Static / Custom → Custom Widget → Open Editor → HTML tab</strong>, clear the default code and paste <code>widget.html</code> from your download pack.
        </div>
        <div id="tab-css" role="tabpanel" class="tab-panel" hidden>
          Switch to the <strong>CSS tab</strong> inside the Custom Widget editor, select all, and paste <code>widget.css</code>.
        </div>
        <div id="tab-js" role="tabpanel" class="tab-panel" hidden>
          Switch to the <strong>JS tab</strong>, select all, and paste <code>widget.js</code>. Finish all five tabs before clicking Save.
        </div>
        <div id="tab-fields" role="tabpanel" class="tab-panel" hidden>
          Switch to the <strong>Fields tab</strong>, clear the default JSON, and paste <code>fields.json</code> to load your no-code settings panel.
        </div>
        <div id="tab-data" role="tabpanel" class="tab-panel" hidden>
          Switch to the <strong>Data tab</strong>, clear default JSON, and paste <code>data.json</code>. Click <strong>Done → Save</strong>, then refresh your Browser Source in OBS.
        </div>
      </div>
    </section>

    <section class="section">
      <div class="faq-list">
        <details>
          <summary>Will my progress and saved settings survive an OBS restart?</summary>
          <p>Yes — StreamElements stores widget settings and persistent progress safely in the cloud via <code>SE_API.store</code>.</p>
        </details>
        <details>
          <summary>Where do I check for free updates for ${esc(item.name)}?</summary>
          <p>Bookmark this setup page! Any refinements or compatibility updates are posted to your download link above.</p>
        </details>
        <details>
          <summary>Can I customize colors, sizing, and fonts without coding?</summary>
          <p>Yes — click the widget layer in StreamElements to open its no-code Settings panel and edit everything visually.</p>
        </details>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div>
          <h2>More from ${esc(site.brand_name)}</h2>
          <p>Discover pets, stream villages, avatar armies, chat widgets, full overlays, and matching creator bundles.</p>
        </div>
        <a class="btn btn-outline btn-sm" href="/" data-track-utm="true">View Full Catalog</a>
      </div>
      <div class="product-grid">
        ${related.map((o, idx) => renderProductCard(o, site, idx)).join('\n')}
      </div>
    </section>
  </main>` +
    renderFooter(site)
  );
}

/**
 * Generates an authentic StreamElements-style Split Studio Simulator (`demo.html`).
 * If a real custom `public/p/<slug>/demo.html` exists, buildSite() preserves it verbatim.
 */
export function buildDemoHtml(item) {
  return buildStudioSimulatorHtml(item);
}

function buildPetSimulatorHtml(item) {
  const theme = item.theme;
  const isBunny = ['clover', 'bao', 'ruby_hare'].includes(item.slug);
  const hasHalo = item.slug === 'catangel';
  const hasHeadphones = item.slug === 'beatcat';
  const dataJson = safeJsonScript({
    name: item.name,
    subtitle: item.subtitle,
    primary: theme.primary,
    accent: theme.accent === theme.primary ? '#FF8FA8' : theme.accent,
    soft: theme.soft,
    sky: theme.sky,
    ink: theme.dark,
    isBunny,
    hasHalo,
    hasHeadphones,
    outfits: item.features?.outfits || ['Lv.1 Starter', 'Lv.2 Cozy', 'Lv.3 Signature', 'Lv.4 Festive', 'Lv.5 Royal'],
    animations: item.features?.animations || ['Idle', 'Bounce', 'Dance', 'Wave', 'Spin', 'Sleep'],
    expressions: item.features?.expressions || ['Smile', 'Blink', 'Excited', 'Sleepy', 'Blush', 'Wink'],
    gags: item.features?.gags || ['Hearts', 'Sip', 'Confetti', 'Stars', 'Petals', 'Level Up'],
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(item.name)} — Live Interactive Studio Simulator | StreamMochi</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:'Plus Jakarta Sans',system-ui,sans-serif;background:#FFFBF7;color:#1A1A22;min-height:100vh;display:grid;grid-template-columns:minmax(0,1.2fr) minmax(290px,0.8fr)}
  @media(max-width:780px){body{grid-template-columns:1fr}}
  .stage{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:360px;padding:24px;overflow:hidden;border-right:1px solid rgba(26,26,34,.1)}
  .stage.bg-checker{background-color:#F4F2EE;background-image:linear-gradient(45deg,#E7E3DC 25%,transparent 25%),linear-gradient(-45deg,#E7E3DC 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#E7E3DC 75%),linear-gradient(-45deg,transparent 75%,#E7E3DC 75%);background-size:22px 22px;background-position:0 0,0 11px,11px -11px,-11px 0}
  .stage.bg-cream{background:linear-gradient(160deg,${theme.sky},${theme.soft})}
  .stage.bg-dark{background:linear-gradient(160deg,#1B1D26,#101116);color:#FFF}
  .stage.bg-green{background:#00B140}
  .hud{position:absolute;top:14px;left:14px;right:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid rgba(26,26,34,.12);color:#1A1A22;font-size:13px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.08)}
  .xp-track{width:92px;height:8px;border-radius:999px;background:rgba(26,26,34,.12);overflow:hidden}
  .xp-fill{height:100%;background:${theme.primary};transition:width .35s ease}
  .pet-wrap{position:relative;display:grid;place-items:center;margin-top:26px;transition:transform .2s ease}
  .pet-wrap.anim-1{animation:bounce .55s ease-in-out infinite}
  .pet-wrap.anim-2{animation:dance .65s ease-in-out infinite}
  .pet-wrap.anim-3{animation:wave .9s ease-in-out infinite}
  .pet-wrap.anim-4{animation:spin .9s ease-in-out infinite}
  .pet-wrap.anim-5{animation:nap 2.8s ease-in-out infinite}
  .pet-wrap.anim-0{animation:breathe 2.4s ease-in-out infinite}
  .pet-wrap.talking{transform:scale(1.06) translateY(-10px)!important}
  @keyframes breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.03,.97)}}
  @keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-22px) scale(.97,1.05)}}
  @keyframes dance{0%,100%{transform:rotate(-6deg) translateX(-8px)}50%{transform:rotate(6deg) translateX(8px) translateY(-12px)}}
  @keyframes wave{0%,100%{transform:rotate(0)}25%{transform:rotate(7deg)}75%{transform:rotate(-7deg)}}
  @keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}
  @keyframes nap{0%,100%{transform:scale(1.06,.94)}50%{transform:scale(1.09,.91)}}
  .toast-gag{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:#1A1A22;color:#FFF;font-size:12px;font-weight:700;opacity:0;transition:opacity .2s ease;pointer-events:none;white-space:nowrap}
  .toast-gag.show{opacity:1}
  .particle{position:absolute;font-size:24px;pointer-events:none;animation:pop 1.1s ease-out forwards}
  @keyframes pop{0%{opacity:1;transform:translate(0,0) scale(.6)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.25)}}
  .controls{padding:18px;overflow-y:auto;background:#FFFFFF;display:flex;flex-direction:column;gap:14px}
  h1{font-family:'Fredoka',sans-serif;font-size:1.3rem;margin:0}
  .sub{font-size:12px;color:#595566;margin:2px 0 0}
  .grp-label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#595566;font-weight:800;margin-bottom:6px}
  .grid{display:flex;flex-wrap:wrap;gap:6px}
  button{padding:7px 11px;border-radius:999px;border:1.5px solid rgba(26,26,34,.14);background:#FFFBF7;color:#1A1A22;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  button:hover{background:${theme.sky}}
  button.active{background:#1A1A22;color:#FFF;border-color:#1A1A22}
  button.gag{background:${theme.soft};border-color:${theme.primary}}
  .voice-box{padding:12px;border-radius:14px;background:${theme.sky};display:flex;align-items:center;justify-content:space-between;gap:8px}
  .bg-row{display:flex;gap:6px;flex-wrap:wrap}
</style>
</head>
<body>
  <section class="stage bg-cream" id="stage">
    <div class="hud">
      <span id="hud-name">${esc(item.name)} · <span id="hud-lv">Lv.1</span></span>
      <div style="display:flex;align-items:center;gap:8px">
        <span id="hud-xp">20/100 XP</span>
        <div class="xp-track"><div class="xp-fill" id="xp-fill" style="width:20%"></div></div>
      </div>
    </div>
    <div class="pet-wrap anim-0" id="pet-wrap">
      <svg id="pet-svg" viewBox="0 0 260 250" width="240" height="230" aria-label="${esc(item.name)} interactive preview"></svg>
    </div>
    <div class="toast-gag" id="gag-toast"></div>
  </section>
  <aside class="controls">
    <div>
      <h1>${esc(item.name)} Simulator</h1>
      <p class="sub">${esc(item.subtitle)} · Try outfits, dances, gags &amp; voice mode</p>
    </div>
    <div><div class="grp-label">5 Evolving Rank Outfits</div><div class="grid" id="outfit-btns"></div></div>
    <div><div class="grp-label">Animations &amp; Dances</div><div class="grid" id="anim-btns"></div></div>
    <div><div class="grp-label">Expressions</div><div class="grid" id="expr-btns"></div></div>
    <div><div class="grp-label">Visual Gags (+25 XP)</div><div class="grid" id="gag-btns"></div></div>
    <div class="voice-box">
      <div>
        <div style="font-size:12px;font-weight:800">PNGTuber+ Voice Mode</div>
        <div style="font-size:11px;color:#595566" id="voice-status">Off — click to simulate talking</div>
      </div>
      <button type="button" id="voice-toggle">Test Talk</button>
    </div>
    <div>
      <div class="grp-label">Backdrop</div>
      <div class="bg-row" id="bg-btns">
        <button type="button" data-bg="bg-cream" class="active">Cream</button>
        <button type="button" data-bg="bg-checker">Transparent</button>
        <button type="button" data-bg="bg-dark">Dark Game</button>
        <button type="button" data-bg="bg-green">Chroma Green</button>
      </div>
    </div>
  </aside>
<script>
const CFG = ${dataJson};
let outfit = 0, expr = 0, xp = 20, level = 1, talkTimer = null;
const svg = document.getElementById('pet-svg');
const wrap = document.getElementById('pet-wrap');
const stage = document.getElementById('stage');

function draw() {
  const ears = CFG.isBunny
    ? '<ellipse cx="92" cy="52" rx="22" ry="44" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6"/><ellipse cx="168" cy="52" rx="22" ry="44" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6"/><ellipse cx="92" cy="56" rx="10" ry="26" fill="' + CFG.accent + '"/><ellipse cx="168" cy="56" rx="10" ry="26" fill="' + CFG.accent + '"/>'
    : '<polygon points="64,104 78,36 118,80" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6" stroke-linejoin="round"/><polygon points="196,104 182,36 142,80" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6" stroke-linejoin="round"/><polygon points="78,94 84,54 108,82" fill="' + CFG.accent + '"/><polygon points="182,94 176,54 152,82" fill="' + CFG.accent + '"/>';
  const halo = CFG.hasHalo ? '<ellipse cx="130" cy="30" rx="44" ry="11" fill="none" stroke="#F6C453" stroke-width="7"/>' : '';
  const crown = outfit === 4 ? '<path d="M98 76 L108 42 L130 62 L152 42 L162 76 Z" fill="#F6C453" stroke="' + CFG.ink + '" stroke-width="5" stroke-linejoin="round"/>'
    : outfit === 2 ? '<ellipse cx="130" cy="70" rx="50" ry="18" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="5"/>'
    : outfit === 0 ? '<ellipse cx="116" cy="68" rx="16" ry="9" transform="rotate(-20 116 68)" fill="' + CFG.primary + '" stroke="' + CFG.ink + '" stroke-width="4"/><ellipse cx="144" cy="68" rx="16" ry="9" transform="rotate(20 144 68)" fill="' + CFG.primary + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const cape = outfit >= 3 ? '<path d="M56 168 Q130 140 204 168 L216 216 Q130 228 44 216 Z" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="5"/>' : '';
  const scarf = outfit >= 1 ? '<rect x="64" y="164" width="132" height="28" rx="14" fill="' + CFG.primary + '" stroke="' + CFG.ink + '" stroke-width="5"/><rect x="112" y="176" width="26" height="44" rx="10" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const phones = CFG.hasHeadphones ? '<path d="M56 130 C56 54 204 54 204 130" fill="none" stroke="' + CFG.ink + '" stroke-width="10" stroke-linecap="round"/><rect x="40" y="114" width="24" height="44" rx="12" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/><rect x="196" y="114" width="24" height="44" rx="12" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const eyes = expr === 3
    ? '<path d="M90 132 Q102 140 114 132" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/><path d="M146 132 Q158 140 170 132" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/>'
    : expr === 5
      ? '<circle cx="102" cy="130" r="9" fill="' + CFG.ink + '"/><circle cx="99" cy="126" r="3" fill="#FFF"/><path d="M146 130 Q158 118 170 130" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/>'
      : expr === 2
        ? '<path d="M90 132 Q102 116 114 132" fill="none" stroke="' + CFG.ink + '" stroke-width="6" stroke-linecap="round"/><path d="M146 132 Q158 116 170 132" fill="none" stroke="' + CFG.ink + '" stroke-width="6" stroke-linecap="round"/>'
        : '<circle cx="102" cy="130" r="' + (expr === 1 ? 3 : 9) + '" fill="' + CFG.ink + '"/><circle cx="99" cy="126" r="3" fill="#FFF"/><circle cx="158" cy="130" r="' + (expr === 1 ? 3 : 9) + '" fill="' + CFG.ink + '"/><circle cx="155" cy="126" r="3" fill="#FFF"/>';
  const mouth = expr === 2 || wrap.classList.contains('talking')
    ? '<ellipse cx="130" cy="154" rx="12" ry="10" fill="' + CFG.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>'
    : '<path d="M116 148 Q130 164 144 148" fill="none" stroke="' + CFG.ink + '" stroke-width="4.5" stroke-linecap="round"/>';
  svg.innerHTML = '<ellipse cx="130" cy="220" rx="76" ry="14" fill="rgba(26,26,34,.14)"/>' + halo + cape + ears + phones + '<rect x="54" y="72" width="152" height="132" rx="64" fill="#FFFFFF" stroke="' + CFG.ink + '" stroke-width="6"/>' + crown + '<ellipse cx="80" cy="146" rx="15" ry="9" fill="' + CFG.accent + '" opacity="' + (expr === 4 ? '.95' : '.6') + '"/><ellipse cx="180" cy="146" rx="15" ry="9" fill="' + CFG.accent + '" opacity="' + (expr === 4 ? '.95' : '.6') + '"/>' + eyes + mouth + scarf;
}
function syncActive(id, idx){ [...document.getElementById(id).children].forEach((b,i)=>b.classList.toggle('active', i===idx)); }
function addXp(gain){
  xp += gain;
  while(xp >= 100){ xp -= 100; level = Math.min(5, level+1); outfit = level-1; syncActive('outfit-btns', outfit); }
  document.getElementById('hud-lv').textContent = 'Lv.'+level;
  document.getElementById('hud-xp').textContent = xp+'/100 XP';
  document.getElementById('xp-fill').style.width = xp+'%';
  draw();
}
function spawnGag(label){
  const syms=['♥','✦','●','✿'];
  for(let i=0;i<10;i++){
    const el=document.createElement('span'); el.className='particle'; el.textContent=syms[i%syms.length];
    el.style.color=i%2===0?CFG.accent:CFG.primary; el.style.left='50%'; el.style.top='48%';
    el.style.setProperty('--dx', ((Math.random()-0.5)*260)+'px'); el.style.setProperty('--dy', (-60-Math.random()*140)+'px');
    stage.appendChild(el); setTimeout(()=>el.remove(), 1150);
  }
  const t=document.getElementById('gag-toast'); t.textContent=label+' (+25 XP)'; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'), 1400); addXp(25);
}
CFG.outfits.forEach((lbl,i)=>{ const b=document.createElement('button'); b.type='button'; b.textContent=lbl; if(i===0)b.className='active'; b.onclick=()=>{ outfit=i; level=i+1; document.getElementById('hud-lv').textContent='Lv.'+level; syncActive('outfit-btns',i); draw(); }; document.getElementById('outfit-btns').appendChild(b); });
CFG.animations.forEach((lbl,i)=>{ const b=document.createElement('button'); b.type='button'; b.textContent=lbl; if(i===0)b.className='active'; b.onclick=()=>{ wrap.className='pet-wrap anim-'+i; syncActive('anim-btns',i); }; document.getElementById('anim-btns').appendChild(b); });
CFG.expressions.forEach((lbl,i)=>{ const b=document.createElement('button'); b.type='button'; b.textContent=lbl; if(i===0)b.className='active'; b.onclick=()=>{ expr=i; syncActive('expr-btns',i); draw(); }; document.getElementById('expr-btns').appendChild(b); });
CFG.gags.forEach((lbl)=>{ const b=document.createElement('button'); b.type='button'; b.className='gag'; b.textContent=lbl; b.onclick=()=>spawnGag(lbl); document.getElementById('gag-btns').appendChild(b); });
document.querySelectorAll('#bg-btns button').forEach((b)=>{ b.onclick=()=>{ stage.className='stage '+b.dataset.bg; document.querySelectorAll('#bg-btns button').forEach((x)=>x.classList.toggle('active',x===b)); }; });
document.getElementById('voice-toggle').onclick=(e)=>{
  if(talkTimer){ clearInterval(talkTimer); talkTimer=null; wrap.classList.remove('talking'); document.getElementById('voice-status').textContent='Off — click to simulate talking'; e.target.classList.remove('active'); draw(); }
  else { document.getElementById('voice-status').textContent='Active — bouncing with speech!'; e.target.classList.add('active'); talkTimer=setInterval(()=>{ wrap.classList.toggle('talking'); draw(); }, 220); }
};
draw();
</script>
</body>
</html>`;
}

function buildCategoryDemoHtml(item) {
  const cfg = safeJsonScript({
    name: item.name,
    subtitle: item.subtitle,
    category: item.category,
    accent: item.theme.accent,
    soft: item.theme.soft,
    dark: item.theme.dark,
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(item.name)} — Live Interactive Preview | StreamMochi</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:'Plus Jakarta Sans',system-ui,sans-serif;background:#FFFBF7;color:#1A1A22;min-height:100vh;display:grid;grid-template-columns:minmax(0,1.3fr) minmax(270px,0.7fr)}
  @media(max-width:780px){body{grid-template-columns:1fr}}
  .stage{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:360px;padding:24px;overflow:hidden;background:linear-gradient(155deg,${item.theme.soft},#FFFFFF);border-right:1px solid rgba(26,26,34,.1)}
  .stage.theme-dark{background:linear-gradient(155deg,#181A24,#11121A);color:#FFF}
  .stage.theme-green{background:#00B140;color:#FFF}
  .stage.theme-berry{background:linear-gradient(155deg,#FFE6EE,#FFF5F8)}
  .controls{padding:18px;background:#FFF;display:flex;flex-direction:column;gap:14px;overflow-y:auto}
  h1{font-family:'Fredoka',sans-serif;font-size:1.28rem;margin:0}
  .sub{font-size:12px;color:#595566;margin:2px 0 0}
  .grp{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#595566;font-weight:800;margin-bottom:6px}
  .row{display:flex;flex-wrap:wrap;gap:6px}
  button{padding:8px 12px;border-radius:999px;border:1.5px solid rgba(26,26,34,.14);background:#FFFBF7;color:#1A1A22;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  button.active,button.primary{background:#1A1A22;color:#FFF;border-color:#1A1A22}
  .hud-pill{position:absolute;top:14px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.92);color:#1A1A22;font-size:12px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.08)}
  .card{width:min(94%,460px);border-radius:20px;padding:18px;background:rgba(255,255,255,.94);color:#1A1A22;border:2px solid rgba(26,26,34,.1);box-shadow:0 16px 40px -16px rgba(0,0,0,.2)}
  .chat-msg{padding:9px 13px;margin:7px 0;border-radius:14px;background:${item.theme.soft};border:1px solid rgba(26,26,34,.08);font-size:13px;display:flex;gap:8px;align-items:center}
  .badge{padding:2px 7px;border-radius:999px;font-size:10px;font-weight:800;background:${item.theme.accent};color:#FFF}
  .goal-track{height:18px;border-radius:999px;background:rgba(26,26,34,.1);overflow:hidden;margin-top:8px}
  .goal-fill{height:100%;background:${item.theme.accent};transition:width .35s ease}
  .crowd{width:100%;height:260px;position:relative;border-radius:20px;border:2px dashed rgba(26,26,34,.14);overflow:hidden;background:rgba(255,255,255,.45)}
  .sprite{position:absolute;bottom:14px;display:flex;flex-direction:column;align-items:center;transition:left 1.1s ease,transform .25s ease}
  .sprite .dot{width:42px;height:38px;border-radius:20px;background:#FFF;border:3px solid #1A1A22;display:grid;place-items:center;font-weight:800}
  .sprite .nm{font-size:10px;font-weight:800;margin-top:3px;padding:2px 7px;border-radius:999px;background:#1A1A22;color:#FFF}
  .sprite.hop{animation:hop .45s ease-in-out 2}
  @keyframes hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-36px)}}
  .scene-box{width:min(96%,520px);aspect-ratio:16/9;border-radius:18px;background:linear-gradient(145deg,#E3F4FF,#FFE6EE);border:3px solid #1A1A22;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:20px;text-align:center;color:#1A1A22;box-shadow:0 16px 36px -14px rgba(0,0,0,.25)}
  .scene-box h2{font-family:'Fredoka',sans-serif;font-size:1.8rem;margin:0}
  .toast{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:#1A1A22;color:#FFF;font-size:12px;font-weight:700;opacity:0;transition:opacity .2s}
  .toast.show{opacity:1}
</style>
</head>
<body>
  <section class="stage" id="stage">
    <div class="hud-pill">
      <span id="hud-left">${esc(item.name)}</span>
      <span id="hud-right">Interactive Browser Preview</span>
    </div>
    <div id="mount" style="width:100%;display:flex;justify-content:center;align-items:center;margin-top:26px"></div>
    <div class="toast" id="toast"></div>
  </section>
  <aside class="controls">
    <div>
      <h1>${esc(item.name)} Preview</h1>
      <p class="sub">${esc(item.subtitle)}</p>
    </div>
    <div id="dynamic-controls"></div>
    <div>
      <div class="grp">Backdrop / Theme</div>
      <div class="row" id="bg-row">
        <button type="button" data-t="" class="active">Cream</button>
        <button type="button" data-t="theme-berry">Berry</button>
        <button type="button" data-t="theme-dark">Dark</button>
        <button type="button" data-t="theme-green">Chroma</button>
      </div>
    </div>
  </aside>
<script>
const CFG = ${cfg};
const mount = document.getElementById('mount');
const ctrls = document.getElementById('dynamic-controls');
const stage = document.getElementById('stage');
function flash(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),1400); }
function mkBtn(lbl, fn, cls){ const b=document.createElement('button'); b.type='button'; b.textContent=lbl; if(cls)b.className=cls; b.onclick=fn; return b; }
function mkGroup(title, buttons){ const w=document.createElement('div'); const g=document.createElement('div'); g.className='grp'; g.textContent=title; const r=document.createElement('div'); r.className='row'; buttons.forEach(x=>r.appendChild(x)); w.appendChild(g); w.appendChild(r); ctrls.appendChild(w); }

if (CFG.category === 'stream-villages') {
  let villagers = 4, coins = 120, biome = 'Spring Blossom';
  const biomes = { 'Spring Blossom': '#E9F9EF', 'Summer Breeze': '#E3F4FF', 'Autumn Maple': '#FFF0E0', 'Winter Snow': '#EEF3FF' };
  const box = document.createElement('div'); box.className = 'scene-box';
  function renderVillage(){
    box.style.background = biomes[biome];
    box.innerHTML = '<h2>' + biome + '</h2><p style="margin:6px 0 12px;font-weight:700">' + villagers + ' Villagers · ' + coins + ' Town Coins</p><div style="display:flex;gap:10px;font-size:24px">' + '🏠'.repeat(Math.min(5, villagers)) + '</div>';
    document.getElementById('hud-right').textContent = biome + ' · ' + villagers + ' Residents';
  }
  mount.appendChild(box); renderVillage();
  mkGroup('Biomes', Object.keys(biomes).map(b => mkBtn(b, ()=>{ biome=b; renderVillage(); flash('Switched to '+b); })));
  mkGroup('Chat Commands', [
    mkBtn('!join', ()=>{ villagers++; coins+=20; renderVillage(); flash('New villager joined!'); }, 'primary'),
    mkBtn('!fish', ()=>{ coins+=35; renderVillage(); flash('Caught a golden koi! +35 coins'); }),
    mkBtn('!build', ()=>{ coins+=50; renderVillage(); flash('Upgraded cozy cottage!'); }),
    mkBtn('Raid Fireworks', ()=>{ coins+=100; renderVillage(); flash('Festival fireworks triggered!'); })
  ]);
} else if (CFG.category === 'avatars-army') {
  const names = ['Mochi', 'Kiko', 'Yuzu', 'Pipo', 'Taro', 'Boba'];
  const roles = ['VIP', 'MOD', 'SUB', 'VIEW'];
  const arena = document.createElement('div'); arena.className = 'crowd';
  let list = [];
  function spawn(n){
    const s = document.createElement('div'); s.className = 'sprite';
    s.style.left = (8 + Math.random()*78) + '%';
    const role = roles[list.length % roles.length];
    s.innerHTML = '<div class="dot" style="border-color:'+CFG.accent+'">•‿•</div><span class="nm">'+role+' · '+n+'</span>';
    arena.appendChild(s); list.push(s);
    document.getElementById('hud-right').textContent = list.length + ' Active Avatars';
  }
  mount.appendChild(arena);
  names.slice(0, 4).forEach(spawn);
  mkGroup('Crowd Controls', [
    mkBtn('Spawn Viewer', ()=>{ spawn(names[list.length%names.length]); flash('Viewer spawned!'); }, 'primary'),
    mkBtn('!jump Wave', ()=>{ list.forEach(s=>{ s.classList.remove('hop'); void s.offsetWidth; s.classList.add('hop'); }); flash('Crowd jump!'); }),
    mkBtn('!dance Shuffle', ()=>{ list.forEach(s=>s.style.left=(6+Math.random()*80)+'%'); flash('Crowd shuffled!'); }),
    mkBtn('Raid Stampede', ()=>{ spawn('Raider1'); spawn('Raider2'); list.forEach(s=>s.classList.add('hop')); flash('Raid stampede!'); })
  ]);
} else if (CFG.category === 'chat-widgets') {
  let goal = 38;
  const card = document.createElement('div'); card.className = 'card';
  card.innerHTML = '<div style="font-weight:800;font-size:12px;margin-bottom:6px">FOLLOWER GOAL · <span id="g-num">38 / 50</span></div><div class="goal-track"><div class="goal-fill" id="g-fill" style="width:76%"></div></div><div id="feed" style="margin-top:12px"></div>';
  mount.appendChild(card);
  const feed = card.querySelector('#feed');
  function addMsg(role, user, text){
    const row = document.createElement('div'); row.className = 'chat-msg';
    const b = document.createElement('span'); b.className = 'badge'; b.textContent = role;
    const t = document.createElement('span'); const strong = document.createElement('strong'); strong.textContent = user + ': ';
    t.appendChild(strong); t.appendChild(document.createTextNode(text));
    row.appendChild(b); row.appendChild(t); feed.appendChild(row);
    while(feed.children.length > 4) feed.firstChild.remove();
  }
  addMsg('MOD', 'MochiMod', 'Welcome to the cozy stream!');
  addMsg('SUB', 'Strawberry', 'These new chat bubbles are super clean.');
  mkGroup('Simulate Events', [
    mkBtn('Send Chat', ()=>addMsg('VIEW', 'PixelFan', 'Hype for tonight!'), 'primary'),
    mkBtn('New Follow (+1)', ()=>{ goal=Math.min(50, goal+1); card.querySelector('#g-num').textContent=goal+' / 50'; card.querySelector('#g-fill').style.width=(goal/50*100)+'%'; addMsg('ALERT', 'StreamMochi', 'Thanks for following!'); flash('Follow alert!'); }),
    mkBtn('Sub Alert', ()=>addMsg('SUB', 'CloudKoi', 'Tier 1 Subscribed for 3 months!'))
  ]);
} else {
  const scenes = CFG.category === 'bundles'
    ? [['Clover Pet', '5 evolving outfits + Auto Voice Mode'], ['Sky Mochi Scenes', 'Starting Soon · BRB · Ending'], ['Strawberry Chat', 'Bubble chat, alerts & goal bar']]
    : [['Starting Soon', 'Live in 04:58 · Grab tea & settle in'], ['Just Chatting', 'Cozy dual-frame cam & readable chat'], ['Gameplay HUD', 'Clean 16:9 & 4:3 webcam border'], ['Be Right Back', 'Taking a quick stretch break'], ['Stream Ending', 'Thank you for hanging out today!']];
  const box = document.createElement('div'); box.className = 'scene-box';
  function show(i){
    box.innerHTML = '<div class="badge" style="margin-bottom:10px">'+CFG.name+'</div><h2>'+scenes[i][0]+'</h2><p style="margin:6px 0 0;font-weight:600;opacity:.8">'+scenes[i][1]+'</p>';
    document.getElementById('hud-right').textContent = scenes[i][0];
  }
  mount.appendChild(box); show(0);
  mkGroup(CFG.category === 'bundles' ? 'Explore Included Kits' : 'Switch Scene', scenes.map((s,i)=>mkBtn(s[0], ()=>show(i), i===0?'primary':'')));
}
document.querySelectorAll('#bg-row button').forEach(b=>b.onclick=()=>{
  stage.className = 'stage ' + b.dataset.t;
  document.querySelectorAll('#bg-row button').forEach(x=>x.classList.toggle('active', x===b));
});
</script>
</body>
</html>`;
}

function toIsoDate(val, fallback) {
  if (!val) return fallback;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toISOString().slice(0, 10);
}

export function buildSitemapXml(site, domain, items, today = new Date().toISOString().slice(0, 10)) {
  const newestOverall = items.reduce((max, i) => {
    const dt = toIsoDate(i.updatedAt || i.createdAt, '');
    return dt && dt > max ? dt : max;
  }, '') || today;

  const catNewest = (catId) =>
    items
      .filter((i) => i.category === catId)
      .reduce((max, i) => {
        const dt = toIsoDate(i.updatedAt || i.createdAt, '');
        return dt && dt > max ? dt : max;
      }, '') || newestOverall;

  const urls = [
    { loc: `${domain}/`, priority: '1.0', lastmod: newestOverall },
    ...(site.categories || []).map((c) => ({ loc: `${domain}/${c.id}/`, priority: '0.85', lastmod: catNewest(c.id) })),
    ...items.flatMap((i) => {
      const lm = toIsoDate(i.updatedAt || i.createdAt, today);
      return [
        { loc: `${domain}/p/${i.slug}/`, priority: '0.9', lastmod: lm },
        { loc: `${domain}/p/${i.slug}/setup/`, priority: '0.5', lastmod: lm },
      ];
    }),
    { loc: `${domain}/license/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/privacy/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/terms/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/refunds/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/contact/`, priority: '0.4', lastmod: newestOverall },
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${xmlEsc(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
}

export function buildImageSitemapXml(domain, items) {
  const withSlides = items.filter((i) => i.slides.length > 0);
  const mainBlocks = withSlides
  .map(
    (item) => `  <url>
    <loc>${xmlEsc(`${domain}/p/${item.slug}/`)}</loc>
${item.slides
  .map(
    (s) => `    <image:image>
      <image:loc>${xmlEsc(s.absoluteUrl)}</image:loc>
      <image:title>${xmlEsc(s.pin_title)}</image:title>
      <image:caption>${xmlEsc(s.alt_text)}</image:caption>
    </image:image>`,
  )
  .join('\n')}
  </url>`,
  )
  .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${mainBlocks}
</urlset>
`;
}

export function buildLicensePage(site, domain) {
  const canonical = `${domain}/license/`;
  return (
    renderHead({
      site,
      title: `License & Image Rights | ${site.brand_name}`,
      description: `Official usage license for purchased ${site.brand_name} streaming assets and copyright notice for showcase images across ${site.brand_name}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildLicenseJsonLd(site, domain),
      domain,
    }) +
    renderHeader(site, '/license/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">License &amp; Image Rights</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Official Usage Terms · © ${new Date().getUTCFullYear()} ${esc(site.brand_name)}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Digital Product License &amp; Image Rights</h1>
      <p style="margin:0;color:var(--ink-soft)">Every purchased ${esc(site.brand_name)} widget, stream pet, village, chat box, and overlay pack includes a personal &amp; monetized creator license for your own live streams and recorded videos (Twitch, YouTube Live, Kick, TikTok LIVE, and VODs).</p>
      <ul class="check-list">
        <li><span class="check-icon" aria-hidden="true">✓</span><span><strong>Allowed for buyers:</strong> Use purchased widgets on your personal or monetized creator channels, customize colors/settings inside StreamElements, and feature them in clips and thumbnails of your streams.</span></li>
        <li><span class="check-icon" aria-hidden="true">✓</span><span><strong>Showcase &amp; preview images:</strong> All product gallery slides, preview clips, artwork, and demo layouts displayed on ${esc(site.brand_name)} remain the copyright of ${esc(site.brand_name)}.</span></li>
        <li><span class="check-icon" aria-hidden="true">✓</span><span><strong>Not permitted:</strong> Reselling, redistributing, repackaging, sharing download files, or scraping preview artwork for competing packs or stock redistribution.</span></li>
      </ul>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/">Browse Catalog</a>
        <a class="btn btn-outline" href="mailto:${esc(site.support_email)}">Licensing Questions</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildPrivacyPage(site, domain) {
  const canonical = `${domain}/privacy/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Privacy Policy | ${site.brand_name}`,
      description: `How ${site.brand_name} collects, uses, and protects customer and creator information across ${domain}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'privacy', title: 'Privacy Policy' }),
      domain,
    }) +
    renderHeader(site, '/privacy/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Privacy Policy</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Legal · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Privacy Policy</h1>
      <p style="margin:0;color:var(--ink-soft)">${esc(site.brand_name)} ("we", "us") respects your privacy. This policy explains what information we collect when you browse ${esc(domain)}, create an account, or purchase digital streaming products.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. Information We Collect</h2>
        <p style="margin:0">When you register an account, contact support, or complete a checkout, we may collect your name, email address, streaming platform profile details (only if you choose to add them), and order history (items purchased, transaction references, and fulfillment status). We do <strong>not</strong> store credit card numbers, CVVs, or UPI PINs on our servers.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. Payments &amp; Merchant of Record</h2>
        <p style="margin:0">Online orders are processed securely by our Merchant of Record payment partner (Dodo Payments) or third-party marketplaces where you choose to check out (such as Etsy). Payment providers collect billing, tax, and payment method details directly under their own privacy policies to process your transaction, calculate VAT/sales tax, and prevent fraud.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Cookies, Sessions &amp; Analytics</h2>
        <p style="margin:0">We use essential, HTTP-only session cookies to keep signed-in users logged in and preserve basic referral tags (e.g., <code>utm_source</code>) so we know which catalog channels work best. We do not sell personal data or run invasive cross-site ad trackers.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">4. How We Use &amp; Store Data</h2>
        <p style="margin:0">Your data is stored on encrypted cloud database infrastructure (MongoDB Atlas) and file delivery storage (Cloudflare R2) strictly to deliver digital downloads, save your wishlist and owned library, provide setup support, maintain account security logs, and send product update notices you opt into.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">5. Your Rights &amp; Data Deletion</h2>
        <p style="margin:0">You may view, update, or request deletion of your account and personal information anytime by emailing <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a>. Transaction records required for tax or legal accounting may be retained as required by law.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/terms/">Terms of Service</a>
        <a class="btn btn-outline" href="/contact/">Contact Support</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildTermsPage(site, domain) {
  const canonical = `${domain}/terms/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Terms of Service | ${site.brand_name}`,
      description: `Terms of Service governing digital products, StreamElements widgets, overlays, accounts, and purchases from ${site.brand_name}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'terms', title: 'Terms of Service' }),
      domain,
    }) +
    renderHeader(site, '/terms/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Terms of Service</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Legal · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Terms of Service</h1>
      <p style="margin:0;color:var(--ink-soft)">By accessing ${esc(domain)} or purchasing any digital product from ${esc(site.brand_name)}, you agree to the following terms.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. Digital Products &amp; Delivery</h2>
        <p style="margin:0">All ${esc(site.brand_name)} items (stream pets, stream villages, avatar armies, chat widgets, overlays, and creator bundles) are <strong>digital downloads and StreamElements overlay configurations</strong>. No physical items are shipped. Delivery occurs digitally via 1-click StreamElements share links, Setup Hub guides, and/or downloadable ZIP packs after verified payment.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. Pricing, Taxes &amp; Billing</h2>
        <p style="margin:0">Prices are displayed in USD (with approximate INR estimates for Indian customers). Applicable VAT, GST, or sales taxes are calculated automatically at checkout by our Merchant of Record payment processor (Dodo Payments). Optional recurring memberships (such as ${esc(site.brand_name)} Club) renew monthly until canceled via your self-service billing portal or support.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Creator License &amp; Intellectual Property</h2>
        <p style="margin:0">Upon purchase, you receive a non-exclusive, non-transferable license to use the product on your personal and monetized streaming channels (Twitch, YouTube Live, Kick, TikTok LIVE, VODs, and clips). You may not resell, redistribute, sublicense, leak source files, or claim ownership of ${esc(site.brand_name)} artwork, code, or designs. See our full <a href="/license/" style="text-decoration:underline;color:var(--ink)">License &amp; Image Rights</a> page.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">4. Third-Party Platform Compatibility</h2>
        <p style="margin:0">Our widgets run inside third-party services such as StreamElements, OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio. ${esc(site.brand_name)} is not affiliated with or endorsed by those platforms. We provide free compatibility updates whenever practical for supported releases.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">5. Refunds &amp; Support</h2>
        <p style="margin:0">Please review our <a href="/refunds/" style="text-decoration:underline;color:var(--ink)">Refund &amp; Cancellation Policy</a> before ordering. For technical assistance or account questions, contact <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a>.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/refunds/">Refund Policy</a>
        <a class="btn btn-outline" href="/license/">License &amp; Rights</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildRefundsPage(site, domain) {
  const canonical = `${domain}/refunds/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Refund & Cancellation Policy | ${site.brand_name}`,
      description: `Refund, replacement, and subscription cancellation policy for digital products purchased from ${site.brand_name}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'refunds', title: 'Refund & Cancellation Policy' }),
      domain,
    }) +
    renderHeader(site, '/refunds/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Refund &amp; Cancellation Policy</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Buyer Protection · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Refund &amp; Cancellation Policy</h1>
      <p style="margin:0;color:var(--ink-soft)">Because ${esc(site.brand_name)} sells instant-access digital files and StreamElements widget setups, purchases cannot be "returned" like physical goods once accessed — however, we stand behind every product and fix genuine issues fast.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. One-Time Digital Downloads</h2>
        <p style="margin:0">Once a digital product download link or 1-click StreamElements install link has been accessed, orders are generally non-refundable. We provide live interactive previews on product pages so you can test features before purchasing.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. When We Issue a Full Refund or Fix</h2>
        <p style="margin:0">Contact us within <strong>14 days of purchase</strong> if you experienced any of the following:</p>
        <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
          <li><strong>Duplicate accidental charge</strong> for the same product on the same account.</li>
          <li><strong>Corrupted, missing, or non-functional files</strong> that our team cannot resolve within 72 hours of your support request.</li>
          <li><strong>Unauthorized transaction</strong> reported promptly to our payment processor and support email.</li>
        </ul>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Optional Subscriptions (${esc(site.brand_name)} Club)</h2>
        <p style="margin:0">Subscriptions can be canceled anytime with zero cancellation fees directly from <strong>Profile → Manage Billing Portal</strong> (or by emailing us before your next renewal date). After canceling, you retain access through the end of your current paid billing period.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">4. How to Request Help</h2>
        <p style="margin:0">Email <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a> with your order reference, purchase email, and a quick description or screenshot of the issue. Approved refunds are processed back to your original payment method via Dodo Payments (typically 5–10 business days depending on your bank).</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/contact/">Contact Support</a>
        <a class="btn btn-outline" href="/">Browse Catalog</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildContactPage(site, domain) {
  const canonical = `${domain}/contact/`;
  return (
    renderHead({
      site,
      title: `Contact & Support | ${site.brand_name}`,
      description: `Get setup help, order support, or licensing assistance from the ${site.brand_name} team.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'contact', title: 'Contact & Support' }),
      domain,
    }) +
    renderHeader(site, '/contact/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Contact &amp; Support</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Support · Response within 24–48 hours</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Contact ${esc(site.brand_name)}</h1>
      <p style="margin:0;color:var(--ink-soft)">Need help installing a widget in StreamElements, customizing settings inside OBS/Streamlabs/TikTok LIVE Studio/Meld Studio, checking an order, or asking about a license? Reach out anytime.</p>
      <div class="feature-grid" style="width:100%">
        <div class="feature-card">
          <h3>Email Support</h3>
          <p style="margin:0 0 10px;color:var(--ink-soft);font-size:.9rem">Orders, refunds, setup troubleshooting, bug reports, and licensing inquiries.</p>
          <a class="btn btn-dark btn-sm" href="mailto:${esc(site.support_email)}">${esc(site.support_email)}</a>
        </div>
        <div class="feature-card">
          <h3>Setup Guides &amp; Storefronts</h3>
          <p style="margin:0 0 10px;color:var(--ink-soft);font-size:.9rem">Already purchased? Jump into your step-by-step Setup Hub or browse our verified shop links.</p>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <a class="btn btn-outline btn-sm" href="/p/clover/setup/">Setup Hub Example</a>
            ${site.social?.etsy_shop ? `<a class="btn btn-soft btn-sm" href="${esc(safeHref(site.social.etsy_shop))}" target="_blank" rel="noopener noreferrer">Etsy Shop</a>` : ''}
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:.86rem;color:var(--ink-soft)">
        <a href="/privacy/" style="text-decoration:underline">Privacy Policy</a>
        <a href="/terms/" style="text-decoration:underline">Terms of Service</a>
        <a href="/refunds/" style="text-decoration:underline">Refund Policy</a>
        <a href="/license/" style="text-decoration:underline">License &amp; Image Rights</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildRobotsTxt(domain) {
  return `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/
Disallow: /login/
Disallow: /profile/

User-agent: Googlebot-Image
Allow: /
Disallow: /admin/
Disallow: /api/

User-agent: Pinterestbot
Allow: /
Disallow: /admin/
Disallow: /api/

Sitemap: ${domain}/sitemap.xml
Sitemap: ${domain}/image-sitemap.xml
Sitemap: ${domain}/video-sitemap.xml
Sitemap: ${domain}/icons/sitemap.xml
Sitemap: ${domain}/icons/image-sitemap.xml
Sitemap: ${domain}/icons/video-sitemap.xml
`;
}

export function build404(site, domain) {
  return (
    renderHead({
      site,
      title: `Page Not Found | ${site.brand_name}`,
      description: `Oops! That ${site.brand_name} page wandered off.`,
      canonical: `${domain}/404.html`,
      ogImage: `${domain}/favicon.svg`,
      robots: 'noindex, nofollow',
      domain,
    }) +
    renderHeader(site, '/404') +
    `
  <main class="container" style="padding:84px 20px;text-align:center">
    <h1 style="font-size:2.4rem">Page not found</h1>
    <p style="color:var(--ink-soft);margin:10px 0 24px">That link may have moved — browse all ${esc(site.brand_name)} products below.</p>
    <a class="btn btn-dark" href="/">Back to Catalog</a>
  </main>` +
    renderFooter(site)
  );
}

/**
 * Main exported build function — rebuilds /dist from /catalog and /public cleanly.
 */
export function buildSite({
  rootDir = DEFAULT_ROOT,
  domain: domainOverride,
  mediaBaseUrl: mediaBaseOverride,
  skipLocalMedia: skipLocalMediaOverride,
  cfImageTransforms: cfTransformsOverride,
  logger = console,
} = {}) {
  const catalogDir = path.join(rootDir, 'catalog');
  const publicDir = path.join(rootDir, 'public');
  const assetsDir = path.join(rootDir, 'assets');
  const distDir = path.join(rootDir, 'dist');
  const sitePath = path.join(rootDir, 'site.config.json');

  const site = JSON.parse(fs.readFileSync(sitePath, 'utf8'));
  const domain = (domainOverride || site.domain).replace(/\/$/, '');
  const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
  const mediaBaseUrl = String(
    mediaBaseOverride ?? process.env.STREAMMOCHI_MEDIA_BASE_URL ?? site.media?.r2_public_base_url ?? '',
  )
    .trim()
    .replace(/\/+$/, '');
  const skipLocalMedia = Boolean(
    mediaBaseUrl && (skipLocalMediaOverride ?? process.env.STREAMMOCHI_SKIP_LOCAL_MEDIA === '1'),
  );
  const today = new Date().toISOString().slice(0, 10);

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  copyDirRecursive(publicDir, distDir, { skipMedia: skipLocalMedia });
  copyDirRecursive(assetsDir, path.join(distDir, 'assets'));

  const rawCatalog = loadCatalog(catalogDir, site);
  if (rawCatalog.length === 0) {
    throw new Error(`No product JSON files found in ${catalogDir}.`);
  }

  // Enrich each product with resolved local or Cloudflare R2 media URLs (+ edge Transform srcset)
  const catalog = enrichCatalog(rawCatalog, site, {
    publicDir,
    domain,
    mediaBaseUrl,
    r2Prefix,
    cfImageTransforms: cfTransformsOverride,
  });

  // Homepage
  fs.writeFileSync(path.join(distDir, 'index.html'), buildHomepage(site, domain, catalog), 'utf8');

  // Category SEO pages
  for (const cat of site.categories || []) {
    const catDir = path.join(distDir, cat.id);
    fs.mkdirSync(catDir, { recursive: true });
    fs.writeFileSync(path.join(catDir, 'index.html'), buildCategoryPage(site, domain, cat, catalog), 'utf8');
  }

  // Product pages, setup hubs, and live demos under /p/<slug>/
  let totalSlides = 0;
  for (const item of catalog) {
    const prodDir = path.join(distDir, 'p', item.slug);
    const setupDir = path.join(prodDir, 'setup');
    fs.mkdirSync(setupDir, { recursive: true });

    fs.writeFileSync(path.join(prodDir, 'index.html'), buildProductPage(site, domain, item, catalog), 'utf8');
    fs.writeFileSync(path.join(setupDir, 'index.html'), buildSetupPage(site, domain, item, catalog), 'utf8');

    // Preserve uploaded/custom public/p/<slug>/demo.html verbatim!
    if (!item.customDemo && item.hasDemo) {
      fs.writeFileSync(path.join(prodDir, 'demo.html'), buildDemoHtml(item), 'utf8');
    }

    totalSlides += item.slides.length;
  }

  // Legal/trust pages, product feeds, sitemaps, robots.txt & 404
  for (const [slug, html] of [
    ['license', buildLicensePage(site, domain)],
    ['privacy', buildPrivacyPage(site, domain)],
    ['terms', buildTermsPage(site, domain)],
    ['refunds', buildRefundsPage(site, domain)],
    ['contact', buildContactPage(site, domain)],
  ]) {
    fs.mkdirSync(path.join(distDir, slug), { recursive: true });
    fs.writeFileSync(path.join(distDir, slug, 'index.html'), html, 'utf8');
  }
  // Isolated Icons sub-branch (/icons/, /icons/browse/, /icons/<slug>/, /icons/icon/<slug>/)
  const iconCatalogDir = path.join(rootDir, 'icon_catalog');
  const singleIconCatalogDir = path.join(rootDir, 'single_icons_catalog');
  const rawIcons = fs.existsSync(iconCatalogDir)
    ? fs.readdirSync(iconCatalogDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(iconCatalogDir, f), 'utf8')))
    : [];
  const rawSingleIcons = fs.existsSync(singleIconCatalogDir)
    ? fs.readdirSync(singleIconCatalogDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(singleIconCatalogDir, f), 'utf8')))
    : [];
  const iconPacks = enrichIconPacks(rawIcons, site, { domain, mediaBaseUrl, r2Prefix, cfImageTransforms: cfTransformsOverride });
  const singleIcons = enrichSingleIcons(rawSingleIcons, site, { domain, mediaBaseUrl, r2Prefix });
  const iconsDistDir = path.join(distDir, 'icons');
  const browseDistDir = path.join(iconsDistDir, 'browse');
  fs.mkdirSync(browseDistDir, { recursive: true });
  fs.writeFileSync(path.join(iconsDistDir, 'index.html'), buildIconsHubPage(site, domain, iconPacks), 'utf8');
  fs.writeFileSync(path.join(browseDistDir, 'index.html'), buildSingleIconsListingPage(site, domain, singleIcons), 'utf8');
  for (const pack of iconPacks) {
    const pDir = path.join(iconsDistDir, pack.slug);
    const sDir = path.join(pDir, 'setup');
    fs.mkdirSync(sDir, { recursive: true });
    fs.writeFileSync(path.join(pDir, 'index.html'), buildIconPackPage(site, domain, pack, iconPacks), 'utf8');
    fs.writeFileSync(path.join(sDir, 'index.html'), buildIconSetupPage(site, domain, pack, iconPacks), 'utf8');
    totalSlides += pack.slides.length;
  }
  for (const ic of singleIcons) {
    const icDir = path.join(iconsDistDir, 'icon', ic.slug);
    fs.mkdirSync(icDir, { recursive: true });
    const parentPack = iconPacks.find((p) => p.slug === ic.pack_slug) || null;
    fs.writeFileSync(path.join(icDir, 'index.html'), buildSingleIconPage(site, domain, ic, parentPack, singleIcons), 'utf8');
  }
  fs.writeFileSync(path.join(iconsDistDir, 'sitemap.xml'), buildIconsSitemapXml(domain, iconPacks, singleIcons, today), 'utf8');
  fs.writeFileSync(path.join(iconsDistDir, 'image-sitemap.xml'), buildIconsImageSitemapXml(domain, iconPacks, singleIcons), 'utf8');
  fs.writeFileSync(path.join(iconsDistDir, 'video-sitemap.xml'), buildIconsVideoSitemapXml(site, domain, iconPacks, today), 'utf8');

  // Main Streamochi feeds & sitemaps (strictly streaming products ONLY — zero icon interference!)
  fs.mkdirSync(path.join(distDir, 'feeds'), { recursive: true });
  fs.writeFileSync(path.join(distDir, 'feeds', 'google-merchant.xml'), buildGoogleMerchantFeedXml(site, domain, catalog), 'utf8');
  fs.writeFileSync(path.join(distDir, 'feeds', 'pinterest-catalog.xml'), buildPinterestCatalogFeedXml(site, domain, catalog), 'utf8');
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), buildSitemapXml(site, domain, catalog, today), 'utf8');
  fs.writeFileSync(path.join(distDir, 'image-sitemap.xml'), buildImageSitemapXml(domain, catalog), 'utf8');
  fs.writeFileSync(path.join(distDir, 'video-sitemap.xml'), buildVideoSitemapXml(site, domain, catalog, today), 'utf8');
  fs.writeFileSync(path.join(distDir, 'robots.txt'), buildRobotsTxt(domain), 'utf8');
  fs.writeFileSync(path.join(distDir, '404.html'), build404(site, domain), 'utf8');

  const summary = {
    products: catalog.length,
    categories: (site.categories || []).length,
    pages: 6 + (site.categories || []).length + catalog.length * 2,
    slides: totalSlides,
  };
  if (logger && typeof logger.log === 'function') {
    logger.log(
      `[${site.brand_name}] Built ${summary.products} products across ${summary.categories} categories (${summary.pages} HTML pages, ${summary.slides} SEO slide images) into /dist`,
    );
  }
  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(THIS_FILE)) {
  loadDotEnv(DEFAULT_ROOT);
  buildSite();
}
