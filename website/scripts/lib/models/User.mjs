/**
 * Normalized User model supporting multiple login methods (Email/Password + OAuth providers),
 * creator streaming profiles, RBAC roles/permissions, wishlist, owned products, and security tracking.
 */
import mongoose from 'mongoose';

export const USER_ROLES = ['user', 'creator', 'moderator', 'admin', 'superadmin'];
export const USER_STATUSES = ['active', 'suspended', 'pending'];
export const OAUTH_PROVIDERS = ['google', 'twitch', 'discord', 'github'];

const OAuthAccountSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true, enum: OAUTH_PROVIDERS },
    provider_user_id: { type: String, required: true, trim: true },
    email: { type: String, default: '', trim: true, lowercase: true },
    display_name: { type: String, default: '', trim: true },
    avatar_url: { type: String, default: '', trim: true },
    connected_at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const UserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9][a-z0-9_.-]{2,31}$/,
    },
    display_name: { type: String, required: true, trim: true, maxlength: 60 },
    avatar_url: { type: String, default: '', trim: true },
    bio: { type: String, default: '', trim: true, maxlength: 300 },

    // Password hash (`scrypt$<saltHex>$<hashHex>`) — select:false keeps it out of accidental queries
    password_hash: { type: String, default: '', select: false },
    email_verified: { type: Boolean, default: false },

    // Role-based access control
    roles: {
      type: [{ type: String, enum: USER_ROLES }],
      default: ['user'],
      index: true,
    },
    status: { type: String, enum: USER_STATUSES, default: 'active', index: true },

    // Login methods / linked external identities
    oauth_accounts: { type: [OAuthAccountSchema], default: [] },

    // Preferences
    preferred_currency: { type: String, enum: ['USD', 'INR'], default: 'USD' },
    locale: { type: String, default: 'en' },
    notifications: {
      email_updates: { type: Boolean, default: true },
      new_drops: { type: Boolean, default: true },
      security_alerts: { type: Boolean, default: true },
    },

    // Streaming Creator Profile
    creator_profile: {
      platform: {
        type: String,
        enum: ['twitch', 'youtube', 'kick', 'tiktok', 'multi', 'other', ''],
        default: '',
      },
      channel_url: { type: String, default: '', trim: true },
      streamelements_username: { type: String, default: '', trim: true },
      timezone: { type: String, default: 'UTC', trim: true },
    },

    // Commerce & discovery relations
    dodo_customer_id: { type: String, default: '', trim: true, index: true },
    wishlist_slugs: { type: [String], default: [] },
    owned_product_slugs: { type: [String], default: [] },

    // Account security & brute-force protection
    security: {
      failed_login_attempts: { type: Number, default: 0 },
      locked_until: { type: Date, default: null },
      last_login_at: { type: Date, default: null },
      last_login_provider: { type: String, default: '' },
      password_changed_at: { type: Date, default: null },
      reset_token_hash: { type: String, default: '', select: false },
      reset_token_expires_at: { type: Date, default: null, select: false },
      two_factor_enabled: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
    collection: 'users',
    strict: true,
  },
);

UserSchema.index({ 'oauth_accounts.provider': 1, 'oauth_accounts.provider_user_id': 1 });

export const User = mongoose.models.User || mongoose.model('User', UserSchema);
