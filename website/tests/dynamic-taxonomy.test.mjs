import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStreamMochiServer } from '../scripts/serve.mjs';
import { Category, Product } from '../scripts/lib/models/index.mjs';
import { validateCategoryId, mergeSiteCategories } from '../scripts/lib/routes/taxonomy.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function buildMultipart(fields) {
  const boundary = `----SMDynTax${Date.now()}`;
  const parts = [];
  for (const f of fields) {
    parts.push(Buffer.from(`--${boundary}\r\n`));
    parts.push(Buffer.from(`Content-Disposition: form-data; name="${f.name}"\r\n\r\n${f.value}\r\n`));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { contentType: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat(parts) };
}

test('Mongoose schemas accept custom dynamic category slugs and reject reserved names', async () => {
  const cat = new Category({ id: 'stinger-transitions', slug: 'stinger-transitions', label: 'Stinger Transitions', name: 'Stinger Transitions' });
  await cat.validate();

  const prod = new Product({
    slug: 'sakura-stinger',
    category: 'stinger-transitions',
    product_type: 'stinger-transitions',
    name: 'Sakura Stinger',
    price_usd: 9.99,
  });
  await prod.validate();

  assert.equal(validateCategoryId('api').ok, false);
  assert.equal(validateCategoryId('admin').ok, false);
  assert.equal(validateCategoryId('privacy').ok, false);
  assert.equal(validateCategoryId('Sound Alerts!').ok, true);
  assert.equal(validateCategoryId('Sound Alerts!').id, 'sound-alerts');

  const merged = mergeSiteCategories(
    { brand_name: 'Streamochi', categories: [{ id: 'overlays', label: 'Overlays', name: 'Overlays' }] },
    [
      { id: 'overlays', label: 'Overlays', name: 'Overlays', display_order: 0 },
      { id: 'stinger-transitions', label: 'Stingers', name: 'Stinger Transitions', display_order: 1 },
    ],
  );
  assert.equal(merged.categories.length, 2);
  assert.equal(merged.categories[1].id, 'stinger-transitions');
});

test('AI agents can auto-create new categories via publish-product and manage categories via admin API', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-dyntax-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'public', 'favicon.svg'), path.join(tmp, 'public', 'favicon.svg'));
  fs.cpSync(path.join(REPO_ROOT, 'assets'), path.join(tmp, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));

  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'ai-agent-tok',
    useDb: false,
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Auth required for admin categories endpoint
    assert.equal(
      (await fetch(`${base}/api/admin/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sound-alerts', label: 'Sound Alerts' }),
      })).status,
      401,
    );

    // 2. Reserved category slug rejected with 400
    const badMp = buildMultipart([
      { name: 'metadata', value: JSON.stringify({ name: 'Bad Item', price_usd: 5, category: 'admin' }) },
    ]);
    assert.equal(
      (await fetch(`${base}/api/publish-product`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ai-agent-tok', 'Content-Type': badMp.contentType },
        body: badMp.body,
      })).status,
      400,
    );

    // 3. Publish product with a BRAND NEW category -> auto-creates category and builds /stinger-transitions/
    const mp = buildMultipart([
      {
        name: 'metadata',
        value: JSON.stringify({
          name: 'Sakura Stinger Transition',
          price_usd: 9.99,
          category: 'stinger-transitions',
          category_meta: {
            label: 'Stingers',
            name: 'Stinger Transitions',
            accent: '#FF6E8E',
            hero_blurb: 'Smooth animated OBS scene transitions.',
          },
          description: 'Cute sakura petal stinger transition for OBS and Streamlabs.',
          taxonomy: { themes: ['sakura', 'cozy'], sub_tags: ['stinger', 'transition'] },
        }),
      },
    ]);
    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ai-agent-tok', 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.category, 'stinger-transitions');
    assert.equal(pubJson.auto_created_category, true);
    assert.match(pubJson.category_url, /\/stinger-transitions\/$/);

    // Verify new category page & sitemap were generated and listed
    assert.equal((await fetch(`${base}/stinger-transitions/`)).status, 200);
    const catsJson = await (await fetch(`${base}/api/categories`)).json();
    assert.equal(catsJson.categories.some((c) => c.id === 'stinger-transitions'), true);
    const sm = await (await fetch(`${base}/sitemap.xml`)).text();
    assert.match(sm, /\/stinger-transitions\//);

    // 4. Create, update, and delete standalone category via Bearer API
    const createRes = await fetch(`${base}/api/admin/categories`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ai-agent-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'sound-alerts', label: 'Sound Alerts', name: 'Stream Sound Alerts', accent: '#74C496' }),
    });
    assert.equal(createRes.status, 201);

    const patchRes = await fetch(`${base}/api/admin/categories/sound-alerts`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ai-agent-tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'SFX & Alerts' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).category.label, 'SFX & Alerts');

    const delRes = await fetch(`${base}/api/admin/categories/sound-alerts`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ai-agent-tok' },
    });
    assert.equal(delRes.status, 200);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
