/**
 * Dedicated Mongoose schema for Streamochi Icon Packs (`/icons/` sub-branch).
 * Stored in its own `icon_packs` collection so Android/iOS icon packs stay
 * cleanly separated from StreamElements streaming products (`products`).
 */
import mongoose from 'mongoose';
import { SlideSchema, VideoSchema, SeoSchema, ThemeSchema } from './specs.mjs';

const IconPreviewSchema = new mongoose.Schema(
  {
    slug: { type: String, default: '', trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'other', trim: true },
    filename: { type: String, required: true, trim: true },
    url: { type: String, default: '', trim: true },
    width: { type: Number, default: 256 },
    height: { type: Number, default: 256 },
  },
  { _id: false },
);

const IconPackSchema = new mongoose.Schema(
  {
    branch: { type: String, default: 'icons', immutable: true, index: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      match: /^[a-z0-9][a-z0-9_-]{0,63}$/,
    },
    name: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },

    // Pricing (0 = Free pack)
    price_usd: { type: Number, required: true, min: 0, default: 0 },
    price_inr: { type: Number, default: null, min: 0 },
    is_free: { type: Boolean, default: false },

    // Multi-channel conversion URLs (UI hides any button whose field is blank)
    play_store_url: { type: String, default: '', trim: true },
    play_store_package_id: { type: String, default: '', trim: true },
    etsy_url: { type: String, default: '', trim: true },
    gumroad_url: { type: String, default: '', trim: true },
    india_upi_url: { type: String, default: '', trim: true },
    drive_zip_url: { type: String, default: '', trim: true },
    dodo_product_id: { type: String, default: '', trim: true },

    // Icon pack specifications
    icon_count: { type: Number, default: 100, min: 1 },
    wallpapers_included: { type: Number, default: 0, min: 0 },
    resolution: { type: String, default: '512×512 PNG', trim: true },
    formats: { type: [String], default: ['Android APK', 'PNG', 'iOS Shortcuts'] },
    launchers: {
      type: [String],
      default: ['Nova Launcher', 'Niagara Launcher', 'Lawnchair', 'Smart Launcher', 'Action Launcher', 'iOS Shortcuts'],
    },
    dynamic_calendar: { type: Boolean, default: false },
    app_version: { type: String, default: '1.0', trim: true },
    styles: { type: [String], default: ['kawaii'], index: true },
    style_tags: { type: [String], default: [], index: true },
    tags: { type: [String], default: [], index: true },
    theme: { type: ThemeSchema, default: () => ({}) },

    // Two-way relational references within the Icons sub-branch ONLY
    icon_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Icon' }],
    related_pack_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'IconPack' }],

    // Media (zero-VPS-CPU R2 + Cloudflare Image Transformations compatible)
    media_base_url: { type: String, default: '', trim: true },
    promo_video_url: { type: String, default: '', trim: true },
    promo_video_poster: { type: String, default: '', trim: true },
    promo_video_duration_ms: { type: Number, default: 15000, min: 1000 },
    promo_video_width: { type: Number, default: null },
    promo_video_height: { type: Number, default: null },
    videos: { type: [VideoSchema], default: [] },
    slides: { type: [SlideSchema], default: [] },
    icon_previews: { type: [IconPreviewSchema], default: [] },

    // SEO metadata
    seo: { type: SeoSchema, default: () => ({}) },

    // Private paid ZIP archive tracking (never exposed publicly)
    private_zip_storage: { type: String, default: '' },
    private_zip_key: { type: String, default: '' },
    is_published: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'icon_packs',
    strict: true,
  },
);

export const IconPack = mongoose.models.IconPack || mongoose.model('IconPack', IconPackSchema);
