/**
 * Dedicated Mongoose schema for Individual Single Icons (`/icons/icon/<slug>/`).
 * Stored in its own `icons` collection with two-way links back to `IconPack` (`pack_id` <-> `IconPack.icon_ids`).
 * Strictly isolated from Streamochi streaming `products` via its own collection and `branch: 'icons'`.
 */
import mongoose from 'mongoose';
import { SeoSchema } from './specs.mjs';

export const ICON_CATEGORY_IDS = [
  'social',
  'media',
  'messaging',
  'camera',
  'gaming',
  'productivity',
  'utility',
  'finance',
  'shopping',
  'travel',
  'system',
  'other',
];

const IconVariantSchema = new mongoose.Schema(
  {
    w: { type: Number, required: true, min: 1 },
    url: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const IconSchema = new mongoose.Schema(
  {
    branch: { type: String, default: 'icons', immutable: true, index: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      match: /^[a-z0-9][a-z0-9_-]{0,80}$/,
    },
    name: { type: String, required: true, trim: true },
    app_name: { type: String, default: '', trim: true },
    subtitle: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },

    // Two-way reference to parent IconPack
    pack_id: { type: mongoose.Schema.Types.ObjectId, ref: 'IconPack', default: null, index: true },
    pack_slug: { type: String, default: '', trim: true, index: true },
    pack_name: { type: String, default: '', trim: true },

    // Categorization & clustering
    category: { type: String, enum: ICON_CATEGORY_IDS, default: 'other', index: true },
    styles: { type: [String], default: ['kawaii'], index: true },
    tags: { type: [String], default: [], index: true },
    dominant_colors: { type: [String], default: [] },

    // Pricing / Store links (inherits from pack when published via pack API)
    price_usd: { type: Number, default: 0, min: 0 },
    is_free: { type: Boolean, default: false },
    play_store_url: { type: String, default: '', trim: true },
    etsy_url: { type: String, default: '', trim: true },
    gumroad_url: { type: String, default: '', trim: true },
    download_url: { type: String, default: '', trim: true },

    // Preview artwork (full high-res paid pack stays inside private buyer_zip)
    seo_filename: { type: String, default: '', trim: true },
    preview_url: { type: String, default: '', trim: true },
    alt_text: { type: String, default: '', trim: true },
    width: { type: Number, default: 256 },
    height: { type: Number, default: 256 },
    xmp_embedded: { type: Boolean, default: false },
    variants: { type: [IconVariantSchema], default: [] },
    resolution: { type: String, default: '512×512 PNG', trim: true },
    formats: { type: [String], default: ['PNG', 'iOS Shortcuts'] },

    // Related single icons across packs & within same pack
    related_icon_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Icon' }],

    seo: { type: SeoSchema, default: () => ({}) },
    is_published: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'icons',
    strict: true,
  },
);

IconSchema.index({ pack_id: 1, name: 1 });
IconSchema.index({ category: 1, styles: 1 });

export const Icon = mongoose.models.Icon || mongoose.model('Icon', IconSchema);
