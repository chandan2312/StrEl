import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build.mjs';
import { createStreamMochiServer, signDownloadToken } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempSite() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-test-'));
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

  buildSite({ rootDir: tmp, domain: 'https://test.streammochi.com', logger: { log() {} } });
  return tmp;
}

function buildMultipart(parts) {
  const boundary = '----StreamMochiTestBoundary987654321';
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

async function startServer(opts) {
  const server = createStreamMochiServer({ logger: { log() {}, error() {} }, ...opts });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('POST /api/publish-product returns 503 when publish token is unset', async () => {
  const tmp = makeTempSite();
  const { baseUrl, close } = await startServer({ rootDir: tmp, publishToken: '' });
  try {
    const res = await fetch(`${baseUrl}/api/publish-product`, { method: 'POST' });
    assert.equal(res.status, 503);
  } finally {
    await close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('POST /api/publish-product enforces Bearer auth, validates inputs, publishes assets, protects buyer_zip, and serves signed downloads', async () => {
  const tmp = makeTempSite();
  const publishToken = 'test-publish-secret-token-12345';
  const downloadSecret = 'test-download-hmac-secret-98765';
  const domain = 'https://test.streammochi.com';
  const { baseUrl, close } = await startServer({
    rootDir: tmp,
    publishToken,
    downloadSecret,
    siteBaseUrl: domain,
  });

  try {
    // 1. Missing token -> 401
    let res = await fetch(`${baseUrl}/api/publish-product`, { method: 'POST' });
    assert.equal(res.status, 401);

    // 2. Wrong token -> 401
    res = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(res.status, 401);

    // 3. Path traversal slug -> 400
    const badMeta = buildMultipart([
      { name: 'metadata', value: JSON.stringify({ slug: '../evil', category: 'overlays', name: 'Bad', price_usd: 5 }) },
    ]);
    res = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': badMeta.contentType },
      body: badMeta.body,
    });
    assert.equal(res.status, 400);

    // 4. Reserved / invalid category -> 400 (valid new category slugs are now auto-created dynamically!)
    const badCat = buildMultipart([
      { name: 'metadata', value: JSON.stringify({ slug: 'bad-cat', category: 'admin', name: 'Bad', price_usd: 5 }) },
    ]);
    res = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': badCat.contentType },
      body: badCat.body,
    });
    assert.equal(res.status, 400);

    // 5. Invalid slide extension -> 400
    const badSlide = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          slug: 'bad-ext',
          category: 'chat-widgets',
          name: 'Bad Ext',
          price_usd: 5,
          slides: [{ rank: 1, seo_filename: 'evil.php', pin_title: 'x', alt_text: 'y' }],
        }),
      },
      { name: 'slides[]', filename: 'evil.php', contentType: 'application/octet-stream', value: Buffer.from('<?php') },
    ]);
    res = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': badSlide.contentType },
      body: badSlide.body,
    });
    assert.equal(res.status, 400);

    // 6. Valid full multipart publish with binary JPEG, promo_video MP4, and private buyer_zip
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]);
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0xaa, 0xbb, 0xcc, 0xdd]);

    const slug = 'yuzu-tea-village';
    const slideName = 'yuzu-tea-village-stream-village-hero.jpg';
    const metadata = {
      slug,
      category: 'stream-villages',
      name: 'Yuzu Tea Village',
      subtitle: 'Cozy Tea Shop Stream Village',
      price_usd: 22.99,
      price_inr: 1099,
      etsy_url: 'https://www.etsy.com/listing/123456',
      streamelements_share_url: 'https://streamelements.com/dashboard/overlays/share/YUZU',
      compatibility: ['Twitch', 'YouTube Live', 'OBS Studio'],
      theme: { accent: '#F0B963', dark: '#282018', soft: '#FFF8EB' },
      seo: {
        title: 'Yuzu Tea Village | StreamMochi',
        meta_description: 'Interactive tea shop village for StreamElements.',
        tags: ['tea village', 'streamelements'],
        highlights: [{ label: 'Biomes', value: '3 Tea Rooms' }],
        summary_bullets: ['Brew tea together on stream'],
        description_markdown: '## Safe Markdown Test\n\nHello <script>alert(1)</script> **world**!',
      },
      slides: [{ rank: 1, seo_filename: slideName, pin_title: 'Yuzu Tea Village Hero', alt_text: 'Yuzu Tea Village overlay hero' }],
    };

    const payload = buildMultipart([
      { name: 'metadata', value: JSON.stringify(metadata) },
      { name: 'slides[]', filename: 'upload-hero.jpg', contentType: 'image/jpeg', value: fakeJpg },
      { name: 'promo_video', filename: 'preview.mp4', contentType: 'video/mp4', value: fakeMp4 },
      { name: 'buyer_zip', filename: 'yuzu-pack.zip', contentType: 'application/zip', value: fakeZip },
    ]);

    res = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': payload.contentType },
      body: payload.body,
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'published');
    assert.equal(json.slug, slug);
    assert.equal(json.category, 'stream-villages');
    assert.equal(json.product_url, `${domain}/p/${slug}/`);
    assert.equal(json.setup_url, `${domain}/p/${slug}/setup`);
    assert.equal('demo_url' in json, false);
    assert.deepEqual(json.image_urls, [`${domain}/p/${slug}/images/${slideName}`]);

    // 7. Verify uploaded binary image preserved JPEG payload and auto-embedded XMP/IPTC ownership metadata
    const imgRes = await fetch(`${baseUrl}/p/${slug}/images/${slideName}`);
    assert.equal(imgRes.status, 200);
    const savedImg = Buffer.from(await imgRes.arrayBuffer());
    assert.equal(savedImg[0], 0xff);
    assert.equal(savedImg[1], 0xd8);
    assert.equal(savedImg.toString('utf8').includes(`${domain}/license/`), true);
    assert.deepEqual(savedImg.subarray(savedImg.length - (fakeJpg.length - 2)), fakeJpg.subarray(2));

    // 8. Verify removed demo.html route returns 404
    const demoRes = await fetch(`${baseUrl}/p/${slug}/demo.html`);
    assert.equal(demoRes.status, 404);

    // 9. Verify promo video supports HTTP Range 206
    const vidRes = await fetch(`${baseUrl}/p/${slug}/preview.mp4`, { headers: { Range: 'bytes=0-7' } });
    assert.equal(vidRes.status, 206);
    assert.deepEqual(Buffer.from(await vidRes.arrayBuffer()), fakeMp4.slice(0, 8));

    // 10. Verify buyer_zip is NOT reachable publicly in /dist or /public
    const leakRes = await fetch(`${baseUrl}/p/${slug}/bundle.zip`);
    assert.equal(leakRes.status, 404);
    assert.equal(fs.existsSync(path.join(tmp, 'private_assets', slug, 'bundle.zip')), true);
    assert.equal(fs.existsSync(path.join(tmp, 'public', 'p', slug, 'bundle.zip')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'dist', 'p', slug, 'bundle.zip')), false);

    // 11. Verify product page HTML escaped <script> and has valid JSON-LD Product + ImageObject
    const prodRes = await fetch(`${baseUrl}/p/${slug}/`);
    assert.equal(prodRes.status, 200);
    const prodHtml = await prodRes.text();
    assert.equal(prodHtml.includes('<script>alert(1)</script>'), false);
    assert.equal(prodHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
    assert.equal(prodHtml.includes('<video id="hero-promo-video"'), true);
    const ldMatch = prodHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch);
    const ld = JSON.parse(ldMatch[1]);
    assert.equal(ld['@type'], 'Product');
    assert.equal(ld.image[0]['@type'], 'ImageObject');
    assert.equal(ld.image[0].url, `${domain}/p/${slug}/images/${slideName}`);

    // 12. Verify /setup works without trailing slash, stays Etsy-policy clean, and gates raw SE/ZIP links
    const setupRes = await fetch(`${baseUrl}/p/${slug}/setup`);
    assert.equal(setupRes.status, 200);
    const setupHtml = await setupRes.text();
    assert.equal(/buy cheaper|avoid etsy|off etsy|etsy fee/i.test(setupHtml), false);
    assert.equal(setupHtml.includes('id="setup-delivery-panel"'), true);
    assert.equal(setupHtml.includes('Sign In to Unlock Install Link'), true);
    assert.equal(setupHtml.includes('overlays/share/YUZU'), false);

    // 12b. Verify public product JSON omits raw SE share URL & Drive ZIP URL
    const pubJsonRes = await fetch(`${baseUrl}/api/products/${slug}`);
    assert.equal(pubJsonRes.status, 200);
    const pubItem = await pubJsonRes.json();
    assert.equal('streamelements_share_url' in pubItem, false);
    assert.equal('drive_zip_url' in pubItem, false);
    assert.equal(pubItem.has_se_install, true);
    assert.equal(pubItem.has_backup_zip, true);

    // 13. Verify category page & sitemaps updated
    const catHtml = await (await fetch(`${baseUrl}/stream-villages/`)).text();
    assert.equal(catHtml.includes('Yuzu Tea Village'), true);
    const sitemap = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
    assert.equal(sitemap.includes(`${domain}/p/${slug}/`), true);
    const imgSitemap = await (await fetch(`${baseUrl}/image-sitemap.xml`)).text();
    assert.equal(imgSitemap.includes(`${domain}/p/${slug}/images/${slideName}`), true);

    // 14. Verify signed download endpoint
    assert.equal((await fetch(`${baseUrl}/api/download/${slug}`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/download/${slug}?token=1234567890.${'a'.repeat(64)}`)).status, 403);
    const expired = signDownloadToken(slug, Math.floor(Date.now() / 1000) - 60, downloadSecret);
    assert.equal((await fetch(`${baseUrl}/api/download/${slug}?token=${expired}`)).status, 403);
    const valid = signDownloadToken(slug, Math.floor(Date.now() / 1000) + 300, downloadSecret);
    const dlRes = await fetch(`${baseUrl}/api/download/${slug}?token=${valid}`);
    assert.equal(dlRes.status, 200);
    assert.deepEqual(Buffer.from(await dlRes.arrayBuffer()), fakeZip);

    // 15. Verify upsert updates existing product cleanly without duplication
    metadata.name = 'Yuzu Tea Village v2';
    metadata.price_usd = 24.99;
    const upsertPayload = buildMultipart([{ name: 'metadata', value: JSON.stringify(metadata) }]);
    const upRes = await fetch(`${baseUrl}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${publishToken}`, 'Content-Type': upsertPayload.contentType },
      body: upsertPayload.body,
    });
    assert.equal(upRes.status, 200);
    const updatedHtml = await (await fetch(`${baseUrl}/p/${slug}/`)).text();
    assert.equal(updatedHtml.includes('Yuzu Tea Village v2'), true);
    assert.equal(updatedHtml.includes('$24.99 USD'), true);
    const catalogCount = fs.readdirSync(path.join(tmp, 'catalog')).filter((f) => f.endsWith('.json')).length;
    assert.equal(catalogCount, 2); // clover + yuzu-tea-village

    // 16. Verify legacy v1 redirect /clover/ -> /p/clover/
    const redirRes = await fetch(`${baseUrl}/clover/`, { redirect: 'manual' });
    assert.equal(redirRes.status, 301);
    assert.equal(redirRes.headers.get('location'), '/p/clover/');
  } finally {
    await close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
