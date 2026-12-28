import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectCategory, extractTaxonomy, autoEnrichMetadata } from '../scripts/lib/autoClassify.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site.config.json'), 'utf8'));

function buildMultipart(parts) {
  const boundary = '----StreamochiAutoPubBoundary';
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

test('autoClassify accurately detects all 6 categories, themes, sub_tags, and enriches minimal metadata', () => {
  assert.equal(detectCategory('Matcha Frog Cozy Stream Pet with 5 evolving outfits'), 'stream-pets');
  assert.equal(detectCategory('Sakura Tea Village where chat builds and fishes'), 'stream-villages');
  assert.equal(detectCategory('Chibi Chat Army viewer crowd stampede widget'), 'avatars-army');
  assert.equal(detectCategory('Strawberry Chat Box & Subathon Goal Bar Alert Pack'), 'chat-widgets');
  assert.equal(detectCategory('Pastel Starting Soon BRB Ending Overlay Scene Pack'), 'overlays');
  assert.equal(detectCategory('Ultimate Cozy Stream Starter Bundle Kit'), 'bundles');

  const tx = extractTaxonomy('Gothic Ruby Bunny Pet with animated voice reactions', 'stream-pets');
  assert.equal(tx.themes.includes('gothic-cute'), true);
  assert.equal(tx.sub_tags.includes('bunny'), true);

  const enriched = autoEnrichMetadata(
    { name: 'Matcha Frog!', price_usd: 14.99, description: 'Cute cozy frog stream pet with outfits' },
    { site: SITE, slideUploadCount: 2 },
  );
  assert.equal(enriched.slug, 'matcha-frog');
  assert.equal(enriched.category, 'stream-pets');
  assert.equal(enriched.meta.price_inr, 705);
  assert.equal(enriched.meta.taxonomy.themes.includes('cozy'), true);
  assert.equal(enriched.meta.slides.length, 2);
  assert.equal(enriched.autoFields.includes('slug'), true);
  assert.equal(enriched.autoFields.includes('category'), true);
  assert.equal(enriched.autoFields.includes('taxonomy'), true);
  assert.equal(enriched.autoFields.includes('seo'), true);
});

test('POST /api/publish-product publishes from ONLY {name, price_usd, description} + PNG slides + dual videos + Dodo IDs', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-autopub-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'css'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'public', 'favicon.svg'), path.join(tmp, 'public', 'favicon.svg'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'css', 'style.css'), path.join(tmp, 'assets', 'css', 'style.css'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'js', 'site.js'), path.join(tmp, 'assets', 'js', 'site.js'));

  const mem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'auto-tok-123',
    siteBaseUrl: 'https://streamochi.com',
    dataStore: {
      list: async () => [...mem.values()],
      get: async (s) => mem.get(s) || null,
      upsert: async (r) => { mem.set(r.slug, structuredClone(r)); return mem.get(r.slug); },
      remove: async (s) => mem.delete(s),
    },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const mp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          name: 'Matcha Frog',
          price_usd: 14.99,
          description: 'Cozy matcha frog stream pet with evolving outfits and voice reactions',
          dodo_product_id: 'pdt_matcha_main',
          dodo_addon_product_id: 'pdt_matcha_addon',
        }),
      },
      { name: 'slides[]', filename: 'raw-1.png', contentType: 'image/png', value: fakePng },
      { name: 'slides[]', filename: 'raw-2.png', contentType: 'image/png', value: fakePng },
      { name: 'promo_video', filename: 'v1.mp4', contentType: 'video/mp4', value: fakeMp4 },
      { name: 'promo_video_2', filename: 'v2.mp4', contentType: 'video/mp4', value: fakeMp4 },
    ]);

    const res = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer auto-tok-123', 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.slug, 'matcha-frog');
    assert.equal(json.category, 'stream-pets');
    assert.equal(json.auto_generated_fields.includes('category'), true);
    assert.equal(json.auto_generated_fields.includes('taxonomy'), true);
    assert.equal(json.auto_generated_fields.includes('seo'), true);
    assert.equal(json.image_urls[0].endsWith('.png'), true);
    assert.equal(json.video_url.endsWith('/preview.mp4'), true);
    assert.equal(json.videos[0].url.endsWith('/preview-2.mp4'), true);

    const saved = mem.get('matcha-frog');
    assert.equal(saved.dodo_product_id, 'pdt_matcha_main');
    assert.equal(saved.dodo_addon_product_id, 'pdt_matcha_addon');

    // Render product page live and verify BOTH videos exist in the gallery HTML!
    const html = await (await fetch(`${base}/p/matcha-frog/`)).text();
    assert.match(html, /Matcha Frog/);
    assert.match(html, /preview\.mp4/);
    assert.match(html, /preview-2\.mp4/);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
