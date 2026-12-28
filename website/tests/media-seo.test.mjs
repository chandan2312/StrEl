import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readImageDimensions,
  embedJpegXmp,
  generateWebpVariants,
  buildCfTransformUrl,
  buildCfVariantList,
  isVpsMediaProcessingEnabled,
} from '../scripts/lib/mediaSeo.mjs';
import {
  buildVideoSitemapXml,
  buildHomeJsonLd,
  buildCategoryJsonLd,
  buildImageObject,
  buildVideoObjects,
} from '../scripts/lib/seo.mjs';
import { buildSite, buildRobotsTxt, enrichCatalog } from '../scripts/build.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site.config.json'), 'utf8'));

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeSolidPng(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3, 200);
  row[0] = 0; // filter none
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeMinimalJpeg(width, height) {
  const sof = Buffer.from([
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, sos, Buffer.from([0x00, 0xff, 0xd9])]);
}

function makeVp8xWebp(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  const wMinus = width - 1;
  const hMinus = height - 1;
  buf[24] = wMinus & 0xff;
  buf[25] = (wMinus >> 8) & 0xff;
  buf[26] = (wMinus >> 16) & 0xff;
  buf[27] = hMinus & 0xff;
  buf[28] = (hMinus >> 8) & 0xff;
  buf[29] = (hMinus >> 16) & 0xff;
  return buf;
}

function hasPythonPillow() {
  for (const bin of ['python3', 'python']) {
    try {
      execFileSync(bin, ['-c', 'import PIL'], { stdio: 'ignore', timeout: 3000 });
      return true;
    } catch {
      // try next
    }
  }
  return false;
}

test('readImageDimensions detects exact PNG, JPEG, and WebP pixel sizes', () => {
  assert.deepEqual(readImageDimensions(makeSolidPng(1920, 1080)), { width: 1920, height: 1080 });
  assert.deepEqual(readImageDimensions(makeMinimalJpeg(1600, 1200)), { width: 1600, height: 1200 });
  assert.deepEqual(readImageDimensions(makeVp8xWebp(1280, 720)), { width: 1280, height: 720 });
  assert.equal(readImageDimensions(Buffer.from('not-an-image')), null);
});

test('embedJpegXmp injects XMP ownership metadata once and replaces duplicates cleanly', () => {
  const jpg = makeMinimalJpeg(1200, 1200);
  const first = embedJpegXmp(jpg, {
    title: 'Clover Cozy Stream Pet',
    description: 'Interactive Twitch pet',
    keywords: ['stream pet', 'twitch'],
  });
  assert.equal(first.embedded, true);
  assert.deepEqual(readImageDimensions(first.buffer), { width: 1200, height: 1200 });
  const text1 = first.buffer.toString('utf8');
  assert.match(text1, /http:\/\/ns\.adobe\.com\/xap\/1\.0\//);
  assert.match(text1, /https:\/\/streamochi\.com\/license\//);
  assert.match(text1, /<rdf:li>Streamochi<\/rdf:li>/);
  assert.match(text1, /<rdf:li>stream pet<\/rdf:li>/);

  const second = embedJpegXmp(first.buffer, {
    title: 'Clover Updated Title',
    description: 'Updated description',
    keywords: ['kawaii'],
  });
  assert.equal(second.embedded, true);
  const text2 = second.buffer.toString('utf8');
  const matches = text2.match(/<\?xpacket begin=/g) || [];
  assert.equal(matches.length, 1);
  assert.match(text2, /Clover Updated Title/);
  assert.doesNotMatch(text2, /Clover Cozy Stream Pet/);

  // Non-JPEG buffer untouched
  const png = makeSolidPng(32, 32);
  const nonJpeg = embedJpegXmp(png, { title: 'Skip' });
  assert.equal(nonJpeg.embedded, false);
  assert.equal(nonJpeg.buffer, png);
});

test('generateWebpVariants emits non-upscaled WebP variants when Pillow is installed', (t) => {
  if (!hasPythonPillow()) {
    t.skip('Python Pillow not available in this environment');
    return;
  }
  const bigPng = makeSolidPng(1000, 600);
  const variants = generateWebpVariants(bigPng, { widths: [480, 960, 1600], quality: 80 });
  assert.deepEqual(variants.map((v) => v.w), [480, 960]);
  for (const v of variants) {
    assert.equal(v.ext, '.webp');
    assert.equal(v.data.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(v.data.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.equal(readImageDimensions(v.data).width, v.w);
  }
});

test('SEO helpers emit real dimensions, thumbnailUrl, encodingFormat, and valid video-sitemap.xml', () => {
  const domain = 'https://streamochi.com';
  const item = {
    slug: 'mochi-fox',
    name: 'Mochi Fox',
    category: 'stream-pets',
    subtitle: 'Cozy Fox Pet',
    createdAt: '2026-06-15T12:00:00Z',
    taxonomy: { themes: ['cozy'], sub_tags: ['fox', 'pastel'], hidden_tags: [] },
    seo: { meta_description: 'Cozy pastel fox stream pet.', tags: ['twitch', 'streamelements'] },
    slides: [
      {
        rank: 1,
        absoluteUrl: `${domain}/p/mochi-fox/images/hero.jpg`,
        pin_title: 'Mochi Fox Hero',
        alt_text: 'Mochi Fox hero preview',
        width: 1920,
        height: 1080,
        variants: [
          { w: 960, url: '/p/mochi-fox/images/hero-960w.webp' },
          { w: 480, url: '/p/mochi-fox/images/hero-480w.webp' },
        ],
      },
    ],
    resolvedVideos: [
      {
        title: 'Mochi Fox Live Demo',
        caption: 'Watch Mochi Fox react to chat.',
        url: '/p/mochi-fox/preview.mp4',
        poster: '/p/mochi-fox/preview-poster.jpg',
        duration_ms: 12400,
        width: 1280,
        height: 720,
      },
    ],
  };

  const cat = SITE.categories.find((c) => c.id === 'stream-pets');
  const imgNode = buildImageObject(item, item.slides[0], {
    site: SITE,
    domain,
    cat,
    canonical: `${domain}/p/mochi-fox/`,
    year: 2026,
  });
  assert.equal(imgNode.width, 1920);
  assert.equal(imgNode.height, 1080);
  assert.equal(imgNode.thumbnailUrl, `${domain}/p/mochi-fox/images/hero-480w.webp`);

  const homeLd = buildHomeJsonLd(SITE, domain, [item]);
  const homeImg = homeLd['@graph'].find((n) => n['@type'] === 'ItemList').itemListElement[0].image;
  assert.equal(homeImg.width, 1920);
  assert.equal(homeImg.height, 1080);

  const catLd = buildCategoryJsonLd(SITE, domain, cat, [item]);
  const catImg = catLd['@graph'].find((n) => n['@type'] === 'CollectionPage').mainEntity.itemListElement[0].image;
  assert.equal(catImg.width, 1920);
  assert.equal(catImg.height, 1080);

  const vidNodes = buildVideoObjects(item, { domain, canonical: `${domain}/p/mochi-fox/`, uploadDate: '2026-12-28' });
  assert.equal(vidNodes[0].encodingFormat, 'video/mp4');
  assert.equal(vidNodes[0].uploadDate, '2026-06-15T12:00:00.000Z');
  assert.equal(vidNodes[0].duration, 'PT12S');
  assert.equal(vidNodes[0].inLanguage, 'en');
  assert.equal(vidNodes[0].isFamilyFriendly, true);
  assert.equal(vidNodes[0].width, 1280);
  assert.equal(vidNodes[0].height, 720);

  const videoXml = buildVideoSitemapXml(SITE, domain, [item], '2026-12-28');
  assert.match(videoXml, /xmlns:video="http:\/\/www\.google\.com\/schemas\/sitemap-video\/1\.1"/);
  assert.match(videoXml, /<video:thumbnail_loc>https:\/\/streamochi\.com\/p\/mochi-fox\/preview-poster\.jpg<\/video:thumbnail_loc>/);
  assert.match(videoXml, /<video:content_loc>https:\/\/streamochi\.com\/p\/mochi-fox\/preview\.mp4<\/video:content_loc>/);
  assert.match(videoXml, /<video:duration>12<\/video:duration>/);
  assert.match(videoXml, /<video:family_friendly>yes<\/video:family_friendly>/);
  assert.match(videoXml, /<video:tag>cozy<\/video:tag>/);

  assert.match(buildRobotsTxt(domain), /Sitemap: https:\/\/streamochi\.com\/video-sitemap\.xml/);
});

test('buildSite and POST /api/publish-product persist media SEO, srcset, XMP, and serve /video-sitemap.xml', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-mediaseo-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });

  const mem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'media-tok-1',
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
    const boundary = '----StreamochiMediaSeo';
    const jpgBuf = makeMinimalJpeg(1000, 800);
    const pngBuf = makeSolidPng(1000, 600);
    const parts = [
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` +
          JSON.stringify({
            name: 'Yuzu Cat',
            price_usd: 14.99,
            description: 'Cozy yuzu cat stream pet.',
            videos: [{ title: 'Yuzu Reel', caption: 'Live preview', url: '/p/yuzu-cat/preview.mp4', duration_ms: 14000 }],
          }) +
          `\r\n`,
      ),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="slides[]"; filename="hero.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      jpgBuf,
      Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="slides[]"; filename="detail.png"\r\nContent-Type: image/png\r\n\r\n`),
      pngBuf,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ];
    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer media-tok-1', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat(parts),
    });
    assert.equal(pubRes.status, 200);

    const saved = mem.get('yuzu-cat');
    assert.equal(saved.slides[0].width, 1000);
    assert.equal(saved.slides[0].height, 800);
    assert.equal(saved.slides[0].xmp_embedded, true);
    assert.equal(saved.slides[1].width, 1000);
    assert.equal(saved.slides[1].height, 600);
    assert.equal(saved.slides[1].xmp_embedded, false);

    // Written JPEG on disk should carry XMP packet
    const savedJpgPath = path.join(tmp, 'public', 'p', 'yuzu-cat', 'images', saved.slides[0].seo_filename);
    assert.match(fs.readFileSync(savedJpgPath).toString('utf8'), /https:\/\/streamochi\.com\/license\//);

    if (hasPythonPillow()) {
      assert.equal(saved.slides[1].variants.length >= 2, true);
      assert.equal(saved.slides[1].variants[0].w, 480);
    }

    // Live SSR /video-sitemap.xml
    const vsRes = await fetch(`${base}/video-sitemap.xml`);
    assert.equal(vsRes.status, 200);
    const vsText = await vsRes.text();
    assert.match(vsText, /xmlns:video="http:\/\/www\.google\.com\/schemas\/sitemap-video\/1\.1"/);
    assert.match(vsText, /yuzu-cat\/preview\.mp4/);

    // Static build also writes /video-sitemap.xml, srcset, og:image:width/height, and robots.txt entry
    fs.writeFileSync(path.join(tmp, 'catalog', 'yuzu-cat.json'), JSON.stringify(saved, null, 2), 'utf8');
    buildSite({ rootDir: tmp, domain: 'https://streamochi.com', logger: { log() {}, error() {} } });
    assert.equal(fs.existsSync(path.join(tmp, 'dist', 'video-sitemap.xml')), true);
    assert.match(fs.readFileSync(path.join(tmp, 'dist', 'robots.txt'), 'utf8'), /video-sitemap\.xml/);
    const prodHtml = fs.readFileSync(path.join(tmp, 'dist', 'p', 'yuzu-cat', 'index.html'), 'utf8');
    assert.match(prodHtml, /<meta property="og:image:width" content="1000">/);
    assert.match(prodHtml, /<meta property="og:image:height" content="800">/);
    if (hasPythonPillow()) {
      assert.match(prodHtml, /srcset="[^"]*480w\.webp 480w/);
    }
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Cloudflare Image Transformations build edge srcset and VPS encoding defaults off with R2', async () => {
  const r2Hero = 'https://cdn.streamochi.com/p/clover/images/hero.jpg';
  assert.equal(
    buildCfTransformUrl(r2Hero, { width: 480 }),
    'https://cdn.streamochi.com/cdn-cgi/image/width=480,quality=82,format=auto,metadata=copyright/p/clover/images/hero.jpg',
  );
  assert.equal(buildCfTransformUrl('https://pub-abc123.r2.dev/p/clover/images/hero.jpg', { width: 480 }), '');
  assert.equal(buildCfTransformUrl('https://cdn.streamochi.com/p/clover/images/icon.svg', { width: 480 }), '');
  assert.deepEqual(buildCfVariantList(r2Hero, 1000).map((v) => v.w), [480, 960]);

  assert.equal(isVpsMediaProcessingEnabled({}, { useR2Public: true }), false);
  assert.equal(isVpsMediaProcessingEnabled({ VPS_MEDIA_PROCESSING: '0' }, { useR2Public: false }), false);
  assert.equal(isVpsMediaProcessingEnabled({ VPS_MEDIA_PROCESSING: '1' }, { useR2Public: true }), true);

  const enriched = enrichCatalog(
    [{
      slug: 'clover-cf',
      name: 'Clover CF',
      category: 'stream-pets',
      price_usd: 14.99,
      media_base_url: 'https://cdn.streamochi.com',
      slides: [{ rank: 1, seo_filename: 'hero.jpg', width: 2000, height: 2000 }],
    }],
    SITE,
    { domain: 'https://streamochi.com', cfImageTransforms: true },
  );
  assert.deepEqual(enriched[0].slides[0].variants.map((v) => v.w), [480, 960, 1600]);
  assert.match(enriched[0].slides[0].variants[0].url, /\/cdn-cgi\/image\/width=480,quality=82,format=auto,metadata=copyright\//);

  // Verify VPS_MEDIA_PROCESSING disabled path accepts pre-built poster & metadata with zero encoding
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-novps-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  const mem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'novps-tok-1',
    vpsMediaProcessing: false,
    cfImageTransforms: true,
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
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.media_processing, 'r2-cf-transforms');

    const boundary = '----StreamochiNoVps';
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]);
    const posterJpg = makeMinimalJpeg(1280, 720);
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` +
          JSON.stringify({
            name: 'Cloud Bunny',
            price_usd: 14.99,
            promo_video_duration_ms: 9500,
            promo_video_width: 1280,
            promo_video_height: 720,
          }) +
          `\r\n`,
      ),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="slides[]"; filename="hero.png"\r\nContent-Type: image/png\r\n\r\n`),
      makeSolidPng(1000, 600),
      Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="promo_video"; filename="clip.mp4"\r\nContent-Type: video/mp4\r\n\r\n`),
      fakeMp4,
      Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="promo_video_poster"; filename="poster.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      posterJpg,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer novps-tok-1', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.media_processing, 'r2-cf-transforms');
    const saved = mem.get('cloud-bunny');
    assert.deepEqual(saved.slides[0].variants, undefined);
    assert.equal(saved.promo_video_poster, '/p/cloud-bunny/preview-poster.jpg');
    assert.equal(saved.promo_video_duration_ms, 9500);
    assert.equal(saved.promo_video_width, 1280);
    assert.equal(saved.promo_video_height, 720);
    const savedPoster = fs.readFileSync(path.join(tmp, 'public', 'p', 'cloud-bunny', 'preview-poster.jpg'));
    assert.match(savedPoster.toString('utf8'), /https:\/\/streamochi\.com\/license\//);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
