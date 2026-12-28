import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build.mjs';
import { computeVisualCluster } from '../scripts/lib/seo.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function buildFullTempSite() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-seo-test-'));
  fs.cpSync(path.join(REPO_ROOT, 'catalog'), path.join(tmp, 'catalog'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'public'), path.join(tmp, 'public'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  buildSite({ rootDir: tmp, domain: 'https://streamochi.com', logger: { log() {} } });
  return tmp;
}

function extractJsonLdBlocks(html) {
  const out = [];
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    out.push(JSON.parse(m[1]));
  }
  return out;
}

test('computeVisualCluster prioritizes shared themes and similar color palettes while bridging categories', () => {
  const items = [
    { slug: 'clover', category: 'stream-pets', name: 'Clover', theme: { accent: '#74C496' }, taxonomy: { themes: ['cozy', 'knit'], sub_tags: ['bunny'] }, seo: { tags: ['pastel'] } },
    { slug: 'mint-tea', category: 'overlays', name: 'Mint Tea Overlay', theme: { accent: '#7AC99C' }, taxonomy: { themes: ['cozy', 'knit'], sub_tags: ['tea'] }, seo: { tags: ['pastel'] } },
    { slug: 'goth-skull', category: 'overlays', name: 'Goth Skull Overlay', theme: { accent: '#221122' }, taxonomy: { themes: ['gothic'], sub_tags: ['dark'] }, seo: { tags: ['spooky'] } },
    { slug: 'moss-bun', category: 'stream-pets', name: 'Moss Bun', theme: { accent: '#72C294' }, taxonomy: { themes: ['cozy'], sub_tags: ['bunny'] }, seo: { tags: ['pastel'] } },
  ];
  const cluster = computeVisualCluster(items[0], items, { maxCount: 2 });
  assert.equal(cluster.clusterId, 'cozy');
  const slugs = cluster.related.map((r) => r.slug);
  assert.equal(slugs.includes('mint-tea'), true);
  assert.equal(slugs.includes('moss-bun'), true);
  assert.equal(slugs.includes('goth-skull'), false);
});

test('Generated pages emit full SEO/Rich Pin tags, connected JSON-LD @graph, /license/, feeds, and Etsy-safe setup hubs', () => {
  const tmp = buildFullTempSite();
  try {
    const homeHtml = fs.readFileSync(path.join(tmp, 'dist', 'index.html'), 'utf8');
    assert.match(homeHtml, /name="robots" content="index, follow, max-image-preview:large/);
    assert.match(homeHtml, /name="googlebot-image" content="index, follow, max-image-preview:large"/);
    assert.match(homeHtml, /name="pinterest-rich-pin" content="true"/);
    assert.match(homeHtml, /rel="alternate" type="application\/rss\+xml"/);
    const homeLd = extractJsonLdBlocks(homeHtml);
    assert.equal(homeLd.length, 1);
    assert.equal(homeLd[0]['@graph'].some((n) => n['@type'] === 'Organization'), true);
    assert.equal(homeLd[0]['@graph'].some((n) => n['@type'] === 'ItemList'), true);

    const cloverHtml = fs.readFileSync(path.join(tmp, 'dist', 'p', 'clover', 'index.html'), 'utf8');
    assert.match(cloverHtml, /property="product:price:amount" content="14\.99"/);
    assert.match(cloverHtml, /property="product:price:currency" content="USD"/);
    assert.match(cloverHtml, /property="product:availability" content="in stock"/);
    assert.match(cloverHtml, /property="og:image:width" content="2000"/);
    assert.match(cloverHtml, /property="og:see_also" content="https:\/\/streamochi\.com\/p\//);
    assert.match(cloverHtml, /id="related-cluster" data-visual-cluster="/);

    const cloverLd = extractJsonLdBlocks(cloverHtml);
    assert.equal(cloverLd.length, 2);
    const product = cloverLd[0];
    assert.equal(product['@type'], 'Product');
    assert.equal(product.image[0].representativeOfPage, true);
    assert.equal(product.image[0].license, 'https://streamochi.com/license/');
    assert.equal(product.image[0].acquireLicensePage, 'https://streamochi.com/p/clover/');
    assert.equal(Boolean(product.image[0].creditText), true);
    assert.equal(Boolean(product.image[0].copyrightNotice), true);
    assert.equal(Array.isArray(product.isRelatedTo) && product.isRelatedTo.length > 0, true);
    assert.equal(Array.isArray(product.isSimilarTo) && product.isSimilarTo.length > 0, true);

    const graphTypes = new Set(cloverLd[1]['@graph'].map((n) => n['@type']));
    assert.equal(graphTypes.has('Organization'), true);
    assert.equal(graphTypes.has('WebSite'), true);
    assert.equal(graphTypes.has('BreadcrumbList'), true);
    assert.equal(graphTypes.has('WebPage'), true);
    assert.equal(graphTypes.has('FAQPage'), true);

    const html404 = fs.readFileSync(path.join(tmp, 'dist', '404.html'), 'utf8');
    assert.match(html404, /name="robots" content="noindex, nofollow"/);

    const setupHtml = fs.readFileSync(path.join(tmp, 'dist', 'p', 'clover', 'setup', 'index.html'), 'utf8');
    assert.equal(/buy cheaper off etsy|avoid etsy|fee avoidance/i.test(setupHtml), false);

    const licenseHtml = fs.readFileSync(path.join(tmp, 'dist', 'license', 'index.html'), 'utf8');
    assert.match(licenseHtml, /Digital Product License &amp; Image Rights/);

    for (const [slug, heading] of [
      ['privacy', /Privacy Policy/],
      ['terms', /Terms of Service/],
      ['refunds', /Refund &amp; Cancellation Policy/],
      ['contact', /Contact Streamochi/],
    ]) {
      const pageHtml = fs.readFileSync(path.join(tmp, 'dist', slug, 'index.html'), 'utf8');
      assert.match(pageHtml, heading);
    }
    assert.match(homeHtml, /href="\/privacy\/"/);
    assert.match(homeHtml, /href="\/terms\/"/);
    assert.match(homeHtml, /href="\/refunds\/"/);
    assert.match(homeHtml, /href="\/contact\/"/);

    const checkoutJs = fs.readFileSync(path.join(tmp, 'dist', 'assets', 'js', 'checkout.js'), 'utf8');
    assert.equal(/\.env|DODO_PAYMENTS_API_KEY/.test(checkoutJs), false);

    const sitemap = fs.readFileSync(path.join(tmp, 'dist', 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /https:\/\/streamochi\.com\/license\//);
    assert.match(sitemap, /https:\/\/streamochi\.com\/privacy\//);
    assert.match(sitemap, /https:\/\/streamochi\.com\/terms\//);
    assert.match(sitemap, /https:\/\/streamochi\.com\/refunds\//);
    assert.match(sitemap, /https:\/\/streamochi\.com\/contact\//);

    const robots = fs.readFileSync(path.join(tmp, 'dist', 'robots.txt'), 'utf8');
    assert.match(robots, /User-agent: Googlebot-Image/);
    assert.match(robots, /User-agent: Pinterestbot/);

    const gFeed = fs.readFileSync(path.join(tmp, 'dist', 'feeds', 'google-merchant.xml'), 'utf8');
    assert.match(gFeed, /xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0"/);
    assert.match(gFeed, /<g:item_group_id>sm-cluster-/);
    assert.match(gFeed, /<g:additional_image_link>/);
    assert.match(gFeed, /<g:identifier_exists>false<\/g:identifier_exists>/);

    const pFeed = fs.readFileSync(path.join(tmp, 'dist', 'feeds', 'pinterest-catalog.xml'), 'utf8');
    assert.match(pFeed, /utm_source=pinterest&amp;utm_medium=catalog/);
    assert.match(pFeed, /<g:item_group_id>sm-cluster-/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
