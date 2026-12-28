/**
 * Opaque server-side session service backed by MongoDB `sessions` collection.
 * Tokens are transmitted exclusively via HttpOnly SameSite=Lax cookies and stored only as SHA-256 hashes.
 */
import { Session, User } from '../models/index.mjs';
import { generateOpaqueToken, sha256Hex } from './password.mjs';

export const SESSION_COOKIE_NAME = 'sm_session';
export const OAUTH_STATE_COOKIE = 'sm_oauth_state';
const DEFAULT_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function parseCookies(cookieHeader = '') {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function buildCookieHeader(name, value, { maxAgeSec, httpOnly = true, sameSite = 'Lax', req } = {}) {
  const isSecure =
    process.env.NODE_ENV === 'production' ||
    String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const attrs = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `SameSite=${sameSite}`];
  if (maxAgeSec !== undefined) attrs.push(`Max-Age=${Math.floor(maxAgeSec)}`);
  if (httpOnly) attrs.push('HttpOnly');
  if (isSecure) attrs.push('Secure');
  return attrs.join('; ');
}

export function appendSetCookie(res, cookieValue) {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', [cookieValue]);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieValue]);
  }
}

export function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req?.socket?.remoteAddress || '').slice(0, 80);
}

export async function createSession(userId, req, { provider = 'password', ttlMs = DEFAULT_TTL_MS } = {}) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs);

  const session = await Session.create({
    user_id: userId,
    token_hash: tokenHash,
    provider,
    user_agent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
    ip: getClientIp(req),
    expires_at: expiresAt,
    last_active_at: new Date(),
  });

  return { rawToken, session, maxAgeSec: Math.floor(ttlMs / 1000) };
}

export async function getSessionContext(req) {
  const cookies = parseCookies(req?.headers?.cookie || '');
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const session = await Session.findOne({
    token_hash: tokenHash,
    revoked_at: null,
    expires_at: { $gt: new Date() },
  }).lean();
  if (!session) return null;

  const user = await User.findById(session.user_id).select('+password_hash').lean();
  if (!user || user.status === 'suspended') return null;

  // Throttle last_active_at writes to once per 5 minutes
  if (Date.now() - new Date(session.last_active_at).getTime() > 5 * 60 * 1000) {
    Session.updateOne({ _id: session._id }, { $set: { last_active_at: new Date() } }).catch(() => {});
  }

  return { user, session, rawToken };
}

export async function revokeSessionByToken(rawToken) {
  if (!rawToken) return false;
  const res = await Session.updateOne(
    { token_hash: sha256Hex(rawToken), revoked_at: null },
    { $set: { revoked_at: new Date() } },
  );
  return res.modifiedCount > 0;
}

export async function revokeAllUserSessions(userId, { exceptSessionId = null } = {}) {
  const filter = { user_id: userId, revoked_at: null };
  if (exceptSessionId) filter._id = { $ne: exceptSessionId };
  const res = await Session.updateMany(filter, { $set: { revoked_at: new Date() } });
  return res.modifiedCount;
}
