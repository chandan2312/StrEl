/**
 * Modular Product collection schema with normalized two-way ObjectId references to:
 *  - Category (`category_id` <-> `Category.product_ids`)
 *  - Tag (`tag_ids`, `theme_tag_ids`, `sub_tag_ids`, `hidden_tag_ids` <-> `Tag.product_ids`)
 *  - Product (`addon_product_ids`, `related_product_ids`, `included_in_bundle_ids`, `bundle_contains_ids`)
 * Plus validated category-specific typed `specs` inside `Product.specs`.
 */
import mongoose from 'mongoose';
import { CATEGORY_IDS } from './constants.mjs';
import {
  SlideSchema,
  VideoSchema,
  ManualAddonSchema,
  ThemeSchema,
  SeoSchema,
  PetSpecSchema,
  VillageSpecSchema,
  ArmySpecSchema,
  ChatWidgetSpecSchema,
  OverlaySpecSchema,
  BundleSpecSchema,
} from './specs.mjs';

const ProductSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      match: /^[a-z0-9][a-z0-9_-]{0,63}$/,
    },
    category: {
      type: String,
      required: true,
      index: true,
      trim: true,
      enum: CATEGORY_IDS,
    },
    product_type: {
      type: String,
      index: true,
      enum: CATEGORY_IDS,
      default: function () {
        return this.category;
      },
    },

    // Normalized two-way Category reference
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null, index: true },

    // Core storefront fields
    name: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '', trim: true },
    price_usd: { type: Number, required: true, min: 0 },
    price_inr: { type: Number, default: null, min: 0 },
    etsy_url: { type: String, default: '', trim: true },
    gumroad_url: { type: String, default: '', trim: true },
    india_upi_url: { type: String, default: '', trim: true },
    streamelements_share_url: { type: String, default: '', trim: true },
    drive_zip_url: { type: String, default: '', trim: true },
    dodo_product_id: { type: String, default: '', trim: true },
    dodo_addon_product_id: { type: String, default: '', trim: true },
    simulator_path: { type: String, default: '', trim: true },
    compatibility: { type: [String], default: [] },
    media_base_url: { type: String, default: '', trim: true },
    promo_video_url: { type: String, default: '', trim: true },
    promo_video_poster: { type: String, default: '', trim: true },
    promo_video_duration_ms: { type: Number, default: 15000, min: 1000 },
    promo_video_width: { type: Number, default: null },
    promo_video_height: { type: Number, default: null },
    videos: { type: [VideoSchema], default: [] },
    demo_available: { type: Boolean, default: true },
    has_se_widget: { type: Boolean, default: false },
    se_field_count: { type: Number, default: 0 },
    se_groups: { type: [String], default: [] },
    theme: { type: ThemeSchema, default: () => ({}) },

    // Legacy pet feature lists kept for seamless backward compatibility
    features: {
      outfits: { type: [String], default: undefined },
      animations: { type: [String], default: undefined },
      expressions: { type: [String], default: undefined },
      gags: { type: [String], default: undefined },
    },

    // Rich category-specific typed specifications (validated by category discriminator)
    specs: { type: mongoose.Schema.Types.Mixed, default: {} },

    seo: { type: SeoSchema, default: () => ({}) },
    slides: { type: [SlideSchema], default: [] },

    // Flat taxonomy strings (source of truth synchronized into `Tag` collection)
    taxonomy: {
      themes: { type: [String], default: [], index: true },
      sub_tags: { type: [String], default: [], index: true },
      hidden_tags: { type: [String], default: [] },
    },

    // Normalized two-way Tag ObjectId references (synced with `Tag.product_ids`)
    tag_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag', index: true }],
    theme_tag_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag' }],
    sub_tag_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag' }],
    hidden_tag_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag' }],

    // Normalized two-way Product quick-lookup references (mirrors `product_relations` edges)
    addon_product_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    addon_of_product_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    related_product_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    bundle_contains_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    included_in_bundle_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],

    addons_config: {
      mode: { type: String, enum: ['auto', 'manual', 'hybrid'], default: 'hybrid' },
      bundle_label: { type: String, default: '' },
      discount_pct: { type: Number, default: 15, min: 0, max: 70 },
      hidden_addons: { type: [String], default: [] },
      manual_addons: { type: [ManualAddonSchema], default: [] },
    },

    private_zip_storage: { type: String, default: '' },
    private_zip_key: { type: String, default: '' },
    is_published: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'products',
    strict: true,
  },
);

const SPEC_VALIDATOR_MAP = {
  'stream-pets': PetSpecSchema,
  'stream-villages': VillageSpecSchema,
  'avatars-army': ArmySpecSchema,
  'chat-widgets': ChatWidgetSpecSchema,
  overlays: OverlaySpecSchema,
  bundles: BundleSpecSchema,
};

/**
 * Validates and normalizes `specs` against the matching category sub-schema without breaking partial updates.
 */
export function validateCategorySpecs(category, specsInput = {}) {
  const SubSchema = SPEC_VALIDATOR_MAP[category];
  if (!SubSchema) return specsInput || {};
  const TempModel = mongoose.models[`__Spec_${category}`] || mongoose.model(`__Spec_${category}`, SubSchema);
  const doc = new TempModel(specsInput || {});
  const obj = doc.toObject({ depopulate: true });
  delete obj._id;
  return obj;
}

export const Product = mongoose.models.Product || mongoose.model('Product', ProductSchema);
