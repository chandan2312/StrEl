/**
 * Complete Auth, Profile, Login Methods, Roles, Admin Settings, Users & Audit API Router.
 * Mounted cleanly inside scripts/serve.mjs.
 */
import crypto from 'node:crypto';
import {
  User,
  Session,
  AuditLog,
  Product,
  Category,
  Tag,
  ProductRelation,
  USER_ROLES,
  USER_STATUSES,
  OAUTH_PROVIDERS,
} from '../models/index.mjs';
import { hashPassword, verifyPassword, generateOpaqueToken, sha256Hex } from '../auth/password.mjs';
import {
  SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE,
  parseCookies,
  buildCookieHeader,
  appendSetCookie,
  createSession,
  getSessionContext,
  revokeSessionByToken,
  revokeAllUserSessions,
} from '../auth/session.mjs';
import { hasPermission, sanitizeUserForClient } from '../auth/rbac.mjs';
import {
  getOAuthRegistry,
  listPublicProviders,
  buildOAuthAuthorizeUrl,
  exchangeOAuthCode,
} from '../auth/oauth.mjs';
import { logAuditEvent } from '../auth/audit.mjs';
import { getSiteSettings, updateSiteSettings } from '../auth/settings.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/;
const MAX_LOCK_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function safeBearerMatch(req, publishToken) {
  if (!publishToken) return false;
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const da = crypto.createHash('sha256').update(m[1].trim()).digest();
  const db = crypto.createHash('sha256').update(publishToken).digest();
  return crypto.timingSafeEqual(da, db);
}

/**
 * Authorizes an admin route using EITHER:
 *  - valid `Authorization: Bearer <STREAMMOCHI_PUBLISH_TOKEN>`, OR
 *  - logged-in MongoDB session with the required RBAC permission.
 */
export async function authorizeAdminOrBearer(req, { publishToken = '', permission = 'catalog:write', dbReady = false } = {}) {
  if (safeBearerMatch(req, publishToken)) {
    return { ok: true, mode: 'bearer', user: null };
  }
  if (dbReady) {
    const ctx = await getSessionContext(req);
    if (ctx && hasPermission(ctx.user, permission)) {
      return { ok: true, mode: 'session', user: ctx.user, session: ctx.session };
    }
    if (ctx) {
      return { ok: false, status: 403, error: `Forbidden: missing permission "${permission}"` };
    }
  }
  if (!publishToken && !dbReady) {
    return { ok: false, status: 503, error: 'Auth unavailable: configure MongoDB or STREAMMOCHI_PUBLISH_TOKEN' };
  }
  return { ok: false, status: 401, error: 'Unauthorized: sign in as an admin or supply a valid Bearer token' };
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function safeBaseUrl(req, fallbackOrigin) {
  if (fallbackOrigin) return fallbackOrigin.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:4173').split(',')[0].trim();
  return `${proto}://${host}`;
}

/**
 * Handles `/api/auth/*`, `/api/profile/*`, and `/api/admin/{overview,users,settings,audit-logs}`.
 * Returns `true` if the request was handled, `false` to continue routing in serve.mjs.
 */
export async function handleAuthProfileAdmin(req, res, parsedUrl, pathname, { dbReady, publishToken = '', siteBaseUrl = '' }) {
  const isAuthRoute = pathname.startsWith('/api/auth/');
  const isProfileRoute = pathname === '/api/profile' || pathname.startsWith('/api/profile/');
  const isAdminCore =
    pathname === '/api/admin/overview' ||
    pathname === '/api/admin/settings' ||
    pathname === '/api/admin/audit-logs' ||
    pathname === '/api/admin/users' ||
    pathname.startsWith('/api/admin/users/');

  if (!isAuthRoute && !isProfileRoute && !isAdminCore) {
    return false;
  }

  // Always expose providers cleanly even if DB is offline
  if (pathname === '/api/auth/providers' && req.method === 'GET') {
    const enabled = dbReady ? (await getSiteSettings()).enabled_oauth_providers : null;
    sendJson(res, 200, { providers: listPublicProviders(enabled) });
    return true;
  }

  if (!dbReady) {
    sendJson(res, 503, { error: 'User & Admin system requires MongoDB Atlas (set MONGODB_URI in .env)' });
    return true;
  }

  try {
    /* ================================================================
       AUTH ROUTES
       ================================================================ */

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const ctx = await getSessionContext(req);
      if (!ctx) {
        sendJson(res, 200, { authenticated: false, user: null });
        return true;
      }
      sendJson(res, 200, {
        authenticated: true,
        user: sanitizeUserForClient(ctx.user),
        session: {
          id: String(ctx.session._id),
          provider: ctx.session.provider,
          expires_at: ctx.session.expires_at,
        },
      });
      return true;
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const settings = await getSiteSettings();
      if (!settings.registrations_enabled) {
        sendJson(res, 403, { error: 'New account registrations are currently paused by admin settings.' });
        return true;
      }
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const displayName = String(body.display_name || '').trim().slice(0, 60);
      const username = body.username ? String(body.username).trim().toLowerCase() : undefined;

      if (!EMAIL_RE.test(email)) {
        sendJson(res, 400, { error: 'Please enter a valid email address.' });
        return true;
      }
      if (password.length < 8) {
        sendJson(res, 400, { error: 'Password must be at least 8 characters.' });
        return true;
      }
      if (!displayName) {
        sendJson(res, 400, { error: 'Display name is required.' });
        return true;
      }
      if (username && !USERNAME_RE.test(username)) {
        sendJson(res, 400, { error: 'Username must be 3-32 lowercase letters, numbers, dots, underscores, or hyphens.' });
        return true;
      }

      const existing = await User.findOne({ $or: [{ email }, ...(username ? [{ username }] : [])] }).lean();
      if (existing) {
        sendJson(res, 409, { error: 'An account with that email or username already exists.' });
        return true;
      }

      const passwordHash = await hashPassword(password);
      const user = await User.create({
        email,
        username,
        display_name: displayName,
        password_hash: passwordHash,
        roles: ['user'],
        status: 'active',
        preferred_currency: settings.default_currency || 'USD',
        security: { last_login_at: new Date(), last_login_provider: 'password', password_changed_at: new Date() },
      });

      const { rawToken, maxAgeSec } = await createSession(user._id, req, { provider: 'password' });
      appendSetCookie(res, buildCookieHeader(SESSION_COOKIE_NAME, rawToken, { maxAgeSec, req }));
      await logAuditEvent({ actor: user, action: 'auth.register', targetType: 'user', targetId: user._id, req });

      sendJson(res, 201, {
        status: 'registered',
        user: sanitizeUserForClient(user.toObject()),
      });
      return true;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) {
        sendJson(res, 400, { error: 'Email and password are required.' });
        return true;
      }

      const user = await User.findOne({ email }).select('+password_hash');
      if (!user || !user.password_hash) {
        sendJson(res, 401, { error: 'Invalid email or password.' });
        return true;
      }
      if (user.status === 'suspended') {
        sendJson(res, 403, { error: 'Your account is suspended. Contact support for help.' });
        return true;
      }
      if (user.security?.locked_until && new Date(user.security.locked_until) > new Date()) {
        sendJson(res, 429, { error: 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.' });
        return true;
      }

      const ok = await verifyPassword(password, user.password_hash);
      if (!ok) {
        const attempts = (user.security?.failed_login_attempts || 0) + 1;
        user.security.failed_login_attempts = attempts;
        if (attempts >= MAX_LOCK_ATTEMPTS) {
          user.security.locked_until = new Date(Date.now() + LOCK_DURATION_MS);
        }
        await user.save();
        sendJson(res, 401, { error: 'Invalid email or password.' });
        return true;
      }

      user.security.failed_login_attempts = 0;
      user.security.locked_until = null;
      user.security.last_login_at = new Date();
      user.security.last_login_provider = 'password';
      await user.save();

      const { rawToken, maxAgeSec } = await createSession(user._id, req, { provider: 'password' });
      appendSetCookie(res, buildCookieHeader(SESSION_COOKIE_NAME, rawToken, { maxAgeSec, req }));
      await logAuditEvent({ actor: user, action: 'auth.login', targetType: 'user', targetId: user._id, req });

      sendJson(res, 200, { status: 'authenticated', user: sanitizeUserForClient(user.toObject()) });
      return true;
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const cookies = parseCookies(req.headers.cookie || '');
      await revokeSessionByToken(cookies[SESSION_COOKIE_NAME]);
      appendSetCookie(res, buildCookieHeader(SESSION_COOKIE_NAME, '', { maxAgeSec: 0, req }));
      sendJson(res, 200, { status: 'signed_out' });
      return true;
    }

    if (pathname === '/api/auth/logout-all' && req.method === 'POST') {
      const ctx = await getSessionContext(req);
      if (!ctx) {
        sendJson(res, 401, { error: 'Sign in required' });
        return true;
      }
      const revoked = await revokeAllUserSessions(ctx.user._id);
      appendSetCookie(res, buildCookieHeader(SESSION_COOKIE_NAME, '', { maxAgeSec: 0, req }));
      await logAuditEvent({ actor: ctx.user, action: 'auth.logout_all', details: { revoked }, req });
      sendJson(res, 200, { status: 'signed_out_all', revoked });
      return true;
    }

    if (pathname === '/api/auth/password/change' && req.method === 'POST') {
      const ctx = await getSessionContext(req);
      if (!ctx) {
        sendJson(res, 401, { error: 'Sign in required' });
        return true;
      }
      const body = await readJsonBody(req);
      const currentPwd = String(body.current_password || '');
      const newPwd = String(body.new_password || '');
      if (newPwd.length < 8) {
        sendJson(res, 400, { error: 'New password must be at least 8 characters.' });
        return true;
      }
      if (ctx.user.password_hash) {
        const match = await verifyPassword(currentPwd, ctx.user.password_hash);
        if (!match) {
          sendJson(res, 401, { error: 'Current password is incorrect.' });
          return true;
        }
      }
      const newHash = await hashPassword(newPwd);
      await User.updateOne(
        { _id: ctx.user._id },
        { $set: { password_hash: newHash, 'security.password_changed_at': new Date() } },
      );
      await revokeAllUserSessions(ctx.user._id, { exceptSessionId: ctx.session._id });
      await logAuditEvent({ actor: ctx.user, action: 'auth.password_change', targetType: 'user', targetId: ctx.user._id, req });
      sendJson(res, 200, { status: 'password_updated' });
      return true;
    }

    if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const user = email ? await User.findOne({ email }) : null;
      let devResetToken = null;
      if (user) {
        const rawReset = generateOpaqueToken(24);
        await User.updateOne(
          { _id: user._id },
          {
            $set: {
              'security.reset_token_hash': sha256Hex(rawReset),
              'security.reset_token_expires_at': new Date(Date.now() + 30 * 60 * 1000),
            },
          },
        );
        // Only expose reset preview token locally when no SMTP service is configured
        if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
          devResetToken = rawReset;
        }
        await logAuditEvent({ actor: user, action: 'auth.password_reset_requested', req });
      }
      // Always respond identically to avoid account enumeration
      sendJson(res, 200, {
        status: 'ok',
        message: 'If an account matches that email, a password reset link has been generated (expires in 30 minutes).',
        ...(devResetToken ? { dev_reset_token: devResetToken } : {}),
      });
      return true;
    }

    if (pathname === '/api/auth/reset-password' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const token = String(body.token || '').trim();
      const newPwd = String(body.new_password || '');
      if (!token || newPwd.length < 8) {
        sendJson(res, 400, { error: 'Valid reset token and new password (min 8 chars) required.' });
        return true;
      }
      const user = await User.findOne({
        'security.reset_token_hash': sha256Hex(token),
        'security.reset_token_expires_at': { $gt: new Date() },
      });
      if (!user) {
        sendJson(res, 400, { error: 'Invalid or expired reset token.' });
        return true;
      }
      const newHash = await hashPassword(newPwd);
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            password_hash: newHash,
            'security.password_changed_at': new Date(),
            'security.reset_token_hash': '',
            'security.reset_token_expires_at': null,
            'security.failed_login_attempts': 0,
            'security.locked_until': null,
          },
        },
      );
      await revokeAllUserSessions(user._id);
      await logAuditEvent({ actor: user, action: 'auth.password_reset_completed', req });
      sendJson(res, 200, { status: 'password_reset_complete' });
      return true;
    }

    // OAuth start & callback
    const oauthStartMatch = pathname.match(/^\/api\/auth\/oauth\/([a-z]+)\/start$/);
    if (oauthStartMatch && req.method === 'GET') {
      const providerId = oauthStartMatch[1];
      const registry = getOAuthRegistry();
      const provider = registry[providerId];
      if (!provider) {
        sendJson(res, 404, { error: 'Unknown OAuth provider' });
        return true;
      }
      const settings = await getSiteSettings();
      if (!settings.enabled_oauth_providers.includes(providerId)) {
        sendJson(res, 403, { error: `${provider.label} login is disabled by admin settings.` });
        return true;
      }
      if (!provider.clientId || !provider.clientSecret) {
        sendJson(res, 503, {
          error: `${provider.label} login is not configured yet. Add ${providerId.toUpperCase()}_CLIENT_ID and ${providerId.toUpperCase()}_CLIENT_SECRET to .env.`,
        });
        return true;
      }
      const state = generateOpaqueToken(18);
      appendSetCookie(res, buildCookieHeader(OAUTH_STATE_COOKIE, `${providerId}:${state}`, { maxAgeSec: 600, req }));
      const redirectUri = `${safeBaseUrl(req, siteBaseUrl)}/api/auth/oauth/${providerId}/callback`;
      redirect(res, buildOAuthAuthorizeUrl(provider, { redirectUri, state }));
      return true;
    }

    const oauthCbMatch = pathname.match(/^\/api\/auth\/oauth\/([a-z]+)\/callback$/);
    if (oauthCbMatch && req.method === 'GET') {
      const providerId = oauthCbMatch[1];
      const registry = getOAuthRegistry();
      const provider = registry[providerId];
      if (!provider || !provider.clientId || !provider.clientSecret) {
        redirect(res, '/login/?error=oauth_unconfigured');
        return true;
      }
      const code = parsedUrl.searchParams.get('code') || '';
      const state = parsedUrl.searchParams.get('state') || '';
      const cookies = parseCookies(req.headers.cookie || '');
      const expectedState = cookies[OAUTH_STATE_COOKIE] || '';
      appendSetCookie(res, buildCookieHeader(OAUTH_STATE_COOKIE, '', { maxAgeSec: 0, req }));

      if (!code || !state || expectedState !== `${providerId}:${state}`) {
        redirect(res, '/login/?error=invalid_oauth_state');
        return true;
      }

      const redirectUri = `${safeBaseUrl(req, siteBaseUrl)}/api/auth/oauth/${providerId}/callback`;
      const profile = await exchangeOAuthCode(provider, { code, redirectUri });
      const activeCtx = await getSessionContext(req);

      let user = null;
      if (activeCtx) {
        // Linking a new login method to the currently signed-in account
        user = await User.findById(activeCtx.user._id);
        const already = (user.oauth_accounts || []).some(
          (a) => a.provider === providerId && a.provider_user_id === profile.provider_user_id,
        );
        if (!already) {
          user.oauth_accounts.push({ provider: providerId, ...profile, connected_at: new Date() });
          await user.save();
        }
        await logAuditEvent({ actor: user, action: 'oauth.linked', details: { provider: providerId }, req });
        redirect(res, '/profile/?linked=' + providerId);
        return true;
      }

      user = await User.findOne({
        'oauth_accounts.provider': providerId,
        'oauth_accounts.provider_user_id': profile.provider_user_id,
      });
      if (!user && profile.email) {
        user = await User.findOne({ email: profile.email });
        if (user) {
          user.oauth_accounts.push({ provider: providerId, ...profile, connected_at: new Date() });
        }
      }
      if (!user) {
        const settings = await getSiteSettings();
        if (!settings.registrations_enabled) {
          redirect(res, '/login/?error=registrations_disabled');
          return true;
        }
        const safeEmail = profile.email || `${providerId}_${profile.provider_user_id}@oauth.local`;
        user = await User.create({
          email: safeEmail,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          email_verified: profile.email_verified,
          roles: ['user'],
          oauth_accounts: [{ provider: providerId, ...profile, connected_at: new Date() }],
          security: { last_login_at: new Date(), last_login_provider: providerId },
        });
      } else {
        user.security.last_login_at = new Date();
        user.security.last_login_provider = providerId;
        if (!user.avatar_url && profile.avatar_url) user.avatar_url = profile.avatar_url;
        await user.save();
      }

      if (user.status === 'suspended') {
        redirect(res, '/login/?error=suspended');
        return true;
      }

      const { rawToken, maxAgeSec } = await createSession(user._id, req, { provider: providerId });
      appendSetCookie(res, buildCookieHeader(SESSION_COOKIE_NAME, rawToken, { maxAgeSec, req }));
      await logAuditEvent({ actor: user, action: 'auth.oauth_login', details: { provider: providerId }, req });
      redirect(res, '/profile/');
      return true;
    }

    /* ================================================================
       USER PROFILE ROUTES
       ================================================================ */

    if (isProfileRoute) {
      const ctx = await getSessionContext(req);
      if (!ctx) {
        sendJson(res, 401, { error: 'Sign in required' });
        return true;
      }

      if (pathname === '/api/profile' && req.method === 'GET') {
        const sessions = await Session.find({
          user_id: ctx.user._id,
          revoked_at: null,
          expires_at: { $gt: new Date() },
        })
          .sort({ last_active_at: -1 })
          .lean();
        sendJson(res, 200, {
          user: sanitizeUserForClient(ctx.user),
          active_session_id: String(ctx.session._id),
          sessions: sessions.map((s) => ({
            id: String(s._id),
            provider: s.provider,
            user_agent: s.user_agent,
            ip: s.ip,
            last_active_at: s.last_active_at,
            expires_at: s.expires_at,
            is_current: String(s._id) === String(ctx.session._id),
          })),
        });
        return true;
      }

      if (pathname === '/api/profile' && (req.method === 'PUT' || req.method === 'PATCH')) {
        const body = await readJsonBody(req);
        const setPatch = {};
        if (typeof body.display_name === 'string' && body.display_name.trim()) {
          setPatch.display_name = body.display_name.trim().slice(0, 60);
        }
        if (body.username !== undefined) {
          const u = String(body.username || '').trim().toLowerCase();
          if (u && !USERNAME_RE.test(u)) {
            sendJson(res, 400, { error: 'Username must be 3-32 lowercase chars (a-z, 0-9, ., _, -).' });
            return true;
          }
          if (u) {
            const clash = await User.findOne({ username: u, _id: { $ne: ctx.user._id } }).lean();
            if (clash) {
              sendJson(res, 409, { error: 'Username already taken.' });
              return true;
            }
            setPatch.username = u;
          }
        }
        if (typeof body.bio === 'string') setPatch.bio = body.bio.trim().slice(0, 300);
        if (typeof body.avatar_url === 'string') {
          const av = body.avatar_url.trim();
          if (!av || /^https?:\/\//i.test(av) || av.startsWith('/')) {
            setPatch.avatar_url = av.slice(0, 400);
          }
        }
        if (['USD', 'INR'].includes(body.preferred_currency)) setPatch.preferred_currency = body.preferred_currency;
        if (typeof body.locale === 'string') setPatch.locale = body.locale.trim().slice(0, 12);

        if (body.notifications && typeof body.notifications === 'object') {
          if (typeof body.notifications.email_updates === 'boolean') {
            setPatch['notifications.email_updates'] = body.notifications.email_updates;
          }
          if (typeof body.notifications.new_drops === 'boolean') {
            setPatch['notifications.new_drops'] = body.notifications.new_drops;
          }
          if (typeof body.notifications.security_alerts === 'boolean') {
            setPatch['notifications.security_alerts'] = body.notifications.security_alerts;
          }
        }

        if (body.creator_profile && typeof body.creator_profile === 'object') {
          const cp = body.creator_profile;
          if (['twitch', 'youtube', 'kick', 'tiktok', 'multi', 'other', ''].includes(cp.platform)) {
            setPatch['creator_profile.platform'] = cp.platform;
          }
          if (typeof cp.channel_url === 'string') {
            const curl = cp.channel_url.trim();
            if (!curl || /^https?:\/\//i.test(curl)) setPatch['creator_profile.channel_url'] = curl.slice(0, 260);
          }
          if (typeof cp.streamelements_username === 'string') {
            setPatch['creator_profile.streamelements_username'] = cp.streamelements_username.trim().slice(0, 60);
          }
          if (typeof cp.timezone === 'string') {
            setPatch['creator_profile.timezone'] = cp.timezone.trim().slice(0, 50);
          }
        }

        const updated = await User.findByIdAndUpdate(
          ctx.user._id,
          { $set: setPatch },
          { returnDocument: 'after', runValidators: true },
        ).select('+password_hash').lean();
        await logAuditEvent({ actor: ctx.user, action: 'profile.update', targetType: 'user', targetId: ctx.user._id, req });
        sendJson(res, 200, { status: 'updated', user: sanitizeUserForClient(updated) });
        return true;
      }

      if (pathname === '/api/profile/sessions' && req.method === 'GET') {
        const sessions = await Session.find({
          user_id: ctx.user._id,
          revoked_at: null,
          expires_at: { $gt: new Date() },
        })
          .sort({ last_active_at: -1 })
          .lean();
        sendJson(res, 200, {
          sessions: sessions.map((s) => ({
            id: String(s._id),
            provider: s.provider,
            user_agent: s.user_agent,
            ip: s.ip,
            last_active_at: s.last_active_at,
            expires_at: s.expires_at,
            is_current: String(s._id) === String(ctx.session._id),
          })),
        });
        return true;
      }

      const sessMatch = pathname.match(/^\/api\/profile\/sessions\/([a-f0-9]{24})$/i);
      if (sessMatch && req.method === 'DELETE') {
        await Session.updateOne(
          { _id: sessMatch[1], user_id: ctx.user._id, revoked_at: null },
          { $set: { revoked_at: new Date() } },
        );
        sendJson(res, 200, { status: 'revoked', id: sessMatch[1] });
        return true;
      }

      const wishMatch = pathname.match(/^\/api\/profile\/wishlist\/([^/]+)$/);
      if (wishMatch && (req.method === 'POST' || req.method === 'DELETE')) {
        const slug = wishMatch[1];
        if (!SLUG_RE.test(slug)) {
          sendJson(res, 400, { error: 'Invalid product slug' });
          return true;
        }
        const op = req.method === 'POST' ? { $addToSet: { wishlist_slugs: slug } } : { $pull: { wishlist_slugs: slug } };
        const updated = await User.findByIdAndUpdate(ctx.user._id, op, { returnDocument: 'after' }).lean();
        sendJson(res, 200, { wishlist_slugs: updated.wishlist_slugs || [] });
        return true;
      }

      const unlinkMatch = pathname.match(/^\/api\/profile\/oauth\/([a-z]+)$/);
      if (unlinkMatch && req.method === 'DELETE') {
        const provider = unlinkMatch[1];
        if (!OAUTH_PROVIDERS.includes(provider)) {
          sendJson(res, 400, { error: 'Unknown provider' });
          return true;
        }
        const remaining = (ctx.user.oauth_accounts || []).filter((a) => a.provider !== provider);
        if (!ctx.user.password_hash && remaining.length === 0) {
          sendJson(res, 400, { error: 'Set a password before unlinking your only login method.' });
          return true;
        }
        const updated = await User.findByIdAndUpdate(
          ctx.user._id,
          { $pull: { oauth_accounts: { provider } } },
          { returnDocument: 'after' },
        ).select('+password_hash').lean();
        await logAuditEvent({ actor: ctx.user, action: 'oauth.unlinked', details: { provider }, req });
        sendJson(res, 200, { status: 'unlinked', user: sanitizeUserForClient(updated) });
        return true;
      }
    }

    /* ================================================================
       ADMIN DASHBOARD ROUTES
       ================================================================ */

    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'audit:read', dbReady });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return true;
      }
      const [users, activeSessions, products, categories, tags, relations, recentAudit] = await Promise.all([
        User.countDocuments(),
        Session.countDocuments({ revoked_at: null, expires_at: { $gt: new Date() } }),
        Product.countDocuments(),
        Category.countDocuments(),
        Tag.countDocuments(),
        ProductRelation.countDocuments(),
        AuditLog.find({}).sort({ createdAt: -1 }).limit(12).lean(),
      ]);
      sendJson(res, 200, {
        counts: { users, active_sessions: activeSessions, products, categories, tags, relations },
        recent_audit: recentAudit.map((a) => ({
          id: String(a._id),
          actor_email: a.actor_email,
          action: a.action,
          target_type: a.target_type,
          target_id: a.target_id,
          created_at: a.createdAt,
        })),
      });
      return true;
    }

    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'users:read', dbReady });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return true;
      }
      const q = String(parsedUrl.searchParams.get('q') || '').trim();
      const roleFilter = String(parsedUrl.searchParams.get('role') || '').trim();
      const filter = {};
      if (roleFilter && USER_ROLES.includes(roleFilter)) filter.roles = roleFilter;
      if (q) {
        const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { email: { $regex: escaped, $options: 'i' } },
          { display_name: { $regex: escaped, $options: 'i' } },
          { username: { $regex: escaped, $options: 'i' } },
        ];
      }
      const rows = await User.find(filter).select('+password_hash').sort({ createdAt: -1 }).limit(100).lean();
      sendJson(res, 200, {
        count: rows.length,
        users: rows.map((u) => sanitizeUserForClient(u, { includeAdminFields: true })),
      });
      return true;
    }

    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([a-f0-9]{24})$/i);
    if (adminUserMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'users:manage', dbReady });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return true;
      }
      const body = await readJsonBody(req);
      const target = await User.findById(adminUserMatch[1]).select('+password_hash');
      if (!target) {
        sendJson(res, 404, { error: 'User not found' });
        return true;
      }
      const changes = {};
      if (Array.isArray(body.roles)) {
        const validRoles = [...new Set(body.roles.filter((r) => USER_ROLES.includes(r)))];
        if (validRoles.length === 0) {
          sendJson(res, 400, { error: 'User must retain at least one valid role.' });
          return true;
        }
        // Only superadmin or bearer token can grant/revoke superadmin
        const isSuper = auth.mode === 'bearer' || auth.user?.roles?.includes('superadmin');
        if (!isSuper && (validRoles.includes('superadmin') || target.roles.includes('superadmin'))) {
          sendJson(res, 403, { error: 'Only superadmin can modify superadmin role.' });
          return true;
        }
        target.roles = validRoles;
        changes.roles = validRoles;
      }
      if (typeof body.status === 'string' && USER_STATUSES.includes(body.status)) {
        target.status = body.status;
        changes.status = body.status;
        if (body.status === 'suspended') {
          await revokeAllUserSessions(target._id);
        }
      }
      if (Array.isArray(body.owned_product_slugs)) {
        const slugs = [...new Set(body.owned_product_slugs.map((s) => String(s).trim()).filter((s) => SLUG_RE.test(s)))];
        target.owned_product_slugs = slugs;
        changes.owned_product_slugs = slugs;
      }
      await target.save();
      await logAuditEvent({
        actor: auth.user,
        action: 'admin.user_update',
        targetType: 'user',
        targetId: target._id,
        details: changes,
        req,
      });
      sendJson(res, 200, { status: 'updated', user: sanitizeUserForClient(target.toObject(), { includeAdminFields: true }) });
      return true;
    }

    if (pathname === '/api/admin/settings') {
      const perm = req.method === 'GET' ? 'audit:read' : 'settings:manage';
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: perm, dbReady });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return true;
      }
      if (req.method === 'GET') {
        sendJson(res, 200, { settings: await getSiteSettings(), providers: listPublicProviders() });
        return true;
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readJsonBody(req);
        const updated = await updateSiteSettings(body, auth.user?.email || 'bearer-admin');
        await logAuditEvent({
          actor: auth.user,
          action: 'admin.settings_update',
          targetType: 'site_settings',
          targetId: 'default',
          details: body,
          req,
        });
        sendJson(res, 200, { status: 'updated', settings: updated });
        return true;
      }
      res.setHeader('Allow', 'GET, PUT, POST');
      sendJson(res, 405, { error: 'Method Not Allowed' });
      return true;
    }

    if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'audit:read', dbReady });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return true;
      }
      const limit = Math.min(200, Math.max(1, Number(parsedUrl.searchParams.get('limit') || 50)));
      const logs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(limit).lean();
      sendJson(res, 200, {
        count: logs.length,
        logs: logs.map((a) => ({
          id: String(a._id),
          actor_email: a.actor_email,
          action: a.action,
          target_type: a.target_type,
          target_id: a.target_id,
          details: a.details,
          ip: a.ip,
          created_at: a.createdAt,
        })),
      });
      return true;
    }
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message || 'Request failed' });
    return true;
  }

  return false;
}
