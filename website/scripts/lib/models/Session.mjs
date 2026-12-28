/**
 * Opaque server-side sessions stored as SHA-256 token hashes with automatic MongoDB TTL expiry.
 */
import mongoose from 'mongoose';

const SessionSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    token_hash: { type: String, required: true, unique: true, index: true },
    provider: { type: String, default: 'password' },
    user_agent: { type: String, default: '', maxlength: 300 },
    ip: { type: String, default: '', maxlength: 80 },
    last_active_at: { type: Date, default: Date.now },
    revoked_at: { type: Date, default: null },
    expires_at: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  {
    timestamps: true,
    collection: 'sessions',
    strict: true,
  },
);

export const Session = mongoose.models.Session || mongoose.model('Session', SessionSchema);
