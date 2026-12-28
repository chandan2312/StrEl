/**
 * Zero-Effort Auto-Classifier & Multi-Platform Publish Kit Generator for Streamochi Icon Packs (`/icons/`).
 *
 * Lets an AI publisher send as little as `{ "name": "Pastel Mochi Icons", "price_usd": 2.99 }`
 * plus showcase slides, icon preview thumbnails, optional videos, and store URLs (`play_store_url`, `etsy_url`).
 */

const STYLE_RULES = [
  ['kawaii', ['kawaii', 'cute', 'chibi', 'mochi', 'bunny', 'cat', 'kitty', 'bear', 'frog', 'plush']],
  ['pastel', ['pastel', 'pink', 'strawberry', 'peach', 'lavender', 'mint', 'sky', 'baby', 'soft', 'macaron', 'cream']],
  ['cozy', ['cozy', 'cottage', 'autumn', 'coffee', 'tea', 'matcha', 'knit', 'warm', 'bakery', 'forest', 'nature', 'earthy']],
  ['dark', ['dark', 'amoled', 'black', 'midnight', 'goth', 'gothic', 'obsidian', 'noir', 'monochrome']],
  ['neon', ['neon', 'cyber', 'cyberpunk', 'synth', 'vaporwave', 'glow', 'electric', 'gaming', 'futuristic', 'sci-fi']],
  ['minimal', ['minimal', 'minimalist', 'clean', 'flat', 'line', 'outline', 'glyph', 'simple', 'mono', 'white']],
  ['retro', ['retro', 'pixel', '8bit', '8-bit', 'y2k', 'vintage', 'arcade', 'gameboy', 'vapor']],
  ['3d', ['3d', 'clay', 'glossy', 'puff', 'puffy', 'render', 'glass', 'glassmorphism', 'frosted', 'liquid']],
  ['seasonal', ['christmas', 'winter', 'snow', 'halloween', 'spooky', 'summer', 'spring', 'easter', 'valentine', 'sakura']],
  ['floral', ['floral', 'flower', 'botanical', 'rose', 'cherry', 'blossom', 'daisy', 'garden', 'leaf']],
];

const PALETTES = {
  pastel: { primary: '#FF6E8E', accent: '#6BBDF6', soft: '#FFF7FA', sky: '#E3F4FF', dark: '#1A1A22' },
  kawaii: { primary: '#FF85A2', accent: '#74C496', soft: '#FFF6F8', sky: '#E3F4FF', dark: '#1A1A22' },
  cozy: { primary: '#74C496', accent: '#F09B46', soft: '#FFF6ED', sky: '#E8F7EE', dark: '#1E1A16' },
  dark: { primary: '#9E8CFC', accent: '#6BBDF6', soft: '#F1EFFA', sky: '#E3F4FF', dark: '#111218' },
  neon: { primary: '#4FD1C5', accent: '#FF6E8E', soft: '#EEFDFC', sky: '#E6F0FF', dark: '#10121E' },
  minimal: { primary: '#1F2430', accent: '#6BBDF6', soft: '#F5F7FB', sky: '#EDF2FA', dark: '#151821' },
  retro: { primary: '#F09B46', accent: '#9E8CFC', soft: '#FFF7EC', sky: '#F2EEFF', dark: '#1C1722' },
  '3d': { primary: '#6BBDF6', accent: '#FF6E8E', soft: '#F2F9FF', sky: '#E3F4FF', dark: '#1A1E2B' },
  seasonal: { primary: '#F09B46', accent: '#E66FA5', soft: '#FFF5F0', sky: '#E8F4FF', dark: '#1D1820' },
  floral: { primary: '#E66FA5', accent: '#74C496', soft: '#FFF5F8', sky: '#EBF8F0', dark: '#1E1920' },
};

const ICON_SLIDE_ROLES = [
  ['hero-home-screen', 'Android Home Screen Hero Showcase'],
  ['icon-grid-overview', 'Full Icon Pack Grid Overview'],
  ['dark-light-mode', 'Dark & Light Wallpaper Comparison'],
  ['android-launchers', 'Nova Niagara Lawnchair Setup Preview'],
  ['ios-shortcuts', 'iPhone iOS Shortcuts Aesthetic Layout'],
  ['matching-wallpapers', 'Included Matching Wallpapers Showcase'],
  ['closeup-details', 'Close-Up Icon Artwork & Line Details'],
  ['folders-widgets', 'Coordinated Folders & Widget Pairing'],
  ['whats-included', 'File Formats, Count & Free Updates'],
  ['quick-install', 'Easy 3-Step Play Store & Zip Install'],
];

function normSlug(raw, fallback = 'icon-pack') {
  const s = String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s || fallback;
}

function uniqueStrings(list, maxLen = 20) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

function titleCase(s) {
  return String(s || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function detectIconStyles(text = '') {
  const hay = ` ${String(text || '').toLowerCase()} `;
  const found = [];
  for (const [styleId, kws] of STYLE_RULES) {
    if (kws.some((kw) => hay.includes(kw))) found.push(styleId);
  }
  if (found.length === 0) found.push('kawaii', 'pastel');
  return uniqueStrings(found, 5);
}

export function inferIconPalette(styles = []) {
  for (const s of styles) {
    if (PALETTES[s]) return { ...PALETTES[s] };
  }
  return { ...PALETTES.pastel };
}

export function buildIconEtsyTags13(pack) {
  const primaryStyle = pack.styles?.[0] || 'kawaii';
  const rawPool = [
    pack.name,
    `${primaryStyle} icon pack`,
    'android icon pack',
    'ios app icons',
    'app icons bundle',
    'aesthetic icons',
    'phone theme icons',
    'custom app icons',
    'home screen icons',
    'nova launcher',
    'iphone shortcuts',
    'png icon pack',
    'digital icons',
    ...(pack.styles || []).map((s) => `${s} app icons`),
    ...(pack.tags || []),
    ...(pack.seo?.tags || []),
    'streamochi icons',
  ];
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const words = String(raw || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!words) return;
    let candidate = words;
    if (candidate.length > 20) {
      const parts = words.split(' ');
      candidate = '';
      for (const w of parts) {
        const next = candidate ? `${candidate} ${w}` : w;
        if (next.length <= 20) candidate = next;
        else break;
      }
    }
    if (candidate.length >= 2 && candidate.length <= 20 && !seen.has(candidate)) {
      seen.add(candidate);
      out.push(candidate);
    }
  };
  for (const r of rawPool) {
    push(r);
    if (out.length >= 13) break;
  }
  const fallbacks = ['icon pack', 'app icons', 'phone icons', 'cute icons', 'android theme', 'ios aesthetic', 'launcher icons', 'minimal icons', 'cozy theme', 'mobile icons', 'homescreen', 'widget icons', 'png icons'];
  for (const f of fallbacks) {
    if (out.length >= 13) break;
    push(f);
  }
  return out.slice(0, 13);
}

/**
 * Automatically fills all omitted SEO, style, palette, specs, and slide fields on an IconPack.
 * Explicit caller values always override defaults.
 */
export function autoEnrichIconPack(rawMeta, { site, existing = null, slideUploadCount = 0 } = {}) {
  const autoFields = [];
  const meta = { ...(rawMeta || {}) };
  const name = String(meta.name || existing?.name || '').trim();
  const baseText = [
    name,
    meta.subtitle,
    meta.description,
    meta.seo?.meta_description,
    meta.seo?.description_markdown,
    Array.isArray(meta.styles) ? meta.styles.join(' ') : '',
    Array.isArray(meta.tags) ? meta.tags.join(' ') : '',
    Array.isArray(meta.seo?.tags) ? meta.seo.tags.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ');

  let slug = String(meta.slug || '').trim();
  if (!slug && name) {
    slug = normSlug(name);
    autoFields.push('slug');
  }

  const inferredStyles = detectIconStyles(baseText);
  const styles = Array.isArray(meta.styles) && meta.styles.length > 0
    ? uniqueStrings(meta.styles, 6)
    : Array.isArray(existing?.styles) && existing.styles.length > 0
      ? existing.styles
      : inferredStyles;
  if (!rawMeta?.styles?.length) autoFields.push('styles');
  meta.styles = styles;

  const primaryStyleLabel = titleCase(styles[0] || 'kawaii');
  const iconCount = Number(meta.icon_count ?? existing?.icon_count ?? 100) || 100;
  const priceUsd = Number(meta.price_usd ?? existing?.price_usd ?? 0);
  const isFree = Boolean(meta.is_free ?? (priceUsd === 0));
  meta.price_usd = Math.max(0, priceUsd);
  meta.is_free = isFree;
  meta.icon_count = iconCount;

  if (!meta.subtitle && !existing?.subtitle) {
    meta.subtitle = `${iconCount}+ ${primaryStyleLabel} App Icons for Android & iOS`;
    autoFields.push('subtitle');
  }

  if (meta.price_inr == null && existing?.price_inr == null) {
    meta.price_inr = isFree ? 0 : Math.round(priceUsd * 47);
    autoFields.push('price_inr');
  }

  if (!meta.resolution && !existing?.resolution) {
    meta.resolution = '512×512 PNG';
    autoFields.push('resolution');
  }

  if ((!Array.isArray(meta.formats) || meta.formats.length === 0) && !existing?.formats?.length) {
    meta.formats = meta.play_store_url || existing?.play_store_url
      ? ['Android APK (Play Store)', '512×512 PNG', 'iOS Shortcuts']
      : ['512×512 PNG', 'Transparent Icons', 'iOS Shortcuts'];
    autoFields.push('formats');
  }

  if ((!Array.isArray(meta.launchers) || meta.launchers.length === 0) && !existing?.launchers?.length) {
    meta.launchers = ['Nova Launcher', 'Niagara Launcher', 'Lawnchair', 'Smart Launcher', 'Action Launcher', 'iOS Shortcuts'];
    autoFields.push('launchers');
  }

  if (!meta.theme && !existing?.theme) {
    meta.theme = inferIconPalette(styles);
    autoFields.push('theme');
  }

  const autoTags = uniqueStrings([
    name,
    `${primaryStyleLabel} icon pack`,
    'android icon pack',
    'ios app icons',
    'custom app icons',
    'nova launcher icons',
    'home screen aesthetic',
    'png icon pack',
    ...styles,
    ...(Array.isArray(meta.tags) ? meta.tags : []),
  ], 13);
  if ((!Array.isArray(meta.tags) || meta.tags.length === 0) && !existing?.tags?.length) {
    meta.tags = autoTags;
    autoFields.push('tags');
  }

  const rawSeo = meta.seo || {};
  const existingSeo = existing?.seo || {};
  const finalSubtitle = meta.subtitle || existing?.subtitle || `${iconCount}+ ${primaryStyleLabel} App Icons`;
  const rawDesc = String(meta.description || rawSeo.meta_description || existingSeo.meta_description || '').trim();
  const wallpapersCount = Number(meta.wallpapers_included ?? existing?.wallpapers_included ?? 0);

  meta.seo = {
    title: String(rawSeo.title || existingSeo.title || `${name} — ${finalSubtitle} | ${site?.brand_name || 'Streamochi'} Icons`).trim(),
    short_title: String(rawSeo.short_title || existingSeo.short_title || name).trim(),
    meta_description: (
      rawDesc ||
      `${name}: ${iconCount}+ handcrafted ${primaryStyleLabel.toLowerCase()} app icons for Android (Play Store, Nova, Niagara, Lawnchair) and iPhone iOS Shortcuts.`
    ).slice(0, 158),
    tags: Array.isArray(rawSeo.tags) && rawSeo.tags.length > 0 ? rawSeo.tags : (existingSeo.tags?.length ? existingSeo.tags : autoTags),
    highlights: Array.isArray(rawSeo.highlights) && rawSeo.highlights.length > 0
      ? rawSeo.highlights
      : (existingSeo.highlights?.length
          ? existingSeo.highlights
          : [
              { label: 'Icons Included', value: `${iconCount}+ Handcrafted` },
              { label: 'Resolution', value: meta.resolution || '512×512 PNG' },
              ...(wallpapersCount > 0 ? [{ label: 'Wallpapers', value: `${wallpapersCount} Matching` }] : [{ label: 'Theme Style', value: primaryStyleLabel }]),
              { label: 'Platforms', value: 'Android · iOS · Stream Deck' },
            ]),
    summary_bullets: Array.isArray(rawSeo.summary_bullets) && rawSeo.summary_bullets.length > 0
      ? rawSeo.summary_bullets
      : (existingSeo.summary_bullets?.length
          ? existingSeo.summary_bullets
          : [
              `${iconCount}+ crisp handcrafted ${primaryStyleLabel.toLowerCase()} app icons designed for legibility on dark and light wallpapers`,
              'Works on Android via Play Store app / Nova, Niagara, Lawnchair, Smart & Action Launchers',
              'Transparent 512×512 PNG files ready for iPhone iOS Shortcuts, Notion & Stream Deck keys',
              'Free lifetime icon updates as popular apps are added',
            ]),
    description_markdown: String(
      rawSeo.description_markdown ||
        existingSeo.description_markdown ||
        (rawDesc ? `## About ${name}\n\n${rawDesc}` : `## About ${name}\n\nGive your phone a cohesive ${primaryStyleLabel.toLowerCase()} aesthetic with ${iconCount}+ handcrafted icons built to stay razor-sharp on any wallpaper.`),
    ).trim(),
  };
  if (!rawMeta?.seo?.title || !rawMeta?.seo?.highlights?.length || !rawMeta?.seo?.summary_bullets?.length) {
    autoFields.push('seo');
  }

  const targetSlideCount = Math.max(Array.isArray(meta.slides) ? meta.slides.length : 0, slideUploadCount);
  if ((!Array.isArray(meta.slides) || meta.slides.length === 0) && !existing?.slides?.length && targetSlideCount > 0) {
    const styleSlug = styles[0] || 'kawaii';
    meta.slides = Array.from({ length: Math.min(10, targetSlideCount) }, (_, idx) => {
      const [slugPart, label] = ICON_SLIDE_ROLES[idx] || [`showcase-${idx + 1}`, `Showcase View ${idx + 1}`];
      return {
        rank: idx + 1,
        seo_filename: `${slug}-${styleSlug}-${slugPart}-icon-pack.jpg`,
        pin_title: `${name} — ${label}`,
        alt_text: `${name} ${styleSlug} android and ios icon pack showing ${label.toLowerCase()}`,
      };
    });
    autoFields.push('slides');
  }

  return {
    meta,
    slug,
    autoFields: [...new Set(autoFields)],
  };
}

/**
 * Generates ready-to-paste Google Play, Etsy, Pinterest (2:3), Social, Setup PDF, and IPTC kit.
 */
export function generateIconPublishKit(pack, site, domain) {
  const cleanDomain = String(domain || site?.domain || 'https://streamochi.com').replace(/\/+$/, '');
  const style = pack.styles?.[0] || 'kawaii';
  const styleLabel = titleCase(style);
  const pageUrl = `${cleanDomain}/icons/${pack.slug}/`;
  const setupUrl = `${cleanDomain}/icons/${pack.slug}/setup/`;
  const tags13 = buildIconEtsyTags13(pack);
  const count = Number(pack.icon_count || 100);
  const priceLabel = pack.is_free || Number(pack.price_usd) === 0 ? 'FREE' : `$${Number(pack.price_usd).toFixed(2)} USD`;

  return {
    slug: pack.slug,
    style,
    icons_url: pageUrl,
    setup_url: setupUrl,
    play_store_copy: {
      title: `${pack.name}: Icon Pack`.slice(0, 30),
      short_description: `${count}+ ${styleLabel} aesthetic icons for Nova, Niagara & Lawnchair!`.slice(0, 80),
      full_description: [
        `${pack.name} brings ${count}+ handcrafted ${styleLabel.toLowerCase()} icons to your Android home screen.`,
        '',
        '✨ FEATURES',
        ...((pack.seo?.summary_bullets || []).map((b) => `• ${b}`)),
        '',
        `🎨 LAUNCHER SUPPORT: ${(pack.launchers || []).join(', ')}`,
        `🔗 Preview every icon & wallpapers: ${pageUrl}`,
      ].join('\n').slice(0, 4000),
    },
    etsy_copy: {
      section: `${styleLabel} Icon Packs`,
      title: `${pack.name} — ${count}+ ${styleLabel} Android & iOS App Icon Pack | Aesthetic Phone Theme PNG`.slice(0, 140),
      tags_13: tags13,
      description: [
        `${pack.name} — ${pack.subtitle}`,
        '',
        pack.description || pack.seo?.meta_description || '',
        '',
        '✨ What You Get:',
        `• ${count}+ crisp ${pack.resolution || '512×512 PNG'} icons`,
        `• Compatible with Android (${(pack.launchers || []).slice(0, 4).join(', ')}) & iPhone iOS Shortcuts`,
        '• Instant digital download + easy step-by-step setup guide',
        '• Free lifetime updates for new icons',
        '',
        'Digital download — no physical item is shipped.',
      ].join('\n').trim(),
    },
    pinterest_pins: [
      { variant: 'hook-hero', aspect: '2:3', dimensions: '1000x1500', board_name: `${styleLabel} Aesthetic Phone Icon Packs`, pin_title: `${pack.name} — ${count}+ ${styleLabel} Android & iOS Icons`, destination_url: `${pageUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=icons-${style}&utm_content=hook-hero` },
      { variant: 'dark-vs-light', aspect: '2:3', dimensions: '1000x1500', board_name: 'Aesthetic Home Screen Ideas (Android & iPhone)', pin_title: `${pack.name} on Dark & Light Wallpapers`, destination_url: `${pageUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=icons-${style}&utm_content=dark-vs-light` },
      { variant: 'icon-grid', aspect: '2:3', dimensions: '1000x1500', board_name: `${styleLabel} App Icons & Widgets`, pin_title: `Inside ${pack.name}: ${count}+ Matching App Icons`, destination_url: `${pageUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=icons-${style}&utm_content=icon-grid` },
      { variant: 'android-setup', aspect: '2:3', dimensions: '1000x1500', board_name: 'Nova & Niagara Launcher Setups', pin_title: `Easy Android Setup: ${pack.name} Icon Pack`, destination_url: `${pageUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=icons-${style}&utm_content=android-setup` },
      { variant: 'ios-clean', aspect: '2:3', dimensions: '1000x1500', board_name: 'iOS Shortcuts Aesthetic Icons', pin_title: `${pack.name} | Clean ${styleLabel} App Icon Aesthetic`, destination_url: `${pageUrl}?utm_source=pinterest&utm_medium=pin&utm_campaign=icons-${style}&utm_content=ios-clean` },
    ],
    social_posts: {
      x_post: `New icon pack drop: ${pack.name} (${priceLabel}) — ${count}+ ${styleLabel.toLowerCase()} icons for Android & iPhone!\n\nPreview all icons on light/dark wallpapers: ${pageUrl}?utm_source=x&utm_medium=social`,
      tiktok_hook: `POV: Your phone home screen finally matches your aesthetic with ${pack.name} (${count}+ ${styleLabel.toLowerCase()} icons)!`,
      hashtags: ['#IconPack', '#AndroidThemes', '#iOSSetup', '#HomeScreen', `#${styleLabel.replace(/\s+/g, '')}Icons`, '#AestheticPhone'],
    },
    buyer_pdf_card: {
      heading: `Welcome to ${site?.brand_name || 'Streamochi'} Icons! Let's apply ${pack.name}.`,
      setup_hub_url: `${setupUrl}?utm_source=etsy_pdf&utm_medium=pdf`,
      play_store_url: pack.play_store_url || '',
      steps: [
        'Android: Install via Google Play or open Nova / Niagara / Lawnchair / Smart Launcher → Look & Feel → Icon Pack → select ' + pack.name + '.',
        'iPhone (iOS Shortcuts): Download the PNG folder, open Shortcuts → + → Open App → choose icon image → Add to Home Screen.',
        'Visit your Setup Hub link above for wallpaper pairings, update alerts, and matching icon packs.',
      ],
      support_email: site?.support_email || 'hello@streamochi.com',
    },
    iptc_template: {
      Creator: site?.brand_name || 'Streamochi',
      Credit: site?.brand_name || 'Streamochi',
      CopyrightNotice: `© ${new Date().getUTCFullYear()} ${site?.brand_name || 'Streamochi'}. All rights reserved.`,
      RightsUsageTerms: `${cleanDomain}/license/`,
      Headline: `${pack.name} — ${count}+ ${styleLabel} Icon Pack`,
      Description: pack.seo?.meta_description || pack.subtitle,
      Keywords: tags13.slice(0, 12),
    },
  };
}

const SINGLE_ICON_CATEGORY_RULES = [
  ['camera', ['camera', 'photo', 'gallery', 'lens', 'selfie', 'snap', 'pic', 'editor', 'lightroom', 'vsco', 'capcut']],
  ['messaging', ['discord', 'whatsapp', 'telegram', 'signal', 'messenger', 'mail', 'gmail', 'outlook', 'sms', 'message', 'slack', 'teams', 'chat']],
  ['social', ['instagram', 'tiktok', 'twitter', 'x', 'facebook', 'reddit', 'pinterest', 'threads', 'bluesky', 'snapchat', 'linkedin', 'tumblr']],
  ['media', ['spotify', 'music', 'youtube', 'netflix', 'prime', 'disney', 'apple music', 'soundcloud', 'vlc', 'podcast', 'video', 'twitch']],
  ['gaming', ['steam', 'game', 'xbox', 'playstation', 'roblox', 'minecraft', 'genshin', 'epic', 'nintendo', 'valorant', 'league']],
  ['finance', ['bank', 'wallet', 'pay', 'paypal', 'upi', 'gpay', 'phonepe', 'stripe', 'venmo', 'cash', 'crypto', 'finance']],
  ['shopping', ['amazon', 'etsy', 'shop', 'store', 'cart', 'bag', 'ebay', 'flipkart', 'myntra', 'target', 'walmart']],
  ['travel', ['map', 'maps', 'uber', 'lyft', 'flight', 'airline', 'booking', 'airbnb', 'travel', 'compass', 'clock', 'weather']],
  ['productivity', ['notion', 'calendar', 'notes', 'todo', 'task', 'docs', 'drive', 'sheets', 'keep', 'obsidian', 'figma', 'canva', 'browser', 'chrome', 'safari', 'firefox']],
  ['system', ['settings', 'gear', 'phone', 'dialer', 'contacts', 'files', 'folder', 'calculator', 'alarm', 'battery', 'wifi', 'bluetooth', 'home']],
  ['utility', ['vpn', 'search', 'translate', 'qr', 'scanner', 'compass', 'flashlight', 'health', 'fitness', 'sleep', 'timer']],
];

export function detectIconCategory(name = '') {
  const hay = ` ${String(name || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  for (const [catId, terms] of SINGLE_ICON_CATEGORY_RULES) {
    if (terms.some((t) => hay.includes(` ${t} `) || hay.includes(t))) return catId;
  }
  return 'other';
}

/**
 * Auto-enriches an individual Single Icon record (`/icons/icon/<slug>/`).
 */
export function autoEnrichSingleIcon(rawMeta, { site, parentPack = null, existing = null } = {}) {
  const meta = { ...(rawMeta || {}) };
  const name = String(meta.name || existing?.name || 'App Icon').trim();
  const packSlug = String(meta.pack_slug || parentPack?.slug || existing?.pack_slug || '').trim();
  const packName = String(meta.pack_name || parentPack?.name || existing?.pack_name || '').trim();
  const styles = Array.isArray(meta.styles) && meta.styles.length > 0
    ? uniqueStrings(meta.styles, 5)
    : Array.isArray(parentPack?.styles) && parentPack.styles.length > 0
      ? parentPack.styles
      : detectIconStyles(`${name} ${meta.description || ''} ${packName}`);
  const styleLabel = titleCase(styles[0] || 'kawaii');
  const defaultSlug = packSlug ? `${normSlug(packSlug)}-${normSlug(name)}` : `${normSlug(name)}-${normSlug(styles[0] || 'icon')}`;
  const slug = normSlug(meta.slug || existing?.slug || defaultSlug, 'single-icon');
  const category = meta.category && String(meta.category).trim()
    ? String(meta.category).trim().toLowerCase()
    : (existing?.category || detectIconCategory(`${name} ${meta.app_name || ''}`));
  const priceUsd = Number(meta.price_usd ?? parentPack?.price_usd ?? existing?.price_usd ?? 0);
  const isFree = Boolean(meta.is_free ?? (priceUsd === 0));

  const tags = uniqueStrings([
    `${name} icon`,
    `${styleLabel} ${name} icon`,
    `${name} app icon`,
    `${styleLabel} icon`,
    `${category} app icon`,
    'android icon',
    'ios app icon',
    'custom app icon',
    'png app icon',
    ...styles,
    ...(Array.isArray(meta.tags) ? meta.tags : []),
  ], 12);

  const subtitle = String(meta.subtitle || existing?.subtitle || `${styleLabel} ${name} App Icon for Android & iOS`).trim();
  const seo = {
    title: String(meta.seo?.title || `${name} — ${styleLabel} App Icon | ${site?.brand_name || 'Streamochi'} Icons`).trim(),
    short_title: name,
    meta_description: String(
      meta.seo?.meta_description ||
      meta.description ||
      `${name} ${styleLabel.toLowerCase()} app icon for Android launchers & iPhone iOS Shortcuts${packName ? ` — part of the ${packName} pack` : ''}.`
    ).slice(0, 158),
    tags,
    highlights: [
      { label: 'Category', value: titleCase(category) },
      { label: 'Style', value: styleLabel },
      { label: 'Resolution', value: meta.resolution || parentPack?.resolution || '512×512 PNG' },
      { label: 'Collection', value: packName || 'Standalone' },
    ],
  };

  return {
    slug,
    meta: {
      ...meta,
      branch: 'icons',
      slug,
      name,
      app_name: String(meta.app_name || name).trim(),
      subtitle,
      category,
      styles,
      tags,
      price_usd: Math.max(0, priceUsd),
      is_free: isFree,
      pack_slug: packSlug,
      pack_name: packName,
      play_store_url: meta.play_store_url || parentPack?.play_store_url || existing?.play_store_url || '',
      etsy_url: meta.etsy_url || parentPack?.etsy_url || existing?.etsy_url || '',
      gumroad_url: meta.gumroad_url || parentPack?.gumroad_url || existing?.gumroad_url || '',
      resolution: meta.resolution || parentPack?.resolution || '512×512 PNG',
      formats: Array.isArray(meta.formats) && meta.formats.length > 0 ? meta.formats : ['PNG', 'iOS Shortcuts'],
      dominant_colors: Array.isArray(meta.dominant_colors) && meta.dominant_colors.length > 0
        ? meta.dominant_colors
        : [parentPack?.theme?.primary || '#FF6E8E', parentPack?.theme?.accent || '#6BBDF6'],
      alt_text: String(meta.alt_text || `${name} ${styleLabel.toLowerCase()} app icon for Android and iPhone home screens`).trim(),
      seo,
    },
  };
}
