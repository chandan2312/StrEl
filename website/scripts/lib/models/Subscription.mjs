/**
 * Subscription model for optional StreamMochi Club memberships via Dodo Payments.
 */
import mongoose from 'mongoose';

const SubscriptionSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    customer_email: { type: String, required: true, trim: true, lowercase: true, index: true },
    provider: { type: String, enum: ['dodo'], default: 'dodo', index: true },
    provider_subscription_id: { type: String, required: true, unique: true, index: true, trim: true },
    provider_customer_id: { type: String, default: '', trim: true, index: true },
    plan_id: { type: String, default: '', trim: true },
    plan_name: { type: String, default: 'Streamochi Club', trim: true },
    status: {
      type: String,
      enum: ['pending', 'active', 'on_hold', 'paused', 'cancelled', 'expired'],
      default: 'pending',
      index: true,
    },
    current_period_end: { type: Date, default: null },
    cancel_at_next_billing_date: { type: Boolean, default: false },
    processed_webhook_ids: { type: [String], default: [] },
  },
  {
    timestamps: true,
    collection: 'subscriptions',
    strict: true,
  },
);

export const Subscription = mongoose.models.Subscription || mongoose.model('Subscription', SubscriptionSchema);
