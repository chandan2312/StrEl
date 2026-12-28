/**
 * Role-Based Access Control (RBAC) permissions matrix & safe user projection.
 */

export const ROLE_PERMISSIONS = {
  user: ['profile:self', 'wishlist:self', 'orders:self'],
  creator: ['profile:self', 'wishlist:self', 'orders:self', 'creator:profile'],
  moderator: ['profile:self', 'wishlist:self', 'orders:self', 'catalog:read', 'addons:write', 'audit:read'],
  admin: [
    'profile:self',
    'wishlist:self',
    'orders:self',
    'creator:profile',
    'catalog:read',
    'catalog:write',
    'addons:write',
    'relations:write',
    'users:read',
    'users:manage',
    'settings:manage',
    'audit:read',
  ],
  superadmin: ['*'],
};

export function getPermissionsForRoles(roles = []) {
  const out = new Set();
  for (const r of Array.isArray(roles) ? roles : []) {
    for (const p of ROLE_PERMISSIONS[r] || []) {
      out.add(p);
    }
  }
  return [...out];
}

export function hasRole(user, allowedRoles = []) {
  if (!user || !Array.isArray(user.roles)) return false;
  if (user.roles.includes('superadmin')) return true;
  return allowedRoles.some((r) => user.roles.includes(r));
}

export function hasPermission(user, permission) {
  if (!user || !Array.isArray(user.roles)) return false;
  const perms = getPermissionsForRoles(user.roles);
  return perms.includes('*') || perms.includes(permission);
}

/**
 * Strips secrets (`password_hash`, `reset_token_hash`, internal `__v`) before sending user JSON to clients.
 */
export function sanitizeUserForClient(user, { includeAdminFields = false } = {}) {
  if (!user) return null;
  const roles = Array.isArray(user.roles) ? user.roles : ['user'];
  const base = {
    id: String(user._id || user.id || ''),
    email: user.email,
    username: user.username || null,
    display_name: user.display_name,
    avatar_url: user.avatar_url || '',
    bio: user.bio || '',
    email_verified: Boolean(user.email_verified),
    has_password: Boolean(user.password_hash),
    roles,
    permissions: getPermissionsForRoles(roles),
    status: user.status || 'active',
    preferred_currency: user.preferred_currency || 'USD',
    locale: user.locale || 'en',
    notifications: user.notifications || {
      email_updates: true,
      new_drops: true,
      security_alerts: true,
    },
    creator_profile: user.creator_profile || {
      platform: '',
      channel_url: '',
      streamelements_username: '',
      timezone: 'UTC',
    },
    oauth_accounts: (Array.isArray(user.oauth_accounts) ? user.oauth_accounts : []).map((acc) => ({
      provider: acc.provider,
      email: acc.email || '',
      display_name: acc.display_name || '',
      avatar_url: acc.avatar_url || '',
      connected_at: acc.connected_at || null,
    })),
    wishlist_slugs: Array.isArray(user.wishlist_slugs) ? user.wishlist_slugs : [],
    owned_product_slugs: Array.isArray(user.owned_product_slugs) ? user.owned_product_slugs : [],
    created_at: user.createdAt || null,
    last_login_at: user.security?.last_login_at || null,
    last_login_provider: user.security?.last_login_provider || '',
  };

  if (includeAdminFields) {
    base.security = {
      failed_login_attempts: user.security?.failed_login_attempts || 0,
      locked_until: user.security?.locked_until || null,
      two_factor_enabled: Boolean(user.security?.two_factor_enabled),
    };
  }
  return base;
}
