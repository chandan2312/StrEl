import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build.mjs';
import { createStreamMochiServer, signDownloadToken } from '../scripts/serve.mjs';
import { getR2Config } from '../scripts/lib/r2.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempSite() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-r2-test-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public', 'p', 'clover', 'images'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'css'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'private_assets'), { recursive: true });

  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'public', 'favicon.svg'), path.join(tmp, 'public', 'favicon.svg'));
  fs.copyFileSync(path.join(REPO_ROOT, 'catalog', 'clover.json'), path.join(tmp, 'catalog', 'clover.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'css', 'style.css'), path.join(tmp, 'assets', 'css', 'style.css'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'js', 'site.js'), path.join(tmp, 'assets', 'js', 'site.js'));
  fs.writeFileSync(
    path.join(tmp, 'public', 'p', 'clover', 'images', 'clover-cozy-knit-stream-pet-twitch-streamelements-avatar.jpg'),
    Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  );
  return tmp;
}

function buildMultipart(parts) {
  const boundary = '----StreamMochiR2Boundary12345';
  const chunks = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if (part.filename) {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n` +
            `Content-Type: ${part.contentType || 'application/octet-stream'}\r\n\r\n`,
        ),
      );
      chunks.push(Buffer.isBuffer(part.value) ? part.value : Buffer.from(part.value));
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`));
      chunks.push(Buffer.from(String(part.value)));
    }
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

test('buildSite rewrites images, videos, JSON-LD, and image-sitemap.xml to Cloudflare R2 and can skip local media copies', () => {
  const tmp = makeTempSite();
  const cdn = 'https://cdn.streammochi.com';
  try {
    // Also test promo_video_url without local MP4 on disk
    const cloverPath = path.join(tmp, 'catalog', 'clover.json');
    const clover = JSON.parse(fs.readFileSync(cloverPath, 'utf8'));
    clover.promo_video_url = `${cdn}/p/clover/preview.mp4`;
    fs.writeFileSync(cloverPath, JSON.stringify(clover, null, 2));

    buildSite({
      rootDir: tmp,
      domain: 'https://streammochi.com',
      mediaBaseUrl: cdn,
      skipLocalMedia: true,
      logger: { log() {} },
    });

    const prodHtml = fs.readFileSync(path.join(tmp, 'dist', 'p', 'clover', 'index.html'), 'utf8');
    assert.equal(prodHtml.includes(`src="${cdn}/p/clover/images/clover-cozy-knit-stream-pet-twitch-streamelements-avatar.jpg"`), true);
    assert.equal(prodHtml.includes(`src="${cdn}/p/clover/preview.mp4"`), true);
    assert.equal(prodHtml.includes(`property="og:image" content="${cdn}/p/clover/images/`), true);

    const ldMatch = prodHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const ld = JSON.parse(ldMatch[1]);
    assert.equal(ld.image[0].url.startsWith(`${cdn}/p/clover/images/`), true);

    const ism = fs.readFileSync(path.join(tmp, 'dist', 'image-sitemap.xml'), 'utf8');
    assert.equal(ism.includes(`<image:loc>${cdn}/p/clover/images/`), true);

    // Local image files skipped cleanly when skipLocalMedia is true
    assert.equal(fs.existsSync(path.join(tmp, 'dist', 'p', 'clover', 'images')), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('POST /api/publish-product uploads slides & video to public R2 bucket, buyer_zip to private R2 bucket, and redirects signed downloads', async () => {
  const tmp = makeTempSite();
  const received = [];

  const mockR2 = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      received.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      });
      res.writeHead(200, { ETag: '"mock-etag-1"' });
      res.end();
    });
  });

  await new Promise((resolve) => mockR2.listen(0, '127.0.0.1', resolve));
  const r2Port = mockR2.address().port;
  const cdn = 'https://cdn.streammochi.com';
  const r2Cfg = getR2Config({
    R2_ACCOUNT_ID: 'acc123',
    R2_ACCESS_KEY_ID: 'AKIA_TEST_KEY',
    R2_SECRET_ACCESS_KEY: 'SECRET_TEST_KEY_VALUE',
    R2_BUCKET: 'streammochi-media',
    R2_PRIVATE_BUCKET: 'streammochi-private',
    R2_PUBLIC_BASE_URL: cdn,
    R2_ENDPOINT: `http://127.0.0.1:${r2Port}`,
  });

  const publishToken = 'r2-publish-token';
  const downloadSecret = 'r2-download-secret';
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken,
    downloadSecret,
    r2Config: r2Cfg,
    siteBaseUrl: 'https://streammochi.com',
    logger: { log() {}, error() {} },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${server.address().port}`;

  try {
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02, 0xff, 0xd9]);
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xde, 0xad, 0xbe, 0xef]);

    const slug = 'matcha-overlay-pack';
    const slideName = 'matcha-overlay-pack-hero.jpg';
    const mp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          slug,
          category: 'overlays',
          name: 'Matcha Overlay Pack',
          subtitle: 'Cozy Green Scenes',
          price_usd: 19.99,
          slides: [{ rank: 1, seo_filename: slideName, pin_title: 'Matcha Overlay', alt_text: 'Matcha cozy overlay' }],
        }),
      },
      { name: 'slides[]', filename: 'hero.jpg', contentType: 'image/jpeg', value: fakeJpg },
      { name: 'promo_video', filename: 'preview.mp4', contentType: 'video/mp4', value: fakeMp4 },
      { name: 'buyer_zip', filename: 'matcha.zip', contentType: 'application/zip', value: fakeZip },
    ]);

    const res = await fetch(`${apiBase}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.storage, 'r2');
    assert.deepEqual(json.image_urls, [`${cdn}/p/${slug}/images/${slideName}`]);
    assert.equal(json.video_url, `${cdn}/p/${slug}/preview.mp4`);

    // Verify 3 SigV4-signed PUT uploads: slide + video in public bucket, zip ONLY in private bucket
    assert.equal(received.length, 3);
    const putUrls = received.map((r) => r.url);
    assert.equal(putUrls.includes(`/streammochi-media/p/${slug}/images/${slideName}`), true);
    assert.equal(putUrls.includes(`/streammochi-media/p/${slug}/preview.mp4`), true);
    assert.equal(putUrls.includes(`/streammochi-private/private/${slug}/bundle.zip`), true);

    for (const r of received) {
      assert.equal(r.method, 'PUT');
      assert.match(r.headers.authorization || '', /^AWS4-HMAC-SHA256 Credential=AKIA_TEST_KEY\//);
      const expectedSha = crypto.createHash('sha256').update(r.body).digest('hex');
      assert.equal(r.headers['x-amz-content-sha256'], expectedSha);
    }

    const imgUpload = received.find((r) => r.url.endsWith(slideName));
    assert.equal(imgUpload.headers['content-type'], 'image/jpeg');
    assert.equal(imgUpload.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(imgUpload.body[0], 0xff);
    assert.equal(imgUpload.body[1], 0xd8);
    assert.match(imgUpload.body.toString('utf8'), /https:\/\/streammochi\.com\/license\//);
    assert.deepEqual(imgUpload.body.subarray(imgUpload.body.length - (fakeJpg.length - 2)), fakeJpg.subarray(2));

    const zipUpload = received.find((r) => r.url.includes('streammochi-private'));
    assert.equal(zipUpload.headers['content-type'], 'application/zip');
    assert.deepEqual(zipUpload.body, fakeZip);

    // Confirm nothing leaked to local public/, dist/, or private_assets/
    assert.equal(fs.existsSync(path.join(tmp, 'public', 'p', slug, 'images', slideName)), false);
    assert.equal(fs.existsSync(path.join(tmp, 'dist', 'p', slug, 'bundle.zip')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'private_assets', slug, 'bundle.zip')), false);

    // Confirm generated page uses R2 URLs for both slide and promo video
    const html = fs.readFileSync(path.join(tmp, 'dist', 'p', slug, 'index.html'), 'utf8');
    assert.equal(html.includes(`src="${cdn}/p/${slug}/images/${slideName}"`), true);
    assert.equal(html.includes(`src="${cdn}/p/${slug}/preview.mp4"`), true);

    // Confirm GET /api/products & GET /api/products/:slug reflect R2 image/video URLs and leak no private fields
    const listRes = await fetch(`${apiBase}/api/products?category=overlays`);
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.count, 1);
    assert.equal(listJson.products[0].slug, slug);
    assert.equal(listJson.products[0].media_storage, 'r2');
    assert.deepEqual(listJson.products[0].image_urls, [`${cdn}/p/${slug}/images/${slideName}`]);
    assert.equal(listJson.products[0].video_url, `${cdn}/p/${slug}/preview.mp4`);
    assert.equal('private_zip_key' in listJson.products[0], false);

    // Confirm metadata-only upsert preserves R2 slide.url and promo_video_url on API & rebuilt HTML page
    const upsertMp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          slug,
          category: 'overlays',
          name: 'Matcha Overlay Pack v2',
          subtitle: 'Updated Cozy Green Scenes',
          price_usd: 21.99,
          slides: [{ rank: 1, seo_filename: slideName, pin_title: 'Matcha Overlay v2', alt_text: 'Updated matcha overlay' }],
        }),
      },
    ]);
    const upRes = await fetch(`${apiBase}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': upsertMp.contentType },
      body: upsertMp.body,
    });
    assert.equal(upRes.status, 200);
    const upJson = await upRes.json();
    assert.deepEqual(upJson.image_urls, [`${cdn}/p/${slug}/images/${slideName}`]);
    assert.equal(upJson.video_url, `${cdn}/p/${slug}/preview.mp4`);
    const detailJson = await (await fetch(`${apiBase}/api/products/${slug}`)).json();
    assert.equal(detailJson.name, 'Matcha Overlay Pack v2');
    assert.equal(detailJson.slides[0].url, `${cdn}/p/${slug}/images/${slideName}`);
    assert.equal(detailJson.video_url, `${cdn}/p/${slug}/preview.mp4`);

    // Confirm re-uploading same slide filename sets revalidation Cache-Control header
    const beforeCount = received.length;
    const reuploadMp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          slug,
          category: 'overlays',
          name: 'Matcha Overlay Pack v2',
          subtitle: 'Updated Cozy Green Scenes',
          price_usd: 21.99,
          slides: [{ rank: 1, seo_filename: slideName, pin_title: 'Matcha Overlay v2', alt_text: 'Updated matcha overlay' }],
        }),
      },
      { name: 'slides[]', filename: 'hero-v2.jpg', contentType: 'image/jpeg', value: fakeJpg },
    ]);
    const reRes = await fetch(`${apiBase}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': reuploadMp.contentType },
      body: reuploadMp.body,
    });
    assert.equal(reRes.status, 200);
    assert.equal(received[beforeCount].headers['cache-control'], 'public, max-age=3600, must-revalidate');

    // Confirm GET /api/download/:slug redirects 302 to a valid SigV4 presigned GET URL on private bucket
    const validToken = signDownloadToken(slug, Math.floor(Date.now() / 1000) + 300, downloadSecret);
    const dlRes = await fetch(`${apiBase}/api/download/${slug}?token=${validToken}`, { redirect: 'manual' });
    assert.equal(dlRes.status, 302);
    const loc = dlRes.headers.get('location') || '';
    const locUrl = new URL(loc);
    assert.equal(locUrl.pathname, `/streammochi-private/private/${slug}/bundle.zip`);
    assert.equal(locUrl.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
    assert.equal(locUrl.searchParams.get('X-Amz-Expires'), '600');
    assert.match(locUrl.searchParams.get('X-Amz-Signature') || '', /^[0-9a-f]{64}$/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockR2.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('POST /api/publish-product returns 503 when media.provider is r2 but R2 credentials are missing', async () => {
  const tmp = makeTempSite();
  const cfgPath = path.join(tmp, 'site.config.json');
  const siteCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  siteCfg.media = { provider: 'r2', r2_public_base_url: 'https://cdn.streammochi.com', r2_prefix: 'p' };
  fs.writeFileSync(cfgPath, JSON.stringify(siteCfg, null, 2));

  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'tok',
    r2Config: getR2Config({}),
    logger: { log() {}, error() {} },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${server.address().port}`;
  try {
    const mp = buildMultipart([
      { name: 'metadata', value: JSON.stringify({ slug: 'strict-test', category: 'overlays', name: 'Strict', price_usd: 9 }) },
    ]);
    const res = await fetch(`${apiBase}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.match(body.error, /R2_ACCOUNT_ID/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
