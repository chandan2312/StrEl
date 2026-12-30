/**
 * Pinterest API v5 OAuth 2.0 & Publishing Studio Router.
 *
 * Endpoints (all protected by Admin session OR Bearer STREAMMOCHI_PUBLISH_TOKEN):
 *  - GET  /api/admin/pinterest/status       Config & connected account metadata (ZERO secrets/tokens leaked)
 *  - GET  /api/admin/pinterest/connect      Initiates OAuth 2.0 redirect to www.pinterest.com/oauth/
 *  - GET  /api/admin/pinterest/callback     Verifies CSRF state cookie, exchanges code, stores encrypted tokens
 *  - POST /api/admin/pinterest/disconnect   Clears stored tokens & disconnects account
 *  - GET  /api/admin/pinterest/boards       Lists live Pinterest boards (auto-refreshes expired token)
 *  - POST /api/admin/pinterest/boards       Creates a new Pinterest board
 *  - GET  /api/admin/pinterest/pins         Lists live Pinterest pins (optional ?board_id=)
 *  - POST /api/admin/pinterest/pins         Publishes a new Pin via image_url
 *
 * Required env vars in .env:
 *  - PINTEREST_APP_ID      Numeric Pinterest App ID (client_id)
 *  - PINTEREST_APP_SECRET  Pinterest App Secret (client_secret)
 * Optional env vars:
 *  - PINTEREST_ENV         "production" (default) or "sandbox"
 *  - PINTEREST_REDIRECT_URI Override callback URL (defaults to <domain>/api/admin/pinterest/callback)
 *  - PINTEREST_SCOPES      Comma-separated scopes
 *  - PINTEREST_TOKEN_SECRET Secret for AES-256-GCM token encryption at rest (falls back to STREAMMOCHI_DOWNLOAD_SECRET)
 */
import crypto from 'node:crypto';
import { SiteSetting } from '../models/index.mjs';
import { parseCookies, buildCookieHeader, appendSetCookie } from '../auth/session.mjs';
import { logAuditEvent } from '../auth/audit.mjs';
import { authorizeAdminOrBearer } from './authAdmin.mjs';

export const PINTEREST_STATE_COOKIE = 'sm_pin_state';
export const DEFAULT_PINTEREST_SCOPES = [
  'user_accounts:read',
  'boards:read',
  'boards:write',
  'pins:read',
  'pins:write',
];

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(302, {
    Location: location,
    'Cache-Control': 'no-store',
  });
  res.end();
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

function isSecureReq(req, domain) {
  return (
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
    String(domain || '').startsWith('https://')
  );
}

export function getPinterestConfig(env = process.env, domain = 'https://streamochi.com') {
  const cleanDomain = String(domain || 'https://streamochi.com').replace(/\/+$/, '');
  const rawEnv = String(env.PINTEREST_ENV || 'production').trim().toLowerCase();
  const mode = rawEnv === 'sandbox' ? 'sandbox' : 'production';
  const apiBase =
    mode === 'sandbox' ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5';
  const scopesRaw = String(env.PINTEREST_SCOPES || '').trim();
  const scopes = scopesRaw
    ? scopesRaw.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)
    : DEFAULT_PINTEREST_SCOPES;
  const appId = String(env.PINTEREST_APP_ID || '').trim();
  const appSecret = String(env.PINTEREST_APP_SECRET || '').trim();
  const redirectUri =
    String(env.PINTEREST_REDIRECT_URI || '').trim() ||
    `${cleanDomain}/api/admin/pinterest/callback`;
  const encSecret = String(
    env.PINTEREST_TOKEN_SECRET || env.STREAMMOCHI_DOWNLOAD_SECRET || appSecret || '',
  ).trim();
  return {
    appId,
    appSecret,
    mode,
    apiBase,
    authUrl: 'https://www.pinterest.com/oauth/',
    scopes,
    redirectUri,
    encSecret,
    configured: Boolean(appId && appSecret),
  };
}

function deriveKey(secret) {
  return crypto.createHash('sha256').update(`streamochi-pin:${secret}`).digest();
}

export function encryptPinterestToken(plaintext, secret) {
  const text = String(plaintext || '');
  if (!text) return '';
  if (!secret) throw new Error('Missing encryption secret for Pinterest tokens');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

export function decryptPinterestToken(stored, secret) {
  const raw = String(stored || '');
  if (!raw) return '';
  if (!raw.startsWith('v1:')) return '';
  if (!secret) return '';
  const parts = raw.split(':');
  if (parts.length !== 4) return '';
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveKey(secret),
    Buffer.from(ivB64, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

export function buildPinterestAuthorizeUrl(cfg, { state, modeOverride } = {}) {
  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: cfg.scopes.join(','),
    state,
  });
  if (modeOverride === 'sandbox') {
    params.set('state', `${state}`);
  }
  return `${cfg.authUrl}?${params.toString()}`;
}

function safeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function safeHttpUrl(raw) {
  const t = String(raw || '').trim();
  if (!t) return '';
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
}

async function exchangeToken(cfg, { grantType, code, refreshToken, apiBaseOverride }, fetchImpl = fetch) {
  const apiBase = apiBaseOverride || cfg.apiBase;
  const basic = Buffer.from(`${cfg.appId}:${cfg.appSecret}`).toString('base64');
  const form = new URLSearchParams({ grant_type: grantType });
  if (grantType === 'authorization_code') {
    form.set('code', code);
    form.set('redirect_uri', cfg.redirectUri);
  } else if (grantType === 'refresh_token') {
    form.set('refresh_token', refreshToken);
  }
  const resp = await fetchImpl(`${apiBase}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: form.toString(),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.message || data.error_description || data.error || `Pinterest token error (${resp.status})`);
    err.status = resp.status;
    err.details = data;
    throw err;
  }
  return data;
}

async function getStoredPinterest() {
  const doc = await SiteSetting.findOne({ key: 'default' }).lean();
  return doc?.pinterest_oauth || null;
}

async function saveStoredPinterest(patch) {
  const setDoc = {};
  for (const [k, v] of Object.entries(patch)) {
    setDoc[`pinterest_oauth.${k}`] = v;
  }
  await SiteSetting.findOneAndUpdate(
    { key: 'default' },
    { $set: setDoc },
    { upsert: true, setDefaultsOnInsert: true },
  );
}

async function pinterestApiCall(cfg, stored, apiPath, { method = 'GET', body, fetchImpl = fetch } = {}) {
  const envMode = stored?.environment === 'sandbox' ? 'sandbox' : cfg.mode;
  const apiBase =
    envMode === 'sandbox' ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5';
  let accessToken = decryptPinterestToken(stored?.access_token_enc, cfg.encSecret);
  const refreshToken = decryptPinterestToken(stored?.refresh_token_enc, cfg.encSecret);

  const expiresMs = stored?.expires_at ? new Date(stored.expires_at).getTime() : 0;
  const shouldRefresh = Boolean(refreshToken && expiresMs && expiresMs - Date.now() < 60_000);

  if ((!accessToken || shouldRefresh) && refreshToken && cfg.configured) {
    const refreshed = await exchangeToken(
      cfg,
      { grantType: 'refresh_token', refreshToken, apiBaseOverride: apiBase },
      fetchImpl,
    );
    accessToken = String(refreshed.access_token || '');
    const nextRefresh = refreshed.refresh_token ? String(refreshed.refresh_token) : refreshToken;
    const now = Date.now();
    await saveStoredPinterest({
      access_token_enc: encryptPinterestToken(accessToken, cfg.encSecret),
      refresh_token_enc: encryptPinterestToken(nextRefresh, cfg.encSecret),
      ...(refreshed.expires_in ? { expires_at: new Date(now + Number(refreshed.expires_in) * 1000) } : {}),
      ...(refreshed.refresh_token_expires_in
        ? { refresh_expires_at: new Date(now + Number(refreshed.refresh_token_expires_in) * 1000) }
        : {}),
      ...(refreshed.scope ? { scope: String(refreshed.scope) } : {}),
    });
  }

  if (!accessToken) {
    const err = new Error('Pinterest account is not connected yet. Click "Connect Pinterest Account" first.');
    err.status = 409;
    throw err;
  }

  const doFetch = async (tok) => {
    const headers = {
      Authorization: `Bearer ${tok}`,
      Accept: 'application/json',
    };
    const opts = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const resp = await fetchImpl(`${apiBase}${apiPath}`, opts);
    const data = await resp.json().catch(() => ({}));
    return { resp, data };
  };

  let { resp, data } = await doFetch(accessToken);
  // One automatic retry if Pinterest returned 401 and we have a refresh token
  if (resp.status === 401 && refreshToken && cfg.configured) {
    const refreshed = await exchangeToken(
      cfg,
      { grantType: 'refresh_token', refreshToken, apiBaseOverride: apiBase },
      fetchImpl,
    );
    accessToken = String(refreshed.access_token || '');
    const nextRefresh = refreshed.refresh_token ? String(refreshed.refresh_token) : refreshToken;
    const now = Date.now();
    await saveStoredPinterest({
      access_token_enc: encryptPinterestToken(accessToken, cfg.encSecret),
      refresh_token_enc: encryptPinterestToken(nextRefresh, cfg.encSecret),
      ...(refreshed.expires_in ? { expires_at: new Date(now + Number(refreshed.expires_in) * 1000) } : {}),
      ...(refreshed.refresh_token_expires_in
        ? { refresh_expires_at: new Date(now + Number(refreshed.refresh_token_expires_in) * 1000) }
        : {}),
    });
    ({ resp, data } = await doFetch(accessToken));
  }

  if (!resp.ok) {
    const err = new Error(data.message || `Pinterest API error (${resp.status})`);
    err.status = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    err.details = data;
    throw err;
  }
  return data;
}

export async function handlePinterestRoutes(req, res, parsedUrl, pathname, ctx) {
  if (!pathname.startsWith('/api/admin/pinterest/')) return false;

  const {
    dbReady = false,
    publishToken = '',
    siteBaseUrl = '',
    getSite,
    env = process.env,
    fetchImpl = fetch,
  } = ctx;

  const site = typeof getSite === 'function' ? getSite() : { domain: 'https://streamochi.com' };
  const domain = String(siteBaseUrl || site.domain || 'https://streamochi.com').replace(/\/+$/, '');
  const cfg = getPinterestConfig(env, domain);

  // ---- Status (NEVER returns tokens or app secret!) ----
  if (pathname === '/api/admin/pinterest/status' && req.method === 'GET') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    const stored = dbReady ? await getStoredPinterest() : null;
    sendJson(res, 200, {
      configured: cfg.configured,
      app_id_set: Boolean(cfg.appId),
      secret_set: Boolean(cfg.appSecret),
      environment: stored?.connected ? stored.environment || cfg.mode : cfg.mode,
      default_environment: cfg.mode,
      redirect_uri: cfg.redirectUri,
      scopes: cfg.scopes,
      connected: Boolean(stored?.connected && stored?.access_token_enc),
      account:
        stored?.connected && stored?.username
          ? {
              username: stored.username,
              business_name: stored.business_name || '',
              account_type: stored.account_type || '',
              profile_image: stored.profile_image || '',
              website_url: stored.website_url || '',
            }
          : null,
      scope_granted: stored?.scope || '',
      expires_at: stored?.expires_at || null,
      connected_at: stored?.connected_at || null,
      connected_by_email: stored?.connected_by_email || '',
    });
    return true;
  }

  // ---- Step 1: Begin Pinterest OAuth 2.0 Consent Flow ----
  if (pathname === '/api/admin/pinterest/connect' && req.method === 'GET') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      if (auth.status === 401 && String(req.headers.accept || '').includes('text/html')) {
        redirect(res, `/login/?next=${encodeURIComponent('/admin/pinterest.html')}`);
        return true;
      }
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      redirect(res, '/admin/pinterest.html?error=db_unavailable');
      return true;
    }
    if (!cfg.configured) {
      redirect(res, '/admin/pinterest.html?error=missing_app_credentials');
      return true;
    }

    const reqEnv = parsedUrl.searchParams.get('env');
    const chosenEnv = reqEnv === 'sandbox' ? 'sandbox' : reqEnv === 'production' ? 'production' : cfg.mode;
    const state = crypto.randomBytes(24).toString('hex');
    const cookiePayload = `${state}.${chosenEnv}`;
    appendSetCookie(
      res,
      buildCookieHeader(PINTEREST_STATE_COOKIE, cookiePayload, {
        maxAge: 600,
        secure: isSecureReq(req, domain),
        sameSite: 'Lax',
      }),
    );

    const authorizeUrl = buildPinterestAuthorizeUrl(cfg, { state });
    redirect(res, authorizeUrl);
    return true;
  }

  // ---- Step 2: Pinterest OAuth 2.0 Callback ----
  if (pathname === '/api/admin/pinterest/callback' && req.method === 'GET') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      redirect(res, `/login/?next=${encodeURIComponent('/admin/pinterest.html')}`);
      return true;
    }

    const oauthErr = parsedUrl.searchParams.get('error');
    const clearCookie = () =>
      appendSetCookie(
        res,
        buildCookieHeader(PINTEREST_STATE_COOKIE, '', {
          maxAge: 0,
          secure: isSecureReq(req, domain),
          sameSite: 'Lax',
        }),
      );

    if (oauthErr) {
      clearCookie();
      redirect(res, `/admin/pinterest.html?error=${encodeURIComponent(oauthErr)}`);
      return true;
    }

    const code = String(parsedUrl.searchParams.get('code') || '').trim();
    const returnedState = String(parsedUrl.searchParams.get('state') || '').trim();
    const cookies = parseCookies(req.headers.cookie || '');
    const storedCookie = String(cookies[PINTEREST_STATE_COOKIE] || '');
    const [expectedState, chosenEnvRaw] = storedCookie.split('.');
    const chosenEnv = chosenEnvRaw === 'sandbox' ? 'sandbox' : 'production';
    clearCookie();

    if (!code || !expectedState || !safeEqualHex(returnedState, expectedState)) {
      redirect(res, '/admin/pinterest.html?error=invalid_state');
      return true;
    }
    if (!dbReady || !cfg.configured) {
      redirect(res, '/admin/pinterest.html?error=missing_app_credentials');
      return true;
    }

    const apiBaseOverride =
      chosenEnv === 'sandbox' ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5';

    try {
      const tokenData = await exchangeToken(
        cfg,
        { grantType: 'authorization_code', code, apiBaseOverride },
        fetchImpl,
      );
      const accessToken = String(tokenData.access_token || '');
      const refreshToken = String(tokenData.refresh_token || '');
      const now = Date.now();

      // Fetch connected Pinterest profile metadata
      const acctRes = await fetchImpl(`${apiBaseOverride}/user_account`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      });
      const acct = await acctRes.json().catch(() => ({}));

      await saveStoredPinterest({
        connected: true,
        environment: chosenEnv,
        access_token_enc: encryptPinterestToken(accessToken, cfg.encSecret),
        refresh_token_enc: refreshToken ? encryptPinterestToken(refreshToken, cfg.encSecret) : '',
        token_type: String(tokenData.token_type || 'bearer'),
        scope: String(tokenData.scope || cfg.scopes.join(',')),
        expires_at: tokenData.expires_in ? new Date(now + Number(tokenData.expires_in) * 1000) : null,
        refresh_expires_at: tokenData.refresh_token_expires_in
          ? new Date(now + Number(tokenData.refresh_token_expires_in) * 1000)
          : null,
        username: String(acct.username || ''),
        business_name: String(acct.business_name || ''),
        account_type: String(acct.account_type || ''),
        profile_image: String(acct.profile_image || ''),
        website_url: String(acct.website_url || ''),
        connected_at: new Date(),
        connected_by_email: auth.user?.email || 'bearer',
      });

      await logAuditEvent({
        actor: auth.user,
        actorEmail: auth.user?.email || 'bearer',
        action: 'pinterest.oauth_connected',
        targetType: 'integration',
        targetId: 'pinterest',
        details: { environment: chosenEnv, username: acct.username || '', scope: tokenData.scope || '' },
        req,
      });

      redirect(res, '/admin/pinterest.html?connected=1');
    } catch (err) {
      redirect(res, `/admin/pinterest.html?error=${encodeURIComponent(String(err.message || 'token_exchange_failed').slice(0, 120))}`);
    }
    return true;
  }

  // ---- Disconnect ----
  if (pathname === '/api/admin/pinterest/disconnect' && req.method === 'POST') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    await saveStoredPinterest({
      connected: false,
      access_token_enc: '',
      refresh_token_enc: '',
      scope: '',
      expires_at: null,
      refresh_expires_at: null,
      username: '',
      business_name: '',
      account_type: '',
      profile_image: '',
      website_url: '',
      connected_at: null,
      connected_by_email: '',
    });
    await logAuditEvent({
      actor: auth.user,
      actorEmail: auth.user?.email || 'bearer',
      action: 'pinterest.oauth_disconnected',
      targetType: 'integration',
      targetId: 'pinterest',
      req,
    });
    sendJson(res, 200, { connected: false });
    return true;
  }

  // ---- Boards (List & Create) ----
  if (pathname === '/api/admin/pinterest/boards' && (req.method === 'GET' || req.method === 'POST')) {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const stored = await getStoredPinterest();
    try {
      if (req.method === 'GET') {
        const data = await pinterestApiCall(cfg, stored, '/boards?page_size=50', { fetchImpl });
        const boards = (Array.isArray(data.items) ? data.items : []).map((b) => ({
          id: b.id,
          name: b.name,
          description: b.description || '',
          privacy: b.privacy || 'PUBLIC',
          pin_count: Number(b.pin_count || 0),
          follower_count: Number(b.follower_count || 0),
          image_url: b.media?.image_cover_url || '',
        }));
        sendJson(res, 200, { boards });
        return true;
      }

      const body = await readJsonBody(req);
      const name = String(body.name || '').trim().slice(0, 180);
      if (!name) {
        sendJson(res, 400, { error: 'Board name is required.' });
        return true;
      }
      const created = await pinterestApiCall(cfg, stored, '/boards', {
        method: 'POST',
        body: {
          name,
          description: String(body.description || '').trim().slice(0, 500),
          privacy: body.privacy === 'SECRET' ? 'SECRET' : 'PUBLIC',
        },
        fetchImpl,
      });
      await logAuditEvent({
        actor: auth.user,
        actorEmail: auth.user?.email || 'bearer',
        action: 'pinterest.board_created',
        targetType: 'pinterest_board',
        targetId: String(created.id || ''),
        details: { name: created.name, privacy: created.privacy },
        req,
      });
      sendJson(res, 201, {
        board: {
          id: created.id,
          name: created.name,
          description: created.description || '',
          privacy: created.privacy || 'PUBLIC',
          pin_count: 0,
        },
      });
    } catch (err) {
      sendJson(res, err.status || 502, { error: err.message || 'Pinterest boards request failed', details: err.details });
    }
    return true;
  }

  // ---- Pins (List & Create) ----
  if (pathname === '/api/admin/pinterest/pins' && (req.method === 'GET' || req.method === 'POST')) {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'settings:write', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const stored = await getStoredPinterest();
    try {
      if (req.method === 'GET') {
        const boardId = String(parsedUrl.searchParams.get('board_id') || '').trim();
        const ep = boardId
          ? `/boards/${encodeURIComponent(boardId)}/pins?page_size=24`
          : '/pins?page_size=24';
        const data = await pinterestApiCall(cfg, stored, ep, { fetchImpl });
        const pins = (Array.isArray(data.items) ? data.items : []).map((p) => {
          const imgs = p.media?.images || {};
          const img =
            imgs['600x']?.url ||
            imgs['400x300']?.url ||
            imgs['1200x']?.url ||
            Object.values(imgs)[0]?.url ||
            '';
          return {
            id: p.id,
            title: p.title || '',
            description: p.description || '',
            link: p.link || '',
            board_id: p.board_id || '',
            image_url: img,
            url: p.id ? `https://www.pinterest.com/pin/${p.id}/` : '',
            created_at: p.created_at || null,
          };
        });
        sendJson(res, 200, { pins });
        return true;
      }

      const body = await readJsonBody(req);
      const boardId = String(body.board_id || '').trim();
      const title = String(body.title || '').trim().slice(0, 100);
      const description = String(body.description || '').trim().slice(0, 800);
      const link = safeHttpUrl(body.link);
      const imageUrl = safeHttpUrl(body.image_url);
      const altText = String(body.alt_text || title).trim().slice(0, 500);

      if (!boardId) {
        sendJson(res, 400, { error: 'Please select a Pinterest board.' });
        return true;
      }
      if (!imageUrl) {
        sendJson(res, 400, { error: 'A valid public https:// image_url is required.' });
        return true;
      }

      const pinPayload = {
        board_id: boardId,
        title,
        description,
        alt_text: altText,
        media_source: { source_type: 'image_url', url: imageUrl },
      };
      if (link) pinPayload.link = link;

      const created = await pinterestApiCall(cfg, stored, '/pins', {
        method: 'POST',
        body: pinPayload,
        fetchImpl,
      });
      await logAuditEvent({
        actor: auth.user,
        actorEmail: auth.user?.email || 'bearer',
        action: 'pinterest.pin_created',
        targetType: 'pinterest_pin',
        targetId: String(created.id || ''),
        details: { board_id: boardId, title, link },
        req,
      });
      const imgs = created.media?.images || {};
      const preview =
        imgs['600x']?.url || imgs['400x300']?.url || Object.values(imgs)[0]?.url || imageUrl;
      sendJson(res, 201, {
        pin: {
          id: created.id,
          board_id: created.board_id || boardId,
          title: created.title || title,
          description: created.description || description,
          link: created.link || link,
          image_url: preview,
          url: created.id ? `https://www.pinterest.com/pin/${created.id}/` : '',
        },
      });
    } catch (err) {
      sendJson(res, err.status || 502, { error: err.message || 'Pinterest pins request failed', details: err.details });
    }
    return true;
  }

  return false;
}
