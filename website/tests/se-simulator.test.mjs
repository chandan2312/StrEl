import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  signPreviewToken,
  verifyPreviewToken,
  minifyWidgetHtml,
  minifyWidgetCss,
  minifyWidgetJs,
  extractFieldsAndDefaults,
  buildProtectedRuntimePayload,
  buildUniversalSeWidgetShellHtml,
} from '../scripts/lib/seWidgetRuntime.mjs';
import { createStreamMochiServer } from '../scripts/serve.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('seWidgetRuntime minifies cleanly (preserving URLs/templates) and validates short-lived HMAC preview tokens', () => {
  assert.equal(minifyWidgetHtml('<!-- secret note --><div>  Hello  </div>'), '<div>  Hello  </div>');
  assert.equal(
    minifyWidgetCss('/* comment */ .box { color: #fff; background: url("https://cdn.streamochi.com/a.png"); }'),
    '.box{color:#fff;background:url("https://cdn.streamochi.com/a.png")}',
  );
  const jsOut = minifyWidgetJs(`
    // internal creator note
    const url = "https://cdn.streamochi.com/file.png";
    /* block
       comment */
    const msg = \`Hello \${url} // keep inside template\`;
    console.log(msg);
  `);
  assert.doesNotMatch(jsOut, /internal creator note/);
  assert.doesNotMatch(jsOut, /block/);
  assert.match(jsOut, /https:\/\/cdn\.streamochi\.com\/file\.png/);
  assert.match(jsOut, /\/\/ keep inside template/);

  const tok = signPreviewToken('clover', 'secret-key-xyz', 60);
  assert.equal(verifyPreviewToken(tok, 'clover', 'secret-key-xyz'), true);
  assert.equal(verifyPreviewToken(tok, 'boonya', 'secret-key-xyz'), false);
  assert.equal(verifyPreviewToken(tok, 'clover', 'wrong-secret'), false);
  assert.equal(verifyPreviewToken('1.bad', 'clover', 'secret-key-xyz'), false);

  const extracted = extractFieldsAndDefaults(
    {
      title: { type: 'text', label: 'Title', group: 'Header', value: 'Default' },
      accent: { type: 'colorpicker', label: 'Accent', group: 'Colors', value: '#ff6e8e' },
      internal: { type: 'hidden', label: 'Hidden', value: 'x' },
    },
    { title: 'Overridden From Data' },
  );
  assert.equal(extracted.defaults.title, 'Overridden From Data');
  assert.equal(extracted.defaults.accent, '#ff6e8e');
  assert.deepEqual(extracted.groups, ['Header', 'Colors']);

  const shell = buildUniversalSeWidgetShellHtml({ slug: 'clover', name: 'Clover' }, { previewToken: tok, fieldCount: 3 });
  assert.match(shell, /sandbox="allow-scripts"/);
  assert.doesNotMatch(shell, /allow-same-origin/);
  assert.match(shell, /new MessageChannel\(\)/);
  assert.match(shell, /STREAMOCHI PREVIEW/);
  assert.match(shell, /Fullscreen/);
});

test('POST /api/publish-product stores SE widget pack privately and serves tokenized runtime with anti-theft guards', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'streamochi-se-sim-'));
  fs.mkdirSync(path.join(tmp, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'site.config.json'), path.join(tmp, 'site.config.json'));

  const mem = new Map();
  const server = createStreamMochiServer({
    rootDir: tmp,
    publishToken: 'se-tok-1',
    downloadSecret: 'se-dl-secret-1',
    vpsMediaProcessing: false,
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
    const boundary = '----StreamochiSePack';
    const parts = [
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` +
          JSON.stringify({ name: 'Mochi Chat Widget', price_usd: 9.99, description: 'Cozy SE chat box widget' }) +
          `\r\n`,
      ),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_html"\r\nContent-Type: text/html\r\n\r\n<!-- PRIVATE COMMENT --><div id="box">{{greeting}}</div>\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_css"\r\nContent-Type: text/css\r\n\r\n/* SECRET CSS */ #box { color: {{accent}}; }\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_js"\r\nContent-Type: text/javascript\r\n\r\n// SECRET AUTHOR COMMENT\nwindow.addEventListener("onWidgetLoad", () => {});\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_fields"\r\nContent-Type: application/json\r\n\r\n` + JSON.stringify({
        greeting: { type: 'text', label: 'Greeting', group: 'Copy', value: 'Hello Chat!' },
        accent: { type: 'colorpicker', label: 'Accent Color', group: 'Theme', value: '#ff6e8e' },
      }) + `\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_data"\r\nContent-Type: application/json\r\n\r\n` + JSON.stringify({ greeting: 'Welcome Cozy Friends!' }) + `\r\n`),
      Buffer.from(`--${boundary}--\r\n`),
    ];

    const pubRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer se-tok-1', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat(parts),
    });
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.has_se_widget, true);
    assert.equal(pub.se_field_count, 2);

    // Raw files NEVER leaked into /public or /dist
    assert.equal(fs.existsSync(path.join(tmp, 'private_assets', 'mochi-chat-widget', 'se_widget.json')), true);
    assert.equal(fs.existsSync(path.join(tmp, 'public', 'p', 'mochi-chat-widget', 'se_widget.json')), false);

    // demo.html returns tokenized Universal SE Shell with Cache-Control: no-store
    const demoRes = await fetch(`${base}/p/mochi-chat-widget/demo.html`);
    assert.equal(demoRes.status, 200);
    assert.match(demoRes.headers.get('cache-control') || '', /no-store/);
    const shell = await demoRes.text();
    const tokenMatch = shell.match(/\/api\/simulator\/mochi-chat-widget\/runtime\?token=([0-9]+\.[A-Za-z0-9_-]+)/);
    assert.ok(tokenMatch, 'Expected signed runtime token URL inside shell');
    const tok = tokenMatch[1];

    // Missing token -> 403
    assert.equal((await fetch(`${base}/api/simulator/mochi-chat-widget/runtime`)).status, 403);
    // Cross-site request -> 403
    assert.equal(
      (await fetch(`${base}/api/simulator/mochi-chat-widget/runtime?token=${tok}`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status,
      403,
    );
    // Valid token -> 200 with minified/comment-stripped bundle and bootNonce
    const rtRes = await fetch(`${base}/api/simulator/mochi-chat-widget/runtime?token=${tok}`);
    assert.equal(rtRes.status, 200);
    assert.match(rtRes.headers.get('cache-control') || '', /no-store/);
    assert.equal(rtRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(rtRes.headers.get('x-runtime-cache'), 'MISS');
    const rt = await rtRes.json();
    assert.equal(rt.protected, true);
    assert.equal(rt.defaults.greeting, 'Welcome Cozy Friends!');
    assert.doesNotMatch(rt.html, /PRIVATE COMMENT/);
    assert.doesNotMatch(rt.css, /SECRET CSS/);
    assert.doesNotMatch(rt.js, /SECRET AUTHOR COMMENT/);
    assert.ok(rt.bootNonce && rt.bootNonce.length >= 16);

    // Second request hits compiled in-memory cache while still rotating bootNonce
    const rtRes2 = await fetch(`${base}/api/simulator/mochi-chat-widget/runtime?token=${tok}`);
    assert.equal(rtRes2.status, 200);
    assert.equal(rtRes2.headers.get('x-runtime-cache'), 'HIT');
    const rt2 = await rtRes2.json();
    assert.ok(rt2.bootNonce && rt2.bootNonce !== rt.bootNonce);
    assert.equal(rt2.html, rt.html);

    // Re-publishing updates the widget and invalidates the cached runtime immediately
    const updateParts = [
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n` +
          JSON.stringify({ slug: 'mochi-chat-widget', name: 'Mochi Chat Widget', price_usd: 9.99 }) +
          `\r\n`,
      ),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="widget_html"\r\nContent-Type: text/html\r\n\r\n<div id="box">UPDATED</div>\r\n`),
      Buffer.from(`--${boundary}--\r\n`),
    ];
    const updRes = await fetch(`${base}/api/publish-product`, {
      method: 'POST',
      headers: { Authorization: 'Bearer se-tok-1', 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat(updateParts),
    });
    assert.equal(updRes.status, 200);

    const rtRes3 = await fetch(`${base}/api/simulator/mochi-chat-widget/runtime?token=${tok}`);
    assert.equal(rtRes3.status, 200);
    assert.equal(rtRes3.headers.get('x-runtime-cache'), 'MISS');
    const rt3 = await rtRes3.json();
    assert.match(rt3.html, /UPDATED/);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
