/**
 * Normalized Category collection with two-way product references and complementary affinities.
 */
import mongoose from 'mongoose';
import { CATEGORY_SLUG_RE } from './constants.mjs';

const CategorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true, match: CATEGORY_SLUG_RE },
    slug: { type: String, required: true, unique: true, trim: true },
    label: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    seo_title: { type: String, default: '', trim: true },
    seo_description: { type: String, default: '', trim: true },
    hero_blurb: { type: String, default: '', trim: true },
    accent: { type: String, default: '#6BBDF6', trim: true },
    display_order: { type: Number, default: 0, index: true },

    // Cross-category setup affinity graph
    complementary_categories: { type: [String], default: [] },
    default_tags: { type: [String], default: [] },

    // Two-way references back to Products in this category
    product_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    product_count: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    collection: 'categories',
    strict: true,
  },
);

export const Category = mongoose.models.Category || mongoose.model('Category', CategorySchema);
