/**
 * Normalized Tag collection supporting themes, sub-tags, hidden tags, SEO tags,
 * feature tags, compatibility tags, AND bidirectional tag <-> product + tag <-> tag relations.
 */
import mongoose from 'mongoose';
import { TAG_KINDS } from './constants.mjs';

const TagSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true, trim: true }, // "<kind>:<slug>"
    slug: { type: String, required: true, index: true, trim: true },
    label: { type: String, required: true, trim: true },
    kind: { type: String, required: true, enum: TAG_KINDS, index: true },
    group: { type: String, default: 'general', trim: true },
    weight: { type: Number, default: 1, min: 0 },
    is_public: { type: Boolean, default: true },
    description: { type: String, default: '', trim: true },
    color: { type: String, default: '', trim: true },

    // Two-way references to Products carrying this tag
    product_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    product_slugs: { type: [String], default: [], index: true },
    product_count: { type: Number, default: 0, min: 0 },

    // Bidirectional co-occurrence / related tags graph
    related_tag_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Tag' }],
  },
  {
    timestamps: true,
    collection: 'tags',
    strict: true,
  },
);

TagSchema.index({ kind: 1, slug: 1 }, { unique: true });

export const Tag = mongoose.models.Tag || mongoose.model('Tag', TagSchema);
