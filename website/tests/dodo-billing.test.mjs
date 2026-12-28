import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../scripts/lib/env.mjs';
import {
  connectDb,
  disconnectDb,
  User,
  Order,
  Subscription,
  WebhookEvent,
  AuditLog,
  Session,
} from '../scripts/lib/db.mjs';
import { hashPassword } from '../scripts/lib/auth/password.mjs';
import {
  verifyStandardWebhookSignature,
  signStandardWebhookPayload,
} from '../scripts/lib/billing/dodo.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(REPO_ROOT);

const TEST_SECRET = `whsec_${crypto.randomBytes(24).toString('base64')}`;

test('Standard Webhooks signature verifier accepts valid v1 signatures and rejects tampering/stale timestamps', () => {
  const body = JSON.stringify({ type: 'payment.succeeded', data: { payment_id: 'pay_123' } });
  const nowSec = 1_750_000_000;
  const sig = signStandardWebhookPayload(body, { msgId: 'msg_1', timestamp: nowSec, secret: TEST_SECRET });

  const ok = verifyStandardWebhookSignature(
    body,
    { 'webhook-id': 'msg_1', 'webhook-timestamp': String(nowSec), 'webhook-signature': `v1,invalid ${sig}` },
    TEST_SECRET,
    { nowSec },
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.webhookId, 'msg_1');

  const tampered = verifyStandardWebhookSignature(
    body + ' ',
    { 'webhook-id': 'msg_1', 'webhook-timestamp': String(nowSec), 'webhook-signature': sig },
    TEST_SECRET,
    { nowSec },
  );
  assert.equal(tampered.ok, false);
  assert.equal(tampered.reason, 'signature_mismatch');

  const stale = verifyStandardWebhookSignature(
    body,
    { 'webhook-id': 'msg_1', 'webhook-timestamp': String(nowSec - 600), 'webhook-signature': sig },
    TEST_SECRET,
    { nowSec },
  );
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, 'timestamp_out_of_tolerance');
});

test('POST /api/checkout returns 503 when Dodo API key is missing and 409 when product Dodo ID is unmapped', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-dodo-cfg-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'catalog', 'clover.json'), path.join(tmp, 'catalog', 'clover.json'));

  const server = createStreamMochiServer({
    rootDir: tmp,
    dodoConfig: { apiKey: '', webhookSecret: '', mode: 'test', baseUrl: 'https://test.dodopayments.com', clubProductId: '', clubPriceUsd: 9, returnUrl: '' },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const cfg = await (await fetch(`${base}/api/billing/config`)).json();
    assert.equal(cfg.provider, 'dodo');
    assert.equal(cfg.configured, false);

    const r503 = await fetch(`${base}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'clover', email: 'buyer@example.com' }),
    });
    assert.equal(r503.status, 503);
  } finally {
    await new Promise((r) => server.close(r));
  }

  const server2 = createStreamMochiServer({
    rootDir: tmp,
    dodoConfig: { apiKey: 'dodo_test_mock', webhookSecret: TEST_SECRET, mode: 'test', baseUrl: 'https://test.dodopayments.com', clubProductId: '', clubPriceUsd: 9, returnUrl: '' },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server2.listen(0, '127.0.0.1', r));
  const base2 = `http://127.0.0.1:${server2.address().port}`;
  try {
    const r409 = await fetch(`${base2}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'clover', email: 'buyer@example.com' }),
    });
    assert.equal(r409.status, 409);
  } finally {
    await new Promise((r) => server2.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Live MongoDB Dodo Checkout -> Webhook Fulfillment -> Idempotency -> Downloads -> Subscription -> Portal -> Refund round-trip', async (t) => {
  if (!process.env.MONGODB_URI) {
    t.skip('MONGODB_URI not configured');
    return;
  }
  await connectDb(process.env.MONGODB_URI);

  const uniq = crypto.randomBytes(5).toString('hex');
  const email = `dodo-test-${uniq}@example.com`;
  const createdUser = await User.create({
    email,
    display_name: 'Dodo Buyer',
    password_hash: await hashPassword('StrongPass123!'),
    roles: ['user'],
    status: 'active',
  });

  const mockProducts = [
    { slug: 'clover', category: 'stream-pets', name: 'Clover', price_usd: 14.99, dodo_product_id: 'pdt_clover', taxonomy: { themes: ['cozy'], sub_tags: ['bunny'], hidden_tags: [] }, seo: { tags: ['cozy'] }, slides: [{ rank: 1, seo_filename: 'c.jpg', pin_title: 'C', alt_text: 'C' }] },
    { slug: 'cozy-overlay', category: 'overlays', name: 'Cozy Overlay', price_usd: 20.0, dodo_product_id: 'pdt_overlay', dodo_addon_product_id: 'pdt_overlay_addon', taxonomy: { themes: ['cozy'], sub_tags: ['pastels'], hidden_tags: [] }, seo: { tags: ['cozy'] }, slides: [{ rank: 1, seo_filename: 'o.jpg', pin_title: 'O', alt_text: 'O' }] },
  ];

  const capturedDodoCalls = [];
  const fakeFetch = async (url, init) => {
    capturedDodoCalls.push({ url, body: JSON.parse(init.body) });
    if (url.endsWith('/checkouts')) {
      return new Response(JSON.stringify({ session_id: `cks_${uniq}`, checkout_url: `https://test.checkout.dodopayments.com/session/cks_${uniq}` }), { status: 200 });
    }
    if (url.includes('/customer-portal/session')) {
      return new Response(JSON.stringify({ link: `https://customer.dodopayments.com/session/prt_${uniq}` }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const dodoConfig = {
    apiKey: 'dodo_test_key',
    webhookSecret: TEST_SECRET,
    mode: 'test',
    baseUrl: 'https://test.dodopayments.com',
    clubProductId: 'pdt_club_monthly',
    clubPriceUsd: 9,
    returnUrl: '',
  };

  const server = createStreamMochiServer({
    rootDir: REPO_ROOT,
    publishToken: 'adm-tok-dodo',
    downloadSecret: 'dl-secret-dodo',
    dodoConfig,
    fetchImpl: fakeFetch,
    useDb: true,
    dataStore: {
      list: async () => mockProducts,
      get: async (s) => mockProducts.find((p) => p.slug === s) || null,
      upsert: async (r) => r,
      remove: async () => false,
    },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let createdOrderRef = '';
  const subId = `sub_${uniq}`;
  const whIds = [];

  try {
    // 1. Login buyer to get HttpOnly session cookie
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'StrongPass123!' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // 2. Non-owner download -> 403
    const dlBefore = await fetch(`${base}/api/billing/downloads/clover`, { headers: { Cookie: cookie } });
    assert.equal(dlBefore.status, 403);

    // 3. Create checkout with server-verified add-on discount
    const coRes = await fetch(`${base}/api/checkout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'clover', addon_slugs: ['cozy-overlay'] }),
    });
    assert.equal(coRes.status, 200);
    const coData = await coRes.json();
    createdOrderRef = coData.order_ref;
    assert.equal(coData.summary.subtotal_usd, 34.99);
    assert.equal(coData.summary.discount_usd > 0, true);
    assert.equal(capturedDodoCalls[0].body.product_cart.length, 2);
    assert.equal(capturedDodoCalls[0].body.product_cart[1].product_id, 'pdt_overlay_addon');

    // 4. Reject bad webhook signature -> 401
    const badWh = await fetch(`${base}/api/webhooks/dodo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'webhook-id': `wh_bad_${uniq}`, 'webhook-timestamp': String(Math.floor(Date.now() / 1000)), 'webhook-signature': 'v1,bad' },
      body: '{}',
    });
    assert.equal(badWh.status, 401);

    // 5. Deliver signed payment.succeeded webhook
    const whId1 = `wh_pay_${uniq}`;
    whIds.push(whId1);
    const nowSec = Math.floor(Date.now() / 1000);
    const payPayload = JSON.stringify({
      business_id: 'bus_test',
      type: 'payment.succeeded',
      timestamp: new Date().toISOString(),
      data: {
        payment_id: `pay_${uniq}`,
        customer: { customer_id: `cus_${uniq}`, email },
        metadata: { order_ref: createdOrderRef, user_id: String(createdUser._id), email },
      },
    });
    const whSig1 = signStandardWebhookPayload(payPayload, { msgId: whId1, timestamp: nowSec, secret: TEST_SECRET });
    const whRes1 = await fetch(`${base}/api/webhooks/dodo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'webhook-id': whId1, 'webhook-timestamp': String(nowSec), 'webhook-signature': whSig1 },
      body: payPayload,
    });
    assert.equal(whRes1.status, 200);

    // Duplicate retry -> ignored idempotently
    const whDup = await fetch(`${base}/api/webhooks/dodo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'webhook-id': whId1, 'webhook-timestamp': String(nowSec), 'webhook-signature': whSig1 },
      body: payPayload,
    });
    const dupJson = await whDup.json();
    assert.equal(dupJson.duplicate, true);

    // 6. Owner can now mint signed download URL & open billing portal
    const dlAfter = await fetch(`${base}/api/billing/downloads/clover`, { headers: { Cookie: cookie } });
    assert.equal(dlAfter.status, 200);
    const dlJson = await dlAfter.json();
    assert.match(dlJson.download_url, /^\/api\/download\/clover\?token=/);

    const portalRes = await fetch(`${base}/api/billing/portal`, { method: 'POST', headers: { Cookie: cookie } });
    assert.equal(portalRes.status, 200);
    const portalJson = await portalRes.json();
    assert.match(portalJson.url, /customer\.dodopayments\.com/);

    // 7. Activate subscription -> cancel -> refund removes ownership
    const whIdSub = `wh_sub_${uniq}`;
    whIds.push(whIdSub);
    const subPayload = JSON.stringify({
      type: 'subscription.active',
      data: { subscription_id: subId, product_id: 'pdt_club_monthly', status: 'active', customer: { customer_id: `cus_${uniq}`, email }, metadata: { user_id: String(createdUser._id), email } },
    });
    const subSig = signStandardWebhookPayload(subPayload, { msgId: whIdSub, timestamp: nowSec, secret: TEST_SECRET });
    assert.equal((await fetch(`${base}/api/webhooks/dodo`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': whIdSub, 'webhook-timestamp': String(nowSec), 'webhook-signature': subSig }, body: subPayload })).status, 200);

    const meBilling = await (await fetch(`${base}/api/billing/me`, { headers: { Cookie: cookie } })).json();
    assert.equal(meBilling.subscription.is_active, true);
    assert.equal(meBilling.owned_product_slugs.includes('clover'), true);
    assert.equal(Array.isArray(meBilling.owned_items) && meBilling.owned_items.some((it) => it.slug === 'clover' && it.name), true);
    const paidOrd = meBilling.orders.find((o) => o.order_ref === createdOrderRef);
    assert.equal(paidOrd.items[0].setup_url, '/p/clover/setup/');

    const whIdRef = `wh_ref_${uniq}`;
    whIds.push(whIdRef);
    const refPayload = JSON.stringify({
      type: 'refund.succeeded',
      data: { payment_id: `pay_${uniq}`, customer: { email }, metadata: { order_ref: createdOrderRef } },
    });
    const refSig = signStandardWebhookPayload(refPayload, { msgId: whIdRef, timestamp: nowSec, secret: TEST_SECRET });
    assert.equal((await fetch(`${base}/api/webhooks/dodo`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'webhook-id': whIdRef, 'webhook-timestamp': String(nowSec), 'webhook-signature': refSig }, body: refPayload })).status, 200);

    const afterUser = await User.findById(createdUser._id).lean();
    assert.equal(afterUser.owned_product_slugs.includes('clover'), false);
  } finally {
    await new Promise((r) => server.close(r));
    await Promise.all([
      Order.deleteMany({ order_ref: createdOrderRef }),
      Subscription.deleteMany({ provider_subscription_id: subId }),
      WebhookEvent.deleteMany({ webhook_id: { $in: whIds } }),
      AuditLog.deleteMany({ actor_id: createdUser._id }),
      Session.deleteMany({ user_id: createdUser._id }),
      User.deleteOne({ _id: createdUser._id }),
    ]);
    await disconnectDb();
  }
});
