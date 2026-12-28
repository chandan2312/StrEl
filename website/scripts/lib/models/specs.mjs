/**
 * Modular, category-specific sub-schemas for rich typed product specifications.
 * Each product category validates its own domain properties cleanly inside `product.specs`.
 */
import mongoose from 'mongoose';

const VariantSchema = new mongoose.Schema(
  {
    w: { type: Number, required: true, min: 1 },
    url: { type: String, required: true, trim: true },
  },
  { _id: false },
);

export const SlideSchema = new mongoose.Schema(
  {
    rank: { type: Number, required: true, min: 1 },
    seo_filename: { type: String, required: true, trim: true },
    pin_title: { type: String, default: '', trim: true },
    alt_text: { type: String, default: '', trim: true },
    url: { type: String, default: '', trim: true },
    width: { type: Number, default: 2000 },
    height: { type: Number, default: 2000 },
    xmp_embedded: { type: Boolean, default: false },
    variants: { type: [VariantSchema], default: [] },
  },
  { _id: false },
);

export const VideoSchema = new mongoose.Schema(
  {
    title: { type: String, default: '', trim: true },
    caption: { type: String, default: '', trim: true },
    url: { type: String, required: true, trim: true },
    poster: { type: String, default: '', trim: true },
    duration_ms: { type: Number, default: 15000, min: 1000 },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    position: { type: Number, default: null }, // e.g. 2 or 5 in carousel
  },
  { _id: false },
);

export const HighlightSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false },
);

export const ManualAddonSchema = new mongoose.Schema(
  {
    slug: { type: String, default: '', trim: true },
    title: { type: String, default: '', trim: true },
    subtitle: { type: String, default: '', trim: true },
    category: { type: String, default: '', trim: true },
    price_usd: { type: Number, min: 0 },
    addon_price_usd: { type: Number, min: 0 },
    discount_badge: { type: String, default: '', trim: true },
    url: { type: String, default: '', trim: true },
    buy_url: { type: String, default: '', trim: true },
    image_url: { type: String, default: '', trim: true },
    reason: { type: String, default: '', trim: true },
  },
  { _id: false },
);

export const ThemeSchema = new mongoose.Schema(
  {
    primary: { type: String, default: '#74C496' },
    accent: { type: String, default: '#FF6E8E' },
    soft: { type: String, default: '#FFF4EC' },
    sky: { type: String, default: '#E3F4FF' },
    dark: { type: String, default: '#1A1A22' },
    ink: { type: String, default: '#1A1A22' },
  },
  { _id: false },
);

export const SeoSchema = new mongoose.Schema(
  {
    title: { type: String, default: '' },
    short_title: { type: String, default: '' },
    meta_description: { type: String, default: '' },
    tags: { type: [String], default: [] },
    tags_13: { type: [String], default: [] },
    highlights: { type: [HighlightSchema], default: [] },
    summary_bullets: { type: [String], default: [] },
    description_markdown: { type: String, default: '' },
  },
  { _id: false },
);

/* ---------- Category-Specific Typed Specs ---------- */

export const PetSpecSchema = new mongoose.Schema(
  {
    species: { type: String, default: 'mochi' },
    outfit_count: { type: Number, default: 5 },
    outfits: { type: [String], default: [] },
    animations: { type: [String], default: [] },
    expressions: { type: [String], default: [] },
    visual_gags: { type: [String], default: [] },
    voice_mode: {
      enabled: { type: Boolean, default: true },
      engine: { type: String, default: 'PNGTuber+ Auto' },
      mic_reactive: { type: Boolean, default: true },
    },
    control_count: { type: Number, default: 109 },
    cloud_xp: { type: Boolean, default: true },
  },
  { _id: false },
);

export const VillageSpecSchema = new mongoose.Schema(
  {
    biomes: { type: [String], default: [] },
    minigames: { type: [String], default: [] },
    chat_commands: { type: [String], default: [] },
    max_residents: { type: Number, default: 60 },
    raid_festivals: { type: Boolean, default: true },
    cloud_persistence: { type: Boolean, default: true },
    economy_enabled: { type: Boolean, default: true },
  },
  { _id: false },
);

export const ArmySpecSchema = new mongoose.Schema(
  {
    sprite_skins: { type: Number, default: 12 },
    max_crowd: { type: Number, default: 100 },
    role_badges: { type: [String], default: ['VIP', 'MOD', 'SUB', 'VIEW'] },
    chat_commands: { type: [String], default: [] },
    speech_bubbles: { type: Boolean, default: true },
    raid_stampede: { type: Boolean, default: true },
    target_fps: { type: Number, default: 60 },
    aspect_support: { type: [String], default: ['16:9', '9:16'] },
  },
  { _id: false },
);

export const ChatWidgetSpecSchema = new mongoose.Schema(
  {
    included_widgets: { type: [String], default: [] },
    themes: { type: [String], default: [] },
    alert_types: { type: [String], default: [] },
    custom_audio_slots: { type: Boolean, default: true },
    role_badges: { type: Boolean, default: true },
    auto_fade: { type: Boolean, default: true },
    aspect_support: { type: [String], default: ['16:9', '9:16'] },
  },
  { _id: false },
);

export const OverlaySpecSchema = new mongoose.Schema(
  {
    scenes: { type: [String], default: [] },
    webcam_ratios: { type: [String], default: ['16:9', '4:3'] },
    panel_count: { type: Number, default: 12 },
    resolution: { type: String, default: '1920x1080' },
    live_countdown: { type: Boolean, default: true },
    editable_text: { type: Boolean, default: true },
  },
  { _id: false },
);

export const BundleSpecSchema = new mongoose.Schema(
  {
    included_slugs: { type: [String], default: [] },
    pack_count: { type: Number, default: 3 },
    total_individual_value_usd: { type: Number, default: 0 },
    savings_pct: { type: Number, default: 25 },
    scene_count: { type: Number, default: 5 },
    includes_pet: { type: Boolean, default: true },
    includes_widgets: { type: Boolean, default: true },
    lifetime_updates: { type: Boolean, default: true },
  },
  { _id: false },
);

/**
 * Helper to derive rich typed `specs` automatically from a product document when not explicitly passed.
 */
export function buildDefaultSpecs(raw) {
  if (raw.specs && typeof raw.specs === 'object' && Object.keys(raw.specs).length > 0) {
    return raw.specs;
  }
  const cat = raw.category;
  const f = raw.features || {};
  if (cat === 'stream-pets') {
    const speciesMap = { clover: 'bunny', bao: 'bunny', ruby_hare: 'bunny', boonya: 'ghost-cat', catangel: 'angel-cat', beatcat: 'dj-cat', tigo: 'tiger' };
    return {
      species: speciesMap[raw.slug] || 'mochi',
      outfit_count: (f.outfits || []).length || 5,
      outfits: f.outfits || [],
      animations: f.animations || [],
      expressions: f.expressions || [],
      visual_gags: f.gags || [],
      voice_mode: { enabled: true, engine: 'PNGTuber+ Auto', mic_reactive: true },
      control_count: 109,
      cloud_xp: true,
    };
  }
  if (cat === 'stream-villages') {
    return {
      biomes: ['Spring Blossom', 'Summer Breeze', 'Autumn Maple', 'Winter Snow'],
      minigames: ['Fishing', 'Farming', 'Campfires'],
      chat_commands: ['!join', '!fish', '!build'],
      max_residents: 60,
      raid_festivals: true,
      cloud_persistence: true,
      economy_enabled: true,
    };
  }
  if (cat === 'avatars-army') {
    return {
      sprite_skins: 12,
      max_crowd: 100,
      role_badges: ['VIP', 'MOD', 'SUB', 'VIEW'],
      chat_commands: ['!jump', '!dance', '!duel'],
      speech_bubbles: true,
      raid_stampede: true,
      target_fps: 60,
      aspect_support: ['16:9', '9:16'],
    };
  }
  if (cat === 'chat-widgets') {
    return {
      included_widgets: ['Bubble Chat', 'Alert Box', 'Goal Bar', 'Event Ticker'],
      themes: ['Cream Light', 'Midnight Dark', 'Strawberry Milk'],
      alert_types: ['Follow', 'Sub', 'Raid', 'Cheer', 'Tip'],
      custom_audio_slots: true,
      role_badges: true,
      auto_fade: true,
      aspect_support: ['16:9', '9:16'],
    };
  }
  if (cat === 'overlays') {
    return {
      scenes: ['Starting Soon', 'Just Chatting', 'Gameplay HUD', 'Be Right Back', 'Stream Ending'],
      webcam_ratios: ['16:9', '4:3'],
      panel_count: 12,
      resolution: '1920x1080',
      live_countdown: true,
      editable_text: true,
    };
  }
  if (cat === 'bundles') {
    return {
      included_slugs: ['clover', 'sky-mochi-overlay-pack', 'strawberry-chat-goal-pack'],
      pack_count: 3,
      total_individual_value_usd: 46.97,
      savings_pct: 25,
      scene_count: 5,
      includes_pet: true,
      includes_widgets: true,
      lifetime_updates: true,
    };
  }
  return {};
}
