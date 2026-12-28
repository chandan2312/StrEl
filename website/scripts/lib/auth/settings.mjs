/**
 * Persistent singleton Admin Site Settings helper backed by MongoDB `site_settings`.
 */
import { SiteSetting } from '../models/index.mjs';

export async function getSiteSettings() {
  const doc = await SiteSetting.findOneAndUpdate(
    { key: 'default' },
    { $setOnInsert: { key: 'default' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  const { _id, __v, ...rest } = doc;
  return rest;
}

export async function updateSiteSettings(patch, actorEmail = 'admin') {
  const allowed = {};
  if (typeof patch.store_name === 'string') allowed.store_name = patch.store_name.trim().slice(0, 80);
  if (typeof patch.support_email === 'string') allowed.support_email = patch.support_email.trim().slice(0, 120);
  if (['USD', 'INR'].includes(patch.default_currency)) allowed.default_currency = patch.default_currency;
  if (typeof patch.announcement_enabled === 'boolean') allowed.announcement_enabled = patch.announcement_enabled;
  if (typeof patch.announcement_text === 'string') allowed.announcement_text = patch.announcement_text.trim().slice(0, 200);
  if (typeof patch.maintenance_mode === 'boolean') allowed.maintenance_mode = patch.maintenance_mode;
  if (typeof patch.registrations_enabled === 'boolean') allowed.registrations_enabled = patch.registrations_enabled;
  if (Number.isFinite(Number(patch.addons_max_count))) {
    allowed.addons_max_count = Math.min(12, Math.max(1, Math.round(Number(patch.addons_max_count))));
  }
  if (patch.addons_tiers && typeof patch.addons_tiers === 'object') {
    const t1 = Number(patch.addons_tiers.tier1);
    const t2 = Number(patch.addons_tiers.tier2);
    const t3 = Number(patch.addons_tiers.tier3);
    if (Number.isFinite(t1) && Number.isFinite(t2) && Number.isFinite(t3)) {
      allowed.addons_tiers = {
        tier1: Math.min(70, Math.max(0, Math.round(t1))),
        tier2: Math.min(70, Math.max(0, Math.round(t2))),
        tier3: Math.min(70, Math.max(0, Math.round(t3))),
      };
    }
  }
  if (['local', 'r2'].includes(patch.media_provider)) allowed.media_provider = patch.media_provider;
  if (typeof patch.r2_public_base_url === 'string') allowed.r2_public_base_url = patch.r2_public_base_url.trim().replace(/\/+$/, '');
  if (Array.isArray(patch.enabled_oauth_providers)) {
    const valid = new Set(['google', 'twitch', 'discord', 'github']);
    allowed.enabled_oauth_providers = [...new Set(patch.enabled_oauth_providers.filter((p) => valid.has(p)))];
  }
  allowed.updated_by_email = actorEmail;

  const doc = await SiteSetting.findOneAndUpdate(
    { key: 'default' },
    { $set: allowed },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  const { _id, __v, ...rest } = doc;
  return rest;
}
