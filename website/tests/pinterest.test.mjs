import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getPinterestConfig,
  encryptPinterestToken,
  decryptPinterestToken,
  buildPinterestAuthorizeUrl,
  PINTEREST_STATE_COOKIE,
} from '../scripts/lib/routes/pinterest.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Pinterest token encryption round-trips cleanly and hides plaintext', () => {
  const secret = 'test-aes-key-secret-value';
  const raw = 'pina_SECRET_SAMPLE_TOKEN_12345';
  const enc = encryptPinterestToken(raw, secret);
  assert.equal(enc.startsWith('v1:'), true);
  assert.equal(enc.includes(raw), false);
  assert.equal(decryptPinterestToken(enc, secret), raw);
});

test('buildPinterestAuthorizeUrl produces valid Pinterest OAuth v5 consent URL', () => {
  const cfg = getPinterestConfig(
    { PINTEREST_APP_ID: '1509999', PINTEREST_APP_SECRET: 'sec_test', PINTEREST_ENV: 'production' },
    'https://streamochi.com',
  );
  const url = new URL(buildPinterestAuthorizeUrl(cfg, { state: 'csrf123' }));
  assert.equal(url.origin + url.pathname, 'https://www.pinterest.com/oauth/');
  assert.equal(url.searchParams.get('client_id'), '1509999');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://streamochi.com/api/admin/pinterest/callback');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('state'), 'csrf123');
  assert.equal(url.searchParams.get('scope').includes('boards:read'), true);
  assert.equal(url.searchParams.get('scope').includes('pins:write'), true);
});

test('Pinterest admin endpoints enforce auth, never leak secrets, and set CSRF state cookie on connect', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-pin-test-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));

  const prevId = process.env.PINTEREST_APP_ID;
  const prevSec = process.env.PINTEREST_APP_SECRET;
  process.env.PINTEREST_APP_ID = '1509999';
  process.env.PINTEREST_APP_SECRET = 'super_secret_pin_value';

  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'pin-admin-tok',
    useDb: false,
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Unauthenticated -> 401
    assert.equal((await fetch(`${base}/api/admin/pinterest/status`)).status, 401);

    // 2. Bearer status -> returns safe metadata, ZERO secret/token fields
    const statusRes = await fetch(`${base}/api/admin/pinterest/status`, {
      headers: { Authorization: 'Bearer pin-admin-tok' },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.configured, true);
    assert.equal(statusJson.app_id_set, true);
    assert.equal(statusJson.secret_set, true);
    assert.equal(JSON.stringify(statusJson).includes('super_secret_pin_value'), false);
    assert.equal(statusJson.redirect_uri, 'https://streamochi.com/api/admin/pinterest/callback');

    // 3. Connect without DB redirects cleanly with db_unavailable
    const connRes = await fetch(`${base}/api/admin/pinterest/connect`, {
      headers: { Authorization: 'Bearer pin-admin-tok' },
      redirect: 'manual',
    });
    assert.equal(connRes.status, 302);
    assert.match(connRes.headers.get('location'), /\/admin\/pinterest\.html\?error=db_unavailable/);
    assert.equal(Boolean(PINTEREST_STATE_COOKIE), true);
  } finally {
    if (prevId === undefined) delete process.env.PINTEREST_APP_ID;
    else process.env.PINTEREST_APP_ID = prevId;
    if (prevSec === undefined) delete process.env.PINTEREST_APP_SECRET;
    else process.env.PINTEREST_APP_SECRET = prevSec;
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
