/**
 * Streamochi Icons (`/icons/`) SSR Templates, Visual Clustering & SEO Feed Builders.
 *
 * Designed to convert Pinterest, Dribbble, and Google Images visitors with zero
 * competitor distractions while offering Google Play Store + Direct Checkout + Etsy options.
 */
import path from 'node:path';
import {
  buildOrganizationNode,
  buildWebSiteNode,
  buildBreadcrumbNode,
  inferImageMime,
} from './seo.mjs';
import { buildCfVariantList } from './mediaSeo.mjs';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function xmlEsc(v) {
  return esc(v);
}

function safeHref(raw, fallback = '') {
  const s = String(raw ?? '').trim();
  if (!s) return fallback;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

function safeHex(raw, fallback) {
  const s = String(raw ?? '').trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : fallback;
}

function safeJsonScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function titleCase(s) {
  return String(s || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function toIsoDate(val, fallback) {
  if (!val) return fallback;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString().slice(0, 10);
}

function toFullIso(val, fallback) {
  if (val) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return `${fallback}T00:00:00.000Z`;
}

function hexToRgb(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const raw = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const n = parseInt(raw, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function colorProximity(a, b) {
  const ra = hexToRgb(a?.theme?.primary);
  const rb = hexToRgb(b?.theme?.primary);
  if (!ra || !rb) return 0;
  const dist = Math.sqrt((ra.r - rb.r) ** 2 + (ra.g - rb.g) ** 2 + (ra.b - rb.b) ** 2);
  return Math.max(0, 1 - dist / 240) * 3;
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

function renderSafeMarkdown(md) {
  const lines = String(md || '').split(/\r?\n/);
  const html = [];
  let inList = false;
  const closeList = () => {
    if (inList) { html.push('</ul>'); inList = false; }
  };
  const inlineFmt = (raw) =>
    esc(raw).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { closeList(); continue; }
    if (line.startsWith('### ')) { closeList(); html.push(`<h3>${inlineFmt(line.slice(4))}</h3>`); continue; }
    if (line.startsWith('## ')) { closeList(); html.push(`<h2>${inlineFmt(line.slice(3))}</h2>`); continue; }
    if (line.startsWith('- ') || line.startsWith('• ')) {
      if (!inList) { html.push('<ul class="feature-bullets">'); inList = true; }
      html.push(`<li>${inlineFmt(line.slice(2))}</li>`);
      continue;
    }
    closeList();
    html.push(`<p>${inlineFmt(line)}</p>`);
  }
  closeList();
  return html.join('\n');
}

export function enrichIconPacks(
  rawPacks,
  site,
  { domain, mediaBaseUrl = '', r2Prefix = 'p', cfImageTransforms } = {},
) {
  const cleanDomain = String(domain || site.domain).replace(/\/$/, '');
  const cleanBase = String(mediaBaseUrl || '').trim().replace(/\/+$/, '');
  const cleanPrefix = String(r2Prefix || site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
  const useCfTransforms = Boolean(
    cfImageTransforms ?? (process.env.CF_IMAGE_TRANSFORMS === '1' || site.media?.cf_image_transforms === true),
  );
  const toAbs = (u) => (!u ? '' : /^https?:\/\//i.test(u) ? u : `${cleanDomain}${u.startsWith('/') ? '' : '/'}${u}`);

  return (Array.isArray(rawPacks) ? rawPacks : []).map((raw) => {
    const slug = String(raw.slug || '');
    const itemBase = safeHref(raw.media_base_url || '', '').replace(/\/+$/, '') || cleanBase;
    const theme = raw.theme || {};
    const primary = safeHex(theme.primary, '#FF6E8E');
    const accent = safeHex(theme.accent, '#6BBDF6');
    const soft = safeHex(theme.soft, '#FFF7FA');
    const sky = safeHex(theme.sky, '#E3F4FF');
    const dark = safeHex(theme.dark || theme.ink, '#1A1A22');

    const slides = (Array.isArray(raw.slides) ? [...raw.slides] : [])
      .sort((a, b) => Number(a.rank || 0) - Number(b.rank || 0))
      .map((s, idx) => {
        const fname = path.basename(String(s.seo_filename || `slide-${idx + 1}.jpg`));
        const resolvedUrl =
          safeHref(s.url, '') ||
          (itemBase ? `${itemBase}/${cleanPrefix}/icons/${slug}/images/${fname}` : `/icons/${slug}/images/${fname}`);
        const absoluteUrl = toAbs(resolvedUrl);
        const variants = Array.isArray(s.variants) && s.variants.length > 0
          ? s.variants
          : useCfTransforms
            ? buildCfVariantList(absoluteUrl, s.width || 2000)
            : [];
        return {
          rank: Number(s.rank || idx + 1),
          seo_filename: fname,
          pin_title: String(s.pin_title || `${raw.name} — Slide ${idx + 1}`),
          alt_text: String(s.alt_text || `${raw.name} icon pack showcase slide ${idx + 1}`),
          width: Number(s.width || 2000),
          height: Number(s.height || 2000),
          xmp_embedded: Boolean(s.xmp_embedded),
          resolvedUrl,
          absoluteUrl,
          variants,
        };
      });

    const iconPreviews = (Array.isArray(raw.icon_previews) ? raw.icon_previews : [])
      .map((p, idx) => {
        const fname = path.basename(String(p.filename || `icon-${idx + 1}.png`));
        const resolvedUrl =
          safeHref(p.url, '') ||
          (itemBase ? `${itemBase}/${cleanPrefix}/icons/${slug}/previews/${fname}` : `/icons/${slug}/previews/${fname}`);
        return {
          slug: String(p.slug || '').trim(),
          name: String(p.name || `Icon ${idx + 1}`),
          category: String(p.category || 'other'),
          filename: fname,
          resolvedUrl,
          absoluteUrl: toAbs(resolvedUrl),
          width: Number(p.width || 256),
          height: Number(p.height || 256),
        };
      });

    const resolvedVideos = [];
    if (safeHref(raw.promo_video_url, '')) {
      resolvedVideos.push({
        title: `${raw.name} Preview Video`,
        caption: `Preview ${raw.name} icons on Android & iOS`,
        url: safeHref(raw.promo_video_url, ''),
        poster: safeHref(raw.promo_video_poster, '') || slides[0]?.resolvedUrl || '',
        duration_ms: Number(raw.promo_video_duration_ms || 15000),
        width: raw.promo_video_width ? Number(raw.promo_video_width) : null,
        height: raw.promo_video_height ? Number(raw.promo_video_height) : null,
      });
    }
    for (const v of Array.isArray(raw.videos) ? raw.videos : []) {
      const u = safeHref(v?.url, '');
      if (u && !resolvedVideos.some((x) => x.url === u)) {
        resolvedVideos.push({
          title: String(v.title || `${raw.name} Video`),
          caption: String(v.caption || `${raw.name} icon pack reel`),
          url: u,
          poster: safeHref(v.poster, '') || slides[0]?.resolvedUrl || '',
          duration_ms: Number(v.duration_ms || 15000),
          width: v.width ? Number(v.width) : null,
          height: v.height ? Number(v.height) : null,
        });
      }
    }

    const priceUsd = Math.max(0, Number(raw.price_usd ?? 0));
    return {
      ...raw,
      slug,
      name: String(raw.name || slug),
      subtitle: String(raw.subtitle || ''),
      price_usd: priceUsd,
      price_inr: raw.price_inr != null ? Number(raw.price_inr) : (priceUsd === 0 ? 0 : Math.round(priceUsd * 47)),
      is_free: Boolean(raw.is_free || priceUsd === 0),
      play_store_url: safeHref(raw.play_store_url, ''),
      etsy_url: safeHref(raw.etsy_url, ''),
      gumroad_url: safeHref(raw.gumroad_url, ''),
      india_upi_url: safeHref(raw.india_upi_url, ''),
      drive_zip_url: safeHref(raw.drive_zip_url, ''),
      dodo_product_id: String(raw.dodo_product_id || '').trim(),
      styles: Array.isArray(raw.styles) && raw.styles.length > 0 ? raw.styles.map((s) => String(s).toLowerCase()) : ['kawaii'],
      formats: Array.isArray(raw.formats) && raw.formats.length > 0 ? raw.formats : ['512×512 PNG', 'iOS Shortcuts'],
      launchers: Array.isArray(raw.launchers) && raw.launchers.length > 0 ? raw.launchers : ['Nova Launcher', 'Niagara Launcher', 'Lawnchair', 'iOS Shortcuts'],
      icon_count: Number(raw.icon_count || 100),
      wallpapers_included: Number(raw.wallpapers_included || 0),
      resolution: String(raw.resolution || '512×512 PNG'),
      theme: { primary, accent, soft, sky, dark, ink: dark },
      slides,
      icon_previews: iconPreviews,
      resolvedVideos,
      videoUrl: resolvedVideos[0]?.url || '',
    };
  });
}

function selectRelatedIconPacks(target, allPacks, maxCount = 4) {
  const tStyles = new Set(target.styles || []);
  const tTags = new Set((target.tags || []).map((t) => String(t).toLowerCase()));
  return (allPacks || [])
    .filter((p) => p.slug !== target.slug)
    .map((cand) => {
      const styleScore = (cand.styles || []).filter((s) => tStyles.has(s)).length * 5;
      const tagScore = (cand.tags || []).filter((t) => tTags.has(String(t).toLowerCase())).length * 1.2;
      return { pack: cand, score: styleScore + tagScore + colorProximity(target, cand) };
    })
    .sort((a, b) => b.score - a.score || a.pack.name.localeCompare(b.pack.name))
    .slice(0, maxCount)
    .map((x) => x.pack);
}

function renderIconHead({
  site,
  title,
  description,
  canonical,
  ogImage,
  ogImageAlt,
  ogImageWidth = 2000,
  ogImageHeight = 2000,
  ogType = 'website',
  jsonLd,
  extraJsonLd,
  domain,
  priceMeta = null,
}) {
  const imgMime = ogImage ? inferImageMime(ogImage) : '';
  const isSvg = imgMime === 'image/svg+xml';
  const fontsLink =
    'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
  <meta name="googlebot-image" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${esc(canonical)}">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="${fontsLink}" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/style.css">
  <link rel="stylesheet" href="/assets/css/icons.css">
  <meta property="og:site_name" content="${esc(site.brand_name)} Icons">
  <meta property="og:type" content="${esc(ogType)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  ${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">
  <meta property="og:image:secure_url" content="${esc(ogImage)}">
  <meta property="og:image:type" content="${esc(imgMime)}">
  ${isSvg ? '' : `<meta property="og:image:width" content="${Number(ogImageWidth) || 2000}">\n  <meta property="og:image:height" content="${Number(ogImageHeight) || 2000}">`}
  <meta property="og:image:alt" content="${esc(ogImageAlt || title)}">` : ''}
  ${priceMeta ? `<meta property="product:price:amount" content="${esc(priceMeta.price)}">
  <meta property="product:price:currency" content="${esc(priceMeta.currency)}">
  <meta property="product:availability" content="in stock">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  ${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">` : ''}
  ${jsonLd ? `<script type="application/ld+json">${safeJsonScript(jsonLd)}</script>` : ''}
  ${extraJsonLd ? `<script type="application/ld+json">${safeJsonScript(extraJsonLd)}</script>` : ''}
</head>`;
}

function renderIconHeader(site, currentPath = '/icons/') {
  const onBrowse = currentPath.startsWith('/icons/browse') || currentPath.startsWith('/icons/icon/');
  const onPacks = !onBrowse;
  return `
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/icons/" data-track-utm="true">
        <img class="brand-mark" src="/favicon.svg" alt="" width="34" height="34">
        <span>${esc(site.brand_name)} Icons</span>
      </a>
      <nav class="header-nav" aria-label="Icons Navigation">
        <a href="/icons/" ${onPacks ? 'aria-current="page"' : ''} data-track-utm="true">Icon Packs</a>
        <a href="/icons/browse/" ${onBrowse ? 'aria-current="page"' : ''} data-track-utm="true">Single Icons</a>
        <a href="/login/" id="nav-account-link">Sign In</a>
        ${site.social?.etsy_shop ? `<a class="btn btn-dark btn-sm" href="${esc(safeHref(site.social.etsy_shop))}" target="_blank" rel="noopener noreferrer">Etsy Shop</a>` : ''}
      </nav>
    </div>
  </header>`;
}

function renderIconFooter(site, { includeCheckout = false } = {}) {
  return `
  <footer class="site-footer">
    <div class="container footer-inner">
      <div><strong>${esc(site.brand_name)} Icons</strong> · Aesthetic Android &amp; iOS app icon packs</div>
      <nav class="footer-links" aria-label="Icons Footer">
        <a href="/icons/" data-track-utm="true">Icon Packs</a>
        <a href="/icons/browse/" data-track-utm="true">Single Icons</a>
        <a href="/privacy/">Privacy</a>
        <a href="/terms/">Terms</a>
        <a href="/refunds/">Refunds</a>
        <a href="/license/">License</a>
        <a href="/contact/">Contact</a>
        <a href="/icons/sitemap.xml">Icons Sitemap</a>
      </nav>
    </div>
  </footer>
  <script src="/assets/js/site.js" defer></script>
  <script src="/assets/js/icons.js" defer></script>
  ${includeCheckout ? '<script src="/assets/js/checkout.js" defer></script>' : ''}
</body>
</html>`;
}

function renderIconPackCard(pack, idx) {
  const hero = pack.slides[0];
  const imgSrc = hero ? hero.resolvedUrl : '/favicon.svg';
  const alt = hero ? hero.alt_text : `${pack.name} — ${pack.subtitle}`;
  const priceText = pack.is_free ? 'FREE' : `$${Number(pack.price_usd).toFixed(2)}`;
  const previewEntries = pack.slides.slice(0, 10).map((s) => ({ k: 'i', u: s.resolvedUrl, a: s.alt_text }));
  const hasPlay = Boolean(pack.play_store_url);
  const hasDirect = Boolean(pack.dodo_product_id || pack.gumroad_url);
  const hasEtsy = Boolean(pack.etsy_url);
  return `
      <article class="product-card icon-card" data-icon-styles="${esc((pack.styles || []).join(' '))}" data-icon-search="${esc(`${pack.name} ${pack.subtitle} ${(pack.styles || []).join(' ')} ${(pack.tags || []).join(' ')}`.toLowerCase())}">
        <a class="card-media" href="/icons/${esc(pack.slug)}/" data-track-utm="true" ${previewEntries.length > 1 ? `data-hover-preview="${esc(JSON.stringify(previewEntries))}"` : ''}>
          <img
            class="card-cover-img"
            src="${esc(imgSrc)}"
            ${buildSrcsetAttr(hero, '(max-width: 600px) 100vw, (max-width: 960px) 50vw, 340px')}
            alt="${esc(alt)}"
            width="${Number(hero?.width || 2000)}"
            height="${Number(hero?.height || 2000)}"
            ${idx < 3 ? 'fetchpriority="high" loading="eager"' : 'loading="lazy" decoding="async"'}
          >
          <span class="cat-badge">${pack.icon_count}+ Icons</span>
          <span class="price-pill">${esc(priceText)}</span>
        </a>
        <div class="card-body">
          <div class="icon-style-row">
            ${(pack.styles || []).slice(0, 2).map((st) => `<span class="icon-style-chip">${esc(titleCase(st))}</span>`).join('')}
          </div>
          <h3><a href="/icons/${esc(pack.slug)}/" data-track-utm="true">${esc(pack.name)}</a></h3>
          <p class="card-sub">${esc(pack.subtitle)}</p>
          <div class="icon-store-badges">
            ${hasPlay ? '<span class="store-tag store-play">Google Play</span>' : ''}
            ${hasDirect ? '<span class="store-tag store-direct">Direct ZIP</span>' : ''}
            ${hasEtsy ? '<span class="store-tag store-etsy">Etsy</span>' : ''}
          </div>
          <div class="card-footer">
            <a class="btn btn-dark btn-sm" href="/icons/${esc(pack.slug)}/" data-track-utm="true">View Icon Pack →</a>
          </div>
        </div>
      </article>`;
}

export function buildIconsHubPage(site, domain, packs) {
  const canonical = `${domain}/icons/`;
  const styleCounts = new Map();
  for (const p of packs) {
    for (const s of p.styles || []) styleCounts.set(s, (styleCounts.get(s) || 0) + 1);
  }
  const styleList = [...styleCounts.entries()].sort((a, b) => b[1] - a[1]);
  const firstHero = packs[0]?.slides?.[0];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode([{ name: 'Home', url: `${domain}/` }, { name: 'Icon Packs', url: canonical }], canonical),
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `${site.brand_name} Icons — Aesthetic Android & iOS App Icon Packs`,
        description: 'Handcrafted Android & iOS icon packs available on Google Play Store, direct download, and Etsy — zero ads or competitor distractions.',
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
        ...(firstHero ? { primaryImageOfPage: { '@type': 'ImageObject', url: firstHero.absoluteUrl, contentUrl: firstHero.absoluteUrl } } : {}),
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: packs.length,
          itemListElement: packs.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${domain}/icons/${p.slug}/`,
            name: `${p.name} — ${p.subtitle}`,
            ...(p.slides[0] ? { image: { '@type': 'ImageObject', url: p.slides[0].absoluteUrl, contentUrl: p.slides[0].absoluteUrl, caption: p.slides[0].alt_text, width: p.slides[0].width, height: p.slides[0].height } } : {}),
          })),
        },
      },
    ],
  };

  return (
    renderIconHead({
      site,
      title: `Aesthetic Android & iOS Icon Packs | ${site.brand_name} Icons`,
      description: 'Handcrafted kawaii, pastel, cozy, minimal & neon icon packs for Android (Google Play, Nova, Niagara, Lawnchair) and iPhone iOS Shortcuts.',
      canonical,
      ogImage: firstHero?.absoluteUrl || `${domain}/favicon.svg`,
      ogImageAlt: firstHero?.alt_text || `${site.brand_name} Icon Packs`,
      ogImageWidth: firstHero?.width || 2000,
      ogImageHeight: firstHero?.height || 2000,
      jsonLd,
      domain,
    }) +
    renderIconHeader(site, '/icons/') +
    `
  <main>
    <section class="icons-hero">
      <div class="container">
        <span class="eyebrow">${esc(site.brand_name)} Icons · Android &amp; iOS</span>
        <h1>Handcrafted App Icon Packs</h1>
        <p class="hero-lead">Zero ads, zero competing seller distractions — preview every style and get your pack straight from <strong>Google Play</strong>, <strong>Direct ZIP</strong>, or <strong>Etsy</strong>.</p>
        <div class="compat-strip" aria-label="Supported platforms and launchers">
          <span>Google Play Store</span>
          <span>Nova Launcher</span>
          <span>Niagara</span>
          <span>Lawnchair</span>
          <span>Smart Launcher</span>
          <span>iOS Shortcuts</span>
          <span>512×512 PNG</span>
          <span>Stream Deck</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        ${packs.length > 0 ? `
        <div class="icons-toolbar">
          <div class="filter-pills" role="tablist" aria-label="Filter icon packs by style">
            <button type="button" class="filter-pill" role="tab" aria-selected="true" data-icon-filter="all">All <span class="pill-count">${packs.length}</span></button>
            ${styleList.map(([st, cnt]) => `<button type="button" class="filter-pill" role="tab" aria-selected="false" data-icon-filter="${esc(st)}">${esc(titleCase(st))} <span class="pill-count">${cnt}</span></button>`).join('\n            ')}
          </div>
          <input type="search" id="icon-hub-search" class="icon-search-input" placeholder="Search icon packs…" aria-label="Search icon packs">
        </div>
        <div class="product-grid" id="icons-grid">
          ${packs.map((p, idx) => renderIconPackCard(p, idx)).join('\n')}
        </div>
        <p class="icons-empty" hidden id="icons-empty-filter">No icon packs match that filter yet — try another style.</p>` : `
        <div class="icons-empty-card">
          <h2>New Icon Pack Drops Coming Soon</h2>
          <p>Our handcrafted Android &amp; iOS icon packs are being prepared for launch. Browse individual icon samples anytime or check back shortly.</p>
          <a class="btn btn-dark" href="/icons/browse/">Browse Single Icons →</a>
        </div>`}
      </div>
    </section>
  </main>` +
    renderIconFooter(site)
  );
}

function buildOrderedIconHeroItems(pack) {
  const images = pack.slides.map((s) => ({ kind: 'image', durationMs: 4500, ...s }));
  const result = [...images];
  if (pack.resolvedVideos[0]) {
    const v1 = { kind: 'video', index: 1, durationMs: pack.resolvedVideos[0].duration_ms || 15000, ...pack.resolvedVideos[0] };
    result.splice(Math.min(1, result.length), 0, v1);
  }
  if (pack.resolvedVideos[1]) {
    const v2 = { kind: 'video', index: 2, durationMs: pack.resolvedVideos[1].duration_ms || 15000, ...pack.resolvedVideos[1] };
    result.splice(Math.min(4, result.length), 0, v2);
  }
  return result;
}

export function buildIconPackPage(site, domain, pack, allPacks) {
  const canonical = `${domain}/icons/${pack.slug}/`;
  const hero = pack.slides[0];
  const heroItems = buildOrderedIconHeroItems(pack);
  const heroTotal = heroItems.length;
  const related = selectRelatedIconPacks(pack, allPacks, 4);
  const priceText = pack.is_free ? 'FREE' : `$${Number(pack.price_usd).toFixed(2)} USD`;
  const year = new Date().getUTCFullYear();
  const hasDirectDodo = Boolean(pack.dodo_product_id);
  const hasDirectExternal = Boolean(pack.gumroad_url);
  const hasPlay = Boolean(pack.play_store_url);
  const hasEtsy = Boolean(pack.etsy_url);
  const hasUpi = Boolean(pack.india_upi_url);

  const faqs = [
    {
      q: `How do I apply ${pack.name} on Android?`,
      a: hasPlay
        ? `Install ${pack.name} from Google Play Store, open the app or your custom launcher (${pack.launchers.slice(0, 4).join(', ')}), and select ${pack.name} under Icon Pack settings.`
        : `Download the instant ZIP pack, import into a custom launcher (${pack.launchers.slice(0, 4).join(', ')}), or swap individual icons directly using the transparent ${pack.resolution} files.`,
    },
    {
      q: `Does ${pack.name} work on iPhone (iOS)?`,
      a: 'Yes! Use the included transparent PNG icon files with Apple Shortcuts ("Open App" → choose icon image → "Add to Home Screen") for a custom aesthetic iOS layout.',
    },
    {
      q: 'What is the difference between Google Play, Direct Checkout, and Etsy?',
      a: 'Choose whichever store you prefer: Google Play delivers automatic Android launcher updates, Direct ZIP gives instant DRM-free PNG files right here, and Etsy checkout is available for buyers who prefer Etsy.',
    },
    {
      q: 'Are future icon updates included?',
      a: 'Yes — free lifetime updates are included as new popular apps are added to the pack.',
    },
  ];

  const imageObjects = pack.slides.map((s) => {
    const smallest = Array.isArray(s.variants) && s.variants.length > 0
      ? [...s.variants].sort((a, b) => Number(a.w) - Number(b.w))[0]?.url
      : '';
    return {
      '@type': 'ImageObject',
      '@id': `${canonical}#image-${s.rank}`,
      url: s.absoluteUrl,
      contentUrl: s.absoluteUrl,
      ...(smallest ? { thumbnailUrl: smallest.startsWith('http') ? smallest : `${domain}${smallest}` } : {}),
      encodingFormat: inferImageMime(s.absoluteUrl),
      name: s.pin_title,
      caption: s.alt_text,
      description: s.alt_text,
      width: s.width,
      height: s.height,
      representativeOfPage: s.rank === 1,
      creator: { '@id': `${domain}/#organization` },
      copyrightHolder: { '@id': `${domain}/#organization` },
      creditText: site.brand_name,
      copyrightNotice: `© ${year} ${site.brand_name}. All rights reserved.`,
      license: `${domain}/license/`,
      acquireLicensePage: canonical,
      keywords: (pack.tags || []).join(', '),
    };
  });

  const videoObjects = pack.resolvedVideos.map((v, i) => ({
    '@type': 'VideoObject',
    '@id': `${canonical}#video-${i + 1}`,
    name: v.title,
    description: v.caption,
    thumbnailUrl: [v.poster.startsWith('http') ? v.poster : `${domain}${v.poster}`],
    contentUrl: v.url.startsWith('http') ? v.url : `${domain}${v.url}`,
    encodingFormat: v.url.endsWith('.webm') ? 'video/webm' : 'video/mp4',
    uploadDate: toFullIso(pack.createdAt || pack.updatedAt, new Date().toISOString().slice(0, 10)),
    duration: `PT${Math.max(1, Math.round((v.duration_ms || 15000) / 1000))}S`,
    inLanguage: 'en',
    isFamilyFriendly: true,
    ...(v.width && v.height ? { width: v.width, height: v.height } : {}),
    publisher: { '@id': `${domain}/#organization` },
  }));

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonical}#product`,
    name: `${pack.name} — ${pack.subtitle}`,
    description: pack.seo?.meta_description || pack.subtitle,
    category: 'App Icon Pack',
    sku: `streamochi-icon-${pack.slug}`,
    url: canonical,
    brand: { '@type': 'Brand', name: `${site.brand_name} Icons` },
    ...(imageObjects.length > 0 ? { image: imageObjects } : {}),
    ...(related.length > 0 ? {
      isRelatedTo: related.map((r) => ({ '@type': 'Product', name: r.name, url: `${domain}/icons/${r.slug}/` })),
      isSimilarTo: related.slice(0, 3).map((r) => ({ '@type': 'Product', name: r.name, url: `${domain}/icons/${r.slug}/` })),
    } : {}),
    offers: {
      '@type': 'Offer',
      url: pack.play_store_url || pack.gumroad_url || pack.etsy_url || canonical,
      price: Number(pack.price_usd || 0).toFixed(2),
      priceCurrency: site.default_currency || 'USD',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': `${domain}/#organization` },
    },
  };

  const graphNodes = [
    buildOrganizationNode(site, domain),
    buildWebSiteNode(site, domain),
    buildBreadcrumbNode([
      { name: 'Home', url: `${domain}/` },
      { name: 'Icon Packs', url: `${domain}/icons/` },
      { name: pack.name, url: canonical },
    ], canonical),
    {
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: pack.seo?.title || `${pack.name} | ${site.brand_name} Icons`,
      description: pack.seo?.meta_description || pack.subtitle,
      inLanguage: 'en-US',
      isPartOf: { '@id': `${domain}/#website` },
      about: { '@id': `${canonical}#product` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
      ...(imageObjects[0] ? { primaryImageOfPage: { '@id': imageObjects[0]['@id'] } } : {}),
    },
    ...videoObjects,
    {
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ];
  if (hasPlay) {
    graphNodes.push({
      '@type': 'MobileApplication',
      name: pack.name,
      operatingSystem: 'ANDROID',
      applicationCategory: 'PersonalizationApplication',
      installUrl: pack.play_store_url,
      ...(hero ? { image: hero.absoluteUrl } : {}),
      offers: {
        '@type': 'Offer',
        price: Number(pack.price_usd || 0).toFixed(2),
        priceCurrency: site.default_currency || 'USD',
      },
    });
  }

  return (
    renderIconHead({
      site,
      title: pack.seo?.title || `${pack.name} — ${pack.subtitle} | ${site.brand_name} Icons`,
      description: pack.seo?.meta_description || pack.subtitle,
      canonical,
      ogImage: hero?.absoluteUrl || `${domain}/favicon.svg`,
      ogImageAlt: hero?.alt_text || pack.name,
      ogImageWidth: hero?.width || 2000,
      ogImageHeight: hero?.height || 2000,
      ogType: 'product',
      priceMeta: { price: Number(pack.price_usd || 0).toFixed(2), currency: site.default_currency || 'USD' },
      jsonLd: productJsonLd,
      extraJsonLd: { '@context': 'https://schema.org', '@graph': graphNodes },
      domain,
    }) +
    renderIconHeader(site, canonical) +
    `
  <main style="--accent: ${esc(pack.theme.primary)}; --brand-dark: ${esc(pack.theme.dark)};">
    <nav class="breadcrumb container" aria-label="Breadcrumb">
      <a href="/" data-track-utm="true">Home</a> /
      <a href="/icons/" data-track-utm="true">Icons</a> /
      <span aria-current="page">${esc(pack.name)}</span>
    </nav>

    <section class="container product-hero icon-hero">
      <div class="hero-media-col">
        <div class="carousel hero-carousel" id="hero-carousel" data-carousel data-autoplay="true" role="region" aria-roledescription="carousel" aria-label="${esc(pack.name)} showcase slides">
          <div class="carousel-topbar">
            <button type="button" class="carousel-pause" data-carousel-pause aria-pressed="false" aria-label="Pause auto-advance">❚❚</button>
            <span class="carousel-counter" data-carousel-counter aria-hidden="true">1 / ${heroTotal}</span>
          </div>
          ${heroTotal > 1 ? `<div class="carousel-controls">
            <button type="button" class="carousel-btn" data-direction="previous" aria-label="Previous slide"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg></button>
            <button type="button" class="carousel-btn" data-direction="next" aria-label="Next slide"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 18l6-6-6-6"/></svg></button>
          </div>` : ''}
          <div class="carousel-track hero-track" tabindex="0" role="group" aria-label="Slides">
            ${heroItems.length > 0 ? heroItems.map((entry, idx) => entry.kind === 'video'
              ? `<div class="hero-slide video-slide" data-slide-kind="video" data-duration-ms="${entry.durationMs}"><video src="${esc(entry.url)}" poster="${esc(entry.poster)}" controls muted playsinline preload="metadata"></video></div>`
              : `<div class="hero-slide" data-slide-kind="image" data-duration-ms="${entry.durationMs}"><button type="button" class="hero-slide-zoom" data-lightbox-src="${esc(entry.resolvedUrl)}" data-lightbox-alt="${esc(entry.alt_text)}" data-lightbox-cap="${esc(entry.pin_title)}"><img src="${esc(entry.resolvedUrl)}" ${buildSrcsetAttr(entry, '(max-width: 900px) 100vw, 560px')} alt="${esc(entry.alt_text)}" width="${entry.width}" height="${entry.height}" ${idx === 0 ? 'fetchpriority="high" loading="eager"' : idx <= 2 ? 'loading="eager"' : 'loading="lazy" decoding="async"'}></button></div>`).join('\n            ')
              : `<div class="hero-slide"><img src="/favicon.svg" alt="${esc(pack.name)}" width="512" height="512"></div>`}
          </div>
          <div class="carousel-progress" aria-hidden="true"><span class="carousel-progress-fill" data-carousel-progress></span></div>
        </div>
        <p class="visually-hidden" role="status" aria-live="polite" data-carousel-status></p>
        ${heroTotal > 1 ? `<nav class="hero-thumbs" aria-label="Choose a slide">
          ${heroItems.map((entry, idx) => `<button type="button" class="thumb-btn ${entry.kind === 'video' ? 'thumb-video' : ''}" aria-current="${idx === 0 ? 'true' : 'false'}" data-slide-to="${idx}"><img src="${esc(entry.kind === 'video' ? entry.poster : getThumbUrl(entry))}" alt="" width="120" height="120" loading="${idx < 5 ? 'eager' : 'lazy'}"></button>`).join('\n          ')}
        </nav>` : ''}
      </div>

      <div class="hero-info-col">
        <div class="icon-style-row">
          <span class="cat-badge-inline">${pack.icon_count}+ Icons</span>
          ${(pack.styles || []).slice(0, 3).map((st) => `<span class="icon-style-chip">${esc(titleCase(st))}</span>`).join('')}
        </div>
        <h1>${esc(pack.name)}</h1>
        <p class="hero-sub">${esc(pack.subtitle)}</p>

        <div class="price-row">
          <strong class="price-main">${esc(priceText)}</strong>
          ${!pack.is_free && pack.price_inr ? `<span class="price-inr">≈ ₹${Math.round(pack.price_inr)} INR</span>` : ''}
        </div>

        <div class="icon-cta-stack">
          ${hasPlay ? `<a class="btn icon-btn-play" href="${esc(pack.play_store_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">
            <span aria-hidden="true">▶</span> Get on Google Play Store
          </a>` : ''}
          ${hasDirectDodo ? `<button type="button" class="btn btn-primary" data-dodo-checkout="${esc(pack.slug)}">Buy Direct — Instant ZIP (${esc(priceText)})</button>`
            : hasDirectExternal ? `<a class="btn btn-primary" href="${esc(pack.gumroad_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Buy Direct — Instant ZIP (${esc(priceText)})</a>` : ''}
          ${hasUpi ? `<a class="btn btn-outline" href="${esc(pack.india_upi_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Pay via India UPI</a>` : ''}
          ${hasEtsy ? `<a class="btn btn-outline" href="${esc(pack.etsy_url)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Buy on Etsy</a>` : ''}
          <a class="btn btn-ghost btn-sm" href="/icons/${esc(pack.slug)}/setup/" data-track-utm="true">How to Install (Android &amp; iOS) →</a>
        </div>

        <div class="icon-trust-strip">
          <span>✓ ${pack.icon_count}+ Icons</span>
          <span>✓ ${esc(pack.resolution)}</span>
          ${pack.wallpapers_included > 0 ? `<span>✓ ${pack.wallpapers_included} Wallpapers</span>` : ''}
          <span>✓ Free Updates</span>
        </div>

        ${(pack.seo?.summary_bullets || []).length > 0 ? `<ul class="feature-bullets">
          ${pack.seo.summary_bullets.map((b) => `<li>${esc(b)}</li>`).join('\n          ')}
        </ul>` : ''}
      </div>
    </section>

    ${(pack.seo?.highlights || []).length > 0 ? `
    <section class="section section-soft">
      <div class="container">
        <div class="specs-grid">
          ${pack.seo.highlights.map((h) => `<div class="spec-card"><span class="spec-label">${esc(h.label)}</span><strong class="spec-value">${esc(h.value)}</strong></div>`).join('\n          ')}
        </div>
      </div>
    </section>` : ''}

    ${pack.icon_previews.length > 0 ? `
    <section class="section" id="icon-wall">
      <div class="container">
        <div class="section-head icon-wall-head">
          <div>
            <h2>Preview Icons (${pack.icon_previews.length} Samples)</h2>
            <p class="muted">Test how ${esc(pack.name)} looks against different phone wallpaper themes.</p>
          </div>
          <div class="icon-wall-controls">
            <input type="search" id="icon-sample-search" class="icon-search-input" placeholder="Search icons…" aria-label="Search sample icons">
            <div class="wp-toggles" role="group" aria-label="Wallpaper backdrop">
              <button type="button" class="wp-btn active" data-wp="light">Light</button>
              <button type="button" class="wp-btn" data-wp="dark">Dark</button>
              <button type="button" class="wp-btn" data-wp="pastel">Pastel</button>
              <button type="button" class="wp-btn" data-wp="sunset">Sunset</button>
            </div>
          </div>
        </div>
        <div class="icon-wall wp-light" id="icon-sample-wall">
          ${pack.icon_previews.map((p) => {
            const inner = `<img src="${esc(p.resolvedUrl)}" alt="${esc(pack.name)} ${esc(p.name)} app icon preview" width="${p.width}" height="${p.height}" loading="lazy" decoding="async"><span>${esc(p.name)}</span>`;
            return p.slug
              ? `<a class="icon-sample-tile" href="/icons/icon/${esc(p.slug)}/" data-icon-name="${esc(p.name.toLowerCase())}" data-track-utm="true">${inner}</a>`
              : `<div class="icon-sample-tile" data-icon-name="${esc(p.name.toLowerCase())}">${inner}</div>`;
          }).join('\n          ')}
        </div>
      </div>
    </section>` : ''}

    <section class="section section-soft">
      <div class="container">
        <h2>How to Apply ${esc(pack.name)}</h2>
        <div class="tabs-shell" data-tab-group>
          <div class="tab-bar" role="tablist">
            <button type="button" class="tab-btn" role="tab" aria-selected="true" data-target="tab-android">Android (Play Store / Launcher)</button>
            <button type="button" class="tab-btn" role="tab" aria-selected="false" data-target="tab-ios">iPhone (iOS Shortcuts)</button>
            <button type="button" class="tab-btn" role="tab" aria-selected="false" data-target="tab-desktop">Stream Deck &amp; Notion</button>
          </div>
          <div class="tab-panel" id="tab-android" role="tabpanel">
            <ol class="step-list">
              <li>Install ${hasPlay ? 'from Google Play Store' : 'a compatible launcher (' + esc(pack.launchers.slice(0, 4).join(', ')) + ')'}.</li>
              <li>Open Launcher Settings → Look &amp; Feel / Appearance → Icon Pack.</li>
              <li>Select <strong>${esc(pack.name)}</strong> to theme your entire home screen instantly.</li>
            </ol>
          </div>
          <div class="tab-panel" id="tab-ios" role="tabpanel" hidden>
            <ol class="step-list">
              <li>Extract your downloaded PNG pack into Apple Files or Photos.</li>
              <li>Open <strong>Shortcuts</strong> → tap <strong>+</strong> → add <strong>Open App</strong> and pick the app.</li>
              <li>Tap the share/menu icon → <strong>Add to Home Screen</strong> → select the matching icon PNG.</li>
            </ol>
          </div>
          <div class="tab-panel" id="tab-desktop" role="tabpanel" hidden>
            <p>All included <strong>${esc(pack.resolution)}</strong> files have transparent backgrounds and drop right into Elgato Stream Deck, Touch Portal, Notion covers, and desktop folders.</p>
          </div>
        </div>
      </div>
    </section>

    ${pack.slides.length > 0 ? `
    <section class="section">
      <div class="container">
        <h2>Showcase Gallery</h2>
        <div class="icon-gallery-grid">
          ${pack.slides.map((s) => `<figure class="icon-gallery-fig">
            <button type="button" class="hero-slide-zoom" data-lightbox-src="${esc(s.resolvedUrl)}" data-lightbox-alt="${esc(s.alt_text)}" data-lightbox-cap="${esc(s.pin_title)}">
              <img src="${esc(s.resolvedUrl)}" ${buildSrcsetAttr(s, '(max-width: 600px) 100vw, (max-width: 960px) 50vw, 480px')} alt="${esc(s.alt_text)}" width="${s.width}" height="${s.height}" loading="lazy" decoding="async">
            </button>
            <figcaption>${esc(s.pin_title)}</figcaption>
          </figure>`).join('\n          ')}
        </div>
      </div>
    </section>` : ''}

    ${pack.seo?.description_markdown ? `
    <section class="section section-soft">
      <div class="container prose">${renderSafeMarkdown(pack.seo.description_markdown)}</div>
    </section>` : ''}

    <section class="section">
      <div class="container">
        <h2>Frequently Asked Questions</h2>
        <div class="faq-list">
          ${faqs.map((f) => `<details class="faq-item"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n          ')}
        </div>
      </div>
    </section>

    ${related.length > 0 ? `
    <section class="section section-soft">
      <div class="container">
        <div class="section-head">
          <h2>Related Icon Packs</h2>
          <a class="btn btn-outline btn-sm" href="/icons/" data-track-utm="true">View All Icons</a>
        </div>
        <div class="product-grid">
          ${related.map((r, idx) => renderIconPackCard(r, idx + 4)).join('\n')}
        </div>
      </div>
    </section>` : ''}

    <dialog id="lightbox-dialog" class="sm-modal lightbox" closedby="any" aria-label="Slide preview">
      <div class="modal-bar"><strong>Showcase Slide</strong><button type="button" class="btn btn-outline btn-sm" data-close-dialog>Close</button></div>
      <img id="lightbox-img" class="lightbox-img" src="" alt="">
      <div id="lightbox-cap" class="lightbox-cap"></div>
    </dialog>
  </main>` +
    renderIconFooter(site, { includeCheckout: hasDirectDodo })
  );
}

export function buildIconSetupPage(site, domain, pack, allPacks) {
  const canonical = `${domain}/icons/${pack.slug}/setup/`;
  const related = selectRelatedIconPacks(pack, allPacks, 4);
  return (
    renderIconHead({
      site,
      title: `${pack.name} Setup Guide — Android & iOS Install | ${site.brand_name} Icons`,
      description: `Step-by-step installation guide for ${pack.name} icon pack on Android (Google Play, Nova, Niagara, Lawnchair) and iPhone (iOS Shortcuts).`,
      canonical,
      ogImage: pack.slides[0]?.absoluteUrl || `${domain}/favicon.svg`,
      domain,
    }) +
    renderIconHeader(site, canonical) +
    `
  <main class="container section">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/icons/">Icons</a> / <a href="/icons/${esc(pack.slug)}/">${esc(pack.name)}</a> / <span>Setup Guide</span>
    </nav>
    <h1>Welcome! Let's apply ${esc(pack.name)}</h1>
    <p class="hero-lead">Follow the steps below for Android or iPhone. Need help? Email <a href="mailto:${esc(site.support_email)}">${esc(site.support_email)}</a>.</p>
    <div class="icon-cta-stack" style="max-width:460px;margin:18px 0 28px">
      ${pack.play_store_url ? `<a class="btn icon-btn-play" href="${esc(pack.play_store_url)}" target="_blank" rel="noopener noreferrer">Open on Google Play Store</a>` : ''}
      ${pack.drive_zip_url ? `<a class="btn btn-outline" href="${esc(pack.drive_zip_url)}" target="_blank" rel="noopener noreferrer">Download Backup PNG Pack (.ZIP)</a>` : ''}
    </div>
    <ol class="step-list">
      <li><strong>Android:</strong> Install ${pack.play_store_url ? 'via Google Play Store' : 'the PNG pack'}, open Nova, Niagara, Lawnchair, Smart, or Action Launcher, go to <em>Icon Pack</em> settings, and select <strong>${esc(pack.name)}</strong>.</li>
      <li><strong>iPhone (iOS):</strong> Unzip the PNG folder, open Apple <em>Shortcuts</em> → <em>+</em> → <em>Open App</em> → <em>Add to Home Screen</em> → pick the icon image.</li>
      <li><strong>Stream Deck &amp; Notion:</strong> Drag any transparent ${esc(pack.resolution)} icon straight into your software.</li>
    </ol>
    ${related.length > 0 ? `
    <section class="section">
      <h2>More from ${esc(site.brand_name)} Icons</h2>
      <div class="product-grid">${related.map((r, i) => renderIconPackCard(r, i)).join('\n')}</div>
    </section>` : ''}
  </main>` +
    renderIconFooter(site)
  );
}

/* ---------- Single Icons Enrichment, Listing Page & Detail Page ---------- */

export function enrichSingleIcons(rawIcons, site, { domain, mediaBaseUrl = '', r2Prefix = 'p' } = {}) {
  const cleanDomain = String(domain || site.domain).replace(/\/$/, '');
  const cleanBase = String(mediaBaseUrl || '').trim().replace(/\/+$/, '');
  const cleanPrefix = String(r2Prefix || site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
  const toAbs = (u) => (!u ? '' : /^https?:\/\//i.test(u) ? u : `${cleanDomain}${u.startsWith('/') ? '' : '/'}${u}`);

  return (Array.isArray(rawIcons) ? rawIcons : []).map((raw) => {
    const slug = String(raw.slug || '');
    const fname = path.basename(String(raw.seo_filename || `${slug}.png`));
    const resolvedUrl =
      safeHref(raw.preview_url, '') ||
      (raw.pack_slug
        ? (cleanBase ? `${cleanBase}/${cleanPrefix}/icons/${raw.pack_slug}/previews/${fname}` : `/icons/${raw.pack_slug}/previews/${fname}`)
        : (cleanBase ? `${cleanBase}/${cleanPrefix}/icons/single/${slug}/${fname}` : `/icons/single/${slug}/${fname}`));
    const priceUsd = Math.max(0, Number(raw.price_usd ?? 0));
    return {
      ...raw,
      slug,
      name: String(raw.name || slug),
      app_name: String(raw.app_name || raw.name || slug),
      category: String(raw.category || 'other').toLowerCase(),
      styles: Array.isArray(raw.styles) && raw.styles.length > 0 ? raw.styles.map((s) => String(s).toLowerCase()) : ['kawaii'],
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      dominant_colors: Array.isArray(raw.dominant_colors) ? raw.dominant_colors : [],
      price_usd: priceUsd,
      is_free: Boolean(raw.is_free || priceUsd === 0),
      play_store_url: safeHref(raw.play_store_url, ''),
      etsy_url: safeHref(raw.etsy_url, ''),
      gumroad_url: safeHref(raw.gumroad_url, ''),
      download_url: safeHref(raw.download_url, ''),
      resolvedUrl,
      absoluteUrl: toAbs(resolvedUrl),
      width: Number(raw.width || 256),
      height: Number(raw.height || 256),
    };
  });
}

export function buildSingleIconsListingPage(site, domain, icons) {
  const canonical = `${domain}/icons/browse/`;
  const catCounts = new Map();
  for (const ic of icons) catCounts.set(ic.category, (catCounts.get(ic.category) || 0) + 1);
  const catList = [...catCounts.entries()].sort((a, b) => b[1] - a[1]);
  const firstImg = icons[0]?.absoluteUrl || `${domain}/favicon.svg`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode([
        { name: 'Icons', url: `${domain}/icons/` },
        { name: 'Single Icons', url: canonical },
      ], canonical),
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `Browse Individual App Icons | ${site.brand_name} Icons`,
        description: 'Browse individual handcrafted Android & iOS app icons by app category and style on light, dark, pastel, or sunset wallpapers.',
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: icons.length,
          itemListElement: icons.slice(0, 60).map((ic, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${domain}/icons/icon/${ic.slug}/`,
            name: `${ic.name} — ${titleCase(ic.styles[0] || 'kawaii')} App Icon`,
          })),
        },
      },
    ],
  };

  return (
    renderIconHead({
      site,
      title: `Browse Single App Icons (Android & iOS) | ${site.brand_name} Icons`,
      description: 'Search handcrafted Android & iOS app icons by app category and test them live on light, dark, pastel, and sunset wallpapers.',
      canonical,
      ogImage: firstImg,
      jsonLd,
      domain,
    }) +
    renderIconHeader(site, canonical) +
    `
  <main>
    <section class="icons-hero">
      <div class="container">
        <span class="eyebrow">${esc(site.brand_name)} Icons · Individual Directory</span>
        <h1>Browse Single App Icons</h1>
        <p class="hero-lead">Preview individual handcrafted app icons across light, dark, pastel, and sunset phone wallpapers. Click any icon to inspect sizes, colors, and its full pack.</p>
      </div>
    </section>
    <section class="section">
      <div class="container">
        ${icons.length > 0 ? `
        <div class="icons-toolbar">
          <div class="filter-pills" role="tablist" aria-label="Filter icons by app category">
            <button type="button" class="filter-pill" role="tab" aria-selected="true" data-single-cat="all">All <span class="pill-count">${icons.length}</span></button>
            ${catList.map(([c, cnt]) => `<button type="button" class="filter-pill" role="tab" aria-selected="false" data-single-cat="${esc(c)}">${esc(titleCase(c))} <span class="pill-count">${cnt}</span></button>`).join('\n            ')}
          </div>
          <div class="icon-wall-controls">
            <input type="search" id="single-icons-search" class="icon-search-input" placeholder="Search app icon…" aria-label="Search app icons">
            <div class="wp-toggles" role="group" aria-label="Wallpaper backdrop">
              <button type="button" class="wp-btn active" data-wp="light">Light</button>
              <button type="button" class="wp-btn" data-wp="dark">Dark</button>
              <button type="button" class="wp-btn" data-wp="pastel">Pastel</button>
              <button type="button" class="wp-btn" data-wp="sunset">Sunset</button>
            </div>
          </div>
        </div>
        <div class="icon-wall wp-light" id="icon-sample-wall">
          ${icons.map((ic) => `<a class="icon-sample-tile" href="/icons/icon/${esc(ic.slug)}/" data-single-tile data-cat="${esc(ic.category)}" data-icon-name="${esc(`${ic.name} ${ic.app_name} ${ic.category} ${ic.styles.join(' ')} ${ic.pack_name || ''}`.toLowerCase())}" data-track-utm="true">
            <img src="${esc(ic.resolvedUrl)}" alt="${esc(ic.alt_text || ic.name)}" width="${ic.width}" height="${ic.height}" loading="lazy" decoding="async">
            <span>${esc(ic.name)}</span>
          </a>`).join('\n          ')}
        </div>
        <p class="icons-empty" id="single-empty" hidden>No icons match that filter yet.</p>` : `
        <div class="icons-empty-card">
          <h2>Single Icons Directory Launching Soon</h2>
          <p>Individual app icon pages appear automatically as soon as icon packs are published.</p>
          <a class="btn btn-dark" href="/icons/">View Icon Packs →</a>
        </div>`}
      </div>
    </section>
  </main>` +
    renderIconFooter(site)
  );
}

export function buildSingleIconPage(site, domain, icon, parentPack, allIcons) {
  const canonical = `${domain}/icons/icon/${icon.slug}/`;
  const styleLabel = titleCase(icon.styles?.[0] || 'kawaii');
  const year = new Date().getUTCFullYear();
  const related = (allIcons || [])
    .filter((o) => o.slug !== icon.slug)
    .map((o) => ({
      ic: o,
      score: (o.category === icon.category ? 5 : 0) + (o.pack_slug && o.pack_slug === icon.pack_slug ? 2.5 : 0) + (o.styles || []).filter((s) => (icon.styles || []).includes(s)).length,
    }))
    .sort((a, b) => b.score - a.score || a.ic.name.localeCompare(b.ic.name))
    .slice(0, 8)
    .map((x) => x.ic);

  const playUrl = icon.play_store_url || parentPack?.play_store_url || '';
  const etsyUrl = icon.etsy_url || parentPack?.etsy_url || '';
  const gumroadUrl = icon.gumroad_url || parentPack?.gumroad_url || '';
  const priceLabel = icon.is_free ? 'FREE' : `$${Number(icon.price_usd || parentPack?.price_usd || 0).toFixed(2)} USD`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(site, domain),
      buildWebSiteNode(site, domain),
      buildBreadcrumbNode([
        { name: 'Icons', url: `${domain}/icons/` },
        ...(parentPack ? [{ name: parentPack.name, url: `${domain}/icons/${parentPack.slug}/` }] : [{ name: 'Single Icons', url: `${domain}/icons/browse/` }]),
        { name: icon.name, url: canonical },
      ], canonical),
      {
        '@type': 'ImageObject',
        '@id': `${canonical}#image`,
        url: icon.absoluteUrl,
        contentUrl: icon.absoluteUrl,
        encodingFormat: inferImageMime(icon.absoluteUrl),
        name: `${icon.name} — ${styleLabel} App Icon`,
        caption: icon.alt_text || `${icon.name} ${styleLabel.toLowerCase()} app icon`,
        width: icon.width,
        height: icon.height,
        representativeOfPage: true,
        creator: { '@id': `${domain}/#organization` },
        copyrightHolder: { '@id': `${domain}/#organization` },
        creditText: site.brand_name,
        copyrightNotice: `© ${year} ${site.brand_name}. All rights reserved.`,
        license: `${domain}/license/`,
        acquireLicensePage: canonical,
        keywords: (icon.tags || []).join(', '),
      },
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: icon.seo?.title || `${icon.name} — ${styleLabel} App Icon`,
        description: icon.seo?.meta_description || icon.subtitle,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${domain}/#website` },
        primaryImageOfPage: { '@id': `${canonical}#image` },
      },
    ],
  };

  return (
    renderIconHead({
      site,
      title: icon.seo?.title || `${icon.name} — ${styleLabel} App Icon | ${site.brand_name} Icons`,
      description: icon.seo?.meta_description || icon.subtitle || `${icon.name} aesthetic app icon for Android & iOS.`,
      canonical,
      ogImage: icon.absoluteUrl,
      ogImageAlt: icon.alt_text || icon.name,
      ogImageWidth: icon.width,
      ogImageHeight: icon.height,
      jsonLd,
      domain,
    }) +
    renderIconHeader(site, canonical) +
    `
  <main>
    <nav class="breadcrumb container" aria-label="Breadcrumb">
      <a href="/icons/" data-track-utm="true">Icons</a> /
      ${parentPack ? `<a href="/icons/${esc(parentPack.slug)}/" data-track-utm="true">${esc(parentPack.name)}</a> /` : `<a href="/icons/browse/" data-track-utm="true">Single Icons</a> /`}
      <span aria-current="page">${esc(icon.name)}</span>
    </nav>

    <section class="container single-icon-hero">
      <div class="single-icon-stage wp-light" id="icon-sample-wall">
        <div class="single-icon-frame">
          <img src="${esc(icon.resolvedUrl)}" alt="${esc(icon.alt_text || icon.name)}" width="${icon.width}" height="${icon.height}">
          <span class="single-icon-label">${esc(icon.app_name || icon.name)}</span>
        </div>
        <div class="wp-toggles" role="group" aria-label="Test wallpaper theme">
          <button type="button" class="wp-btn active" data-wp="light">Light</button>
          <button type="button" class="wp-btn" data-wp="dark">Dark</button>
          <button type="button" class="wp-btn" data-wp="pastel">Pastel</button>
          <button type="button" class="wp-btn" data-wp="sunset">Sunset</button>
        </div>
      </div>

      <div class="hero-info-col">
        <div class="icon-style-row">
          <span class="cat-badge-inline">${esc(titleCase(icon.category))}</span>
          ${(icon.styles || []).slice(0, 3).map((st) => `<span class="icon-style-chip">${esc(titleCase(st))}</span>`).join('')}
        </div>
        <h1>${esc(icon.name)} — ${esc(styleLabel)} App Icon</h1>
        <p class="hero-sub">${esc(icon.subtitle || `Handcrafted ${styleLabel.toLowerCase()} ${icon.name} icon for Android launchers & iPhone iOS Shortcuts.`)}</p>

        ${icon.dominant_colors.length > 0 ? `<div class="swatch-row" aria-label="Color palette">
          ${icon.dominant_colors.map((hex) => `<span class="color-swatch" title="${esc(hex)}" style="background:${esc(safeHex(hex, '#FF6E8E'))}"></span>`).join('')}
        </div>` : ''}

        <div class="icon-cta-stack">
          ${parentPack ? `<a class="btn btn-primary" href="/icons/${esc(parentPack.slug)}/" data-track-utm="true">Get Full ${esc(parentPack.name)} Pack (${parentPack.icon_count}+ Icons · ${esc(priceLabel)})</a>` : ''}
          ${playUrl ? `<a class="btn icon-btn-play" href="${esc(playUrl)}" target="_blank" rel="noopener noreferrer" data-track-utm="true"><span aria-hidden="true">▶</span> Get on Google Play Store</a>` : ''}
          ${gumroadUrl ? `<a class="btn btn-outline" href="${esc(gumroadUrl)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Buy Direct — Instant ZIP</a>` : ''}
          ${etsyUrl ? `<a class="btn btn-outline" href="${esc(etsyUrl)}" target="_blank" rel="noopener noreferrer" data-track-utm="true">Buy on Etsy</a>` : ''}
          ${icon.is_free && icon.download_url ? `<a class="btn btn-dark" href="${esc(icon.download_url)}" target="_blank" rel="noopener noreferrer">Download Free PNG</a>` : ''}
        </div>

        <div class="icon-trust-strip">
          <span>✓ ${esc(icon.resolution || '512×512 PNG')}</span>
          <span>✓ Transparent BG</span>
          <span>✓ Android &amp; iOS Shortcuts</span>
        </div>
      </div>
    </section>

    ${related.length > 0 ? `
    <section class="section section-soft">
      <div class="container">
        <div class="section-head">
          <h2>Related ${esc(titleCase(icon.category))} &amp; Matching Icons</h2>
          <a class="btn btn-outline btn-sm" href="/icons/browse/" data-track-utm="true">Browse All Icons</a>
        </div>
        <div class="icon-wall wp-light">
          ${related.map((r) => `<a class="icon-sample-tile" href="/icons/icon/${esc(r.slug)}/" data-track-utm="true">
            <img src="${esc(r.resolvedUrl)}" alt="${esc(r.alt_text || r.name)}" width="${r.width}" height="${r.height}" loading="lazy" decoding="async">
            <span>${esc(r.name)}</span>
          </a>`).join('\n          ')}
        </div>
      </div>
    </section>` : ''}
  </main>` +
    renderIconFooter(site)
  );
}

/* ---------- Isolated Icons Sub-Branch Sitemaps (`/icons/sitemap.xml`, `/icons/image-sitemap.xml`, `/icons/video-sitemap.xml`) ---------- */

export function buildIconsSitemapXml(domain, packs, singleIcons = [], today = new Date().toISOString().slice(0, 10)) {
  const all = [...(packs || []), ...(singleIcons || [])];
  const newest = all.reduce((max, p) => {
    const dt = toIsoDate(p.updatedAt || p.createdAt, '');
    return dt && dt > max ? dt : max;
  }, '') || today;
  const urls = [
    { loc: `${domain}/icons/`, priority: '1.0', lastmod: newest },
    { loc: `${domain}/icons/browse/`, priority: '0.85', lastmod: newest },
    ...(packs || []).flatMap((p) => {
      const lm = toIsoDate(p.updatedAt || p.createdAt, today);
      return [
        { loc: `${domain}/icons/${p.slug}/`, priority: '0.9', lastmod: lm },
        { loc: `${domain}/icons/${p.slug}/setup/`, priority: '0.5', lastmod: lm },
      ];
    }),
    ...(singleIcons || []).map((ic) => ({
      loc: `${domain}/icons/icon/${ic.slug}/`,
      priority: '0.8',
      lastmod: toIsoDate(ic.updatedAt || ic.createdAt, today),
    })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${xmlEsc(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <priority>${u.priority}</priority>\n  </url>`).join('\n')}
</urlset>
`;
}

export function buildIconsImageSitemapXml(domain, packs, singleIcons = []) {
  const packBlocks = buildIconsImageSitemapXmlBlocks(domain, packs);
  const iconBlocks = (singleIcons || []).map((ic) => `  <url>
    <loc>${xmlEsc(`${domain}/icons/icon/${ic.slug}/`)}</loc>
    <image:image>
      <image:loc>${xmlEsc(ic.absoluteUrl)}</image:loc>
      <image:title>${xmlEsc(`${ic.name} — App Icon`)}</image:title>
      <image:caption>${xmlEsc(ic.alt_text || ic.name)}</image:caption>
    </image:image>
  </url>`).join('\n');
  const combined = [packBlocks, iconBlocks].filter(Boolean).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${combined}
</urlset>
`;
}

export function buildIconsVideoSitemapXml(site, domain, packs, today = new Date().toISOString().slice(0, 10)) {
  const blocks = buildIconsVideoSitemapXmlBlocks(site, domain, packs, today);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${blocks}
</urlset>
`;
}

/* ---------- Sitemaps & Product Feeds Integration (Kept for Standalone Helpers) ---------- */

export function buildIconsSitemapEntries(domain, packs, today = new Date().toISOString().slice(0, 10)) {
  const newest = (packs || []).reduce((max, p) => {
    const dt = toIsoDate(p.updatedAt || p.createdAt, '');
    return dt && dt > max ? dt : max;
  }, '') || today;
  return [
    { loc: `${domain}/icons/`, priority: '0.9', lastmod: newest },
    ...(packs || []).flatMap((p) => {
      const lm = toIsoDate(p.updatedAt || p.createdAt, today);
      return [
        { loc: `${domain}/icons/${p.slug}/`, priority: '0.9', lastmod: lm },
        { loc: `${domain}/icons/${p.slug}/setup/`, priority: '0.5', lastmod: lm },
      ];
    }),
  ];
}

export function buildIconsImageSitemapXmlBlocks(domain, packs) {
  return (packs || [])
    .filter((p) => p.slides && p.slides.length > 0)
    .map((p) => `  <url>
    <loc>${xmlEsc(`${domain}/icons/${p.slug}/`)}</loc>
${p.slides.map((s) => `    <image:image>
      <image:loc>${xmlEsc(s.absoluteUrl)}</image:loc>
      <image:title>${xmlEsc(s.pin_title)}</image:title>
      <image:caption>${xmlEsc(s.alt_text)}</image:caption>
    </image:image>`).join('\n')}
  </url>`)
    .join('\n');
}

export function buildIconsVideoSitemapXmlBlocks(site, domain, packs, today = new Date().toISOString().slice(0, 10)) {
  const cleanDomain = String(domain || site.domain).replace(/\/+$/, '');
  return (packs || [])
    .filter((p) => p.resolvedVideos && p.resolvedVideos.length > 0)
    .map((p) => {
      const pubDate = toFullIso(p.createdAt || p.updatedAt, today);
      const tags = (p.tags || []).slice(0, 10);
      return `  <url>
    <loc>${xmlEsc(`${cleanDomain}/icons/${p.slug}/`)}</loc>
${p.resolvedVideos.map((v) => {
  const absContent = /^https?:\/\//i.test(v.url) ? v.url : `${cleanDomain}${v.url.startsWith('/') ? '' : '/'}${v.url}`;
  const posterRaw = v.poster || p.slides?.[0]?.absoluteUrl || `${cleanDomain}/favicon.svg`;
  const absPoster = /^https?:\/\//i.test(posterRaw) ? posterRaw : `${cleanDomain}${posterRaw.startsWith('/') ? '' : '/'}${posterRaw}`;
  return `    <video:video>
      <video:thumbnail_loc>${xmlEsc(absPoster)}</video:thumbnail_loc>
      <video:title>${xmlEsc(String(v.title).slice(0, 100))}</video:title>
      <video:description>${xmlEsc(String(v.caption).slice(0, 2000))}</video:description>
      <video:content_loc>${xmlEsc(absContent)}</video:content_loc>
      <video:duration>${Math.max(1, Math.min(28800, Math.round(Number(v.duration_ms || 15000) / 1000)))}</video:duration>
      <video:publication_date>${xmlEsc(pubDate)}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:category>App Icon Packs</video:category>
${tags.map((t) => `      <video:tag>${xmlEsc(t)}</video:tag>`).join('\n')}
    </video:video>`;
}).join('\n')}
  </url>`;
    })
    .join('\n');
}
