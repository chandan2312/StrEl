/**
 * WebhookEvent log for idempotent Standard Webhooks deduplication (90-day TTL).
 */
import mongoose from 'mongoose';

const WebhookEventSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ['dodo'], default: 'dodo', index: true },
    webhook_id: { type: String, required: true, unique: true, index: true, trim: true },
    event_type: { type: String, required: true, trim: true },
    status: { type: String, enum: ['processed', 'ignored', 'failed'], default: 'processed' },
    summary: { type: String, default: '', trim: true },
    received_at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 },
  },
  {
    timestamps: false,
    collection: 'webhook_events',
    strict: true,
  },
);

export const WebhookEvent = mongoose.models.WebhookEvent || mongoose.model('WebhookEvent', WebhookEventSchema);
