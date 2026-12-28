/**
 * Dodo Payments REST client & Standard Webhooks verifier (zero external dependencies).
 *
 * Official spec references:
 *  - Checkout Sessions: POST /checkouts -> { session_id, checkout_url }
 *  - Customer Portal:   POST /customers/:customer_id/customer-portal/session -> { link }
 *  - Standard Webhooks: HMAC-SHA256(`${webhook-id}.${webhook-timestamp}.${rawBody}`)
 *                       signed with base64-decoded `whsec_` secret, verified via timingSafeEqual.
 */
import crypto from 'node:crypto';

export function getDodoConfig(env = process.env) {
  const mode = String(env.DODO_PAYMENTS_ENV || 'test').trim().toLowerCase() === 'live' ? 'live' : 'test';
  return {
    apiKey: String(env.DODO_PAYMENTS_API_KEY || '').trim(),
    webhookSecret: String(env.DODO_PAYMENTS_WEBHOOK_KEY || '').trim(),
    mode,
    baseUrl: mode === 'live' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com',
    clubProductId: String(env.DODO_CLUB_PRODUCT_ID || '').trim(),
    clubPriceUsd: Math.max(0, Number(env.DODO_CLUB_PRICE_USD || 9) || 9),
    returnUrl: String(env.DODO_RETURN_URL || '').trim(),
  };
}

export function isDodoConfigured(cfg) {
  return Boolean(cfg && cfg.apiKey);
}

export function isDodoWebhookConfigured(cfg) {
  return Boolean(cfg && cfg.webhookSecret);
}

function decodeWebhookSecret(secret) {
  const clean = String(secret || '').trim();
  if (!clean) return null;
  const raw = clean.startsWith('whsec_') ? clean.slice(6) : clean;
  try {
    const buf = Buffer.from(raw, 'base64');
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a Dodo Payments Standard Webhooks request against the exact raw request body bytes.
 */
export function verifyStandardWebhookSignature(
  rawBody,
  headers = {},
  secret = '',
  { toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000) } = {},
) {
  const key = decodeWebhookSecret(secret);
  if (!key) return { ok: false, reason: 'webhook_secret_missing' };

  const getHeader = (name) => {
    const val = headers[name] ?? headers[name.toLowerCase()];
    return Array.isArray(val) ? String(val[0] || '') : String(val || '');
  };

  const msgId = getHeader('webhook-id').trim();
  const msgTs = getHeader('webhook-timestamp').trim();
  const msgSig = getHeader('webhook-signature').trim();
  if (!msgId || !msgTs || !msgSig) {
    return { ok: false, reason: 'missing_headers' };
  }

  const tsNum = Number(msgTs);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > toleranceSec) {
    return { ok: false, reason: 'timestamp_out_of_tolerance' };
  }

  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const signedPayload = Buffer.concat([
    Buffer.from(`${msgId}.${msgTs}.`, 'utf8'),
    bodyBuf,
  ]);
  const expectedB64 = crypto.createHmac('sha256', key).update(signedPayload).digest('base64');
  const expectedBuf = Buffer.from(expectedB64, 'utf8');

  const candidates = msgSig.split(/\s+/).filter(Boolean);
  for (const part of candidates) {
    const [version, sig] = part.split(',', 2);
    if (version !== 'v1' || !sig) continue;
    const actualBuf = Buffer.from(sig, 'utf8');
    if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return { ok: true, webhookId: msgId, timestamp: tsNum };
    }
  }
  return { ok: false, reason: 'signature_mismatch' };
}

/**
 * Generates a valid Standard Webhooks signature header (used by unit/integration tests).
 */
export function signStandardWebhookPayload(rawBody, { msgId, timestamp, secret }) {
  const key = decodeWebhookSecret(secret);
  if (!key) throw new Error('Invalid webhook secret');
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const signedPayload = Buffer.concat([
    Buffer.from(`${msgId}.${timestamp}.`, 'utf8'),
    bodyBuf,
  ]);
  const b64 = crypto.createHmac('sha256', key).update(signedPayload).digest('base64');
  return `v1,${b64}`;
}

export async function createDodoCheckoutSession({
  productCart,
  customer,
  metadata = {},
  returnUrl = '',
  cfg,
  fetchImpl = fetch,
}) {
  if (!isDodoConfigured(cfg)) {
    throw new Error('Dodo Payments API key is not configured');
  }
  const payload = {
    product_cart: productCart,
    ...(customer?.email ? { customer } : {}),
    metadata,
    ...(returnUrl ? { return_url: returnUrl } : {}),
  };
  const res = await fetchImpl(`${cfg.baseUrl}/checkouts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Dodo checkout error (${res.status})`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return {
    session_id: data.session_id || '',
    checkout_url: data.checkout_url || '',
    raw: data,
  };
}

export async function createDodoPortalSession({
  customerId,
  returnUrl = '',
  cfg,
  fetchImpl = fetch,
}) {
  if (!isDodoConfigured(cfg)) {
    throw new Error('Dodo Payments API key is not configured');
  }
  if (!customerId) {
    throw new Error('Missing Dodo customer_id');
  }
  const res = await fetchImpl(
    `${cfg.baseUrl}/customers/${encodeURIComponent(customerId)}/customer-portal/session`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(returnUrl ? { return_url: returnUrl } : {}),
    },
  );
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Dodo portal error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return { link: data.link || '' };
}

/**
 * Automatically creates a one-time digital product inside Dodo Payments (`POST /products`)
 * so newly published listings get a live `pdt_...` ID with zero manual dashboard work.
 */
export async function createDodoProduct({
  name,
  description = '',
  priceUsd,
  currency = 'USD',
  cfg,
  fetchImpl = fetch,
}) {
  if (!isDodoConfigured(cfg)) {
    throw new Error('Dodo Payments API key is not configured');
  }
  const amountMinor = Math.max(0, Math.round(Number(priceUsd || 0) * 100));
  const payload = {
    name: String(name || 'Streamochi Digital Asset').slice(0, 120),
    description: String(description || `${name} — digital StreamElements widget`).slice(0, 500),
    tax_category: 'digital_products',
    price: {
      type: 'one_time_price',
      currency,
      price: amountMinor,
    },
  };
  const res = await fetchImpl(`${cfg.baseUrl}/products`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Dodo create product error (${res.status})`);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return { product_id: data.product_id || data.id || '', raw: data };
}
