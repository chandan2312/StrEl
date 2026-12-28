import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../scripts/lib/env.mjs';
import { hashPassword, verifyPassword } from '../scripts/lib/auth/password.mjs';
import { hasPermission, sanitizeUserForClient } from '../scripts/lib/auth/rbac.mjs';
import { listPublicProviders, buildOAuthAuthorizeUrl, getOAuthRegistry } from '../scripts/lib/auth/oauth.mjs';
import { parseCookies, buildCookieHeader } from '../scripts/lib/auth/session.mjs';
import { connectDb, disconnectDb, User, Session, AuditLog } from '../scripts/lib/db.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(REPO_ROOT);

test('Password hashing uses scrypt with random salt and constant-time verification', async () => {
  const h1 = await hashPassword('CozyMochi!2026');
  const h2 = await hashPassword('CozyMochi!2026');
  assert.notEqual(h1, h2);
  assert.equal(h1.startsWith('scrypt$'), true);
  assert.equal(await verifyPassword('CozyMochi!2026', h1), true);
  assert.equal(await verifyPassword('WrongPassword', h1), false);
});

test('RBAC permissions, cookie builder, user sanitizer, and OAuth provider registry work safely', () => {
  assert.equal(hasPermission({ roles: ['user'] }, 'profile:self'), true);
  assert.equal(hasPermission({ roles: ['user'] }, 'users:manage'), false);
  assert.equal(hasPermission({ roles: ['moderator'] }, 'addons:write'), true);
  assert.equal(hasPermission({ roles: ['moderator'] }, 'settings:manage'), false);
  assert.equal(hasPermission({ roles: ['admin'] }, 'settings:manage'), true);
  assert.equal(hasPermission({ roles: ['superadmin'] }, 'anything:here'), true);

  const safe = sanitizeUserForClient({
    _id: 'abc',
    email: 'a@b.com',
    display_name: 'Alice',
    password_hash: 'scrypt$secret$hash',
    roles: ['user'],
    security: { reset_token_hash: 'secret-reset' },
  });
  assert.equal('password_hash' in safe, false);
  assert.equal(safe.has_password, true);

  const cookie = buildCookieHeader('sm_session', 'tok_123', { maxAgeSec: 600 });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.equal(parseCookies('foo=1; sm_session=tok_123').sm_session, 'tok_123');

  const providers = listPublicProviders(['google', 'twitch'], { GOOGLE_CLIENT_ID: 'g1', GOOGLE_CLIENT_SECRET: 'gs' });
  const g = providers.find((p) => p.id === 'google');
  const t = providers.find((p) => p.id === 'twitch');
  assert.equal(g.configured, true);
  assert.equal(t.configured, false);
  const url = buildOAuthAuthorizeUrl(getOAuthRegistry({ GOOGLE_CLIENT_ID: 'g1', GOOGLE_CLIENT_SECRET: 'gs' }).google, {
    redirectUri: 'https://streammochi.com/api/auth/oauth/google/callback',
    state: 'xyz',
  });
  assert.match(url, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
});

test('Live MongoDB Auth, Profile, Wishlist, RBAC Admin Gate & Session Revocation round-trip', { skip: !process.env.MONGODB_URI }, async () => {
  await connectDb(process.env.MONGODB_URI);
  const server = createStreamMochiServer({
    rootDir: REPO_ROOT,
    publishToken: 'integration-bearer-tok',
    useDb: true,
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const testEmail = `test_${Date.now()}@streammochi-test.local`;
  let createdUserId = null;

  try {
    // 1. Register user
    let res = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: 'TestPassword!123',
        display_name: 'Test Streamer',
      }),
    });
    assert.equal(res.status, 201);
    const setCookie = res.headers.get('set-cookie') || '';
    const sessionCookie = setCookie.split(';')[0];
    assert.match(sessionCookie, /^sm_session=/);
    const regJson = await res.json();
    createdUserId = regJson.user.id;
    assert.equal('password_hash' in regJson.user, false);

    // 2. /api/auth/me confirms session
    const me = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: sessionCookie } })).json();
    assert.equal(me.authenticated, true);
    assert.equal(me.user.email, testEmail);

    // 3. Regular user is forbidden from /api/admin/overview -> 403
    assert.equal(
      (await fetch(`${base}/api/admin/overview`, { headers: { Cookie: sessionCookie } })).status,
      403,
    );

    // 4. Update profile & wishlist
    res = await fetch(`${base}/api/profile`, {
      method: 'PUT',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        display_name: 'Updated Streamer',
        preferred_currency: 'INR',
        creator_profile: { platform: 'twitch', streamelements_username: 'test_se' },
      }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).user.display_name, 'Updated Streamer');

    res = await fetch(`${base}/api/profile/wishlist/clover`, {
      method: 'POST',
      headers: { Cookie: sessionCookie },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).wishlist_slugs.includes('clover'), true);

    // 5. Promote via Bearer Admin API -> session can now access /api/admin/overview
    res = await fetch(`${base}/api/admin/users/${createdUserId}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer integration-bearer-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: ['admin'] }),
    });
    assert.equal(res.status, 200);
    const ovRes = await fetch(`${base}/api/admin/overview`, { headers: { Cookie: sessionCookie } });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.counts.products >= 12, true);
    assert.equal(ov.counts.relations >= 200, true);

    // 6. Logout revokes session
    await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: sessionCookie } });
    const afterOut = await (await fetch(`${base}/api/auth/me`, { headers: { Cookie: sessionCookie } })).json();
    assert.equal(afterOut.authenticated, false);
  } finally {
    if (createdUserId) {
      await Session.deleteMany({ user_id: createdUserId });
      await AuditLog.deleteMany({ actor_id: createdUserId });
      await User.deleteOne({ _id: createdUserId });
    }
    await new Promise((r) => server.close(r));
    await disconnectDb();
  }
});
