/**
 * Streamochi Zero-Effort Auto-Classifier & Metadata Enricher.
 *
 * Lets an AI publisher send as little as `{ "name": "...", "price_usd": 14.99 }`
 * plus images/videos/zip — automatically inferring:
 *  - slug, category, product_type
 *  - taxonomy (`themes`, `sub_tags`, `hidden_tags`) for #addons & visual clustering
 *  - color theme palette (aligned to Streamochi's visual clusters)
 *  - SEO title, meta description, tags (up to 13), highlights, summary bullets
 *  - slide `seo_filename`, `pin_title`, and natural `alt_text`
 *  - INR estimate (`price_inr`)
 *
 * Any field explicitly supplied by the caller always takes precedence!
 */

const CATEGORY_RULES = [
  {
    id: 'bundles',
    keywords: ['bundle', 'starter kit', 'starter bundle', 'mega pack', 'combo', 'all-in-one', 'all in one', 'complete kit', 'value pack', 'collection pack'],
    weight: 4,
  },
  {
    id: 'stream-villages',
    keywords: ['village', 'meadow', 'town', 'island', 'biome', 'fishing', 'farming', 'world', 'sanctuary', 'cottage', 'settlement', 'mini-game world'],
    weight: 3.5,
  },
  {
    id: 'avatars-army',
    keywords: ['army', 'crowd', 'stream avatars', 'chibi crowd', 'stampede', 'viewer crowd', 'chat crowd', 'raid army', 'chibi army', 'battle arena'],
    weight: 3.5,
  },
  {
    id: 'chat-widgets',
    keywords: ['chat box', 'chat widget', 'chat-widget', 'goal bar', 'goal pack', 'subathon', 'alert box', 'alerts', 'event list', 'event ticker', 'follower goal', 'tip jar', 'donation bar', 'widget pack'],
    weight: 3,
  },
  {
    id: 'overlays',
    keywords: ['overlay', 'starting soon', 'brb', 'be right back', 'ending screen', 'just chatting', 'webcam frame', 'cam frame', 'scene pack', 'stream screens', 'screens pack', 'hud', 'panel pack', 'stinger', 'stream pack'],
    weight: 2.8,
  },
  {
    id: 'stream-pets',
    keywords: ['pet', 'stream pet', 'companion', 'pngtuber', 'vtuber', 'mascot', 'evolving', 'outfit', 'outfits', 'cat', 'kitty', 'bunny', 'rabbit', 'hare', 'frog', 'fox', 'tiger', 'bear', 'dog', 'puppy', 'duck', 'panda', 'ghost', 'angel', 'demon', 'slime', 'hamster', 'capybara', 'shiba', 'dragon', 'penguin', 'owl', 'dj'],
    weight: 2,
  },
];

const THEME_RULES = [
  ['gothic-cute', ['goth', 'gothic', 'vampire', 'ruby', 'spooky', 'witch', 'dark', 'bats', 'skull', 'midnight']],
  ['pastel', ['pastel', 'strawberry', 'pink', 'berry', 'bubblegum', 'candy', 'sakura', 'blossom', 'kawaii', 'cute', 'sky', 'cloud', 'blush']],
  ['cozy', ['cozy', 'knit', 'sweater', 'tea', 'matcha', 'coffee', 'cafe', 'cottage', 'meadow', 'forest', 'garden', 'warm', 'bakery', 'autumn', 'rain', 'frog', 'bunny', 'lofi']],
  ['celestial', ['angel', 'celestial', 'star', 'moon', 'galaxy', 'cosmic', 'halo', 'dreamy', 'fairy', 'aurora', 'cloud']],
  ['cyber', ['cyber', 'neon', 'pixel', 'retro', 'arcade', 'synth', 'terminal', 'tech', 'glitch', 'vaporwave', 'dj', 'gaming']],
  ['seasonal', ['christmas', 'winter', 'snow', 'halloween', 'pumpkin', 'summer', 'beach', 'spring', 'easter', 'valentine', 'lunar']],
];

const SUBTAG_TERMS = [
  'bunny', 'rabbit', 'cat', 'kitty', 'frog', 'fox', 'tiger', 'bear', 'dog', 'puppy', 'duck', 'panda',
  'ghost', 'angel', 'dragon', 'slime', 'capybara', 'hamster', 'shiba', 'dj', 'music', 'wuxia',
  'strawberry', 'matcha', 'tea', 'coffee', 'knit', 'sweater', 'sakura', 'blossom', 'meadow',
  'gothic', 'ruby', 'spooky', 'witch', 'celestial', 'star', 'moon', 'cloud', 'sky', 'mint',
  'pixel', 'retro', 'neon', 'cyber', 'chibi', 'kawaii', 'pastel', 'cozy', 'animated', 'reactive',
  'voice', 'pngtuber', 'vtuber', 'outfit', 'outfits', 'alerts', 'chat', 'goal', 'subathon',
  'webcam', 'starting-soon', 'brb', 'ending', 'village', 'fishing', 'crowd', 'army', 'bundle',
];

const PALETTES = {
  cozy: { primary: '#74C496', accent: '#6BBDF6', soft: '#FFF4EC', sky: '#E3F4FF', dark: '#1A1A22' },
  pastel: { primary: '#FF6E8E', accent: '#6BBDF6', soft: '#FFF7FA', sky: '#E3F4FF', dark: '#1A1A22' },
  'gothic-cute': { primary: '#E66FA5', accent: '#C83E6B', soft: '#FAF0F5', sky: '#EDE4F5', dark: '#1E1520' },
  celestial: { primary: '#6BBDF6', accent: '#9E8CFC', soft: '#F4F7FF', sky: '#E3F4FF', dark: '#1A1D2E' },
  cyber: { primary: '#9E8CFC', accent: '#4FD1C5', soft: '#F2F4FF', sky: '#E3F4FF', dark: '#161826' },
  seasonal: { primary: '#F09B46', accent: '#FF6E8E', soft: '#FFF6ED', sky: '#E3F4FF', dark: '#1A1A22' },
};

const CATEGORY_DEFAULTS = {
  'stream-pets': {
    subtitle: 'Interactive StreamElements Stream Pet & PNGTuber+',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Voice Mode', value: 'PNGTuber+ Ready' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Chat-reactive companion powered free on StreamElements — zero coding or monthly fees',
      'Built-in reactions, animations, expressions, and smooth 60fps OBS rendering',
      'Works across Twitch, YouTube Live, and Kick via OBS, Streamlabs, TikTok LIVE & Meld Studio',
      'Includes 1-click install link, backup files, and step-by-step Setup Hub guide',
    ],
    slideRoles: [
      ['hero', 'Hero Showcase'],
      ['features', 'Core Features & States'],
      ['in-obs-scene', 'Live OBS Scene Preview'],
      ['reactions-alerts', 'Chat Reactions & Alerts'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Twitch YouTube Kick OBS Compatibility'],
      ['series-setup', 'Matching Cozy Setup Pairing'],
      ['whats-included', 'What Is Included & Instant Setup'],
    ],
  },
  'stream-villages': {
    subtitle: 'Interactive StreamElements Stream Village World',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Gameplay', value: 'Chat Mini-Games' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Persistent interactive village where viewers spawn, build, and explore right on stream',
      'Runs 100% free on StreamElements cloud storage with zero external servers',
      'Customizable biomes, commands, and cozy visuals inside a no-code settings panel',
      'Works inside OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio',
    ],
    slideRoles: [
      ['hero', 'Village Hero Showcase'],
      ['biomes', 'Biomes & World Progression'],
      ['in-obs-scene', 'Live Stream World View'],
      ['commands', 'Chat Commands & Mini-Games'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Platform & App Compatibility'],
      ['series-setup', 'Matching Cozy Setup Pairing'],
      ['whats-included', 'Included Files & Quick Setup'],
    ],
  },
  'avatars-army': {
    subtitle: 'Animated Chat Crowd & Stream Avatars Army Widget',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Triggers', value: 'Chat · Raids · Commands' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Spawns active chatters as animated on-screen avatars with jumps, dances, and raids',
      'Lightweight 60fps Browser Source running directly inside StreamElements',
      'Easy no-code controls for roles, crowd size, animations, and positioning',
      'Compatible with Twitch, YouTube Live, Kick, OBS, Streamlabs, TikTok LIVE & Meld Studio',
    ],
    slideRoles: [
      ['hero', 'Crowd Army Hero Showcase'],
      ['characters', 'Avatar Styles & Role Badges'],
      ['in-obs-scene', 'Live Stream Crowd Preview'],
      ['commands', 'Jump, Dance & Raid Commands'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Platform & App Compatibility'],
      ['series-setup', 'Matching Cozy Setup Pairing'],
      ['whats-included', 'Included Files & Quick Setup'],
    ],
  },
  'chat-widgets': {
    subtitle: 'StreamElements Chat Box, Alerts & Goal Bar Pack',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Style', value: 'Crisp & Readable' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Ultra-legible cozy chat bubbles, animated alerts, and goal bars tuned for streams',
      'No-code customization for colors, fonts, badges, fade timers, and animations',
      'Zero external hosting or monthly subscriptions — runs free on StreamElements',
      'Works with OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio',
    ],
    slideRoles: [
      ['hero', 'Widget Pack Hero Showcase'],
      ['chat-preview', 'Chat Bubble & Badge Styles'],
      ['in-obs-scene', 'Live Stream Layout View'],
      ['alerts-goals', 'Alerts & Goal Bar Showcase'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Platform & App Compatibility'],
      ['series-setup', 'Matching Cozy Setup Pairing'],
      ['whats-included', 'Included Files & Quick Setup'],
    ],
  },
  overlays: {
    subtitle: 'Coordinated StreamElements Scene & Overlay Pack',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Scenes', value: 'Full Coordinated Pack' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Coordinated Starting Soon, BRB, Just Chatting, Gameplay & Ending overlay scenes',
      'Lightweight animated frames built for crisp 1080p60 rendering inside OBS & Streamlabs',
      'Hosted free on StreamElements with easy no-code text, timer, and color controls',
      'Compatible with Twitch, YouTube Live, Kick, TikTok LIVE Studio & Meld Studio',
    ],
    slideRoles: [
      ['hero', 'Overlay Pack Hero Showcase'],
      ['scenes-grid', 'Starting Soon, BRB & Ending Scenes'],
      ['in-obs-scene', 'Live Gameplay & Webcam Layout'],
      ['frames-alerts', 'Frames & Matching Elements'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Platform & App Compatibility'],
      ['series-setup', 'Matching Cozy Setup Pairing'],
      ['whats-included', 'Included Files & Quick Setup'],
    ],
  },
  bundles: {
    subtitle: 'All-in-One Coordinated Streamer Starter Bundle',
    highlights: [
      { label: 'Setup', value: '1-Click SE Install' },
      { label: 'Hosting', value: 'Free on StreamElements' },
      { label: 'Value', value: 'Complete Matching Kit' },
      { label: 'Platforms', value: 'Twitch · YouTube · Kick' },
    ],
    bullets: [
      'Complete color-matched stream kit combining multiple Streamochi widgets & scenes',
      'Save compared to buying individual kits separately — consistent channel branding in minutes',
      'Runs 100% free on StreamElements with zero coding or monthly software fees',
      'Works across Twitch, YouTube Live, Kick, OBS, Streamlabs, TikTok LIVE & Meld Studio',
    ],
    slideRoles: [
      ['hero', 'Bundle Hero Showcase'],
      ['included-kits', 'Everything Inside the Bundle'],
      ['in-obs-scene', 'Full Matching Stream Setup'],
      ['widgets-preview', 'Widgets, Alerts & Overlays'],
      ['settings-panel', 'No-Code Settings Panel'],
      ['compatibility', 'Platform & App Compatibility'],
      ['series-setup', 'Complete Channel Aesthetic'],
      ['whats-included', 'Download Pack & Setup Guide'],
    ],
  },
};

function normSlug(raw, fallback = 'streamochi-item') {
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

export function detectCategory(text = '', validCategories = null) {
  const hay = ` ${String(text || '').toLowerCase()} `;
  let bestId = 'stream-pets';
  let bestScore = 0;
  for (const rule of CATEGORY_RULES) {
    if (validCategories && !validCategories.has(rule.id)) continue;
    let hits = 0;
    for (const kw of rule.keywords) {
      if (hay.includes(kw)) {
        hits += kw.includes(' ') ? 1.5 : 1;
      }
    }
    const score = hits * rule.weight;
    if (score > bestScore) {
      bestScore = score;
      bestId = rule.id;
    }
  }
  return bestId;
}

export function extractTaxonomy(text = '', category = 'stream-pets') {
  const hay = ` ${String(text || '').toLowerCase()} `;
  const themes = [];
  for (const [themeId, kws] of THEME_RULES) {
    if (kws.some((kw) => hay.includes(kw))) themes.push(themeId);
  }
  if (themes.length === 0) {
    themes.push(category === 'chat-widgets' ? 'pastel' : 'cozy');
  }

  const subTags = [];
  for (const term of SUBTAG_TERMS) {
    const needle = term.replace(/-/g, ' ');
    if (hay.includes(needle) || hay.includes(term)) subTags.push(term);
  }
  if (subTags.length === 0) subTags.push(category.replace(/^stream-/, ''));

  const hiddenTags = uniqueStrings([
    'streamelements',
    'no-code',
    'obs-studio',
    'twitch',
    'youtube-live',
    'kick',
    category,
    ...themes,
  ], 16);

  return {
    themes: uniqueStrings(themes, 5),
    sub_tags: uniqueStrings(subTags, 8),
    hidden_tags: hiddenTags,
  };
}

export function inferThemePalette(themes = [], category = 'stream-pets') {
  for (const t of themes) {
    if (PALETTES[t]) return { ...PALETTES[t] };
  }
  if (category === 'chat-widgets') return { ...PALETTES.pastel };
  return { ...PALETTES.cozy };
}

function buildAutoSeoTags(name, category, taxonomy, site) {
  const catLabel = (site?.categories || []).find((c) => c.id === category)?.label || category.replace(/-/g, ' ');
  return uniqueStrings([
    name,
    `streamochi ${name}`,
    catLabel,
    'streamelements',
    'twitch overlay',
    'youtube live',
    'kick stream',
    'obs studio',
    'streamlabs',
    ...taxonomy.themes,
    ...taxonomy.sub_tags,
  ], 13);
}

/**
 * Automatically fills in every omitted field on `meta` while preserving any field
 * the caller explicitly provided. Returns `{ meta, slug, category, autoFields }`.
 */
export function autoEnrichMetadata(rawMeta, { site, existing = null, slideUploadCount = 0 } = {}) {
  const validCategories = new Set((site?.categories || []).map((c) => c.id));
  const autoFields = [];
  const meta = { ...(rawMeta || {}) };

  const name = String(meta.name || existing?.name || '').trim();
  const baseText = [
    name,
    meta.subtitle,
    meta.description,
    meta.seo?.meta_description,
    meta.seo?.description_markdown,
    Array.isArray(meta.seo?.tags) ? meta.seo.tags.join(' ') : '',
    Array.isArray(meta.taxonomy?.themes) ? meta.taxonomy.themes.join(' ') : '',
    Array.isArray(meta.taxonomy?.sub_tags) ? meta.taxonomy.sub_tags.join(' ') : '',
    Array.isArray(meta.keywords) ? meta.keywords.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ');

  // 1. Slug (auto-derived from name if omitted)
  let slug = String(meta.slug || '').trim();
  if (!slug && name) {
    slug = normSlug(name);
    autoFields.push('slug');
  }

  // 2. Category (auto-detected if omitted, empty, or "auto"; strict error preserved if caller sends bogus value)
  const rawCat = String(meta.category || '').trim().toLowerCase();
  let category;
  if (!rawCat || rawCat === 'auto') {
    category = existing?.category && validCategories.has(existing.category)
      ? existing.category
      : detectCategory(baseText, validCategories);
    autoFields.push('category');
  } else {
    category = rawCat;
  }

  const catMeta = (site?.categories || []).find((c) => c.id === category);
  const catDefault = CATEGORY_DEFAULTS[category] || CATEGORY_DEFAULTS['stream-pets'];

  // 3. Product type mirrors category automatically
  if (!meta.product_type) {
    meta.product_type = category;
    autoFields.push('product_type');
  }

  // 4. Subtitle
  if (!meta.subtitle && !existing?.subtitle) {
    meta.subtitle = catDefault.subtitle;
    autoFields.push('subtitle');
  }

  // 5. INR estimate
  const priceUsd = Number(meta.price_usd ?? existing?.price_usd ?? 0);
  if (meta.price_inr == null && existing?.price_inr == null && Number.isFinite(priceUsd) && priceUsd > 0) {
    meta.price_inr = Math.round(priceUsd * 47);
    autoFields.push('price_inr');
  }

  // 6. Compatibility
  if ((!Array.isArray(meta.compatibility) || meta.compatibility.length === 0) && !existing?.compatibility?.length) {
    meta.compatibility = [...(site?.compatibility || ['Twitch', 'YouTube Live', 'Kick', 'StreamElements', 'OBS Studio', 'Streamlabs Desktop'])];
    autoFields.push('compatibility');
  }

  // 7. Taxonomy (themes, sub_tags, hidden_tags)
  const inferredTax = extractTaxonomy(baseText, category);
  const providedTax = meta.taxonomy || existing?.taxonomy || {};
  const taxonomy = {
    themes: Array.isArray(providedTax.themes) && providedTax.themes.length > 0 ? providedTax.themes : inferredTax.themes,
    sub_tags: Array.isArray(providedTax.sub_tags) && providedTax.sub_tags.length > 0 ? providedTax.sub_tags : inferredTax.sub_tags,
    hidden_tags: Array.isArray(providedTax.hidden_tags) && providedTax.hidden_tags.length > 0 ? providedTax.hidden_tags : inferredTax.hidden_tags,
  };
  if (!rawMeta?.taxonomy?.themes?.length || !rawMeta?.taxonomy?.sub_tags?.length || !rawMeta?.taxonomy?.hidden_tags?.length) {
    autoFields.push('taxonomy');
  }
  meta.taxonomy = taxonomy;

  // 8. Palette theme matching the visual cluster
  if (!meta.theme && !existing?.theme) {
    meta.theme = inferThemePalette(taxonomy.themes, category);
    autoFields.push('theme');
  }

  // 9. SEO block (title, meta_description, tags, highlights, summary_bullets, description_markdown)
  const rawSeo = meta.seo || {};
  const existingSeo = existing?.seo || {};
  const catLabel = catMeta?.label || 'Stream Widget';
  const finalSubtitle = meta.subtitle || existing?.subtitle || catDefault.subtitle;
  const rawDesc = String(meta.description || rawSeo.meta_description || existingSeo.meta_description || '').trim();
  const autoMetaDesc = rawDesc
    ? rawDesc.slice(0, 158)
    : `${name} — ${finalSubtitle}. Compatible with Twitch, YouTube Live, and Kick via StreamElements, OBS Studio, Streamlabs, TikTok LIVE Studio & Meld Studio.`.slice(0, 158);

  const seo = {
    title: String(rawSeo.title || existingSeo.title || `${name} — ${finalSubtitle} | ${site?.brand_name || 'Streamochi'}`).trim(),
    short_title: String(rawSeo.short_title || existingSeo.short_title || name).trim(),
    meta_description: autoMetaDesc,
    tags:
      Array.isArray(rawSeo.tags) && rawSeo.tags.length > 0
        ? rawSeo.tags
        : Array.isArray(existingSeo.tags) && existingSeo.tags.length > 0
          ? existingSeo.tags
          : buildAutoSeoTags(name, category, taxonomy, site),
    highlights:
      Array.isArray(rawSeo.highlights) && rawSeo.highlights.length > 0
        ? rawSeo.highlights
        : Array.isArray(existingSeo.highlights) && existingSeo.highlights.length > 0
          ? existingSeo.highlights
          : catDefault.highlights,
    summary_bullets:
      Array.isArray(rawSeo.summary_bullets) && rawSeo.summary_bullets.length > 0
        ? rawSeo.summary_bullets
        : Array.isArray(existingSeo.summary_bullets) && existingSeo.summary_bullets.length > 0
          ? existingSeo.summary_bullets
          : catDefault.bullets,
    description_markdown: String(
      rawSeo.description_markdown ||
        existingSeo.description_markdown ||
        (meta.description ? `## About ${name}\n\n${meta.description.trim()}` : `## About ${name}\n\n${catDefault.bullets.map((b) => `- ${b}`).join('\n')}`),
    ).trim(),
  };
  if (!rawMeta?.seo?.title || !rawMeta?.seo?.tags?.length || !rawMeta?.seo?.highlights?.length || !rawMeta?.seo?.summary_bullets?.length) {
    autoFields.push('seo');
  }
  meta.seo = seo;

  // 10. Auto-build descriptive SEO slide stubs when slides[] files are uploaded without metadata.slides
  const targetSlideCount = Math.max(Array.isArray(meta.slides) ? meta.slides.length : 0, slideUploadCount);
  if ((!Array.isArray(meta.slides) || meta.slides.length === 0) && !existing?.slides?.length && targetSlideCount > 0) {
    const roles = catDefault.slideRoles;
    meta.slides = Array.from({ length: Math.min(10, targetSlideCount) }, (_, idx) => {
      const [slugPart, label] = roles[idx] || [`showcase-${idx + 1}`, `Showcase View ${idx + 1}`];
      const themeSlug = taxonomy.themes[0] || 'cozy';
      return {
        rank: idx + 1,
        seo_filename: `${slug}-${themeSlug}-${slugPart}-streamelements.jpg`,
        pin_title: `${name} — ${label} (${catLabel})`,
        alt_text: `${name} ${themeSlug} ${catLabel.toLowerCase()} showing ${label.toLowerCase()} for Twitch, YouTube Live, and Kick via StreamElements and OBS Studio`,
      };
    });
    autoFields.push('slides');
  }

  return {
    meta,
    slug,
    category,
    autoFields: [...new Set(autoFields)],
  };
}
