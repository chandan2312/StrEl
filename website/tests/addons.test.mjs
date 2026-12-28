import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveProductAddons, computeAutoMatches } from '../scripts/lib/addons.mjs';
import { buildSite } from '../scripts/build.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadRepoCatalog() {
  const dir = path.join(REPO_ROOT, 'catalog');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

test('computeAutoMatches prioritizes cross-category theme matches and respects exclude-for rules', () => {
  const all = loadRepoCatalog();
  const site = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site.config.json'), 'utf8'));
  const clover = all.find((p) => p.slug === 'clover');
  const matches = computeAutoMatches(clover, all, { maxCount: 4 });

  assert.equal(matches.length >= 3, true);
  // None should be self or ultimate-mochi-starter-bundle (hidden tag exclude-for:clover)
  assert.equal(matches.some((m) => m.slug === 'clover'), false);
  assert.equal(matches.some((m) => m.slug === 'ultimate-mochi-starter-bundle'), false);
  // Should pull from different categories for a complete setup
  const cats = new Set(matches.map((m) => m.product.category));
  assert.equal(cats.size >= 3, true);

  const resolved = resolveProductAddons(clover, all, site);
  assert.equal(resolved.addons[0].slug, 'strawberry-chat-goal-pack');
  assert.equal(resolved.addons[0].source, 'manual');
  assert.equal(resolved.addons[0].addon_price_usd, 8.99);
});

test('Admin Add-ons API enforces auth, saves custom manual add-ons & taxonomy, and rebuilds product page', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streammochi-addons-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'css'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));
  fs.copyFileSync(path.join(REPO_ROOT, 'public', 'favicon.svg'), path.join(tmp, 'public', 'favicon.svg'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'css', 'style.css'), path.join(tmp, 'assets', 'css', 'style.css'));
  fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'js', 'site.js'), path.join(tmp, 'assets', 'js', 'site.js'));
  for (const f of fs.readdirSync(path.join(REPO_ROOT, 'catalog')).filter((x) => x.endsWith('.json'))) {
    fs.copyFileSync(path.join(REPO_ROOT, 'catalog', f), path.join(tmp, 'catalog', f));
  }
  buildSite({ rootDir: tmp, domain: 'https://test.streammochi.com', logger: { log() {} } });

  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'admin-tok-999',
    siteBaseUrl: 'https://test.streammochi.com',
    logger: { log() {}, error() {} },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Unauthorized blocked
    assert.equal((await fetch(`${base}/api/admin/products/clover/addons`)).status, 401);

    // 2. Authorized GET returns taxonomy + auto candidates
    const getRes = await fetch(`${base}/api/admin/products/clover/addons`, {
      headers: { Authorization: 'Bearer admin-tok-999' },
    });
    assert.equal(getRes.status, 200);
    const initial = await getRes.json();
    assert.equal(initial.taxonomy.themes.includes('cozy'), true);
    assert.equal(initial.resolved.addons[0].slug, 'strawberry-chat-goal-pack');

    // 3. PUT custom standalone manual add-on in manual-only mode
    const putRes = await fetch(`${base}/api/admin/products/clover/addons`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer admin-tok-999', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taxonomy: {
          themes: ['cozy', 'knit'],
          sub_tags: ['bunny'],
          hidden_tags: ['vip-pick'],
        },
        addons_config: {
          mode: 'manual',
          bundle_label: 'Custom Clover VIP Add-ons',
          discount_pct: 20,
          hidden_addons: [],
          manual_addons: [
            {
              title: 'Clover Matching Emote Pack',
              subtitle: '12 animated Twitch emotes',
              price_usd: 10,
              addon_price_usd: 7,
              discount_badge: 'Save 30%',
              url: 'https://streammochi.com/emotes/clover',
              reason: 'Handmade matching emotes',
            },
          ],
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const updated = await putRes.json();
    assert.equal(updated.resolved.addons.length, 1);
    assert.equal(updated.resolved.addons[0].title, 'Clover Matching Emote Pack');

    // 4. Confirm rebuilt product HTML renders the manual add-on and robots disallows /admin/
    const html = fs.readFileSync(path.join(tmp, 'dist', 'p', 'clover', 'index.html'), 'utf8');
    assert.equal(html.includes('Custom Clover VIP Add-ons'), true);
    assert.equal(html.includes('Clover Matching Emote Pack'), true);
    assert.equal(html.includes('$7.00'), true);
    const robots = fs.readFileSync(path.join(tmp, 'dist', 'robots.txt'), 'utf8');
    assert.equal(robots.includes('Disallow: /admin/'), true);
    const sitemap = fs.readFileSync(path.join(tmp, 'dist', 'sitemap.xml'), 'utf8');
    assert.equal(sitemap.includes('/admin/'), false);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
