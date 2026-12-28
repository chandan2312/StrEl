import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildEtsyTags13,
  generatePublishKit,
  auditCatalogCompleteness,
} from '../scripts/lib/automation.mjs';
import { buildSitemapXml } from '../scripts/build.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site.config.json'), 'utf8'));

test('buildEtsyTags13 enforces <=13 unique tags each <=20 chars and generatePublishKit stays Etsy-policy compliant', () => {
  const item = {
    slug: 'matcha-frog',
    name: 'Matcha Frog',
    category: 'stream-pets',
    price_usd: 14.99,
    subtitle: 'Cozy Matcha Frog Interactive StreamElements Pet',
    taxonomy: { themes: ['cozy'], sub_tags: ['frog', 'matcha', 'voice'], hidden_tags: [] },
    seo: {
      meta_description: 'Cozy matcha frog companion for Twitch, YouTube Live, and Kick.',
      tags: ['very long descriptive tag exceeding twenty characters easily', 'matcha frog', 'stream pet'],
      summary_bullets: ['5 evolving outfits', 'Auto voice PNGTuber+ mode'],
    },
    streamelements_share_url: 'https://streamelements.com/overlay/share-test',
  };

  const tags = buildEtsyTags13(item);
  assert.equal(tags.length, 13);
  assert.equal(new Set(tags).size, 13);
  for (const t of tags) assert.equal(t.length <= 20, true, `Tag too long: "${t}"`);

  const kit = generatePublishKit(item, SITE, 'https://streamochi.com');
  assert.equal(kit.etsy_copy.title.length <= 140, true);
  assert.equal(kit.pinterest_pins.length, 5);
  assert.equal(kit.pinterest_pins.every((p) => p.aspect === '2:3' && p.destination_url.includes('utm_source=pinterest')), true);
  assert.equal(kit.iptc_template.RightsUsageTerms, 'https://streamochi.com/license/');
  assert.equal(/buy cheaper off etsy|avoid etsy|fee avoidance/i.test(JSON.stringify(kit.buyer_pdf_card)), false);

  const sitemap = buildSitemapXml(
    SITE,
    'https://streamochi.com',
    [{ slug: 'matcha-frog', category: 'stream-pets', updatedAt: '2026-05-01T10:00:00Z' }],
    '2026-12-28',
  );
  assert.match(sitemap, /<loc>https:\/\/streamochi\.com\/p\/matcha-frog\/<\/loc>\s*<lastmod>2026-05-01<\/lastmod>/);
});

test('auditCatalogCompleteness scores missing fields accurately', () => {
  const report = auditCatalogCompleteness([
    { slug: 'incomplete', name: 'Incomplete', category: 'stream-pets', slides: [{ rank: 1 }] },
    {
      slug: 'ready',
      name: 'Ready',
      category: 'overlays',
      slides: Array.from({ length: 10 }, (_, i) => ({ rank: i + 1 })),
      promo_video_url: 'https://cdn.streamochi.com/p/ready/preview.mp4',
      videos: [{ url: 'https://cdn.streamochi.com/p/ready/preview-2.mp4' }],
      etsy_url: 'https://www.etsy.com/listing/1',
      streamelements_share_url: 'https://streamelements.com/1',
      dodo_product_id: 'pdt_1',
      private_zip_storage: 'r2',
      media_base_url: 'https://cdn.streamochi.com',
    },
  ]);
  assert.equal(report.total_products, 2);
  assert.equal(report.ready_100_pct, 1);
  assert.equal(report.items[0].slug, 'incomplete');
  assert.equal(report.items[0].readiness_pct, 0);
  assert.equal(report.items[1].slug, 'ready');
  assert.equal(report.items[1].readiness_pct, 100);
});

test('POST /api/publish-product auto-creates Dodo product, pings IndexNow, serves kit, audit-content & IndexNow key file', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-auto-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));

  const outbound = [];
  const fakeFetch = async (url, init) => {
    outbound.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/products')) {
      return new Response(JSON.stringify({ product_id: 'pdt_auto_created_99' }), { status: 200 });
    }
    if (url.includes('indexnow.org')) {
      return new Response('', { status: 202 });
    }
    return new Response('{}', { status: 404 });
  };

  const mem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'kit-tok-1',
    indexNowKey: 'abc1234567890xyz',
    dodoConfig: { apiKey: 'dodo_test_1', webhookSecret: '', mode: 'test', baseUrl: 'https://test.dodopayments.com', clubProductId: '', clubPriceUsd: 9, returnUrl: '' },
    fetchImpl: fakeFetch,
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
    // IndexNow verification txt file
    const keyRes = await fetch(`${base}/abc1234567890xyz.txt`);
    assert.equal(keyRes.status, 200);
    assert.equal(await keyRes.text(), 'abc1234567890xyz');

    // Publish minimal payload
    const boundary = '----StreamochiAutoTest';
    const body = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` +
        JSON.stringify({ name: 'Sakura Duck', price_usd: 12.99, description: 'Cute pastel duck stream pet' }) +
        `\r\n--${boundary}--\r\n`,
    );
    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer kit-tok-1', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.dodo_product_id, 'pdt_auto_created_99');
    assert.equal(pub.auto_generated_fields.includes('dodo_product_id'), true);
    assert.equal(pub.indexnow.sent, true);
    assert.equal(pub.publish_kit.etsy_copy.tags_13.length, 13);
    assert.equal(outbound.some((c) => c.url.endsWith('/products') && c.body.price.price === 1299), true);
    assert.equal(outbound.some((c) => c.url.includes('indexnow.org')), true);

    // Kit endpoint enforces auth and returns full kit
    assert.equal((await fetch(`${base}/api/products/sakura-duck/kit`)).status, 401);
    const kitRes = await fetch(`${base}/api/products/sakura-duck/kit`, { headers: { Authorization: 'Bearer kit-tok-1' } });
    assert.equal(kitRes.status, 200);
    assert.equal((await kitRes.json()).pinterest_pins.length, 5);

    // Content completeness auditor enforces auth and scores product
    assert.equal((await fetch(`${base}/api/admin/audit-content`)).status, 401);
    const auditRes = await fetch(`${base}/api/admin/audit-content`, { headers: { Authorization: 'Bearer kit-tok-1' } });
    assert.equal(auditRes.status, 200);
    const audit = await auditRes.json();
    assert.equal(audit.total_products, 1);
    assert.equal(audit.items[0].slug, 'sakura-duck');
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
