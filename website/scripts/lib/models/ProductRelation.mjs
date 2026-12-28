/**
 * First-class bidirectional product relation graph (`product_relations` collection).
 *
 * Every edge stores BOTH ObjectId refs and denormalized slugs so outbound, inbound,
 * and reverse-lookup queries run in a single indexed MongoDB find().
 */
import mongoose from 'mongoose';
import { RELATION_TYPES } from './constants.mjs';

const ProductRelationSchema = new mongoose.Schema(
  {
    from_product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    to_product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    from_slug: { type: String, required: true, index: true, trim: true },
    to_slug: { type: String, required: true, index: true, trim: true },
    from_category: { type: String, default: '', index: true, trim: true },
    to_category: { type: String, default: '', index: true, trim: true },

    relation_type: { type: String, required: true, enum: RELATION_TYPES, index: true },
    direction_source: { type: String, enum: ['manual', 'auto'], default: 'auto', index: true },
    is_reciprocal: { type: Boolean, default: false },

    // Scoring & commercial metadata
    weight: { type: Number, default: 1, index: true },
    discount_pct: { type: Number, default: null, min: 0, max: 70 },
    addon_price_usd: { type: Number, default: null, min: 0 },
    discount_badge: { type: String, default: '', trim: true },
    reason: { type: String, default: '', trim: true },
    shared_tags: { type: [String], default: [] },
  },
  {
    timestamps: true,
    collection: 'product_relations',
    strict: true,
  },
);

ProductRelationSchema.index({ from_product_id: 1, to_product_id: 1, relation_type: 1 }, { unique: true });
ProductRelationSchema.index({ from_slug: 1, relation_type: 1, weight: -1 });
ProductRelationSchema.index({ to_slug: 1, relation_type: 1, weight: -1 });

export const ProductRelation =
  mongoose.models.ProductRelation || mongoose.model('ProductRelation', ProductRelationSchema);
