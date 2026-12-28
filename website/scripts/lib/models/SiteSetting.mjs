/**
 * Singleton Admin Settings stored in MongoDB so site behavior, tiers, announcement bar,
 * registrations, and OAuth toggles can be changed live from /admin.
 */
import mongoose from 'mongoose';

const SiteSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    store_name: { type: String, default: 'Streamochi', trim: true },
    support_email: { type: String, default: 'hello@streamochi.com', trim: true },
    default_currency: { type: String, enum: ['USD', 'INR'], default: 'USD' },
    announcement_enabled: { type: Boolean, default: false },
    announcement_text: { type: String, default: '', trim: true, maxlength: 200 },
    maintenance_mode: { type: Boolean, default: false },
    registrations_enabled: { type: Boolean, default: true },
    addons_max_count: { type: Number, default: 4, min: 1, max: 12 },
    addons_tiers: {
      tier1: { type: Number, default: 10, min: 0, max: 70 },
      tier2: { type: Number, default: 15, min: 0, max: 70 },
      tier3: { type: Number, default: 20, min: 0, max: 70 },
    },
    media_provider: { type: String, enum: ['local', 'r2'], default: 'local' },
    r2_public_base_url: { type: String, default: '', trim: true },
    enabled_oauth_providers: {
      type: [String],
      default: ['google', 'twitch', 'discord', 'github'],
    },
    updated_by_email: { type: String, default: '' },
  },
  {
    timestamps: true,
    collection: 'site_settings',
    strict: true,
  },
);

export const SiteSetting = mongoose.models.SiteSetting || mongoose.model('SiteSetting', SiteSettingSchema);
