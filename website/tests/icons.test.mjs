import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { autoEnrichIconPack, autoEnrichSingleIcon, detectIconCategory, generateIconPublishKit, buildIconEtsyTags13 } from '../scripts/lib/iconsAutoClassify.mjs';
import { Icon, IconPack } from '../scripts/lib/models/index.mjs';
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

test('IconPack & Icon Mongoose schemas enforce branch isolation and auto-classify builds full SEO kits', () => {
  assert.equal(IconPack.collection.name, 'icon_packs');
  assert.equal(Icon.collection.name, 'icons');
  assert.equal(IconPack.schema.path('branch').options.default, 'icons');
  assert.equal(Icon.schema.path('branch').options.default, 'icons');
  assert.ok(IconPack.schema.path('icon_ids'));
  assert.ok(Icon.schema.path('pack_id'));
  assert.equal(detectIconCategory('Camera'), 'camera');
  assert.equal(detectIconCategory('Discord'), 'messaging');
  assert.equal(detectIconCategory('Spotify'), 'media');

  const { meta, slug, autoFields } = autoEnrichIconPack(
    { name: 'Pastel Mochi Icons', price_usd: 2.99, description: 'Cute pastel kawaii app icons for Android and iPhone.' },
    { site: SITE, slideUploadCount: 10 },
  );
  assert.equal(slug, 'pastel-mochi-icons');
  assert.equal(meta.styles.includes('pastel'), true);
  assert.equal(meta.slides.length, 10);
  assert.equal(autoFields.includes('slug'), true);

  const tags = buildIconEtsyTags13(meta);
  assert.equal(tags.length, 13);
  for (const t of tags) assert.equal(t.length <= 20, true, `Tag too long: "${t}"`);

  const kit = generateIconPublishKit(meta, SITE, 'https://streamochi.com');
  assert.equal(kit.play_store_copy.title.length <= 30, true);
  assert.equal(kit.play_store_copy.short_description.length <= 80, true);
  assert.equal(kit.pinterest_pins.length, 5);
  assert.equal(/buy cheaper off etsy|avoid etsy|fee avoidance/i.test(JSON.stringify(kit.buyer_pdf_card)), false);

  const single = autoEnrichSingleIcon({ name: 'Discord', pack_slug: slug, pack_name: meta.name }, { site: SITE, parentPack: meta });
  assert.equal(single.meta.category, 'messaging');
  assert.equal(single.slug, 'pastel-mochi-icons-discord');
});

test('Icons sub-branch enforces strict cross-branch isolation while serving packs, single icons, APIs & dedicated sitemaps', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-icons-iso-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });

  const prodMem = new Map([['clover', { slug: 'clover', category: 'stream-pets', name: 'Clover Pet Widget', subtitle: 'Cozy Pet', price_usd: 14.99, slides: [] }]]);
  const iconMem = new Map();
  const singleMem = new Map();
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
    singleIconDataStore: {
      list: async () => [...singleMem.values()],
      get: async (s) => singleMem.get(s) || null,
      upsert: async (r) => { singleMem.set(r.slug, structuredClone(r)); return singleMem.get(r.slug); },
      remove: async (s) => singleMem.delete(s),
    },
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Publish icon pack with 1 preview icon -> auto-creates single Icon document!
    const b = '----StreamochiIconIso';
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` + JSON.stringify({
        name: 'Strawberry Dream Icons',
        price_usd: 3.99,
        icon_count: 320,
        play_store_url: 'https://play.google.com/store/apps/details?id=com.streamochi.strawberrydream',
        etsy_url: 'https://www.etsy.com/listing/999888777',
      }) + `\r\n`),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="slides[]"; filename="hero.png"\r\nContent-Type: image/png\r\n\r\n`),
      makePng(800, 800),
      Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="icon_previews[]"; filename="camera.png"\r\nContent-Type: image/png\r\n\r\n`),
      makePng(256, 256),
      Buffer.from(`\r\n--${b}\r\nContent-Disposition: form-data; name="buyer_zip"; filename="pack.zip"\r\nContent-Type: application/zip\r\n\r\n`),
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const pubRes = await fetch(`${base}/api/publish-icon-pack`, {
      method: 'POST',
      headers: { Authorization: 'Bearer icon-tok-1', 'Content-Type': `multipart/form-data; boundary=${b}` },
      body,
    });
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.deepEqual(pub.single_icon_urls, ['https://streamochi.com/icons/icon/strawberry-dream-icons-camera/']);
    assert.equal(fs.existsSync(path.join(tmp, 'private_assets', 'icons', 'strawberry-dream-icons', 'bundle.zip')), true);

    // 2. Publish standalone single icon
    const sBody = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` + JSON.stringify({ name: 'Spotify', price_usd: 0, is_free: true, styles: ['pastel'] }) + `\r\n`),
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="icon_image"; filename="spotify.png"\r\nContent-Type: image/png\r\n\r\n`),
      makePng(256, 256),
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const sPubRes = await fetch(`${base}/api/publish-icon`, {
      method: 'POST',
      headers: { Authorization: 'Bearer icon-tok-1', 'Content-Type': `multipart/form-data; boundary=${b}` },
      body: sBody,
    });
    assert.equal(sPubRes.status, 200);
    const sPub = await sPubRes.json();
    assert.equal(sPub.category, 'media');

    // 3. Verify Icons pages render & contain ZERO streaming widget/overlay leakage!
    const hubHtml = await (await fetch(`${base}/icons/`)).text();
    const browseHtml = await (await fetch(`${base}/icons/browse/`)).text();
    const packHtml = await (await fetch(`${base}/icons/strawberry-dream-icons/`)).text();
    const singleHtml = await (await fetch(`${base}/icons/icon/strawberry-dream-icons-camera/`)).text();
    for (const [label, html] of [['/icons/', hubHtml], ['/icons/browse/', browseHtml], ['/icons/pack/', packHtml], ['/icons/icon/', singleHtml]]) {
      assert.equal(html.includes('href="/stream-pets/"'), false, `${label} leaked /stream-pets/`);
      assert.equal(html.includes('href="/overlays/"'), false, `${label} leaked /overlays/`);
      assert.equal(html.includes('Clover Pet Widget'), false, `${label} leaked stream product`);
    }
    assert.match(packHtml, /href="\/icons\/icon\/strawberry-dream-icons-camera\/"/);
    assert.match(browseHtml, /Browse Single App Icons/);
    assert.match(browseHtml, /Spotify/);
    assert.match(singleHtml, /Camera — Pastel App Icon|Camera — Kawaii App Icon/);
    assert.match(singleHtml, /Get Full Strawberry Dream Icons Pack/);

    // 4. Verify Streamochi main pages & main sitemaps contain ZERO icon leakage!
    const homeHtml = await (await fetch(`${base}/`)).text();
    assert.equal(homeHtml.includes('Strawberry Dream Icons'), false);
    assert.equal(homeHtml.includes('href="/icons/"'), false);
    const prodsApi = await (await fetch(`${base}/api/products`)).json();
    assert.equal(prodsApi.count, 1);
    const mainSm = await (await fetch(`${base}/sitemap.xml`)).text();
    assert.equal(mainSm.includes('/icons/'), false);
    const mainImgSm = await (await fetch(`${base}/image-sitemap.xml`)).text();
    assert.equal(mainImgSm.includes('/icons/'), false);

    // 5. Verify dedicated Icons sitemaps + robots.txt
    const robots = await (await fetch(`${base}/robots.txt`)).text();
    assert.match(robots, /Sitemap: https:\/\/streamochi\.com\/icons\/sitemap\.xml/);
    assert.match(robots, /Sitemap: https:\/\/streamochi\.com\/icons\/image-sitemap\.xml/);
    const iconSm = await (await fetch(`${base}/icons/sitemap.xml`)).text();
    assert.match(iconSm, /https:\/\/streamochi\.com\/icons\/browse\//);
    assert.match(iconSm, /https:\/\/streamochi\.com\/icons\/icon\/strawberry-dream-icons-camera\//);
    assert.equal(iconSm.includes('/p/clover/'), false);
    const iconImgSm = await (await fetch(`${base}/icons/image-sitemap.xml`)).text();
    assert.match(iconImgSm, /strawberry-dream-icons-camera/);

    // 6. Verify list & delete APIs
    assert.equal((await (await fetch(`${base}/api/icons/items`)).json()).count, 2);
    assert.equal((await fetch(`${base}/api/admin/icons/items/${sPub.slug}`, { method: 'DELETE', headers: { Authorization: 'Bearer icon-tok-1' } })).status, 200);
    assert.equal((await (await fetch(`${base}/api/icons/items`)).json()).count, 1);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
