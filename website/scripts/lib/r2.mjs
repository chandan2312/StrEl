/**
 * Zero-dependency Cloudflare R2 (S3-compatible) client using AWS Signature Version 4.
 * Uses only Node built-in `node:crypto` and native `fetch` — zero npm packages required.
 *
 * Env vars:
 *  - R2_ACCOUNT_ID           Cloudflare Account ID
 *  - R2_ACCESS_KEY_ID        R2 API Token Access Key ID
 *  - R2_SECRET_ACCESS_KEY    R2 API Token Secret Access Key
 *  - R2_BUCKET               Public media bucket (images + promo MP4 videos)
 *  - R2_PUBLIC_BASE_URL      Public CDN domain (e.g. https://cdn.streammochi.com or https://pub-xxx.r2.dev)
 *  - R2_PRIVATE_BUCKET       Optional strictly-private bucket for paid buyer_zip archives
 *  - R2_ENDPOINT             Optional override (defaults to https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
 */
import crypto from 'node:crypto';

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function hmacHex(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function rfc3986Encode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeObjectKey(key) {
  return String(key || '')
    .replace(/^\/+/, '')
    .split('/')
    .map(rfc3986Encode)
    .join('/');
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function deriveSigningKey(secretAccessKey, dateStamp, region = 'auto', service = 's3') {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

export function getR2Config(env = process.env) {
  const accountId = String(env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = String(env.R2_BUCKET || '').trim();
  const privateBucket = String(env.R2_PRIVATE_BUCKET || '').trim();
  const publicBaseUrl = String(env.R2_PUBLIC_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const endpointOverride = String(env.R2_ENDPOINT || '')
    .trim()
    .replace(/\/+$/, '');
  const endpoint = endpointOverride || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    privateBucket,
    publicBaseUrl,
    endpoint,
    region: 'auto',
    service: 's3',
  };
}

export function isR2Configured(cfgOrEnv = process.env) {
  const cfg =
    cfgOrEnv && typeof cfgOrEnv === 'object' && 'accessKeyId' in cfgOrEnv
      ? cfgOrEnv
      : getR2Config(cfgOrEnv);
  return Boolean(cfg.endpoint && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket && cfg.publicBaseUrl);
}

export function isR2PrivateConfigured(cfgOrEnv = process.env) {
  const cfg =
    cfgOrEnv && typeof cfgOrEnv === 'object' && 'accessKeyId' in cfgOrEnv
      ? cfgOrEnv
      : getR2Config(cfgOrEnv);
  return Boolean(cfg.endpoint && cfg.accessKeyId && cfg.secretAccessKey && cfg.privateBucket);
}

function buildCanonicalPath(endpointUrl, bucket, key) {
  const basePath = endpointUrl.pathname.replace(/\/+$/, '');
  return `${basePath}/${rfc3986Encode(bucket)}/${encodeObjectKey(key)}`;
}

function buildCanonicalQuery(params) {
  return Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(String(v))}`)
    .join('&');
}

function signRequestHeaders(cfg, { method, bucket, key, headers = {}, payloadHash, now = new Date() }) {
  const endpointUrl = new URL(cfg.endpoint);
  const { amzDate, dateStamp } = formatAmzDate(now);
  const canonicalUri = buildCanonicalPath(endpointUrl, bucket, key);
  const host = endpointUrl.host;

  const normalized = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      normalized[k.toLowerCase()] = String(v).trim();
    }
  }

  const sortedKeys = Object.keys(normalized).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${normalized[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');
  const canonicalRequest = [method.toUpperCase(), canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join(
    '\n',
  );

  const scope = `${dateStamp}/${cfg.region}/${cfg.service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, cfg.service);
  const signature = hmacHex(signingKey, stringToSign);

  return {
    url: `${endpointUrl.origin}${canonicalUri}`,
    headers: {
      ...normalized,
      Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

export async function uploadObjectToR2(
  cfg,
  { bucket, key, body, contentType = 'application/octet-stream', cacheControl = 'public, max-age=31536000, immutable' },
) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const payloadHash = sha256Hex(buf);
  const signed = signRequestHeaders(cfg, {
    method: 'PUT',
    bucket,
    key,
    payloadHash,
    headers: {
      'content-type': contentType,
      'cache-control': cacheControl,
      'content-length': buf.length,
    },
  });

  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: buf,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`R2 PUT failed (${res.status}) for ${bucket}/${key}: ${detail.slice(0, 240)}`);
  }

  return {
    bucket,
    key: String(key).replace(/^\/+/, ''),
    size: buf.length,
    etag: res.headers.get('etag') || '',
  };
}

export async function headObjectInR2(cfg, { bucket, key }) {
  const signed = signRequestHeaders(cfg, {
    method: 'HEAD',
    bucket,
    key,
    payloadHash: sha256Hex(''),
  });
  const res = await fetch(signed.url, { method: 'HEAD', headers: signed.headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`R2 HEAD failed (${res.status}) for ${bucket}/${key}`);
  }
  return {
    size: Number(res.headers.get('content-length') || 0),
    etag: res.headers.get('etag') || '',
    contentType: res.headers.get('content-type') || '',
  };
}

export function createPresignedGetUrl(
  cfg,
  { bucket, key, expiresSec = 600, responseContentDisposition, now = new Date() },
) {
  const endpointUrl = new URL(cfg.endpoint);
  const { amzDate, dateStamp } = formatAmzDate(now);
  const canonicalUri = buildCanonicalPath(endpointUrl, bucket, key);
  const scope = `${dateStamp}/${cfg.region}/${cfg.service}/aws4_request`;
  const expires = Math.max(1, Math.min(604800, Math.floor(Number(expiresSec) || 600)));

  const queryParams = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };
  if (responseContentDisposition) {
    queryParams['response-content-disposition'] = responseContentDisposition;
  }

  const canonicalQuery = buildCanonicalQuery(queryParams);
  const canonicalHeaders = `host:${endpointUrl.host}\n`;
  const canonicalRequest = ['GET', canonicalUri, canonicalQuery, canonicalHeaders, 'host', 'UNSIGNED-PAYLOAD'].join(
    '\n',
  );

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, cfg.service);
  const signature = hmacHex(signingKey, stringToSign);

  return `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
