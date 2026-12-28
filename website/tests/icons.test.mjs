import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { autoEnrichIconPack, generateIconPublishKit, buildIconEtsyTags13 } from '../scripts/lib/iconsAutoClassify.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site.config.json'), 'utf8'));

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let j = 0; j < 8; j += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makePng(w, h) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3, 220); row[0] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('autoEnrichIconPack & generateIconPublishKit auto-build Play Store, Etsy 13 tags, Pinterest pins & Etsy-safe PDF card', () => {
  const { meta, slug, autoFields } = autoEnrichIconPack(
    { name: 'Pastel Mochi Icons', price_usd: 2.99, description: 'Cute pastel kawaii app icons for Android and iPhone.' },
    { site: SITE, slideUploadCount: 10 },
  );
  assert.equal(slug, 'pastel-mochi-icons');
  assert.equal(meta.styles.includes('pastel'), true);
  assert.equal(meta.slides.length, 10);
  assert.equal(meta.slides[8].seo_filename.includes('whats-included'), true);
  assert.equal(meta.slides[9].seo_filename.includes('quick-install'), true);
  assert.equal(autoFields.includes('slug'), true);
  assert.equal(autoFields.includes('seo'), true);

  const tags = buildIconEtsyTags13(meta);
  assert.equal(tags.length, 13);
  for (const t of tags) assert.equal(t.length <= 20, true, `Tag too long: "${t}"`);

  const kit = generateIconPublishKit(meta, SITE, 'https://streamochi.com');
  assert.equal(kit.play_store_copy.title.length <= 30, true);
  assert.equal(kit.play_store_copy.short_description.length <= 80, true);
  assert.equal(kit.etsy_copy.tags_13.length, 13);
  assert.equal(kit.pinterest_pins.length, 5);
  assert.equal(kit.pinterest_pins.every((p) => p.aspect === '2:3' && p.destination_url.includes('utm_source=pinterest')), true);
  assert.equal(/buy cheaper off etsy|avoid etsy|fee avoidance/i.test(JSON.stringify(kit.buyer_pdf_card)), false);
});

test('POST /api/publish-icon-pack publishes icon pack, isolates private ZIP, serves /icons/ SSR, sitemaps, kit & delete APIs', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-icons-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });

  const prodMem = new Map();
  const iconMem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'icon-tok-1',
    vpsMediaProcessing: false,
    siteBaseUrl: 'https://streamochi.com',
    dataStore: {
      list: async () => [...prodMem.values()],
      get: async (s) => prodMem.get(s) || null,
      upsert: async (r) => { prodMem.set(r.slug, structuredClone(r)); return prodMem.get(r.slug); },
      remove: async (s) => prodMem.delete(s),
    },
    iconDataStore: {
      list: async () => [...iconMem.values()],
      get: async (s) => iconMem.get(s) || null,
      upsert: async (r) => { iconMem.set(r.slug, structuredClone(r)); return iconMem.get(r.slug); },
      remove: async (s) => iconMem.delete(s),
    },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Auth gate
    assert.equal((await fetch(`${base}/api/publish-icon-pack`, { method: 'POST' })).status, 401);

    const b = '----StreamochiIconPack';
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` + JSON.stringify({
        name: 'Strawberry Dream Icons',
        price_usd: 3.99,
        icon_count: 320,
        wallpapers_included: 12,
        play_store_url: 'https://play.google.com/store/apps/details?id=com.streamochi.strawberrydream',
        etsy_url: 'https://www.etsy.com/listing/999888777',
      }) + `\r\n`),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="slides[]"; filename="hero.png"\r\nContent-Type: image/png\r\n\r\n`),
      makePng(800, 800),
      Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="icon_previews[]"; filename="camera.png"\r\nContent-Type: image/png\r\n\r\n`),
      makePng(256, 256),
      Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="buyer_zip"; filename="pack.zip"\r\nContent-Type: application/zip\r\n\r\n`),
      fakeZip,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const pubRes = await fetch(`${base}/api/publish-icon-pack`, {
      method: 'POST',
      headers: { Authorization: 'Bearer icon-tok-1', 'Content-Type': `multipart/form-data; boundary=${b}` },
      body,
    });
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.slug, 'strawberry-dream-icons');
    assert.equal(pub.icons_url, 'https://streamochi.com/icons/strawberry-dream-icons/');
    assert.equal(pub.image_urls.length, 1);
    assert.equal(pub.preview_urls.length, 1);
    assert.equal(pub.publish_kit.etsy_copy.tags_13.length, 13);

    // Private ZIP never leaked publicly
    assert.equal(fs.existsSync(path.join(tmp, 'private_assets', 'icons', 'strawberry-dream-icons', 'bundle.zip')), true);
    assert.equal(fs.existsSync(path.join(tmp, 'public', 'icons', 'strawberry-dream-icons', 'bundle.zip')), false);

    // Hub page, pack page, setup page
    const hubHtml = await (await fetch(`${base}/icons/`)).text();
    assert.match(hubHtml, /Strawberry Dream Icons/);
    assert.match(hubHtml, /Google Play/);
    assert.match(hubHtml, /Etsy/);

    const packRes = await fetch(`${base}/icons/strawberry-dream-icons/`);
    assert.equal(packRes.status, 200);
    const packHtml = await packRes.text();
    assert.match(packHtml, /Get on Google Play Store/);
    assert.match(packHtml, /Buy on Etsy/);
    assert.match(packHtml, /icon-sample-wall/);
    assert.match(packHtml, /MobileApplication/);
    assert.match(packHtml, /320\+ Icons/);

    const setupHtml = await (await fetch(`${base}/icons/strawberry-dream-icons/setup/`)).text();
    assert.match(setupHtml, /iOS/);
    assert.equal(/buy cheaper off etsy|avoid etsy|fee avoidance/i.test(setupHtml), false);

    // Sitemaps include /icons/ and slides
    const sm = await (await fetch(`${base}/sitemap.xml`)).text();
    assert.match(sm, /https:\/\/streamochi\.com\/icons\//);
    assert.match(sm, /https:\/\/streamochi\.com\/icons\/strawberry-dream-icons\//);
    const ism = await (await fetch(`${base}/image-sitemap.xml`)).text();
    assert.match(ism, /https:\/\/streamochi\.com\/icons\/strawberry-dream-icons\//);

    // List, single, kit, delete APIs
    const listJson = await (await fetch(`${base}/api/icons`)).json();
    assert.equal(listJson.count, 1);
    assert.equal((await fetch(`${base}/api/icons/strawberry-dream-icons/kit`)).status, 401);
    assert.equal((await fetch(`${base}/api/icons/strawberry-dream-icons/kit`, { headers: { Authorization: 'Bearer icon-tok-1' } })).status, 200);
    assert.equal((await fetch(`${base}/api/admin/icons/strawberry-dream-icons`, { method: 'DELETE', headers: { Authorization: 'Bearer icon-tok-1' } })).status, 200);
    assert.equal((await (await fetch(`${base}/api/icons`)).json()).count, 0);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
