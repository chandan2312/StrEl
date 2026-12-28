/**
 * Streamochi Automation Suite:
 *  - Multi-channel Marketing & Seller Kit generator (Etsy 13 tags <=20 chars, Pinterest 2:3 pin pack,
 *    Social hooks, strictly Etsy-compliant Buyer Delivery PDF card, IPTC/XMP template).
 *  - Catalog Completeness & Quality Auditor (`auditCatalogCompleteness`).
 *  - Instant Search Engine Indexing via IndexNow (`notifyIndexNow` -> Bing/Yandex/DuckDuckGo/Yahoo).
 */
import { getTaxonomy } from './addons.mjs';

function titleCase(s) {
  return String(s || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Normalizes a candidate tag to satisfy Etsy's strict 20-character max tag rule.
 */
function toEtsyTag20(raw) {
  let clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length <= 20) return clean;
  // Drop trailing words until <= 20 chars so words are never cut awkwardly
  const words = clean.split(' ');
  while (words.length > 1 && words.join(' ').length > 20) words.pop();
  const joined = words.join(' ');
  return joined.length <= 20 ? joined : joined.slice(0, 20).trim();
}

export function buildEtsyTags13(item) {
  const tax = getTaxonomy(item);
  const pool = [
    ...(item?.seo?.tags || []),
    ...tax.sub_tags.map((t) => `${t} stream`),
    ...tax.themes.map((t) => `${t} twitch overlay`),
    'streamelements',
    'stream pet',
    'twitch overlay',
    'youtube live overlay',
    'kick overlay',
    'obs widget',
    'streamlabs widget',
    'tiktok live overlay',
    'vtuber asset',
    'pngtuber widget',
    'cozy stream pack',
    'animated overlay',
    'streamer gift',
  ];
  const seen = new Set();
  const out = [];
  for (const raw of pool) {
    const tag = toEtsyTag20(raw);
    if (tag && tag.length >= 2 && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
      if (out.length === 13) break;
    }
  }
  return out;
}

const BOARD_BY_CATEGORY = {
  'stream-pets': 'StreamElements Stream Pets & PNGTubers',
  'stream-villages': 'Interactive Stream Villages & Worlds',
  'avatars-army': 'Stream Avatars & Chat Crowd Widgets',
  'chat-widgets': 'Cute Twitch Chat Boxes, Alerts & Goal Bars',
  overlays: 'Cozy Twitch Overlays & Animated Scenes',
  bundles: 'Complete Cozy Stream Starter Bundles',
};

const SECTION_BY_CATEGORY = {
  'stream-pets': 'Stream Pets & Avatars',
  'stream-villages': 'Stream Villages',
  'avatars-army': 'Avatars Armies',
  'chat-widgets': 'Chat Widgets & Goals',
  overlays: 'Full Overlay Packs',
  bundles: 'Creator Bundles',
};

/**
 * Generates ready-to-post marketing, Etsy, Pinterest, IPTC & Buyer PDF copy for any product.
 * Strictly Etsy-policy compliant (never includes fee-avoidance copy in buyer_pdf_card).
 */
export function generatePublishKit(item, site = {}, domain = 'https://streamochi.com') {
  const cleanDomain = String(domain || site.domain || 'https://streamochi.com').replace(/\/+$/, '');
  const brand = site.brand_name || 'Streamochi';
  const tax = getTaxonomy(item);
  const primaryTheme = tax.themes[0] || 'cozy';
  const catId = item.category || 'stream-pets';
  const catLabel = (site.categories || []).find((c) => c.id === catId)?.label || titleCase(catId);
  const productUrl = `${cleanDomain}/p/${item.slug}/`;
  const setupUrl = `${cleanDomain}/p/${item.slug}/setup/`;
  const licenseUrl = `${cleanDomain}/license/`;
  const etsyTags = buildEtsyTags13(item);
  const bullets = Array.isArray(item?.seo?.summary_bullets) ? item.seo.summary_bullets : [];
  const priceLabel = `$${Number(item.price_usd || 0).toFixed(2)} USD`;

  const etsyTitle = `${item.name} — ${item.subtitle || catLabel} | StreamElements Twitch YouTube Kick OBS`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  const etsyDescription = [
    `${item.name} — ${item.subtitle || catLabel}`,
    '',
    item.seo?.meta_description || `Interactive ${brand} digital asset hosted 100% free on StreamElements.`,
    '',
    '✨ Highlights:',
    ...bullets.map((b) => `• ${b}`),
    '',
    '🎮 Compatibility:',
    'Twitch · YouTube Live · Kick · StreamElements · OBS Studio · Streamlabs Desktop · TikTok LIVE Studio · Meld Studio',
    '',
    '📦 What You Receive:',
    '• Instant Download PDF with 1-Click StreamElements Install Link',
    '• Backup Manual Files (.ZIP) & Step-by-Step Setup Hub Guide',
    '• Free Lifetime Updates & Support',
    '',
    '⚠️ Digital download — no physical item is shipped. Personal & monetized creator license included.',
  ].join('\n');

  const boardBase = BOARD_BY_CATEGORY[catId] || `${brand} Streaming Assets`;
  const boardName = `${titleCase(primaryTheme)} ${boardBase}`.slice(0, 80);
  const pinDest = `${productUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=${encodeURIComponent(primaryTheme)}`;
  const shortDesc = item.seo?.meta_description || `${item.name} — cozy StreamElements ${catLabel.toLowerCase()} with live browser preview.`;

  const pinterestPins = [
    {
      variant: 'hook-hero',
      aspect: '2:3',
      dimensions: '1000x1500',
      board_name: boardName,
      pin_title: `${item.name} — ${titleCase(primaryTheme)} ${catLabel} for Twitch & OBS`,
      pin_description: `${shortDesc} Runs free on StreamElements with zero coding — test the live interactive preview!`,
      destination_url: `${pinDest}&utm_content=hook-hero`,
    },
    {
      variant: 'in-use-mockup',
      aspect: '2:3',
      dimensions: '1000x1500',
      board_name: boardName,
      pin_title: `Live in OBS: ${item.name} (${catLabel} Preview)`,
      pin_description: `See how ${item.name} looks inside a real Twitch, YouTube Live, or Kick stream layout. 1-click StreamElements install.`,
      destination_url: `${pinDest}&utm_content=in-use-mockup`,
    },
    {
      variant: 'feature-collage',
      aspect: '2:3',
      dimensions: '1000x1500',
      board_name: boardName,
      pin_title: `Everything Inside ${item.name} — No-Code Stream Widget`,
      pin_description: `${bullets[0] || shortDesc} Compatible with OBS Studio, Streamlabs, TikTok LIVE & Meld Studio.`,
      destination_url: `${pinDest}&utm_content=feature-collage`,
    },
    {
      variant: 'series-bundle',
      aspect: '2:3',
      dimensions: '1000x1500',
      board_name: `${titleCase(primaryTheme)} Cozy Stream Setup Ideas`,
      pin_title: `Complete Your ${titleCase(primaryTheme)} Stream Setup with ${item.name}`,
      pin_description: `Pair ${item.name} with matching ${brand} pets, chat widgets, and overlay packs tuned to the same ${primaryTheme} palette.`,
      destination_url: `${pinDest}&utm_content=series-bundle`,
    },
    {
      variant: 'lens-clean',
      aspect: '2:3',
      dimensions: '1000x1500',
      board_name: boardName,
      pin_title: `${item.name} | ${brand} ${catLabel}`,
      pin_description: `Clean aesthetic preview of ${item.name} (${priceLabel}). Zero monthly fees, instant StreamElements setup.`,
      destination_url: `${pinDest}&utm_content=lens-clean`,
    },
  ];

  const hashtags = [
    '#StreamElements',
    '#TwitchOverlay',
    '#CozyStreamer',
    '#OBStudio',
    `#${catLabel.replace(/[^a-zA-Z0-9]+/g, '')}`,
    `#${titleCase(primaryTheme).replace(/\s+/g, '')}Stream`,
  ];

  return {
    slug: item.slug,
    cluster: primaryTheme,
    product_url: productUrl,
    setup_url: setupUrl,
    etsy_copy: {
      section: SECTION_BY_CATEGORY[catId] || catLabel,
      title: etsyTitle,
      tags_13: etsyTags,
      description: etsyDescription,
    },
    pinterest_pins: pinterestPins,
    social_posts: {
      x_post: `New drop on ${brand}: ${item.name} (${priceLabel})!\n\n${bullets[0] || shortDesc}\n\nTry the live preview right in your browser: ${productUrl}?utm_source=x&utm_medium=social\n\n${hashtags.slice(0, 4).join(' ')}`,
      tiktok_hook: `POV: Your stream just got a ${primaryTheme} upgrade with ${item.name} — runs free inside StreamElements with zero coding!`,
      discord_announcement: `**New ${catLabel} Drop: ${item.name}** (${priceLabel})\n${shortDesc}\n• Live Preview & Details: ${productUrl}?utm_source=discord&utm_medium=community\n• Works on Twitch, YouTube Live & Kick (OBS / Streamlabs / TikTok LIVE / Meld)`,
      hashtags,
    },
    // Strictly Etsy-policy compliant: onboarding, live demo, 1-click install, support ONLY
    buyer_pdf_card: {
      heading: `Welcome to ${brand}! Let's get ${item.name} live.`,
      setup_hub_url: `${setupUrl}?utm_source=etsy_pdf&utm_medium=pdf`,
      streamelements_share_url: item.streamelements_share_url || '',
      steps: [
        'Open your Setup Hub link above and click 1-Click StreamElements Install (or grab your backup .ZIP pack).',
        `Select the ${item.name} layer inside StreamElements to tweak colors, sizing, and commands — zero coding needed.`,
        'Copy your Overlay Browser Source URL into OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, or Meld Studio (1920x1080).',
      ],
      support_email: site.support_email || 'hello@streamochi.com',
    },
    iptc_template: {
      Creator: brand,
      Credit: brand,
      CopyrightNotice: `© ${new Date().getUTCFullYear()} ${brand}. All rights reserved.`,
      RightsUsageTerms: licenseUrl,
      Headline: `${item.name} — ${item.subtitle || catLabel}`,
      Description: item.seo?.meta_description || shortDesc,
      Keywords: etsyTags.slice(0, 12),
    },
  };
}

/**
 * Audits every product in the catalog so you (or your AI) know immediately
 * what is live-ready vs still missing links, videos, slides, or Dodo IDs.
 */
export function auditCatalogCompleteness(products = []) {
  const items = products.map((p) => {
    const missing = [];
    const slideCount = Array.isArray(p.slides) ? p.slides.length : 0;
    const hasVid1 = Boolean(p.promo_video_url);
    const hasVid2 = Array.isArray(p.videos) && p.videos.length > 0;
    const hasZip = Boolean(p.drive_zip_url || p.private_zip_storage);
    const hasEtsy = Boolean(p.etsy_url);
    const hasSeShare = Boolean(p.streamelements_share_url);
    const hasDodo = Boolean(p.dodo_product_id);
    const hasR2 = Boolean(p.media_base_url);

    if (slideCount < 10) missing.push(`slides (${slideCount}/10)`);
    if (!hasVid1) missing.push('promo_video (pos 2)');
    if (!hasVid2) missing.push('promo_video_2 (pos 5)');
    if (!hasEtsy) missing.push('etsy_url');
    if (!hasSeShare) missing.push('streamelements_share_url');
    if (!hasDodo) missing.push('dodo_product_id');
    if (!hasZip) missing.push('buyer_zip / drive_zip_url');
    if (!hasR2) missing.push('r2_cdn');

    const totalChecks = 8;
    const passed = totalChecks - missing.length;
    return {
      slug: p.slug,
      name: p.name,
      category: p.category,
      is_published: p.is_published !== false,
      readiness_pct: Math.round((passed / totalChecks) * 100),
      slide_count: slideCount,
      missing,
    };
  });

  const avgReadiness = items.length > 0 ? Math.round(items.reduce((s, x) => s + x.readiness_pct, 0) / items.length) : 0;
  return {
    total_products: items.length,
    published_products: items.filter((i) => i.is_published).length,
    ready_100_pct: items.filter((i) => i.readiness_pct === 100).length,
    average_readiness_pct: avgReadiness,
    items: items.sort((a, b) => a.readiness_pct - b.readiness_pct || a.slug.localeCompare(b.slug)),
  };
}

/**
 * Sends a free instant indexing notification via IndexNow (Bing, Yandex, DuckDuckGo, Yahoo, Naver).
 * Non-blocking and safe: returns `{ sent: false, reason }` if unconfigured or offline.
 */
export async function notifyIndexNow({
  urls = [],
  domain = 'https://streamochi.com',
  key = process.env.INDEXNOW_KEY || '',
  fetchImpl = fetch,
} = {}) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return { sent: false, reason: 'INDEXNOW_KEY not configured' };
  const cleanUrls = [...new Set((urls || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)))];
  if (cleanUrls.length === 0) return { sent: false, reason: 'no_urls' };
  let host;
  try {
    host = new URL(domain).hostname;
  } catch {
    return { sent: false, reason: 'invalid_domain' };
  }
  try {
    const res = await fetchImpl('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key: cleanKey,
        keyLocation: `${domain.replace(/\/+$/, '')}/${cleanKey}.txt`,
        urlList: cleanUrls,
      }),
    });
    return { sent: res.ok || res.status === 202, status: res.status, count: cleanUrls.length };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}
