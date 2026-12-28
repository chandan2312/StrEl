/**
 * Order model for StreamMochi Dodo Payments checkouts (supports one-time products + add-on bundles).
 */
import mongoose from 'mongoose';

const OrderItemSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: '', trim: true },
    is_addon: { type: Boolean, default: false },
    unit_price_usd: { type: Number, required: true, min: 0 },
    charged_price_usd: { type: Number, required: true, min: 0 },
    dodo_product_id: { type: String, default: '', trim: true },
  },
  { _id: false },
);

const OrderSchema = new mongoose.Schema(
  {
    order_ref: { type: String, required: true, unique: true, index: true, trim: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    customer_email: { type: String, required: true, trim: true, lowercase: true, index: true },
    customer_name: { type: String, default: '', trim: true },
    provider: { type: String, enum: ['dodo'], default: 'dodo', index: true },
    provider_session_id: { type: String, unique: true, sparse: true, trim: true },
    provider_payment_id: { type: String, unique: true, sparse: true, trim: true },
    provider_customer_id: { type: String, default: '', trim: true, index: true },
    items: { type: [OrderItemSchema], default: [] },
    subtotal_usd: { type: Number, required: true, min: 0, default: 0 },
    discount_usd: { type: Number, required: true, min: 0, default: 0 },
    total_usd: { type: Number, required: true, min: 0, default: 0 },
    currency: { type: String, enum: ['USD', 'INR'], default: 'USD' },
    status: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded', 'disputed'],
      default: 'pending',
      index: true,
    },
    processed_webhook_ids: { type: [String], default: [] },
    paid_at: { type: Date, default: null },
    refunded_at: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'orders',
    strict: true,
  },
);

export const Order = mongoose.models.Order || mongoose.model('Order', OrderSchema);
