import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function buildMultipart(parts) {
  const boundary = '----StreamMochiDbTestBoundary';
  const chunks = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`));
    chunks.push(Buffer.from(String(part.value)));
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

test('Zero-rebuild live SSR mode serves publish, add-ons update, sitemaps, and delete straight from DB without writing catalog JSON or dist', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-dbssr-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'css'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'public', 'favicon.svg'), path.join(tmp, 'public', 'favicon.svg'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'css', 'style.css'), path.join(tmp, 'assets', 'css', 'style.css'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'js', 'site.js'), path.join(tmp, 'assets', 'js', 'site.js'));

  const mem = new Map();
  const dataStore = {
    list: async (filter) => [...mem.values()].filter((p) => !filter?.category || p.category === filter.category),
    get: async (slug) => mem.get(slug) || null,
    upsert: async (rec) => {
      mem.set(rec.slug, structuredClone(rec));
      return mem.get(rec.slug);
    },
    remove: async (slug) => mem.delete(slug),
  };

  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'db-tok',
    siteBaseUrl: 'https://live.streammochi.com',
    dataStore,
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Health reports mongodb mode with 0 products
    let health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.database, 'mongodb');
    assert.equal(health.product_count, 0);

    // 2. Publish product via API — NO build, NO catalog JSON written, NO dist folder created!
    const mp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          slug: 'sakura-fox',
          category: 'stream-pets',
          name: 'Sakura Fox',
          subtitle: 'Blossom Stream Pet',
          price_usd: 15.99,
          price_inr: 749,
          taxonomy: { themes: ['cozy', 'spring'], sub_tags: ['fox'], hidden_tags: [] },
          seo: {
            title: 'Sakura Fox | StreamMochi',
            meta_description: 'Cozy blossom fox pet.',
            summary_bullets: ['5 blossom outfits'],
          },
          slides: [
            {
              rank: 1,
              seo_filename: 'sakura-fox-hero.jpg',
              pin_title: 'Sakura Fox Hero',
              alt_text: 'Sakura Fox stream pet',
            },
          ],
        }),
      },
    ]);
    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer db-tok', 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.database, 'mongodb');

    // Confirm ZERO disk rebuild happened
    assert.equal(fs.existsSync(path.join(tmp, 'dist')), false);
    assert.equal(fs.existsSync(path.join(tmp, 'catalog', 'sakura-fox.json')), false);

    // 3. Immediately live on /, /stream-pets/, /p/sakura-fox/, /p/sakura-fox/setup, /p/sakura-fox/demo.html, sitemap & image-sitemap!
    assert.match(await (await fetch(`${base}/`)).text(), /Sakura Fox/);
    assert.match(await (await fetch(`${base}/stream-pets/`)).text(), /Sakura Fox/);
    assert.match(await (await fetch(`${base}/p/sakura-fox/`)).text(), /\$15\.99 USD/);
    assert.match(await (await fetch(`${base}/p/sakura-fox/setup`)).text(), /Let's get Sakura Fox live/);
    assert.match(await (await fetch(`${base}/p/sakura-fox/demo.html`)).text(), /StreamElements Settings Panel/);
    assert.match(await (await fetch(`${base}/sitemap.xml`)).text(), /\/p\/sakura-fox\//);
    assert.match(await (await fetch(`${base}/image-sitemap.xml`)).text(), /sakura-fox-hero\.jpg/);

    // 4. Update add-ons live without rebuild -> immediately reflected!
    const addonRes = await fetch(`${base}/api/admin/products/sakura-fox/addons`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer db-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        addons_config: {
          mode: 'manual',
          bundle_label: 'Sakura Live Add-ons',
          discount_pct: 20,
          manual_addons: [{ title: 'Sakura Emote Pack', price_usd: 10, addon_price_usd: 8, discount_badge: 'Save 20%' }],
        },
      }),
    });
    assert.equal(addonRes.status, 200);
    const updatedHtml = await (await fetch(`${base}/p/sakura-fox/`)).text();
    assert.match(updatedHtml, /Sakura Live Add-ons/);
    assert.match(updatedHtml, /Sakura Emote Pack/);

    // 5. Delete product via Admin API -> immediately 404 on storefront
    assert.equal((await fetch(`${base}/api/admin/products/sakura-fox`, { method: 'DELETE' })).status, 401);
    const delRes = await fetch(`${base}/api/admin/products/sakura-fox`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer db-tok' },
    });
    assert.equal(delRes.status, 200);
    assert.equal((await fetch(`${base}/p/sakura-fox/`)).status, 404);
    health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.product_count, 0);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
