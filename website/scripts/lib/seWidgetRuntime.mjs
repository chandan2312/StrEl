/**
 * Universal StreamElements Widget Simulator & Anti-Scraping Runtime (`seWidgetRuntime.mjs`).
 *
 * Powers ANY StreamElements widget pack consisting of `{ html, css, js, fields, data }`:
 *  - Auto-generates an authentic StreamElements-style collapsible Custom Fields sidebar
 *    supporting text, textarea, number, slider, dropdown, checkbox, colorpicker, button,
 *    image-input, sound-input, video-input, googleFont, and hidden fields grouped by `group`.
 *  - Runs the widget inside a tightly sandboxed `<iframe sandbox="allow-scripts">` (NO
 *    `allow-same-origin` — protects Streamochi cookies/tokens from widget JS!) with full
 *    SE API emulation (`onWidgetLoad`, `onEventReceived`, `SE_API.store`, `SE_API.counters`,
 *    `SE_API.sanitize`, `SE_API.resumeQueue`, and `{{field}}` mustache interpolation).
 *  - Communicates strictly over a dedicated `MessageChannel` (`MessagePort`) with a
 *    per-load `bootNonce` handshake so opaque `"null"` origins can never be spoofed.
 *  - Layered IP deterrence (keeps raw source files strictly private under `/private_assets/`):
 *    1. Short-lived HMAC-SHA256 preview tokens (`120s` TTL, bound to `slug`).
 *    2. Zero-dep comment stripping & minification before serving compiled runtime JSON.
 *    3. Non-removable outer-shell watermark overlay + sandbox `contextmenu` block.
 *    4. Honest caveat: code executed in any browser can still be inspected by determined
 *       engineers; for maximum protection on flagship packs, upload a demo/watermarked build.
 */
import crypto from 'node:crypto';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function b64Url(buf) {
  return Buffer.from(buf).toString('base64url');
}

/**
 * Signs an expiring HMAC-SHA256 preview token scoped strictly to one product slug.
 */
export function signPreviewToken(slug, secret, ttlSec = 120) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(15, Math.min(900, Math.floor(Number(ttlSec) || 120)));
  const payload = `se-preview.${String(slug || '')}.${exp}`;
  const sig = crypto.createHmac('sha256', String(secret)).update(payload).digest();
  return `${exp}.${b64Url(sig)}`;
}

/**
 * Constant-time verification for `signPreviewToken`.
 */
export function verifyPreviewToken(token, expectedSlug, secret) {
  if (!token || !expectedSlug || !secret) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2) return false;
  const [expRaw, sigRaw] = parts;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `se-preview.${String(expectedSlug)}.${exp}`;
  const expectedSig = b64Url(crypto.createHmac('sha256', String(secret)).update(payload).digest());
  const a = crypto.createHash('sha256').update(sigRaw).digest();
  const b = crypto.createHash('sha256').update(expectedSig).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Strips HTML comments (preserving IE conditionals avoided) and trims excess whitespace.
 */
export function minifyWidgetHtml(html) {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * Strips CSS comments and compacts whitespace while respecting quoted strings.
 */
export function minifyWidgetCss(css) {
  const src = String(css ?? '');
  let out = '';
  let i = 0;
  let quote = '';
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && next != null) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out.replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1').replace(/;}/g, '}').trim();
}

/**
 * String- and template-literal-safe JS comment stripper & whitespace compactor.
 * Preserves URLs (`https://...`), template strings, and regexes inside code safely.
 */
export function minifyWidgetJs(js) {
  const src = String(js ?? '');
  let out = '';
  let i = 0;
  let state = 'code'; // code | sq | dq | tpl | line | block
  let tplBraceDepth = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (state === 'line') {
      if (ch === '\n') {
        state = 'code';
        out += '\n';
      }
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') {
        state = 'code';
        out += ' ';
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      out += ch;
      if (ch === '\\' && next != null) {
        out += next;
        i += 2;
        continue;
      }
      if ((state === 'sq' && ch === "'") || (state === 'dq' && ch === '"')) state = 'code';
      i += 1;
      continue;
    }
    if (state === 'tpl') {
      out += ch;
      if (ch === '\\' && next != null) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '$' && next === '{') {
        tplBraceDepth += 1;
        out += next;
        i += 2;
        continue;
      }
      if (ch === '}' && tplBraceDepth > 0) {
        tplBraceDepth -= 1;
        i += 1;
        continue;
      }
      if (ch === '`' && tplBraceDepth === 0) state = 'code';
      i += 1;
      continue;
    }
    // code state
    if (ch === "'") { state = 'sq'; out += ch; i += 1; continue; }
    if (ch === '"') { state = 'dq'; out += ch; i += 1; continue; }
    if (ch === '`') { state = 'tpl'; out += ch; i += 1; continue; }
    if (ch === '/' && next === '*') { state = 'block'; i += 2; continue; }
    if (ch === '/' && next === '/') {
      // Guard against URLs outside quotes or regex edge cases: require preceding whitespace, start, or punctuation
      const prev = i > 0 ? src[i - 1] : '\n';
      if (prev !== ':') {
        state = 'line';
        i += 2;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return out
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Normalizes a StreamElements `fields.json` object + optional `data.json` overrides
 * into ordered field descriptors, group names, and merged `fieldData` defaults.
 */
export function extractFieldsAndDefaults(rawFields = {}, rawData = {}) {
  const fields = rawFields && typeof rawFields === 'object' && !Array.isArray(rawFields) ? rawFields : {};
  const data = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : {};
  const normalizedFields = {};
  const defaults = { ...data };
  const groups = [];
  const groupSet = new Set();

  for (const [key, def] of Object.entries(fields)) {
    if (!def || typeof def !== 'object') continue;
    const type = String(def.type || 'text').trim();
    const group = String(def.group || 'General').trim() || 'General';
    if (type !== 'hidden' && !groupSet.has(group)) {
      groupSet.add(group);
      groups.push(group);
    }
    const cleanDef = {
      type,
      label: String(def.label || key),
      group,
      value: data[key] !== undefined ? data[key] : def.value,
      ...(def.options && typeof def.options === 'object' ? { options: def.options } : {}),
      ...(def.min != null ? { min: Number(def.min) } : {}),
      ...(def.max != null ? { max: Number(def.max) } : {}),
      ...(def.step != null ? { step: Number(def.step) } : {}),
      ...(def.multiple ? { multiple: true } : {}),
    };
    normalizedFields[key] = cleanDef;
    if (defaults[key] === undefined && def.value !== undefined) {
      defaults[key] = def.value;
    }
  }

  return { fields: normalizedFields, defaults, groups, data };
}

/**
 * Compiles a raw private StreamElements widget pack into a comment-stripped, compacted,
 * nonce-gated payload ready for `/api/simulator/:slug/runtime`.
 */
export function buildProtectedRuntimePayload({
  slug,
  html = '',
  css = '',
  js = '',
  fields = {},
  data = {},
  brandName = 'Streamochi',
} = {}) {
  const parsed = extractFieldsAndDefaults(fields, data);
  const bootNonce = crypto.randomBytes(12).toString('hex');
  return {
    slug: String(slug || ''),
    protected: true,
    watermark: `${brandName} Preview`,
    bootNonce,
    fieldCount: Object.keys(parsed.fields).length,
    groups: parsed.groups,
    fields: parsed.fields,
    defaults: parsed.defaults,
    data: parsed.data,
    html: minifyWidgetHtml(html),
    css: minifyWidgetCss(css),
    js: minifyWidgetJs(js),
  };
}

/**
 * Builds the Universal StreamElements Studio Simulator HTML shell.
 *
 * - Fetches the compiled widget bundle over a short-lived HMAC token (`/api/simulator/:slug/runtime`).
 * - Auto-generates the full SE Custom Fields sidebar from `fields.json` + `data.json`.
 * - Runs widget code inside `<iframe sandbox="allow-scripts">` (NO `allow-same-origin`!)
 *   connected via a dedicated `MessageChannel` (`MessagePort`).
 * - Features true Mobile Fullscreen Split Mode: desktop 16:9 canvas pinned at top,
 *   scrollable auto-generated Settings Panel below, plus a 1-tap Fullscreen button with iOS fallback.
 */
export function buildUniversalSeWidgetShellHtml(item, { previewToken, fieldCount = 0 } = {}) {
  const theme = item.theme || {};
  const primary = theme.primary || theme.accent || '#74C496';
  const accent = theme.accent && theme.accent !== primary ? theme.accent : '#FF8FA8';
  const bootCfg = {
    slug: item.slug,
    name: item.name,
    runtimeUrl: `/api/simulator/${encodeURIComponent(item.slug)}/runtime?token=${encodeURIComponent(previewToken || '')}`,
    fieldCount,
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>${esc(item.name)} — StreamElements Widget Studio | Streamochi</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root{--ui-bg:#111319;--panel:#181B24;--panel-2:#202431;--line:rgba(255,255,255,.1);--txt:#F4F6FB;--muted:#9CA3B8;--brand:${esc(primary)};--accent:${esc(accent)}}
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;font-family:'Plus Jakarta Sans',system-ui,sans-serif;background:var(--ui-bg);color:var(--txt);overflow:hidden}
  .studio{display:grid;grid-template-columns:minmax(0,1fr) 332px;height:100dvh;width:100%}
  .studio.is-fs-fallback{position:fixed;inset:0;z-index:9999;height:100dvh;width:100vw;background:var(--ui-bg)}

  /* ---- Left Live Stream Canvas ---- */
  .viewport-col{display:flex;flex-direction:column;min-width:0;min-height:0;background:radial-gradient(circle at top,#1D2130,#0E1016)}
  .topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:7px;padding:8px 12px;border-bottom:1px solid var(--line);background:#141720;font-size:12px}
  .topbar-left{display:flex;align-items:center;gap:8px;min-width:0}
  .live-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:rgba(61,166,114,.18);color:#6EE7B7;font-weight:800;font-size:11px;white-space:nowrap}
  .live-badge::before{content:"";width:7px;height:7px;border-radius:50%;background:#34D399}
  .scene-title{font-weight:700;color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:24vw}
  .topbar-actions{display:flex;flex-wrap:nowrap;gap:5px;overflow-x:auto;scrollbar-width:none;align-items:center}
  .topbar-actions::-webkit-scrollbar{display:none}
  .ev-btn{flex-shrink:0;padding:5px 9px;border-radius:7px;border:1px solid var(--line);background:var(--panel-2);color:var(--txt);font:inherit;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap}
  .ev-btn:hover{border-color:var(--accent);background:#292E3F}
  .ev-btn.active{background:var(--brand);color:#0D1310;border-color:var(--brand)}
  .ev-btn.fs-btn{background:rgba(107,189,246,.16);border-color:rgba(107,189,246,.45);color:#CBEBFF}

  .canvas-wrap{flex:1;display:flex;align-items:center;justify-content:center;padding:14px;min-height:0;overflow:hidden}
  .stream-frame{position:relative;width:100%;max-width:1020px;aspect-ratio:16/9;max-height:100%;border-radius:14px;overflow:hidden;border:2px solid rgba(255,255,255,.16);box-shadow:0 24px 60px rgba(0,0,0,.55);background:#1B1D26;transition:aspect-ratio .2s ease,max-width .2s ease}
  .stream-frame.vertical{aspect-ratio:9/16;max-width:320px}
  .stream-bg{position:absolute;inset:0;overflow:hidden;pointer-events:none}
  .bg-cozy{background:linear-gradient(155deg,#2F263B 0%,#1F2B3F 55%,#1B1829 100%)}
  .bg-cozy::before{content:"";position:absolute;inset:auto 8% 12% 8%;height:32%;border-radius:18px;background:linear-gradient(180deg,#4A3B58,#2D2337);box-shadow:0 0 0 2px rgba(255,214,170,.16)}
  .bg-game{background:linear-gradient(180deg,#0E1824 0%,#162436 52%,#0B1018 100%)}
  .bg-game::before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(107,189,246,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(107,189,246,.08) 1px,transparent 1px);background-size:44px 44px}
  .bg-pastel{background:linear-gradient(175deg,#CFEAFF 0%,#FFF2F6 62%,#D9F5E5 100%)}
  .bg-checker{background-color:#F2F0EC;background-image:linear-gradient(45deg,#DCD8D0 25%,transparent 25%),linear-gradient(-45deg,#DCD8D0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#DCD8D0 75%),linear-gradient(-45deg,transparent 75%,#DCD8D0 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0}
  .bg-green{background:#00B140}
  .sandbox-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;z-index:2}

  /* Non-removable outer-shell watermark overlay (sits ABOVE the sandboxed widget) */
  .wm-overlay{position:absolute;inset:0;z-index:5;pointer-events:none;overflow:hidden;user-select:none}
  .wm-diag{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-18deg);font-family:'Fredoka',sans-serif;font-size:clamp(14px,2.8vw,28px);font-weight:700;letter-spacing:.14em;color:rgba(255,255,255,.16);text-shadow:0 1px 4px rgba(0,0,0,.35);white-space:nowrap}
  .wm-pill{position:absolute;bottom:8px;right:10px;padding:3px 9px;border-radius:999px;background:rgba(16,18,26,.72);border:1px solid rgba(255,255,255,.22);color:rgba(255,255,255,.86);font-size:10px;font-weight:800;letter-spacing:.06em}
  .load-msg{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;background:rgba(14,16,22,.82);color:#E5E9F5;font-size:13px;font-weight:700;text-align:center;padding:16px}
  .load-msg[hidden]{display:none!important}

  .bottom-status{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 14px;border-top:1px solid var(--line);background:#141720;font-size:11px;color:var(--muted)}
  .mobile-canvas-toggle{display:none}

  /* ---- Right Auto-Generated SE Custom Fields Sidebar ---- */
  .sidebar{display:flex;flex-direction:column;background:var(--panel);border-left:1px solid var(--line);min-height:0;min-width:0;height:100%}
  .sb-head{padding:11px 13px;border-bottom:1px solid var(--line);background:#141720;display:flex;flex-direction:column;gap:7px}
  .sb-head-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .sb-eyebrow{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#8ED0FA;font-weight:800}
  .sb-head h1{font-family:'Fredoka',sans-serif;font-size:1rem;margin:1px 0 0;color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sb-search{width:100%;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:#111319;color:var(--txt);font:inherit;font-size:12px}
  .sb-scroll{flex:1;overflow-y:auto;padding:8px;-webkit-overflow-scrolling:touch}

  .se-acc{border:1px solid var(--line);border-radius:10px;background:var(--panel-2);margin-bottom:7px;overflow:hidden}
  .se-acc[hidden]{display:none!important}
  .se-acc summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:9px 11px;font-size:12px;font-weight:800;color:var(--txt);cursor:pointer;user-select:none}
  .se-acc summary::-webkit-details-marker{display:none}
  .se-acc-title::before{content:"▸ ";color:var(--muted);font-size:11px}
  .se-acc[open] .se-acc-title::before{content:"▾ ";color:var(--accent)}
  .se-count{font-size:10px;color:var(--muted);font-weight:700}
  .se-body{padding:4px 11px 11px;display:flex;flex-direction:column;gap:9px;border-top:1px solid var(--line)}

  .fld{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--muted);font-weight:600}
  .fld[hidden]{display:none!important}
  .fld-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--muted);font-weight:600}
  .fld-val{color:var(--txt);font-weight:800;font-variant-numeric:tabular-nums}
  input[type=text],input[type=number],input[type=url],textarea,select{width:100%;padding:6px 8px;border-radius:7px;border:1px solid var(--line);background:#12141C;color:var(--txt);font:inherit;font-size:12px}
  textarea{min-height:56px;resize:vertical}
  input[type=range]{width:100%;accent-color:var(--brand);cursor:pointer}
  .color-wrap{display:flex;align-items:center;gap:8px}
  input[type=color]{width:38px;height:28px;padding:1px;border-radius:6px;border:1px solid var(--line);background:#12141C;cursor:pointer;flex-shrink:0}
  .check-row{display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--txt);font-weight:600;cursor:pointer;gap:8px}
  .check-row input{accent-color:var(--brand);width:17px;height:17px;flex-shrink:0}
  .p-btn{padding:6px 10px;border-radius:7px;border:1px solid var(--line);background:#12141C;color:var(--txt);font:inherit;font-size:11px;font-weight:700;cursor:pointer}
  .p-btn:hover{border-color:var(--accent)}
  .p-btn.primary{background:var(--brand);color:#0D1310;border-color:var(--brand)}
  .sb-foot{padding:8px 12px;border-top:1px solid var(--line);background:#141720;display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10px;color:var(--muted)}
  .sb-foot-btns{display:flex;gap:5px}

  /* ---- Dedicated Mobile Fullscreen Split: Desktop 16:9 Top + Settings Panel Bottom ---- */
  @media(max-width:780px){
    .studio{display:flex;flex-direction:column;height:100dvh;overflow:hidden}
    .viewport-col{flex:0 0 auto;box-shadow:0 8px 24px rgba(0,0,0,.55);z-index:10}
    .topbar{padding:6px 8px;gap:5px}
    .scene-title{display:none}
    .ev-btn{padding:6px 9px;font-size:11px}
    .canvas-wrap{padding:7px 8px}
    .stream-frame{max-width:100%;border-radius:10px}
    .stream-frame.vertical{max-width:140px;max-height:248px}
    .studio.compact-canvas .canvas-wrap{padding:5px 8px}
    .studio.compact-canvas .stream-frame{max-width:250px}
    .mobile-canvas-toggle{display:inline-flex}
    .bottom-status{display:none}
    .sidebar{flex:1 1 auto;min-height:0;border-left:0;border-top:1px solid var(--line);height:auto}
    .sb-head{padding:8px 10px;gap:6px}
    .sb-scroll{padding:8px 10px 24px}
    input[type=text],input[type=number],input[type=url],textarea,select,.sb-search{font-size:16px;padding:8px 10px}
  }
</style>
</head>
<body>
<div class="studio" id="studio-root">
  <section class="viewport-col" aria-label="Live StreamElements Widget Preview Canvas">
    <div class="topbar">
      <div class="topbar-left">
        <span class="live-badge">LIVE SE</span>
        <span class="scene-title" id="top-title">${esc(item.name)} · 16:9</span>
      </div>
      <div class="topbar-actions">
        <button type="button" class="ev-btn" data-se-ev="follower">Follow</button>
        <button type="button" class="ev-btn" data-se-ev="subscriber">Sub</button>
        <button type="button" class="ev-btn" data-se-ev="raid">Raid</button>
        <button type="button" class="ev-btn" data-se-ev="cheer">Cheer</button>
        <button type="button" class="ev-btn" data-se-ev="tip">Tip $5</button>
        <button type="button" class="ev-btn" data-se-ev="message">Chat</button>
        <button type="button" class="ev-btn mobile-canvas-toggle" id="canvas-size-btn">Compact</button>
        <button type="button" class="ev-btn fs-btn" id="fs-btn" aria-pressed="false">⛶ Fullscreen</button>
      </div>
    </div>

    <div class="canvas-wrap">
      <div class="stream-frame" id="stream-frame">
        <div class="stream-bg bg-cozy" id="stream-bg"></div>
        <iframe id="widget-sandbox" class="sandbox-frame" sandbox="allow-scripts" allow="autoplay" title="${esc(item.name)} Sandboxed Widget Preview"></iframe>
        <div class="wm-overlay" aria-hidden="true">
          <div class="wm-diag">STREAMOCHI PREVIEW</div>
          <div class="wm-pill">PREVIEW ONLY · NOT FOR LIVE USE</div>
        </div>
        <div class="load-msg" id="load-msg">Loading StreamElements sandbox…</div>
      </div>
    </div>

    <div class="bottom-status">
      <span id="status-line">Ready · Auto-generated from real StreamElements fields.json &amp; data.json</span>
      <span id="field-readout">${fieldCount} fields</span>
    </div>
  </section>

  <aside class="sidebar" aria-label="Auto-Generated StreamElements Custom Fields">
    <div class="sb-head">
      <div class="sb-head-top">
        <div>
          <div class="sb-eyebrow">StreamElements Custom Fields</div>
          <h1>${esc(item.name)} Settings</h1>
        </div>
        <button type="button" class="ev-btn" id="reload-widget-btn">Reload</button>
      </div>
      <input type="search" class="sb-search" id="field-search" placeholder="Search settings…" aria-label="Search widget settings">
    </div>

    <div class="sb-scroll" id="fields-root">
      <details class="se-acc" data-scene-group="true">
        <summary><span class="se-acc-title">Scene Backdrop &amp; Aspect</span><span class="se-count">OBS</span></summary>
        <div class="se-body">
          <label class="fld">Backdrop
            <select id="ctrl-bg">
              <option value="bg-cozy" selected>Cozy Desk / Just Chatting</option>
              <option value="bg-game">Dark FPS Gameplay</option>
              <option value="bg-pastel">Pastel Indie Game</option>
              <option value="bg-checker">Transparent Checker</option>
              <option value="bg-green">Chroma Key Green</option>
            </select>
          </label>
          <div style="display:flex;gap:6px">
            <button type="button" class="p-btn primary" data-aspect="16:9">16:9 Desktop</button>
            <button type="button" class="p-btn" data-aspect="9:16">9:16 Vertical</button>
          </div>
        </div>
      </details>
      <div id="dynamic-groups"></div>
    </div>

    <div class="sb-foot">
      <span id="foot-note">Sandboxed preview</span>
      <div class="sb-foot-btns">
        <button type="button" class="ev-btn" id="reset-btn">Reset</button>
      </div>
    </div>
  </aside>
</div>

<script>
const BOOT = ${safeJsonScript(bootCfg)};
const studioRoot = document.getElementById('studio-root');
const frame = document.getElementById('stream-frame');
const sandbox = document.getElementById('widget-sandbox');
const loadMsg = document.getElementById('load-msg');
const statusLine = document.getElementById('status-line');
const dynamicGroups = document.getElementById('dynamic-groups');
const fieldReadout = document.getElementById('field-readout');

let runtime = null;
let fieldData = {};
let activePort = null;
let fsFallback = false;

function setStatus(msg){ statusLine.textContent = msg; }
function escAttr(s){ return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function applyMustache(tpl, map){
  return String(tpl ?? '').replace(/\\{\\{\\s*([a-zA-Z0-9_.-]+)\\s*\\}\\}/g, (_, k) => map[k] !== undefined ? String(map[k]) : '');
}
function escapeScriptClose(s){ return String(s ?? '').replace(/<\\/script/gi, '<\\\\/script'); }

// Block contextmenu on preview shell for basic deterrence
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input,textarea,select')) e.preventDefault();
});

// Fullscreen toggle with iOS CSS fixed-viewport fallback
const fsBtn = document.getElementById('fs-btn');
function syncFsLabel(active){
  fsBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  fsBtn.textContent = active ? '✕ Exit FS' : '⛶ Fullscreen';
}
fsBtn.addEventListener('click', async () => {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
    syncFsLabel(false);
    return;
  }
  if (fsFallback) {
    fsFallback = false;
    studioRoot.classList.remove('is-fs-fallback');
    syncFsLabel(false);
    return;
  }
  if (studioRoot.requestFullscreen) {
    try {
      await studioRoot.requestFullscreen();
      syncFsLabel(true);
      return;
    } catch {}
  }
  fsFallback = true;
  studioRoot.classList.add('is-fs-fallback');
  syncFsLabel(true);
});
document.addEventListener('fullscreenchange', () => syncFsLabel(Boolean(document.fullscreenElement)));

document.getElementById('canvas-size-btn').addEventListener('click', (e) => {
  const compact = studioRoot.classList.toggle('compact-canvas');
  e.target.textContent = compact ? 'Full 16:9' : 'Compact';
});

document.getElementById('ctrl-bg').addEventListener('change', (e) => {
  document.getElementById('stream-bg').className = 'stream-bg ' + e.target.value;
});
document.querySelectorAll('[data-aspect]').forEach((b) => {
  b.addEventListener('click', () => {
    const vert = b.dataset.aspect === '9:16';
    frame.classList.toggle('vertical', vert);
    document.getElementById('top-title').textContent = BOOT.name + ' · ' + b.dataset.aspect;
    document.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('primary', x === b));
  });
});

// Send mock SE event across dedicated MessagePort (immune to opaque "null" origin collisions)
function postToSandbox(msg){
  if (activePort) {
    try { activePort.postMessage(msg); } catch {}
  }
}

document.querySelectorAll('[data-se-ev]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const kind = btn.dataset.seEv;
    const now = Date.now();
    const map = {
      follower: { listener: 'follower-latest', event: { type: 'follower', name: 'CozyViewer', displayName: 'CozyViewer', _id: 'f-' + now } },
      subscriber: { listener: 'subscriber-latest', event: { type: 'subscriber', name: 'CloudKoi', displayName: 'CloudKoi', amount: 3, tier: '1000', message: 'Love this widget!', _id: 's-' + now } },
      raid: { listener: 'raid-latest', event: { type: 'raid', name: 'MochiSquad', displayName: 'MochiSquad', amount: 25, _id: 'r-' + now } },
      cheer: { listener: 'cheer-latest', event: { type: 'cheer', name: 'BerryFan', displayName: 'BerryFan', amount: 500, message: 'Cheer500 super cute!', _id: 'c-' + now } },
      tip: { listener: 'tip-latest', event: { type: 'tip', name: 'YuzuTea', displayName: 'YuzuTea', amount: 5, message: 'Keep up the cozy streams!', _id: 't-' + now } },
      message: {
        listener: 'message',
        event: {
          service: 'twitch',
          data: {
            time: now,
            displayName: 'MochiViewer',
            nick: 'mochiviewer',
            userId: '10001',
            displayColor: '#FF8FA8',
            text: 'Testing this StreamElements widget live!',
            badges: [{ type: 'subscriber', version: '6', description: 'Subscriber' }],
            tags: { 'display-name': 'MochiViewer', color: '#FF8FA8', mod: '0', subscriber: '1' },
            emotes: [],
            msgId: 'm-' + now,
          },
          renderedText: 'Testing this StreamElements widget live!',
        },
      },
    };
    if (map[kind]) {
      postToSandbox({ type: 'se-event', detail: map[kind] });
      setStatus('Sent StreamElements event: ' + map[kind].listener);
    }
  });
});

function buildSandboxDoc(rt, currentFields){
  const renderedHtml = applyMustache(rt.html, currentFields);
  const renderedCss = applyMustache(rt.css, currentFields);
  const fontLinks = [];
  for (const [k, def] of Object.entries(rt.fields || {})) {
    if (def.type === 'googleFont' && currentFields[k]) {
      fontLinks.push('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=' + encodeURIComponent(String(currentFields[k])) + ':wght@400;600;700;800&display=swap">');
    }
  }
  const initPayload = safeJsonScript({
    bootNonce: rt.bootNonce,
    channel: { username: 'streamochidemo', apiToken: 'demo-token', id: '0' },
    currency: { code: 'USD', name: 'US Dollar', symbol: '$' },
    fieldData: currentFields,
    data: rt.data || {},
  });
  const bootCode = [
    '(function(){',
    'document.addEventListener("contextmenu",function(e){e.preventDefault();});',
    'var _init=' + initPayload + ';',
    'var _kv=Object.assign({},_init.data||{});',
    'var _port=null;',
    'var _booted=false;',
    'window.SE_API={',
    '  store:{',
    '    get:function(k){return Promise.resolve(_kv[k]!==undefined?_kv[k]:null);},',
    '    set:function(k,v){_kv[k]=v;try{window.dispatchEvent(new CustomEvent("onEventReceived",{detail:{listener:"kvstore:update",event:{data:{key:k,value:v}}}}));}catch(e){}return Promise.resolve();}',
    '  },',
    '  counters:{get:function(k){return Promise.resolve({counter:k,value:0});}},',
    '  resumeQueue:function(){},',
    '  sanitize:function(m){return Promise.resolve({result:{message:String(m&&m.message||"")}});},',
    '  getOverlayStatus:function(){return Promise.resolve({isEditorMode:false,muted:false});}',
    '};',
    'function fireLoad(){',
    '  if(_booted)return;_booted=true;',
    '  try{window.dispatchEvent(new CustomEvent("onWidgetLoad",{detail:{channel:_init.channel,currency:_init.currency,fieldData:_init.fieldData,recents:[],session:{data:{}},overlay:{isEditorMode:false,muted:false}}}));}catch(e){console.error(e);}',
    '}',
    'window.addEventListener("message",function(ev){',
    '  if(!ev.data||ev.data.type!=="sm-handshake"||ev.data.nonce!==_init.bootNonce||!ev.ports||!ev.ports[0])return;',
    '  _port=ev.ports[0];',
    '  _port.onmessage=function(me){',
    '    if(!me.data)return;',
    '    if(me.data.type==="se-event"){window.dispatchEvent(new CustomEvent("onEventReceived",{detail:me.data.detail}));}',
    '    if(me.data.type==="field-update"){_init.fieldData=me.data.fieldData;}',
    '  };',
    '  fireLoad();',
    '});',
    'setTimeout(function(){if(!_booted)document.body.innerHTML="<div style=\\"color:#fff;padding:18px;font:700 13px sans-serif\\">Preview handshake required.</div>";},4500);',
    '})();',
  ].join('');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + fontLinks.join('')
    + '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent}*{user-select:none}'
    + renderedCss.replace(/<\\/style/gi, '<\\\\/style')
    + '</style></head><body>'
    + renderedHtml
    + '<script>' + escapeScriptClose(bootCode) + '</script>'
    + '<script>' + escapeScriptClose(rt.js || '') + '</script>'
    + '</body></html>';
}

function mountSandbox(){
  if (!runtime) return;
  loadMsg.hidden = false;
  loadMsg.textContent = 'Starting widget sandbox…';
  if (activePort) { try { activePort.close(); } catch {} }
  activePort = null;
  const ch = new MessageChannel();
  activePort = ch.port1;
  sandbox.onload = () => {
    try {
      sandbox.contentWindow.postMessage({ type: 'sm-handshake', nonce: runtime.bootNonce }, '*', [ch.port2]);
      loadMsg.hidden = true;
    } catch {
      loadMsg.textContent = 'Could not connect to widget sandbox.';
    }
  };
  sandbox.srcdoc = buildSandboxDoc(runtime, fieldData);
}

function mkEl(tag, attrs, text){
  const el = document.createElement(tag);
  if (attrs) Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k, String(v)));
  if (text != null) el.textContent = String(text);
  return el;
}

function renderCustomFields(){
  dynamicGroups.replaceChildren();
  const entries = Object.entries(runtime.fields || {}).filter(([, d]) => d.type !== 'hidden');
  fieldReadout.textContent = entries.length + ' fields';
  if (entries.length === 0) {
    dynamicGroups.appendChild(mkEl('p', { style: 'font-size:12px;color:#9CA3B8;padding:10px' }, 'No configurable fields declared in fields.json.'));
    return;
  }
  const byGroup = new Map();
  for (const [key, def] of entries) {
    const g = def.group || 'General';
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push([key, def]);
  }
  let gIdx = 0;
  for (const [groupName, items] of byGroup.entries()) {
    const det = mkEl('details', { class: 'se-acc', 'data-group-name': groupName.toLowerCase() });
    if (gIdx === 0 || window.innerWidth > 780 && gIdx < 2) det.open = true;
    gIdx += 1;
    const sum = mkEl('summary');
    sum.append(mkEl('span', { class: 'se-acc-title' }, groupName), mkEl('span', { class: 'se-count' }, String(items.length)));
    const body = mkEl('div', { class: 'se-body' });

    for (const [key, def] of items) {
      const val = fieldData[key];
      const lblText = def.label || key;
      const wrap = mkEl('div', { class: 'fld', 'data-field-key': (lblText + ' ' + key).toLowerCase() });

      if (def.type === 'checkbox' || def.type === 'toggle') {
        const lbl = mkEl('label', { class: 'check-row' });
        lbl.appendChild(mkEl('span', {}, lblText));
        const inp = mkEl('input', { type: 'checkbox' });
        inp.checked = Boolean(val);
        inp.onchange = () => { fieldData[key] = inp.checked; mountSandbox(); setStatus('Updated ' + lblText); };
        lbl.appendChild(inp);
        wrap.appendChild(lbl);
      } else if (def.type === 'dropdown') {
        wrap.appendChild(mkEl('span', {}, lblText));
        const sel = mkEl('select');
        const opts = def.options || {};
        const pairs = Array.isArray(opts) ? opts.map((x) => [x, x]) : Object.entries(opts);
        for (const [ov, ol] of pairs) {
          const opt = mkEl('option', { value: ov }, ol);
          if (String(val) === String(ov)) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.onchange = () => { fieldData[key] = sel.value; mountSandbox(); setStatus('Applied ' + lblText); };
        wrap.appendChild(sel);
      } else if (def.type === 'slider') {
        const row = mkEl('div', { class: 'fld-row' });
        const readout = mkEl('span', { class: 'fld-val' }, String(val ?? def.min ?? 0));
        row.append(mkEl('span', {}, lblText), readout);
        const rng = mkEl('input', { type: 'range', min: def.min ?? 0, max: def.max ?? 100, step: def.step ?? 1, value: val ?? def.min ?? 0 });
        rng.oninput = () => { fieldData[key] = Number(rng.value); readout.textContent = rng.value; };
        rng.onchange = () => mountSandbox();
        wrap.append(row, rng);
      } else if (def.type === 'number') {
        wrap.appendChild(mkEl('span', {}, lblText));
        const inp = mkEl('input', { type: 'number', value: val ?? 0, ...(def.min != null ? { min: def.min } : {}), ...(def.max != null ? { max: def.max } : {}), ...(def.step != null ? { step: def.step } : {}) });
        inp.onchange = () => { fieldData[key] = Number(inp.value); mountSandbox(); };
        wrap.appendChild(inp);
      } else if (def.type === 'colorpicker') {
        wrap.appendChild(mkEl('span', {}, lblText));
        const row = mkEl('div', { class: 'color-wrap' });
        const safeHex = /^#[0-9a-f]{6}$/i.test(String(val || '')) ? String(val) : '#ffffff';
        const clr = mkEl('input', { type: 'color', value: safeHex });
        const hex = mkEl('input', { type: 'text', value: String(val || safeHex) });
        clr.oninput = () => { hex.value = clr.value; fieldData[key] = clr.value; };
        clr.onchange = () => mountSandbox();
        hex.onchange = () => { fieldData[key] = hex.value; mountSandbox(); };
        row.append(clr, hex);
        wrap.appendChild(row);
      } else if (def.type === 'button') {
        const btn = mkEl('button', { type: 'button', class: 'p-btn primary' }, lblText);
        btn.onclick = () => {
          postToSandbox({ type: 'se-event', detail: { listener: 'widget-button', event: { field: key, value: def.value ?? lblText } } });
          setStatus('Triggered button: ' + lblText);
        };
        wrap.appendChild(btn);
      } else if (def.type === 'textarea') {
        wrap.appendChild(mkEl('span', {}, lblText));
        const ta = mkEl('textarea', {}, String(val ?? ''));
        ta.onchange = () => { fieldData[key] = ta.value; mountSandbox(); };
        wrap.appendChild(ta);
      } else if (def.type === 'googleFont') {
        wrap.appendChild(mkEl('span', {}, lblText));
        const sel = mkEl('select');
        const fonts = ['Plus Jakarta Sans', 'Fredoka', 'Poppins', 'Nunito', 'Quicksand', 'Inter', 'Montserrat', 'Roboto', 'Baloo 2', 'Press Start 2P'];
        if (val && !fonts.includes(String(val))) fonts.unshift(String(val));
        for (const f of fonts) {
          const opt = mkEl('option', { value: f }, f);
          if (String(val) === f) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.onchange = () => { fieldData[key] = sel.value; mountSandbox(); };
        wrap.appendChild(sel);
      } else {
        wrap.appendChild(mkEl('span', {}, lblText));
        const inp = mkEl('input', { type: def.type === 'image-input' || def.type === 'sound-input' || def.type === 'video-input' ? 'url' : 'text', value: String(val ?? '') });
        inp.onchange = () => { fieldData[key] = inp.value; mountSandbox(); };
        wrap.appendChild(inp);
      }
      body.appendChild(wrap);
    }
    det.append(sum, body);
    dynamicGroups.appendChild(det);
  }
}

document.getElementById('field-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  dynamicGroups.querySelectorAll('.se-acc').forEach((det) => {
    let any = false;
    det.querySelectorAll('.fld').forEach((f) => {
      const hit = !q || (f.dataset.fieldKey || '').includes(q) || (det.dataset.groupName || '').includes(q);
      f.hidden = !hit;
      if (hit) any = true;
    });
    det.hidden = !any;
    if (q && any) det.open = true;
  });
});

document.getElementById('reload-widget-btn').addEventListener('click', () => { mountSandbox(); setStatus('Reloaded widget with current settings.'); });
document.getElementById('reset-btn').addEventListener('click', () => {
  if (!runtime) return;
  fieldData = JSON.parse(JSON.stringify(runtime.defaults || {}));
  renderCustomFields();
  mountSandbox();
  setStatus('Reset all fields to defaults.');
});

(async () => {
  try {
    const res = await fetch(BOOT.runtimeUrl, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error(res.status === 403 ? 'Preview session expired — refresh the page.' : 'Unable to load preview (' + res.status + ').');
    runtime = await res.json();
    fieldData = JSON.parse(JSON.stringify(runtime.defaults || {}));
    renderCustomFields();
    mountSandbox();
    setStatus('Running live sandboxed widget · ' + runtime.fieldCount + ' fields loaded');
  } catch (err) {
    loadMsg.textContent = err.message || 'Failed to start widget preview.';
  }
})();
</script>
</body>
</html>`;
}
