/**
 * Shared constants, enums, and inverse relation mappings for StreamMochi MongoDB models.
 */

export const CATEGORY_IDS = [
  'stream-pets',
  'stream-villages',
  'avatars-army',
  'chat-widgets',
  'overlays',
  'bundles',
];

export const CATEGORY_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

export const RESERVED_CATEGORY_SLUGS = new Set([
  'api',
  'admin',
  'login',
  'profile',
  'p',
  'assets',
  'feeds',
  'about',
  'faq',
  'shipping',
  'license',
  'privacy',
  'terms',
  'refunds',
  'dmca',
  'cookies',
  'disclaimer',
  'contact',
  'favicon',
  'robots',
  'sitemap',
  'image-sitemap',
  'video-sitemap',
  'auto',
  'all',
  'new',
  'static',
  'public',
]);

export function slugifyCategory(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const TAG_KINDS = [
  'theme',
  'sub_tag',
  'hidden',
  'seo',
  'feature',
  'compatibility',
];

export const TAG_KIND_WEIGHTS = {
  theme: 4,
  sub_tag: 2,
  hidden: 1,
  feature: 1.5,
  seo: 0.5,
  compatibility: 0.25,
};

export const RELATION_TYPES = [
  'has_addon',
  'addon_of',
  'bundle_contains',
  'included_in_bundle',
  'complements',
  'same_theme',
  'upgrade_to',
  'upgrades_from',
  'alternative_to',
  'excludes',
];

/**
 * Inverse edge mapping so every directed relation automatically writes & queries BOTH sides.
 */
export const INVERSE_RELATION_MAP = {
  has_addon: 'addon_of',
  addon_of: 'has_addon',
  bundle_contains: 'included_in_bundle',
  included_in_bundle: 'bundle_contains',
  upgrade_to: 'upgrades_from',
  upgrades_from: 'upgrade_to',
  complements: 'complements',
  same_theme: 'same_theme',
  alternative_to: 'alternative_to',
  excludes: 'excludes',
};

export const SYMMETRIC_RELATIONS = new Set([
  'complements',
  'same_theme',
  'alternative_to',
  'excludes',
]);

/**
 * Default complementary category affinities for cross-category setup recommendations.
 */
export const COMPLEMENTARY_CATEGORIES = {
  'stream-pets': ['chat-widgets', 'overlays', 'stream-villages', 'avatars-army'],
  'stream-villages': ['stream-pets', 'chat-widgets', 'overlays', 'avatars-army'],
  'avatars-army': ['overlays', 'chat-widgets', 'stream-pets', 'stream-villages'],
  'chat-widgets': ['overlays', 'stream-pets', 'avatars-army', 'stream-villages'],
  overlays: ['chat-widgets', 'stream-pets', 'avatars-army', 'stream-villages'],
  bundles: ['stream-villages', 'avatars-army', 'stream-pets'],
};

export function slugifyTag(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function humanizeTag(slug) {
  return String(slug ?? '')
    .replace(/[:_-]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}
