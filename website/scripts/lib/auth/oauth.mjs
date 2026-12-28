/**
 * Extensible OAuth 2.0 login provider registry (Google, Twitch, Discord, GitHub).
 * Providers automatically show as "configured: true" only when real client ID/secret env vars are set.
 */

export function getOAuthRegistry(env = process.env) {
  return {
    google: {
      id: 'google',
      label: 'Google',
      clientId: String(env.GOOGLE_CLIENT_ID || '').trim(),
      clientSecret: String(env.GOOGLE_CLIENT_SECRET || '').trim(),
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: ['openid', 'email', 'profile'],
      userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
      normalizeUser: (d) => ({
        provider_user_id: String(d.sub || ''),
        email: String(d.email || '').toLowerCase(),
        display_name: String(d.name || d.given_name || 'Google User'),
        avatar_url: String(d.picture || ''),
        email_verified: Boolean(d.email_verified),
      }),
    },
    twitch: {
      id: 'twitch',
      label: 'Twitch',
      clientId: String(env.TWITCH_CLIENT_ID || '').trim(),
      clientSecret: String(env.TWITCH_CLIENT_SECRET || '').trim(),
      authUrl: 'https://id.twitch.tv/oauth2/authorize',
      tokenUrl: 'https://id.twitch.tv/oauth2/token',
      scopes: ['user:read:email'],
      userInfoUrl: 'https://api.twitch.tv/helix/users',
      normalizeUser: (d) => {
        const u = Array.isArray(d.data) ? d.data[0] || {} : {};
        return {
          provider_user_id: String(u.id || ''),
          email: String(u.email || '').toLowerCase(),
          display_name: String(u.display_name || u.login || 'Twitch Streamer'),
          avatar_url: String(u.profile_image_url || ''),
          email_verified: Boolean(u.email),
        };
      },
    },
    discord: {
      id: 'discord',
      label: 'Discord',
      clientId: String(env.DISCORD_CLIENT_ID || '').trim(),
      clientSecret: String(env.DISCORD_CLIENT_SECRET || '').trim(),
      authUrl: 'https://discord.com/api/oauth2/authorize',
      tokenUrl: 'https://discord.com/api/oauth2/token',
      scopes: ['identify', 'email'],
      userInfoUrl: 'https://discord.com/api/users/@me',
      normalizeUser: (d) => ({
        provider_user_id: String(d.id || ''),
        email: String(d.email || '').toLowerCase(),
        display_name: String(d.global_name || d.username || 'Discord User'),
        avatar_url: d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png` : '',
        email_verified: Boolean(d.verified),
      }),
    },
    github: {
      id: 'github',
      label: 'GitHub',
      clientId: String(env.GITHUB_CLIENT_ID || '').trim(),
      clientSecret: String(env.GITHUB_CLIENT_SECRET || '').trim(),
      authUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      scopes: ['read:user', 'user:email'],
      userInfoUrl: 'https://api.github.com/user',
      normalizeUser: (d) => ({
        provider_user_id: String(d.id || ''),
        email: String(d.email || '').toLowerCase(),
        display_name: String(d.name || d.login || 'GitHub User'),
        avatar_url: String(d.avatar_url || ''),
        email_verified: Boolean(d.email),
      }),
    },
  };
}

export function listPublicProviders(enabledList = null, env = process.env) {
  const registry = getOAuthRegistry(env);
  const allow = Array.isArray(enabledList) ? new Set(enabledList) : null;
  return [
    { id: 'password', label: 'Email & Password', configured: true, enabled: true, type: 'credentials' },
    ...Object.values(registry).map((p) => ({
      id: p.id,
      label: p.label,
      configured: Boolean(p.clientId && p.clientSecret),
      enabled: allow ? allow.has(p.id) : true,
      type: 'oauth',
    })),
  ];
}

export function buildOAuthAuthorizeUrl(provider, { redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: provider.scopes.join(' '),
    state,
  });
  return `${provider.authUrl}?${params.toString()}`;
}

export async function exchangeOAuthCode(provider, { code, redirectUri }) {
  const body = new URLSearchParams({
    client_id: provider.clientId,
    client_secret: provider.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  const tokenRes = await fetch(provider.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`${provider.label} token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = await tokenRes.json();
  const accessToken = tokenJson.access_token;
  if (!accessToken) throw new Error(`${provider.label} did not return access_token`);

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'User-Agent': 'StreamMochi-Auth/1.0',
  };
  if (provider.id === 'twitch') {
    headers['Client-Id'] = provider.clientId;
  }

  const infoRes = await fetch(provider.userInfoUrl, { headers });
  if (!infoRes.ok) {
    throw new Error(`${provider.label} user profile fetch failed (${infoRes.status})`);
  }
  const profileJson = await infoRes.json();
  const normalized = provider.normalizeUser(profileJson);

  // GitHub may withhold email from /user if private
  if (provider.id === 'github' && !normalized.email) {
    const mailRes = await fetch('https://api.github.com/user/emails', { headers });
    if (mailRes.ok) {
      const mails = await mailRes.json();
      const primary = (Array.isArray(mails) ? mails : []).find((m) => m.primary) || mails[0];
      if (primary?.email) {
        normalized.email = String(primary.email).toLowerCase();
        normalized.email_verified = Boolean(primary.verified);
      }
    }
  }

  if (!normalized.provider_user_id) {
    throw new Error(`${provider.label} profile missing provider user ID`);
  }
  return normalized;
}
