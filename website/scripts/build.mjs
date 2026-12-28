/**
 * StreamMochi v2.0 Static Jamstack Generator (zero external dependencies).
 *
 * Reads /site.config.json and every JSON file in /catalog/*.json, then builds /dist:
 *  - /index.html                   Homepage with category filter pills & featured catalog
 *  - /<category>/index.html        Auto-generated SEO category landing pages
 *  - /p/<slug>/index.html          Generalized product page (JSON-LD Product + ImageObject[])
 *  - /p/<slug>/setup/index.html    Post-Purchase Setup Hub (strictly Etsy-policy compliant)
 *  - /p/<slug>/preview.mp4         Optional promo video (copied from public/p/<slug>/preview.mp4)
 *  - /sitemap.xml                  Home + categories + product + setup pages
 *  - /image-sitemap.xml            All keyword-named showcase slides for Google Images
 *  - /robots.txt & /404.html
 *
 * Exports buildSite({ rootDir, domain, logger }) for reuse by scripts/serve.mjs and tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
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
  buildFaqPageJsonLd,
  buildGoogleMerchantFeedXml,
  buildPinterestCatalogFeedXml,
  buildVideoSitemapXml,
} from './lib/seo.mjs';
import { buildCfVariantList } from './lib/mediaSeo.mjs';

export { buildGoogleMerchantFeedXml, buildPinterestCatalogFeedXml, buildVideoSitemapXml };

const THIS_FILE = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(THIS_FILE), '..');
const assetHashCache = new Map();

/**
 * Appends a short SHA-256 content hash (`?v=<8hex>`) to local CSS/JS assets so
 * Cloudflare and browsers immediately load updated bundles after every deploy.
 */
function versionedAssetUrl(webPath) {
  const rel = webPath.replace(/^\/+/, '');
  const fullPath = path.join(DEFAULT_ROOT, rel);
  try {
    const stat = fs.statSync(fullPath);
    const sig = `${stat.size}:${stat.mtimeMs}`;
    const cached = assetHashCache.get(rel);
    if (cached && cached.sig === sig) return `${webPath}?v=${cached.hash}`;
    const hash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex').slice(0, 8);
    assetHashCache.set(rel, { sig, hash });
    return `${webPath}?v=${hash}`;
  } catch {
    return webPath;
  }
}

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

const FAQ_HEADING_RE =
  /^(?:#{1,4}\s*|\*\*\s*)?(?:frequently\s+asked\s+questions(?:\s*\(faq\))?|faqs?|buyer\s+questions)(?:\s*:|\s*\*\*)?$/i;

const FAQ_TOPIC_RULES = [
  ['setup_code', /\b(edit html|html,\s*css|no-code|without coding|need to code)\b/i],
  ['platforms', /\b(obs studio|streamlabs|tiktok live|meld studio|twitch.*youtube.*kick)\b/i],
  ['subscription', /\b(monthly|subscription|hosting fees)\b/i],
  ['performance', /\b(slow down|stream fps|performance|cpu)\b/i],
  ['updates', /\b(future updates|free updates)\b/i],
];

function detectFaqTopic(question) {
  for (const [topic, re] of FAQ_TOPIC_RULES) {
    if (re.test(String(question || ''))) return topic;
  }
  return null;
}

/**
 * Extracts any embedded FAQ section (e.g. `FREQUENTLY ASKED QUESTIONS (FAQ)` or `## FAQ`)
 * out of `seo.description_markdown` so FAQs render once in `#faq` instead of doubling inside `#features`.
 */
export function splitDescriptionAndFaqs(md) {
  const raw = String(md ?? '').replace(/\r\n/g, '\n');
  if (!raw.trim()) return { description: '', faqs: [] };

  const lines = raw.split('\n');
  let faqStart = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (FAQ_HEADING_RE.test(lines[i].trim())) {
      faqStart = i;
      break;
    }
  }
  if (faqStart === -1) return { description: raw.trim(), faqs: [] };

  const beforeLines = lines.slice(0, faqStart);
  const afterLines = [];
  const faqLines = [];
  let inFaq = true;

  for (let i = faqStart + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const isNextSection =
      faqLines.length > 0 &&
      ((/^#{1,2}\s+\S/.test(trimmed) && !FAQ_HEADING_RE.test(trimmed)) ||
        (/^[A-Z0-9][A-Z0-9 &/()-]{4,}$/.test(trimmed) && !/^Q\s*:|^A\s*:/.test(trimmed)));
    if (inFaq && isNextSection) {
      inFaq = false;
    }
    if (inFaq) faqLines.push(lines[i]);
    else afterLines.push(lines[i]);
  }

  const parsedFaqs = [];
  let current = null;
  for (const line of faqLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const qMatch = trimmed.match(/^(?:\*\*|###\s*)?Q\s*:\s*(?:\*\*)?\s*(.+)$/i);
    if (qMatch) {
      if (current && current.q && current.a) parsedFaqs.push(current);
      current = { q: qMatch[1].replace(/\*\*$/g, '').trim(), a: '' };
      continue;
    }
    const aMatch = trimmed.match(/^(?:\*\*)?A\s*:\s*(?:\*\*)?\s*(.+)$/i);
    if (aMatch && current) {
      const cleaned = aMatch[1].replace(/\*\*$/g, '').trim();
      current.a = current.a ? `${current.a} ${cleaned}` : cleaned;
      continue;
    }
    if (current) {
      current.a = current.a ? `${current.a} ${trimmed}` : trimmed;
    }
  }
  if (current && current.q && current.a) parsedFaqs.push(current);

  if (parsedFaqs.length === 0) {
    return { description: raw.trim(), faqs: [] };
  }

  const keptDescription = [...beforeLines, ...(afterLines.length ? ['', ...afterLines] : [])]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { description: keptDescription, faqs: parsedFaqs };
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
          caption: String(v.caption || `${raw.name} preview clip`),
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
    return { ...item, slides: resolvedSlides, resolvedVideos, hasVideo, videoUrl };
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
  <link rel="stylesheet" href="${versionedAssetUrl('/assets/css/style.css')}">
  ${jsonLd ? `<script type="application/ld+json">${safeJsonScript(jsonLd)}</script>` : ''}
  ${extraJsonLd ? `<script type="application/ld+json">${safeJsonScript(extraJsonLd)}</script>` : ''}
</head>`;
}

function renderStoreNotice(site) {
  const notice = site?.store_notice;
  if (!notice || notice.enabled !== true || !String(notice.message || '').trim()) return '';
  const label = String(notice.label || 'Notice').trim();
  return `
  <div class="store-notice-bar" role="status" aria-live="polite">
    <div class="container store-notice-inner">
      <span class="store-notice-pill">${esc(label)}</span>
      <span class="store-notice-text">${esc(notice.message)}</span>
    </div>
  </div>`;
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
        <a href="/faq/" ${currentPath.startsWith('/faq/') ? 'aria-current="page"' : ''} class="hide-xs">Help &amp; FAQ</a>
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
  const year = new Date().getUTCFullYear();
  const etsyUrl = safeHref(site.social?.etsy_shop || '', '');
  const pinUrl = safeHref(site.social?.pinterest || '', '');
  const dribbbleUrl = safeHref(site.social?.dribbble || '', '');
  return `
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand-col">
          <a class="brand" href="/" data-track-utm="true">
            <img class="brand-mark" src="/favicon.svg" alt="" width="30" height="30">
            <span>${esc(site.brand_name)}</span>
          </a>
          <p class="footer-tagline">Cozy, chat-reactive StreamElements pets, villages, avatar armies, chat widgets, and overlay packs — zero coding or external hosting.</p>
          <a class="footer-email" href="mailto:${esc(site.support_email)}">${esc(site.support_email)}</a>
          ${
            etsyUrl || pinUrl || dribbbleUrl
              ? `<div class="footer-socials">
            ${etsyUrl ? `<a href="${esc(etsyUrl)}" target="_blank" rel="noopener noreferrer">Etsy Shop</a>` : ''}
            ${pinUrl ? `<a href="${esc(pinUrl)}" target="_blank" rel="noopener noreferrer">Pinterest</a>` : ''}
            ${dribbbleUrl ? `<a href="${esc(dribbbleUrl)}" target="_blank" rel="noopener noreferrer">Dribbble</a>` : ''}
          </div>`
              : ''
          }
        </div>
        <nav class="footer-col" aria-label="Shop categories">
          <h2 class="footer-heading">Shop</h2>
          <a href="/" data-track-utm="true">Full Catalog</a>
          ${(site.categories || [])
            .map((c) => `<a href="/${esc(c.id)}/" data-track-utm="true">${esc(c.label)}</a>`)
            .join('\n          ')}
        </nav>
        <nav class="footer-col" aria-label="Company and help">
          <h2 class="footer-heading">Help &amp; Info</h2>
          <a href="/about/">About Us</a>
          <a href="/faq/">Help &amp; FAQ</a>
          <a href="/contact/">Contact Us</a>
          <a href="/shipping/">Digital Delivery</a>
          <a href="/profile/?tab=library">Orders &amp; Library</a>
          <a href="/sitemap.xml">Sitemap</a>
        </nav>
        <nav class="footer-col" aria-label="Legal and policies">
          <h2 class="footer-heading">Legal &amp; Policies</h2>
          <a href="/privacy/">Privacy Policy</a>
          <a href="/terms/">Terms &amp; Conditions</a>
          <a href="/refunds/">Refund Policy</a>
          <a href="/license/">License &amp; Rights</a>
          <a href="/dmca/">DMCA Policy</a>
          <a href="/cookies/">Cookie Policy</a>
          <a href="/disclaimer/">Disclaimer</a>
        </nav>
      </div>
      <div class="footer-bottom">
        <span>&copy; ${year} ${esc(site.brand_name)}. All rights reserved.</span>
        <span>Instant digital downloads · Runs free on StreamElements · Works with Twitch, YouTube Live &amp; Kick</span>
      </div>
    </div>
  </footer>
  <script src="${versionedAssetUrl('/assets/js/site.js')}" defer></script>
  ${includeCheckout ? `<script src="${versionedAssetUrl('/assets/js/checkout.js')}" defer></script>` : ''}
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
        </div>
        <div class="product-card-cta">
          <a class="btn btn-dark btn-sm" style="width:100%" href="/p/${esc(item.slug)}/" data-track-utm="true">
            View Details
          </a>
        </div>
      </div>
    </article>`;
}

function renderModals() {
  return `
  <dialog id="lightbox-dialog" class="sm-modal lightbox" closedby="any" aria-label="Slide preview">
    <div class="modal-bar">
      <strong>Showcase Slide</strong>
      <button type="button" class="btn btn-outline btn-sm" data-close-dialog>Close</button>
    </div>
    <img id="lightbox-img" class="lightbox-img" src="" alt="">
    <div id="lightbox-cap" class="lightbox-cap"></div>
  </dialog>

  <dialog id="addon-quickview-dialog" class="sm-modal quickview-modal" closedby="any" aria-labelledby="quickview-title">
    <div class="modal-bar quickview-bar">
      <div class="quickview-bar-meta">
        <span class="chip" id="qv-category">Add-on</span>
        <span class="chip mint" id="qv-discount-badge" hidden></span>
      </div>
      <form method="dialog">
        <button type="submit" class="btn btn-outline btn-sm" aria-label="Close quick view">Close ×</button>
      </form>
    </div>
    <div class="quickview-body">
      <div class="quickview-media">
        <div class="qv-stage">
          <img id="qv-img" src="" alt="" width="800" height="800">
          <button type="button" class="qv-nav qv-prev" id="qv-prev" aria-label="Previous image" hidden>‹</button>
          <button type="button" class="qv-nav qv-next" id="qv-next" aria-label="Next image" hidden>›</button>
          <span class="qv-counter" id="qv-counter" hidden>1 / 1</span>
        </div>
        <div class="qv-thumbs" id="qv-thumbs" hidden></div>
      </div>
      <div class="quickview-info">
        <h1 id="quickview-title" class="qv-title">Loading…</h1>
        <p id="qv-subtitle" class="qv-subtitle" hidden></p>
        <div class="qv-price-row">
          <strong id="qv-price-now" class="qv-price-now"></strong>
          <del id="qv-price-was" class="qv-price-was" hidden></del>
          <span id="qv-price-inr" class="qv-price-inr" hidden></span>
        </div>
        <p id="qv-reason" class="qv-reason" hidden></p>
        <p id="qv-desc" class="qv-desc"></p>
        <p id="qv-status" class="qv-status" role="status" hidden></p>
        <div class="qv-highlights" id="qv-highlights" hidden></div>
        <ul class="qv-bullets" id="qv-bullets" hidden></ul>
        <div class="qv-compat" id="qv-compat" hidden></div>
      </div>
    </div>
    <div class="quickview-actions">
      <button type="button" class="btn btn-strawberry" id="qv-toggle-bundle">Add to Bundle</button>
      <a class="btn btn-outline" id="qv-full-link" href="#" data-track-utm="true" hidden>Open Full Page →</a>
    </div>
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
        <a class="btn btn-outline btn-lg" href="/stream-pets/" data-track-utm="true">Browse Stream Pets</a>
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
          <p id="catalog-status">Showing all ${items.length} products across ${(site.categories || []).length} categories. Click any card for showcase slides, preview videos, and details.</p>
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
          <h3>Preview slides &amp; videos</h3>
          <p style="margin:6px 0 0;color:var(--ink-soft);font-size:.9rem">Inspect full showcase slides, specs, and motion clips for pets, villages, chat widgets, and scenes before you checkout.</p>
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

  const ordered = [...imgs];
  // 1st uploaded video strictly at 2nd position (index 1)
  if (vids[0]) ordered.splice(Math.min(1, ordered.length), 0, vids[0]);
  // 2nd uploaded video strictly at 5th position (index 4)
  if (vids[1]) ordered.splice(Math.min(4, ordered.length), 0, vids[1]);
  for (let i = 2; i < vids.length; i += 1) ordered.push(vids[i]);
  return ordered;
}

export function buildProductPage(site, domain, item, allItems) {
  const cat = getCategoryMeta(site, item.category);
  const hero = item.slides[0];
  const heroRel = hero ? hero.resolvedUrl : '/favicon.svg';
  const heroUrl = hero ? hero.absoluteUrl : `${domain}/favicon.svg`;
  const canonical = `${domain}/p/${item.slug}/`;
  const cluster = computeVisualCluster(item, allItems, { maxCount: 6 });
  const related = cluster.related.map((r) => r.product);
  const seeAlso = related.slice(0, 3).map((r) => `${domain}/p/${r.slug}/`);
  const hasPetFeatures =
    item.features &&
    (item.features.outfits || item.features.animations || item.features.expressions || item.features.gags);

  const { description: cleanDescriptionMd, faqs: productFaqs } = splitDescriptionAndFaqs(
    item.seo.description_markdown,
  );
  const defaultFaqs = [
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
  const seenQuestions = new Set();
  const seenTopics = new Set();
  const faqs = [];
  for (const f of [...productFaqs, ...defaultFaqs]) {
    const qKey = String(f.q || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!qKey || seenQuestions.has(qKey)) continue;
    const topic = detectFaqTopic(f.q);
    if (topic && seenTopics.has(topic)) continue;
    seenQuestions.add(qKey);
    if (topic) seenTopics.add(topic);
    faqs.push(f);
  }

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
    renderStoreNotice(site) +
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
          </div>

          <p class="visually-hidden" role="status" aria-live="polite" data-carousel-status></p>

          ${
            heroTotal > 1
              ? `<nav class="hero-thumbs" aria-label="Choose a slide" data-carousel-markers>
            ${heroItems
              .map((entry, idx) =>
                entry.kind === 'video'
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
      </div>

      <div class="product-info">
        <div class="chip-row">
          <a class="chip" href="/${esc(cat.id)}/" data-track-utm="true">${esc(cat.label)}</a>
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
          ${
            item.etsy_url
              ? `<div class="cta-row-2 single">
            <a class="btn btn-outline" href="${esc(item.etsy_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">
              Buy on Etsy
            </a>
          </div>`
              : ''
          }
          <div class="upi-note">
            ${
              item.india_upi_url
                ? `Paying from India? <a href="${esc(item.india_upi_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Use India UPI checkout</a> · `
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
            .map((a) => {
              const catLabel = a.source === 'manual' ? 'Curated Add-on' : getCategoryMeta(site, a.category).label;
              const buyUrl = a.buy_url || a.url || primaryBuyHref;
              return `<div class="addon-row" data-addon-row="${esc(a.id)}">
            <input
              type="checkbox"
              class="addon-checkbox"
              id="addon-${esc(a.id)}"
              data-addon-slug="${esc(a.slug || '')}"
              data-addon-price="${Number(a.price_usd).toFixed(2)}"
              data-addon-discounted="${Number(a.addon_price_usd).toFixed(2)}"
              data-addon-title="${esc(a.title)}"
              data-addon-buy="${esc(buyUrl)}"
            >
            <label class="addon-row-main" for="addon-${esc(a.id)}">
              <img class="addon-thumb" src="${esc(a.image_url)}" alt="${esc(`${a.title} — matching ${getCategoryMeta(site, a.category).label} add-on`)}" width="76" height="76" loading="lazy" decoding="async">
              <span class="addon-meta">
                <span class="addon-badges">
                  <span class="chip ${a.source === 'manual' ? 'berry' : ''}">${esc(catLabel)}</span>
                  ${a.discount_badge ? `<span class="chip mint">${esc(a.discount_badge)}</span>` : ''}
                </span>
                <strong>${esc(a.title)}</strong>
                <span class="addon-reason">${esc(a.reason)}</span>
              </span>
            </label>
            <div class="addon-side">
              <div class="addon-price">
                ${Number(a.addon_price_usd) < Number(a.price_usd) ? `<del>$${Number(a.price_usd).toFixed(2)}</del>` : ''}
                <strong>$${Number(a.addon_price_usd).toFixed(2)}</strong>
              </div>
              <button
                type="button"
                class="addon-view-btn"
                data-addon-quickview
                data-addon-id="${esc(a.id)}"
                data-addon-slug="${esc(a.slug || '')}"
                data-addon-title="${esc(a.title)}"
                data-addon-cat="${esc(catLabel)}"
                data-addon-badge="${esc(a.discount_badge || '')}"
                data-addon-reason="${esc(a.reason || '')}"
                data-addon-price="${Number(a.price_usd).toFixed(2)}"
                data-addon-discounted="${Number(a.addon_price_usd).toFixed(2)}"
                data-addon-img="${esc(a.image_url || '')}"
                data-addon-url="${esc(a.url || '')}"
                data-addon-buy="${esc(buyUrl)}"
                aria-label="Quick view details for ${esc(a.title)}"
              >View details</button>
            </div>
          </div>`;
            })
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
      cleanDescriptionMd || hasPetFeatures
        ? `<section class="section" id="features">
      <div class="section-head">
        <div>
          <h2>Details &amp; what's included</h2>
          <p>Designed for Twitch, YouTube Live, and Kick creators using StreamElements, OBS Studio, Streamlabs, TikTok LIVE Studio, or Meld Studio.</p>
        </div>
      </div>

      ${
        cleanDescriptionMd
          ? `<div class="prose-card prose">${renderSafeMarkdown(cleanDescriptionMd)}</div>`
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
 * STRICT Etsy Policy Guardrail: onboarding, updates, and brand discovery only.
 * Never add "buy cheaper off Etsy" or fee-avoidance copy.
 */
export function buildSetupPage(site, domain, item, allItems) {
  const cat = getCategoryMeta(site, item.category);
  const hero = item.slides[0];
  const heroUrl = hero ? hero.absoluteUrl : `${domain}/favicon.svg`;
  const canonical = `${domain}/p/${item.slug}/setup/`;
  const related = selectRelated(item, allItems, 6);

  return (
    renderHead({
      site,
      title: `${item.name} Setup Hub — Quick StreamElements Install Guide | ${site.brand_name}`,
      description: `Thank you for picking up ${item.name}! Follow this quick guide to install in StreamElements, access backup files, and go live on OBS, Streamlabs, TikTok LIVE Studio, or Meld Studio.`,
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
      <div
        id="setup-delivery-panel"
        class="setup-delivery-panel"
        data-setup-slug="${esc(item.slug)}"
        data-setup-name="${esc(item.name)}"
        data-has-se="${item.streamelements_share_url ? '1' : '0'}"
        data-has-zip="${item.drive_zip_url || item.private_zip_storage ? '1' : '0'}"
      >
        <p class="setup-delivery-note" id="setup-delivery-msg">
          Purchased on ${esc(site.brand_name)}? Sign in to unlock your 1-click StreamElements install link and downloadable files. Purchased on Etsy? Use the direct install link inside your Etsy Download PDF and follow the 3-step guide below.
        </p>
        <div class="setup-delivery-actions" id="setup-delivery-actions">
          <a class="btn btn-dark btn-lg" href="/login/?next=${encodeURIComponent(`/p/${item.slug}/setup/`)}">Sign In to Unlock Install Link</a>
          <a class="btn btn-outline btn-lg" href="/profile/?tab=library">View My Orders</a>
          <a class="btn btn-soft btn-lg" href="#manual-install">Manual Setup Steps</a>
        </div>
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
    { loc: `${domain}/about/`, priority: '0.4', lastmod: newestOverall },
    { loc: `${domain}/faq/`, priority: '0.5', lastmod: newestOverall },
    { loc: `${domain}/shipping/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/license/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/privacy/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/terms/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/refunds/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/dmca/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/cookies/`, priority: '0.3', lastmod: newestOverall },
    { loc: `${domain}/disclaimer/`, priority: '0.3', lastmod: newestOverall },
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
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${withSlides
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
  .join('\n')}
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
        <li><span class="check-icon" aria-hidden="true">✓</span><span><strong>Showcase &amp; preview images:</strong> All product gallery slides, preview clips, artwork, and showcase layouts displayed on ${esc(site.brand_name)} remain the copyright of ${esc(site.brand_name)}.</span></li>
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
        <p style="margin:0">Once a digital product download link or 1-click StreamElements install link has been accessed, orders are generally non-refundable. We provide detailed showcase slides, specs, and preview clips on product pages so you can inspect every feature before purchasing.</p>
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
            <a class="btn btn-outline btn-sm" href="/faq/">Help &amp; FAQ</a>
            ${site.social?.etsy_shop ? `<a class="btn btn-soft btn-sm" href="${esc(safeHref(site.social.etsy_shop))}" target="_blank" rel="noopener noreferrer">Etsy Shop</a>` : ''}
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:.86rem;color:var(--ink-soft)">
        <a href="/about/" style="text-decoration:underline">About Us</a>
        <a href="/faq/" style="text-decoration:underline">Help &amp; FAQ</a>
        <a href="/shipping/" style="text-decoration:underline">Digital Delivery</a>
        <a href="/privacy/" style="text-decoration:underline">Privacy Policy</a>
        <a href="/terms/" style="text-decoration:underline">Terms &amp; Conditions</a>
        <a href="/refunds/" style="text-decoration:underline">Refund Policy</a>
        <a href="/license/" style="text-decoration:underline">License &amp; Rights</a>
        <a href="/dmca/" style="text-decoration:underline">DMCA Policy</a>
        <a href="/cookies/" style="text-decoration:underline">Cookie Policy</a>
        <a href="/disclaimer/" style="text-decoration:underline">Disclaimer</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildAboutPage(site, domain) {
  const canonical = `${domain}/about/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `About Us | ${site.brand_name}`,
      description: `Meet ${site.brand_name} — we design cozy, lightweight interactive StreamElements pets, stream villages, avatar armies, chat widgets, and overlay packs for creators.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'about', title: 'About Us' }),
      domain,
    }) +
    renderHeader(site, '/about/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">About Us</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">About ${esc(site.brand_name)} · Est. ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Built for cozy, expressive live streams</h1>
      <p style="margin:0;color:var(--ink-soft)">${esc(site.brand_name)} is an independent digital studio creating interactive stream pets, community villages, chat avatar armies, chat widgets, alerts, and full scene overlays tuned for Twitch, YouTube Live, Kick, and TikTok LIVE creators.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">Zero Hosting Headaches, Zero Coding</h2>
        <p style="margin:0">Every ${esc(site.brand_name)} asset runs directly on StreamElements' free cloud infrastructure. Instead of charging monthly hosting bills or making streamers install clunky desktop apps, we package clean 1-click install links and beginner-friendly visual settings panels so you can go live in minutes.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">Lightweight 60fps Craft</h2>
        <p style="margin:0">We focus on crisp typography, expressive animation, high-contrast legibility, and minimal CPU/GPU overhead across OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">Direct &amp; Marketplace Friendly</h2>
        <p style="margin:0">Shop directly on ${esc(domain)} (with global VAT/tax handling via Dodo Payments and India UPI support) or through our official Etsy shop — every purchase receives free compatibility updates and full Setup Hub onboarding.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/">Explore Full Catalog</a>
        <a class="btn btn-outline" href="/contact/">Contact Our Team</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildDmcaPage(site, domain) {
  const canonical = `${domain}/dmca/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `DMCA & Copyright Policy | ${site.brand_name}`,
      description: `Copyright ownership, DMCA takedown notice requirements, and counter-notification procedures for ${site.brand_name}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'dmca', title: 'DMCA & Copyright Policy' }),
      domain,
    }) +
    renderHeader(site, '/dmca/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">DMCA &amp; Copyright Policy</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Intellectual Property · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">DMCA &amp; Copyright Policy</h1>
      <p style="margin:0;color:var(--ink-soft)">${esc(site.brand_name)} respects the intellectual property rights of creators and artists, and responds promptly to valid notices under the Digital Millennium Copyright Act (17 U.S.C. &sect; 512) and equivalent international copyright laws.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. Filing a Takedown Notice</h2>
        <p style="margin:0">If you believe content hosted on ${esc(domain)} infringes your copyright, email <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a> with the subject line <strong>"DMCA Notice"</strong> and include:</p>
        <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
          <li>Your full legal name, contact email, and physical or electronic signature.</li>
          <li>Identification of the copyrighted work claimed to have been infringed.</li>
          <li>The exact URL(s) on ${esc(domain)} containing the allegedly infringing material.</li>
          <li>A good-faith statement that use of the material is not authorized by the owner, agent, or law.</li>
          <li>A statement, under penalty of perjury, that the information in your notice is accurate and you are authorized to act on behalf of the copyright owner.</li>
        </ul>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. Counter-Notification</h2>
        <p style="margin:0">If content you believe was removed in error or misidentification was taken down, you may submit a written counter-notice to <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a> identifying the removed URL, your contact details, and a statement consenting to jurisdiction and affirming good-faith belief under penalty of perjury.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Unauthorized Redistribution of ${esc(site.brand_name)} Assets</h2>
        <p style="margin:0">All showcase slides, preview videos, artwork, widget layouts, and digital downloads created by ${esc(site.brand_name)} are protected by copyright. Unauthorized reselling, leaking, scraping, or redistribution may result in immediate license termination and formal takedown action. Review our <a href="/license/" style="text-decoration:underline;color:var(--ink)">License &amp; Image Rights</a> page for details.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="mailto:${esc(site.support_email)}?subject=DMCA%20Notice">Email Copyright Agent</a>
        <a class="btn btn-outline" href="/license/">License &amp; Rights</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildCookiesPage(site, domain) {
  const canonical = `${domain}/cookies/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Cookie Policy | ${site.brand_name}`,
      description: `How ${site.brand_name} uses essential session cookies and lightweight browser storage — no invasive third-party ad tracking.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'cookies', title: 'Cookie Policy' }),
      domain,
    }) +
    renderHeader(site, '/cookies/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Cookie Policy</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Privacy &amp; Storage · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Cookie Policy</h1>
      <p style="margin:0;color:var(--ink-soft)">${esc(site.brand_name)} keeps cookies minimal and transparent. We do <strong>not</strong> sell personal data or run cross-site advertising trackers.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. Essential Authentication Cookie</h2>
        <p style="margin:0">When you sign in to a ${esc(site.brand_name)} account (to manage purchases, wishlist items, or profile settings), we set a strictly necessary, HTTP-only session cookie so your browser stays authenticated securely. Blocking this cookie prevents signing in.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. Referral Attribution (Session Storage)</h2>
        <p style="margin:0">We temporarily store basic referral parameters (<code>utm_source</code>, <code>utm_medium</code>, <code>utm_campaign</code>, <code>utm_content</code>) in your browser's <code>sessionStorage</code> so we know which catalog channels (for example Pinterest, Dribbble, or a Setup Hub PDF) led to a visit. It clears automatically when your browser tab closes.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Third-Party Infrastructure &amp; Checkout</h2>
        <p style="margin:0">Security/performance proxying (Cloudflare) and checkout popups (Dodo Payments or Etsy when you click out) may set their own strictly necessary security, fraud-prevention, or billing cookies under their respective privacy policies.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">4. Managing Cookies</h2>
        <p style="margin:0">You can clear or block cookies anytime inside your browser settings (Privacy &amp; Security). Browsing the public ${esc(site.brand_name)} catalog works cleanly without signing in.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/privacy/">Privacy Policy</a>
        <a class="btn btn-outline" href="/contact/">Contact Support</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildDisclaimerPage(site, domain) {
  const canonical = `${domain}/disclaimer/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Disclaimer | ${site.brand_name}`,
      description: `Third-party trademark, platform compatibility, and digital product disclaimers for ${site.brand_name}.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'disclaimer', title: 'Disclaimer' }),
      domain,
    }) +
    renderHeader(site, '/disclaimer/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Disclaimer</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Legal Notice · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Platform &amp; Product Disclaimer</h1>
      <p style="margin:0;color:var(--ink-soft)">Please review the following notices regarding third-party platforms, trademarks, and digital asset usage.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. No Third-Party Affiliation</h2>
        <p style="margin:0">${esc(site.brand_name)} is an independent creative studio and is <strong>not affiliated with, endorsed by, or sponsored by</strong> Twitch Interactive, YouTube (Google LLC), Kick, StreamElements, OBS Project, Streamlabs, TikTok, Meld Studio, Etsy, or Dodo Payments. All product names, logos, and trademarks belong to their respective owners and are used purely to describe compatibility.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. Third-Party Service Changes</h2>
        <p style="margin:0">Our widgets run inside third-party services such as StreamElements and Browser Source plugins. While we ship free compatibility updates whenever practical, we cannot guarantee uninterrupted uptime of third-party APIs or external streaming platforms.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Display Variations &amp; INR Estimates</h2>
        <p style="margin:0">Colors may vary slightly depending on your monitor calibration, OBS color space, or chroma-key settings. Approximate INR prices displayed alongside USD listings are informational estimates; final currency conversion and applicable taxes are confirmed at checkout.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/terms/">Terms &amp; Conditions</a>
        <a class="btn btn-outline" href="/license/">License &amp; Rights</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildDeliveryPage(site, domain) {
  const canonical = `${domain}/shipping/`;
  const year = new Date().getUTCFullYear();
  return (
    renderHead({
      site,
      title: `Digital Delivery Policy | ${site.brand_name}`,
      description: `How instant digital delivery works for ${site.brand_name} StreamElements widgets, overlays, and download packs — zero physical shipping fees.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildPolicyJsonLd(site, domain, { slug: 'shipping', title: 'Digital Delivery Policy' }),
      domain,
    }) +
    renderHeader(site, '/shipping/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Digital Delivery Policy</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Instant Digital Access · Effective ${year}</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Digital Delivery Policy</h1>
      <p style="margin:0;color:var(--ink-soft)">All ${esc(site.brand_name)} listings are <strong>100% digital products</strong>. No physical boxes are shipped, and there are zero shipping charges worldwide.</p>
      <div class="prose" style="display:flex;flex-direction:column;gap:12px;font-size:.94rem;color:var(--ink-soft)">
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">1. Delivery Timeframe</h2>
        <p style="margin:0">Delivery is typically <strong>instant</strong> once payment is confirmed by Dodo Payments or Etsy. On rare occasions, bank or fraud-review checks may delay confirmation by a few minutes.</p>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">2. What You Receive</h2>
        <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
          <li><strong>Setup Hub Link:</strong> Dedicated onboarding page at <code>${esc(domain)}/p/&lt;product&gt;/setup/</code> with 3-step OBS/Streamlabs/TikTok LIVE/Meld setup instructions.</li>
          <li><strong>1-Click StreamElements Install Link:</strong> Clones the widget directly into your free StreamElements account (when provided for that product).</li>
          <li><strong>Downloadable Backup Pack (.ZIP / PDF):</strong> Available via your account library or marketplace receipt email where included.</li>
        </ul>
        <h2 style="color:var(--ink);font-size:1.18rem;margin:6px 0 0">3. Didn't Receive Your Download?</h2>
        <p style="margin:0">Check your spam/promotions folder first, and make sure you entered the right email at checkout. If you still can't find your link, email <a href="mailto:${esc(site.support_email)}" style="text-decoration:underline;color:var(--ink)">${esc(site.support_email)}</a> with your order ID or receipt email and we'll resend access promptly.</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/faq/">Help &amp; FAQ</a>
        <a class="btn btn-outline" href="/refunds/">Refund Policy</a>
      </div>
    </article>
  </main>` +
    renderFooter(site)
  );
}

export function buildFaqPage(site, domain) {
  const canonical = `${domain}/faq/`;
  const faqs = [
    {
      q: 'Are there any monthly subscription or hosting fees?',
      a: `No. Every ${site.brand_name} item is a one-time purchase you own forever. Widgets run on StreamElements' free cloud servers with zero external software or hosting bills.`,
    },
    {
      q: 'How do I receive my files after purchasing?',
      a: 'Delivery is instant once payment clears. You receive access to your product Setup Hub, 1-click StreamElements install link (where included), and backup downloadable files.',
    },
    {
      q: 'Do I need to know HTML, CSS, or JavaScript?',
      a: 'No coding required! Every setting—colors, scale, layouts, alerts, commands, and toggles—lives in StreamElements\' visual no-code sidebar panel.',
    },
    {
      q: 'Which streaming platforms and apps are supported?',
      a: 'Products work on Twitch, YouTube Live, and Kick through StreamElements, and drop into OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, or Meld Studio as a standard Browser Source.',
    },
    {
      q: 'Can I use these on monetized channels and VODs?',
      a: 'Yes! Each purchase includes a personal and monetized creator license for one creator channel across live streams, clips, and recorded videos. Reselling or redistributing files is not permitted.',
    },
    {
      q: 'Will widgets slow down my games or stream FPS?',
      a: 'No. Every overlay and pet is built with lightweight HTML, CSS, and JavaScript tuned for smooth 60fps Browser Source rendering.',
    },
    {
      q: 'What is your refund policy on digital items?',
      a: 'Once digital download files or install links are accessed, orders are generally non-refundable. However, we issue fixes or full refunds within 14 days for duplicate accidental charges, unauthorized transactions, or unresolved defective files.',
    },
    {
      q: 'Do I get future updates?',
      a: `Yes! Compatibility refinements and bug fixes are included free via your product's Setup Hub on ${site.brand_name}.`,
    },
  ];
  return (
    renderHead({
      site,
      title: `Help & FAQ | ${site.brand_name}`,
      description: `Answers to common questions about ${site.brand_name} digital delivery, StreamElements setup, compatibility, licensing, refunds, and free updates.`,
      canonical,
      ogImage: `${domain}/favicon.svg`,
      jsonLd: buildFaqPageJsonLd(site, domain, faqs),
      domain,
    }) +
    renderHeader(site, '/faq/') +
    `
  <main class="container" style="padding:36px 20px 64px;max-width:860px">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span>/</span>
      <span aria-current="page">Help &amp; FAQ</span>
    </nav>
    <article class="setup-hero-card">
      <span class="hero-eyebrow">Support Center · Instant Answers</span>
      <h1 style="font-size:clamp(1.8rem,3.4vw,2.45rem)">Help &amp; Frequently Asked Questions</h1>
      <p style="margin:0;color:var(--ink-soft)">Everything creators ask about ${esc(site.brand_name)} downloads, StreamElements setup, licensing, and orders.</p>
      <div class="faq-list" style="width:100%;max-width:none">
        ${faqs
          .map(
            (f) => `<details>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`,
          )
          .join('\n        ')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px">
        <a class="btn btn-dark" href="/contact/">Still Have a Question? Contact Us</a>
        <a class="btn btn-outline" href="/">Browse Catalog</a>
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
  if (rawCatalog.length === 0 && logger && typeof logger.log === 'function') {
    logger.log(`[${site.brand_name}] Note: 0 static JSON files in ${catalogDir} (live SSR serves published products from DB).`);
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

  // Product pages and setup hubs under /p/<slug>/
  let totalSlides = 0;
  for (const item of catalog) {
    const prodDir = path.join(distDir, 'p', item.slug);
    const setupDir = path.join(prodDir, 'setup');
    fs.mkdirSync(setupDir, { recursive: true });

    fs.writeFileSync(path.join(prodDir, 'index.html'), buildProductPage(site, domain, item, catalog), 'utf8');
    fs.writeFileSync(path.join(setupDir, 'index.html'), buildSetupPage(site, domain, item, catalog), 'utf8');

    totalSlides += item.slides.length;
  }

  // Legal/trust pages, product feeds, sitemaps, robots.txt & 404
  for (const [slug, html] of [
    ['about', buildAboutPage(site, domain)],
    ['faq', buildFaqPage(site, domain)],
    ['shipping', buildDeliveryPage(site, domain)],
    ['license', buildLicensePage(site, domain)],
    ['privacy', buildPrivacyPage(site, domain)],
    ['terms', buildTermsPage(site, domain)],
    ['refunds', buildRefundsPage(site, domain)],
    ['dmca', buildDmcaPage(site, domain)],
    ['cookies', buildCookiesPage(site, domain)],
    ['disclaimer', buildDisclaimerPage(site, domain)],
    ['contact', buildContactPage(site, domain)],
  ]) {
    fs.mkdirSync(path.join(distDir, slug), { recursive: true });
    fs.writeFileSync(path.join(distDir, slug, 'index.html'), html, 'utf8');
  }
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
    pages: 12 + (site.categories || []).length + catalog.length * 2,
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
