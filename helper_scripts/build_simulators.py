#!/usr/bin/env python3
"""Generates Studio Simulator v2 with a 100% authentic StreamElements auto-generated Settings Panel."""

import base64
import json
import os


def encode_file_data_uri(path: str) -> str:
    ext = os.path.splitext(path)[1].lower().lstrip(".")
    mime = "audio/mpeg" if ext == "mp3" else "audio/wav" if ext == "wav" else "image/webp" if ext == "webp" else "image/png"
    with open(path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def build_simulator_html(
    title: str,
    widget_html: str,
    widget_css: str,
    widget_js: str,
    fields_data: dict,
    sprite_map: dict,
    expansions: dict,
    default_level: int = 17,
) -> str:
    def safe_json(obj) -> str:
        return json.dumps(obj).replace("</", "<\\/")

    template = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>__TITLE__ - StreamElements Overlay Editor</title>
<style>
  :root {
    --se-bg: #111318;
    --se-sidebar: #181b22;
    --se-surface: #20242e;
    --se-input: #14171d;
    --se-border: #2c313f;
    --se-text: #eef1f7;
    --se-muted: #9aa3b5;
    --se-blue: #3b82f6;
    --se-blue-hover: #2563eb;
    --se-green: #22c55e;
    --se-red: #ef4444;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: var(--se-bg); color: var(--se-text);
    font-family: Inter, system-ui, -apple-system, sans-serif;
    overflow: hidden;
  }
  .se-editor {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
    overflow: hidden;
  }

  /* === Top Section: Full-Width OBS Animation Window + Emulate Bar === */
  .se-main {
    display: flex;
    flex-direction: column;
    flex: 0 0 54vh;
    min-height: 280px;
    max-height: 540px;
    width: 100%;
    border-bottom: 2px solid var(--se-border);
  }

  /* === Bottom Section: Authentic StreamElements Settings Panel Directly Below === */
  .se-sidebar {
    background: var(--se-sidebar);
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    overflow: hidden;
  }
  .se-side-header {
    padding: 8px 14px;
    border-bottom: 1px solid var(--se-border);
    background: #14171e;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
    .se-side-title {
    display: flex; align-items: center; gap: 8px;
    font-size: 13px; font-weight: 800; letter-spacing: 0.2px;
  }
  .se-pill {
    font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
    background: rgba(59, 130, 246, 0.18); color: #93c5fd;
    border: 1px solid rgba(59, 130, 246, 0.45);
  }
  .se-tabs {
    display: inline-grid; grid-template-columns: repeat(3, minmax(84px, auto));
    gap: 4px; background: var(--se-input); padding: 3px; border-radius: 8px;
    border: 1px solid var(--se-border);
  }
  .se-tab {
    border: 0; background: transparent; color: var(--se-muted);
    font-size: 11px; font-weight: 700; padding: 6px 4px; border-radius: 6px;
    cursor: pointer;
  }
  .se-tab.active { background: var(--se-blue); color: #ffffff; }

  .se-search-wrap {
    padding: 8px 12px;
    border-bottom: 1px solid var(--se-border);
    display: flex; gap: 6px; align-items: center;
  }
  .se-search {
    flex: 1; background: var(--se-input); color: var(--se-text);
    border: 1px solid var(--se-border); border-radius: 6px;
    padding: 6px 9px; font-size: 12px; outline: none;
  }
  .se-search:focus { border-color: var(--se-blue); }

  .se-tab-pane {
    flex: 1;
    overflow-y: auto;
    display: none;
  }
  .se-tab-pane.active { display: block; }

  /* Accordion Groups matching StreamElements Settings */
  .se-group {
    border-bottom: 1px solid var(--se-border);
  }
  .se-group-head {
    width: 100%;
    display: flex; align-items: center; justify-content: space-between;
    padding: 11px 14px;
    background: var(--se-sidebar);
    color: var(--se-text);
    border: 0;
    font-size: 12px; font-weight: 700;
    cursor: pointer;
    text-align: left;
  }
  .se-group-head:hover { background: #1e222c; }
  .se-group-meta { display: flex; align-items: center; gap: 6px; color: var(--se-muted); font-size: 11px; }
  .se-chevron { transition: transform 0.15s ease; display: inline-block; }
  .se-group.open .se-chevron { transform: rotate(90deg); }
  .se-group-body {
    display: none;
    padding: 10px 14px 14px;
    background: #151820;
  }
  .se-group.open .se-group-body {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 10px 14px;
    align-items: end;
  }

  /* Native StreamElements Field Controls */
  .se-header-divider {
    grid-column: 1 / -1;
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #93c5fd;
    padding: 6px 2px 4px;
    margin-top: 4px;
    border-bottom: 1px solid var(--se-border);
  }
  .se-header-divider:first-child { margin-top: 0; }
  .se-field { margin-bottom: 0; }
  .se-field-label {
    display: flex; align-items: center; justify-content: space-between;
    font-size: 11.5px; color: #cfd6e3; font-weight: 600;
    margin-bottom: 5px; gap: 8px;
  }
  .se-val-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px; color: #93c5fd; font-weight: 700;
  }
  .se-input, .se-select {
    width: 100%;
    background: var(--se-input);
    color: var(--se-text);
    border: 1px solid var(--se-border);
    border-radius: 6px;
    padding: 7px 9px;
    font-size: 12px;
    outline: none;
  }
  .se-input:focus, .se-select:focus { border-color: var(--se-blue); }
  .se-range {
    width: 100%;
    accent-color: var(--se-blue);
    cursor: pointer;
  }
  .se-check-row {
    display: flex; align-items: center; justify-content: space-between;
    background: var(--se-surface);
    border: 1px solid var(--se-border);
    border-radius: 6px;
    padding: 7px 10px;
    cursor: pointer;
  }
  .se-check-row span { font-size: 12px; color: var(--se-text); font-weight: 600; }
  .se-check-row input[type="checkbox"] {
    width: 16px; height: 16px; accent-color: var(--se-blue); cursor: pointer;
  }
  .se-color-row {
    display: flex; gap: 8px; align-items: center;
  }
  .se-color-swatch {
    width: 34px; height: 32px; padding: 2px;
    background: var(--se-input); border: 1px solid var(--se-border);
    border-radius: 6px; cursor: pointer;
  }
  .se-btn {
    width: 100%;
    background: var(--se-blue); color: #ffffff;
    border: 0; border-radius: 6px;
    padding: 8px 10px; font-size: 12px; font-weight: 700;
    cursor: pointer;
  }
  .se-btn:hover { background: var(--se-blue-hover); }
  .se-btn.secondary {
    background: var(--se-surface); color: var(--se-text);
    border: 1px solid var(--se-border);
  }
  .se-btn.secondary:hover { border-color: var(--se-blue); }

  /* Image-input field widget */
  .se-img-box {
    display: flex; align-items: center; gap: 8px;
    background: var(--se-surface); border: 1px solid var(--se-border);
    border-radius: 6px; padding: 6px 8px;
  }
  .se-img-thumb {
    width: 36px; height: 36px; border-radius: 4px;
    background: #101217; border: 1px solid var(--se-border);
    object-fit: contain; flex-shrink: 0;
  }
  .se-img-actions {
    flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0;
  }
  .se-img-row { display: flex; gap: 4px; }
  .se-mini-btn {
    flex: 1; background: var(--se-input); color: var(--se-text);
    border: 1px solid var(--se-border); border-radius: 5px;
    padding: 4px 6px; font-size: 10.5px; font-weight: 600; cursor: pointer;
    text-align: center;
  }
  .se-mini-btn:hover { border-color: var(--se-blue); }


  .se-topbar {
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px; padding: 6px 12px;
    background: #14171e; border-bottom: 1px solid var(--se-border);
    flex-wrap: wrap;
  }
  .se-top-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .se-top-btn {
    background: var(--se-surface); color: var(--se-text);
    border: 1px solid var(--se-border); border-radius: 6px;
    padding: 5px 9px; font-size: 11.5px; font-weight: 600; cursor: pointer;
  }
  .se-top-btn:hover { border-color: var(--se-blue); }
  .se-top-btn.active { background: var(--se-blue); border-color: var(--se-blue); color: #fff; }
  .se-top-select {
    background: var(--se-surface); color: var(--se-text);
    border: 1px solid var(--se-border); border-radius: 6px;
    padding: 5px 8px; font-size: 11.5px; font-weight: 600;
  }

  .se-viewport {
    flex: 1; min-height: 0;
    display: flex; align-items: center; justify-content: center;
    padding: 8px 12px; overflow: hidden;
    background: radial-gradient(circle at 50% 40%, #1c202a 0%, #0e1015 100%);
  }
  .obs-wrap {
    position: relative; overflow: hidden;
    border-radius: 8px; border: 2px solid #303646;
    box-shadow: 0 18px 46px rgba(0, 0, 0, 0.65);
  }
  .obs-canvas { position: relative; transform-origin: top left; overflow: hidden; }
  .obs-canvas.bg-stream {
    background:
      radial-gradient(circle at 75% 24%, rgba(233, 180, 92, 0.22), transparent 42%),
      radial-gradient(circle at 22% 72%, rgba(124, 152, 92, 0.20), transparent 45%),
      linear-gradient(160deg, #1f1b24 0%, #2a2120 55%, #1a211d 100%);
  }
  .obs-canvas.bg-checker {
    background-color: #1f1f1f;
    background-image:
      linear-gradient(45deg, #2b2b2b 25%, transparent 25%),
      linear-gradient(-45deg, #2b2b2b 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #2b2b2b 75%),
      linear-gradient(-45deg, transparent 75%, #2b2b2b 75%);
    background-size: 32px 32px;
    background-position: 0 0, 0 16px, 16px -16px, -16px 0;
  }
  .obs-canvas.bg-chroma { background: #00b140; }
  .obs-canvas.bg-dark { background: #0d0c0c; }
  .obs-iframe { width: 100%; height: 100%; border: 0; display: block; background: transparent; }

  /* Bottom StreamElements Emulate Bar */
  .se-bottombar {
    display: flex; align-items: center; justify-content: space-between;
    gap: 6px; padding: 6px 12px;
    background: #14171e; border-top: 1px solid var(--se-border);
    flex-wrap: wrap;
  }
  .se-emulate-label {
    font-size: 11px; font-weight: 800; text-transform: uppercase;
    letter-spacing: 0.5px; color: #93c5fd; margin-right: 4px;
  }
  .se-health { font-size: 11px; font-weight: 700; color: var(--se-green); }
  .se-health.err { color: var(--se-red); }

  /* Chat & Diagnostics Panes */
  .pane-pad { padding: 12px 14px; }
  .card {
    background: var(--se-surface); border: 1px solid var(--se-border);
    border-radius: 8px; padding: 10px; margin-bottom: 10px;
  }
  .card h4 {
    margin: 0 0 8px 0; font-size: 11px; text-transform: uppercase;
    letter-spacing: 0.5px; color: #93c5fd;
  }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .log-box {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px; line-height: 1.45;
    background: var(--se-input); border: 1px solid var(--se-border);
    border-radius: 6px; padding: 8px; max-height: 210px;
    overflow-y: auto; white-space: pre-wrap; word-break: break-word;
  }
  .diag-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
  .diag-tile {
    background: var(--se-input); border: 1px solid var(--se-border);
    border-radius: 6px; padding: 7px 9px;
  }
  .diag-tile .k { font-size: 10px; color: var(--se-muted); }
  .diag-tile .v { font-size: 13px; font-weight: 800; margin-top: 2px; }

  @media (max-width: 600px) {
    .se-main { flex: 0 0 48vh; min-height: 240px; }
    .se-group.open .se-group-body { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<div class="se-editor">
  <!-- TOP STAGE: OBS Animation Window + StreamElements Emulate Bar -->
  <section class="se-main">
    <div class="se-topbar">
      <div class="se-top-group">
        <button id="res-169" class="se-top-btn active" data-res="horizontal">16:9</button>
        <button id="res-916" class="se-top-btn" data-res="vertical">9:16</button>
        <button id="res-cmp" class="se-top-btn" data-res="compact">1280x720</button>
        <select id="bg-select" class="se-top-select" title="Preview Background">
          <option value="bg-stream">Stream Scene</option>
          <option value="bg-checker">Transparent Checker</option>
          <option value="bg-chroma">Chroma Green</option>
          <option value="bg-dark">Dark Studio</option>
        </select>
      </div>
      <div class="se-top-group">
        <span id="status-res" style="font-size:11px; color:var(--se-muted);">1920x1080</span>
        <button id="btn-drag-mode" class="se-top-btn" title="Toggle interactive Drag-to-Position Mode (Town Hall, XP Bar, Toast)">✋ Drag Mode</button>
        <button id="btn-zoom-village" class="se-top-btn" title="Zoom into the bottom village area">Zoom Village</button>
        <button id="btn-reload" class="se-top-btn">Reload</button>
      </div>
    </div>

    <div id="viewport-shell" class="se-viewport">
      <div id="obs-wrap" class="obs-wrap">
        <div id="obs-canvas" class="obs-canvas bg-stream">
          <iframe id="obs-iframe" class="obs-iframe" sandbox="allow-scripts allow-same-origin"></iframe>
        </div>
      </div>
    </div>

    <div class="se-bottombar">
      <div class="se-top-group">
        <span class="se-emulate-label">Emulate</span>
        <button id="ev-follow" class="se-top-btn">Follow</button>
        <button id="ev-sub" class="se-top-btn">Subscriber</button>
        <button id="ev-gift5" class="se-top-btn">5x Gift Bomb</button>
        <button id="ev-bits" class="se-top-btn">200 Bits</button>
        <button id="ev-tip" class="se-top-btn">$5 Tip</button>
        <button id="ev-raid" class="se-top-btn">Raid (15)</button>
        <button id="ev-redeem" class="se-top-btn">Harvest Redeem</button>
        <button id="ev-dance-redeem" class="se-top-btn">Dance Redeem</button>
      </div>
      <div id="status-health" class="se-health">0 Runtime Errors</div>
    </div>
  </section>

  <!-- BOTTOM PANEL: 100% Authentic StreamElements Settings Directly Below -->
  <aside class="se-sidebar">
    <div class="se-side-header">
      <div class="se-side-title">
        <span id="widget-title">__TITLE__</span>
        <span class="se-pill" id="field-count-pill">SE Fields</span>
      </div>
      <div class="se-tabs">
        <button class="se-tab active" data-pane="settings">Settings</button>
        <button class="se-tab" data-pane="chat">Chat</button>
        <button class="se-tab" data-pane="diag">Diag / Load</button>
      </div>
    </div>

    <!-- Pane 1: Auto-Generated StreamElements Settings Accordion -->
    <div id="pane-settings" class="se-tab-pane active">
      <div class="se-search-wrap">
        <input id="field-search" class="se-search" type="text" placeholder="Filter StreamElements settings..." />
        <button id="btn-reset-fields" class="se-top-btn" title="Reset all fields to defaults">Reset</button>
      </div>
      <div id="se-fields-root"></div>
    </div>

    <!-- Pane 2: Chat Emulator -->
    <div id="pane-chat" class="se-tab-pane pane-pad">
      <div class="card">
        <h4>StreamElements Chat Emulator</h4>
        <div class="se-field">
          <div class="se-field-label"><span>Sender Role</span></div>
          <select id="chat-role" class="se-select">
            <option value="mod">Moderator (Can !leveldefine / !levelreset)</option>
            <option value="viewer">Regular Viewer</option>
            <option value="bot">Nightbot (Ignored Bot Test)</option>
          </select>
        </div>
        <div class="se-field" style="display:flex; gap:6px;">
          <input id="chat-input" class="se-input" type="text" value="!dance" />
          <button id="chat-send" class="se-btn" style="width:auto; padding:7px 14px;">Send</button>
        </div>
        <div class="grid-2">
          <button class="se-btn secondary chat-quick" data-cmd="!pet">!pet</button>
          <button class="se-btn secondary chat-quick" data-cmd="!bonk">!bonk</button>
          <button class="se-btn secondary chat-quick" data-cmd="!hug">!hug</button>
          <button class="se-btn secondary chat-quick" data-cmd="!peek">!peek</button>
          <button class="se-btn secondary chat-quick" data-cmd="!wave">!wave</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cheer">!cheer</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cry">!cry</button>
          <button class="se-btn secondary chat-quick" data-cmd="!blush">!blush</button>
          <button class="se-btn secondary chat-quick" data-cmd="!pout">!pout</button>
          <button class="se-btn secondary chat-quick" data-cmd="!faint">!faint</button>
          <button class="se-btn secondary chat-quick" data-cmd="!glitch">!glitch</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance">!dance</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance wave">!dance wave</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelinfo">!levelinfo</button>
          <button class="se-btn secondary chat-quick" data-cmd="!leveldefine 17">!leveldefine 17</button>
          <button class="se-btn secondary chat-quick" data-cmd="!leveldefine 5">!leveldefine 5</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelreset">!levelreset</button>
        </div>
      </div>
      <div class="card">
        <h4>Activity Log</h4>
        <div id="event-log" class="log-box">Ready.</div>
      </div>
    </div>

    <!-- Pane 3: Diagnostics & Universal Project Loader -->
    <div id="pane-diag" class="se-tab-pane pane-pad">
      <div class="card">
        <h4>Live Widget Diagnostics</h4>
        <div class="diag-grid">
          <div class="diag-tile"><div class="k">DOM Nodes</div><div class="v" id="d-nodes">0</div></div>
          <div class="diag-tile"><div class="k">Companions</div><div class="v" id="d-comps">0</div></div>
          <div class="diag-tile"><div class="k">Hero State</div><div class="v" id="d-state">idle</div></div>
          <div class="diag-tile"><div class="k">Runtime Errors</div><div class="v" id="d-errs">0</div></div>
        </div>
        <div id="store-dump" class="log-box">{}</div>
      </div>
      <div class="card">
        <h4>Load Any StreamElements Widget</h4>
        <p style="font-size:11px; color:var(--se-muted); margin:0 0 8px;">
          Select <code>widget.html</code>, <code>widget.css</code>, <code>widget.js</code>, and <code>fields.json</code> from any pack to auto-generate its StreamElements Settings panel.
        </p>
        <input id="file-loader" type="file" multiple accept=".html,.css,.js,.json" style="width:100%; margin-bottom:8px; font-size:11px;" />
        <button id="btn-reset-store" class="se-btn secondary">Clear SE_API.store</button>
      </div>
    </div>
  </aside>

</div>

<script>
(() => {
  let WIDGET_HTML = __WIDGET_HTML__;
  let WIDGET_CSS = __WIDGET_CSS__;
  let WIDGET_JS = __WIDGET_JS__;
  let FIELDS_JSON = __FIELDS_JSON__;
  const SPRITE_MAP = __SPRITE_MAP__;
  const EXPANSIONS = __EXPANSIONS__;
  const DEFAULT_LEVEL = __DEFAULT_LEVEL__;

  const CANVAS_DIMS = {
    horizontal: { w: 1920, h: 1080 },
    vertical: { w: 1080, h: 1920 },
    compact: { w: 1280, h: 720 },
  };
  const GOOGLE_FONTS = ["Fredoka", "Quicksand", "Nunito", "Poppins", "Baloo 2", "Comfortaa", "Inter", "Press Start 2P"];

  let previewRes = "horizontal";
  let mockStore = {};
  let runtimeErrors = [];
  let fieldValues = {};
  let reloadDebounce = null;

  const iframe = document.getElementById("obs-iframe");
  const obsCanvas = document.getElementById("obs-canvas");
  const obsWrap = document.getElementById("obs-wrap");
  const shell = document.getElementById("viewport-shell");
  const eventLog = document.getElementById("event-log");
  const fieldsRoot = document.getElementById("se-fields-root");

  function logLine(msg) {
    const ts = new Date().toLocaleTimeString([], { hour12: false });
    eventLog.textContent = `[${ts}] ${msg}\\n` + eventLog.textContent.slice(0, 2200);
  }

  function getStoreKey() {
    const m = WIDGET_JS.match(/STORE_KEY\\s*=\\s*["']([^"']+)["']/);
    return m ? m[1] : "myStreamVillageV1";
  }

  function initFieldValues() {
    fieldValues = {};
    for (const [key, spec] of Object.entries(FIELDS_JSON || {})) {
      if (spec && typeof spec === "object" && "value" in spec) {
        fieldValues[key] = spec.value;
      }
    }
    Object.assign(fieldValues, SPRITE_MAP);
    if (FIELDS_JSON?.widgetName?.value) {
      document.getElementById("widget-title").textContent = FIELDS_JSON.widgetName.value;
    }
  }

  function seedDefaultStore() {
    const key = getStoreKey();
    if (!mockStore[key]) {
      const tier = DEFAULT_LEVEL >= 15 ? 4 : DEFAULT_LEVEL >= 10 ? 3 : DEFAULT_LEVEL >= 5 ? 2 : 1;
      mockStore[key] = { xp: 20, level: DEFAULT_LEVEL, tier };
    }
  }

  let villageZoom = false;

  function fitCanvas() {
    const dims = CANVAS_DIMS[previewRes] || CANVAS_DIMS.horizontal;
    const availW = Math.max(160, shell.clientWidth - 20);
    const availH = Math.max(120, shell.clientHeight - 20);
    if (villageZoom) {
      // Focus tightly on the bottom village strip (1080x440) so characters are large & crisp
      const cropW = previewRes === "vertical" ? 720 : 1120;
      const cropH = 440;
      const scale = Math.min(availW / cropW, availH / cropH, 1.35);
      const wrapW = Math.round(cropW * scale);
      const wrapH = Math.round(cropH * scale);
      const offsetX = Math.round((dims.w - cropW) / 2);
      const offsetY = dims.h - cropH;
      obsCanvas.style.width = `${dims.w}px`;
      obsCanvas.style.height = `${dims.h}px`;
      obsCanvas.style.transform = `scale(${scale}) translate(${-offsetX}px, ${-offsetY}px)`;
      obsWrap.style.width = `${wrapW}px`;
      obsWrap.style.height = `${wrapH}px`;
      document.getElementById("status-res").textContent = `Village Zoom (${Math.round(scale * 100)}%)`;
      return;
    }
    const scale = Math.min(availW / dims.w, availH / dims.h, 1);
    obsCanvas.style.width = `${dims.w}px`;
    obsCanvas.style.height = `${dims.h}px`;
    obsCanvas.style.transform = `scale(${scale})`;
    obsWrap.style.width = `${Math.round(dims.w * scale)}px`;
    obsWrap.style.height = `${Math.round(dims.h * scale)}px`;
    document.getElementById("status-res").textContent = `${dims.w}x${dims.h} (${Math.round(scale * 100)}%)`;
  }

  function mountWidget() {
    seedDefaultStore();
    const fieldData = JSON.parse(JSON.stringify(fieldValues));
    const bridgeScript = `
      window.SE_API = {
        store: {
          get: async (k) => window.parent.__SIM_STORE_GET__(k),
          set: async (k, v) => window.parent.__SIM_STORE_SET__(k, v),
        },
        getOverlayStatus: async () => ({ isEditorMode: true, muted: false }),
      };
      window.addEventListener("error", (e) => window.parent.__SIM_ERROR__(e.message || "Script error"));
      window.addEventListener("unhandledrejection", (e) => window.parent.__SIM_ERROR__(String(e.reason || "Promise rejection")));
    `;
    const docHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${WIDGET_CSS}</style></head><body>${WIDGET_HTML}<script>${bridgeScript}<\\/script><script>${WIDGET_JS}<\\/script></body></html>`;
    iframe.onload = () => {
      try {
        iframe.contentWindow.dispatchEvent(new CustomEvent("onWidgetLoad", { detail: { fieldData } }));
      } catch (err) {
        window.__SIM_ERROR__(String(err));
      }
    };
    iframe.srcdoc = docHtml;
  }

  function scheduleMount() {
    clearTimeout(reloadDebounce);
    reloadDebounce = setTimeout(mountWidget, 90);
  }

  function dispatchSE(listener, event) {
    if (!iframe.contentWindow) return;
    iframe.contentWindow.dispatchEvent(new CustomEvent("onEventReceived", { detail: { listener, event } }));
    logLine(`Event -> ${listener}${event?.field ? ` (${event.field})` : ""}`);
  }

  function getExpansionListForKey(key) {
    if (!EXPANSIONS) return [];
    if (key.startsWith("decor")) return EXPANSIONS.props || [];
    if (key.startsWith("companion")) return EXPANSIONS.familiars || [];
    if (key.startsWith("collectible")) return EXPANSIONS.collectibles || [];
    return [];
  }

  // === Auto-Generate 100% Authentic StreamElements Settings Accordions from FIELDS_JSON ===
  function renderSEFieldsPanel(filterText = "") {
    fieldsRoot.replaceChildren();
    const q = filterText.trim().toLowerCase();
    const groups = new Map();
    let visibleCount = 0;

    for (const [key, spec] of Object.entries(FIELDS_JSON || {})) {
      if (!spec || typeof spec !== "object" || spec.type === "hidden") continue;
      const label = spec.label || key;
      const grpName = spec.group || "General";
      if (q && !label.toLowerCase().includes(q) && !key.toLowerCase().includes(q) && !grpName.toLowerCase().includes(q)) {
        continue;
      }
      if (!groups.has(grpName)) groups.set(grpName, []);
      groups.get(grpName).push([key, spec]);
      visibleCount += 1;
    }

    document.getElementById("field-count-pill").textContent = `${visibleCount} Fields`;

    let gIdx = 0;
    for (const [grpName, entries] of groups.entries()) {
      const grpEl = document.createElement("div");
      grpEl.className = "se-group" + (q || gIdx === 0 ? " open" : "");
      grpEl.dataset.group = grpName;

      const head = document.createElement("button");
      head.type = "button";
      head.className = "se-group-head";
      head.innerHTML = `<span>${grpName}</span><span class="se-group-meta"><span>${entries.length}</span><span class="se-chevron">&#9656;</span></span>`;
      head.addEventListener("click", () => grpEl.classList.toggle("open"));

      const body = document.createElement("div");
      body.className = "se-group-body";

      entries.forEach(([key, spec]) => {
        const labelText = spec.label || key;
        if (spec.type === "header") {
          const hdr = document.createElement("div");
          hdr.className = "se-header-divider";
          hdr.textContent = labelText;
          body.appendChild(hdr);
          return;
        }
        const wrap = document.createElement("div");
        wrap.className = "se-field";
        wrap.dataset.fieldKey = key;
        const val = fieldValues[key];

        if (spec.type === "checkbox") {
          const row = document.createElement("label");
          row.className = "se-check-row";
          const span = document.createElement("span");
          span.textContent = labelText;
          const inp = document.createElement("input");
          inp.type = "checkbox";
          inp.id = `se-f-${key}`;
          inp.checked = Boolean(val);
          inp.addEventListener("change", () => {
            fieldValues[key] = inp.checked;
            scheduleMount();
          });
          row.append(span, inp);
          wrap.appendChild(row);
        } else if (spec.type === "button") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = `se-f-${key}`;
          btn.className = "se-btn";
          btn.textContent = spec.value || labelText;
          btn.title = labelText;
          btn.addEventListener("click", () => {
            dispatchSE("widget-button", { field: key, value: spec.value || "" });
          });
          wrap.appendChild(btn);
        } else if (spec.type === "slider") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          const nameSpan = document.createElement("span");
          nameSpan.textContent = labelText;
          const valSpan = document.createElement("span");
          valSpan.className = "se-val-badge";
          valSpan.textContent = String(val ?? spec.value ?? 0);
          lbl.append(nameSpan, valSpan);

          const inp = document.createElement("input");
          inp.type = "range";
          inp.id = `se-f-${key}`;
          inp.className = "se-range";
          inp.min = String(spec.min ?? 0);
          inp.max = String(spec.max ?? 100);
          inp.step = String(spec.step ?? 1);
          inp.value = String(val ?? spec.value ?? 0);
          inp.addEventListener("input", () => {
            fieldValues[key] = Number(inp.value);
            valSpan.textContent = inp.value;
            scheduleMount();
          });
          wrap.append(lbl, inp);
        } else if (spec.type === "dropdown") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const sel = document.createElement("select");
          sel.id = `se-f-${key}`;
          sel.className = "se-select";
          for (const [optVal, optLbl] of Object.entries(spec.options || {})) {
            const opt = document.createElement("option");
            opt.value = optVal;
            opt.textContent = String(optLbl);
            if (String(val) === String(optVal)) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener("change", () => {
            fieldValues[key] = sel.value;
            if (key === "layoutMode" && CANVAS_DIMS[sel.value]) {
              previewRes = sel.value;
              document.querySelectorAll("[data-res]").forEach((b) =>
                b.classList.toggle("active", b.dataset.res === previewRes)
              );
              fitCanvas();
            }
            scheduleMount();
          });
          wrap.append(lbl, sel);
        } else if (spec.type === "googleFont") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const sel = document.createElement("select");
          sel.id = `se-f-${key}`;
          sel.className = "se-select";
          const fonts = Array.from(new Set([String(val || "Fredoka"), ...GOOGLE_FONTS]));
          fonts.forEach((fn) => {
            const opt = document.createElement("option");
            opt.value = fn;
            opt.textContent = fn;
            if (String(val) === fn) opt.selected = true;
            sel.appendChild(opt);
          });
          sel.addEventListener("change", () => {
            fieldValues[key] = sel.value;
            scheduleMount();
          });
          wrap.append(lbl, sel);
        } else if (spec.type === "colorpicker") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const row = document.createElement("div");
          row.className = "se-color-row";
          const swatch = document.createElement("input");
          swatch.type = "color";
          swatch.id = `se-f-${key}`;
          swatch.className = "se-color-swatch";
          swatch.value = /^#[0-9a-f]{6}$/i.test(String(val || "")) ? String(val) : "#d97742";
          const hexInp = document.createElement("input");
          hexInp.type = "text";
          hexInp.className = "se-input";
          hexInp.value = String(val || "#d97742");
          swatch.addEventListener("input", () => {
            hexInp.value = swatch.value;
            fieldValues[key] = swatch.value;
            scheduleMount();
          });
          hexInp.addEventListener("change", () => {
            fieldValues[key] = hexInp.value;
            if (/^#[0-9a-f]{6}$/i.test(hexInp.value)) swatch.value = hexInp.value;
            scheduleMount();
          });
          row.append(swatch, hexInp);
          wrap.append(lbl, row);
        } else if (spec.type === "number") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const inp = document.createElement("input");
          inp.type = "number";
          inp.id = `se-f-${key}`;
          inp.className = "se-input";
          if (spec.min !== undefined) inp.min = String(spec.min);
          if (spec.max !== undefined) inp.max = String(spec.max);
          if (spec.step !== undefined) inp.step = String(spec.step);
          inp.value = String(val ?? spec.value ?? 0);
          inp.addEventListener("change", () => {
            fieldValues[key] = Number(inp.value);
            scheduleMount();
          });
          wrap.append(lbl, inp);
        } else if (spec.type === "sound-input") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const row = document.createElement("div");
          row.className = "se-img-row";

          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "se-mini-btn";
          playBtn.textContent = val ? "▶ Custom" : "▶ Default";
          playBtn.addEventListener("click", () => {
            if (fieldValues[key]) {
              try {
                if (window._seCustomPreview && !window._seCustomPreview.paused) {
                  window._seCustomPreview.pause();
                  window._seCustomPreview.currentTime = 0;
                  if (window._seCustomPreviewKey === key) { window._seCustomPreviewKey = ""; return; }
                }
                const a = new Audio(fieldValues[key]);
                a.volume = 0.75;
                window._seCustomPreview = a;
                window._seCustomPreviewKey = key;
                a.onended = () => { window._seCustomPreviewKey = ""; };
                a.play().catch(() => {});
              } catch {}
            } else {
              dispatchSE("widget-button", { field: "previewSlotSfx", slot: key });
            }
          });

          const fileInp = document.createElement("input");
          fileInp.type = "file";
          fileInp.accept = "audio/*";
          fileInp.style.display = "none";
          fileInp.addEventListener("change", () => {
            const f = fileInp.files?.[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              fieldValues[key] = reader.result;
              playBtn.textContent = "▶ Custom";
              scheduleMount();
            };
            reader.readAsDataURL(f);
          });

          const pickBtn = document.createElement("button");
          pickBtn.type = "button";
          pickBtn.className = "se-mini-btn";
          pickBtn.textContent = "Upload";
          pickBtn.addEventListener("click", () => fileInp.click());

          const clrBtn = document.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "se-mini-btn";
          clrBtn.textContent = "Reset Default";
          clrBtn.addEventListener("click", () => {
            fieldValues[key] = "";
            playBtn.textContent = "▶ Default";
            scheduleMount();
          });

          row.append(playBtn, pickBtn, clrBtn, fileInp);
          wrap.append(lbl, row);
        } else if (spec.type === "image-input") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const box = document.createElement("div");
          box.className = "se-img-box";
          const thumb = document.createElement("img");
          thumb.className = "se-img-thumb";
          if (val) thumb.src = val;

          const actions = document.createElement("div");
          actions.className = "se-img-actions";
          const row = document.createElement("div");
          row.className = "se-img-row";

          const fileInp = document.createElement("input");
          fileInp.type = "file";
          fileInp.accept = "image/*";
          fileInp.style.display = "none";
          fileInp.addEventListener("change", () => {
            const f = fileInp.files?.[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              fieldValues[key] = reader.result;
              thumb.src = reader.result;
              scheduleMount();
            };
            reader.readAsDataURL(f);
          });

          const pickBtn = document.createElement("button");
          pickBtn.type = "button";
          pickBtn.className = "se-mini-btn";
          pickBtn.textContent = "Upload";
          pickBtn.addEventListener("click", () => fileInp.click());

          const clrBtn = document.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "se-mini-btn";
          clrBtn.textContent = "Clear";
          clrBtn.addEventListener("click", () => {
            fieldValues[key] = "";
            thumb.removeAttribute("src");
            scheduleMount();
          });
          row.append(pickBtn, clrBtn, fileInp);
          actions.appendChild(row);

          const expList = getExpansionListForKey(key);
          if (expList.length > 0) {
            const expSel = document.createElement("select");
            expSel.className = "se-select";
            expSel.style.padding = "3px 6px";
            expSel.style.fontSize = "11px";
            expSel.innerHTML = `<option value="">Default / Expansion Swap...</option>`;
            expList.forEach((it, idx) => {
              const opt = document.createElement("option");
              opt.value = String(idx);
              opt.textContent = it.name;
              expSel.appendChild(opt);
            });
            expSel.addEventListener("change", () => {
              const nextUri = expSel.value === "" ? (SPRITE_MAP[key] || "") : expList[Number(expSel.value)].uri;
              fieldValues[key] = nextUri;
              if (nextUri) thumb.src = nextUri; else thumb.removeAttribute("src");
              scheduleMount();
            });
            actions.appendChild(expSel);
          }

          box.append(thumb, actions);
          wrap.append(lbl, box);
        } else {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const inp = document.createElement("input");
          inp.type = "text";
          inp.id = `se-f-${key}`;
          inp.className = "se-input";
          inp.value = String(val ?? "");
          inp.addEventListener("change", () => {
            fieldValues[key] = inp.value;
            scheduleMount();
          });
          wrap.append(lbl, inp);
        }

        body.appendChild(wrap);
      });

      grpEl.append(head, body);
      fieldsRoot.appendChild(grpEl);
      gIdx += 1;
    }
  }

  window.__SIM_STORE_GET__ = (k) => mockStore[k] ? JSON.parse(JSON.stringify(mockStore[k])) : null;
  window.__SIM_STORE_SET__ = (k, v) => {
    mockStore[k] = JSON.parse(JSON.stringify(v));
    document.getElementById("store-dump").textContent = JSON.stringify(mockStore, null, 2);
  };
  window.__SIM_ERROR__ = (msg) => {
    runtimeErrors.push(msg);
    document.getElementById("d-errs").textContent = String(runtimeErrors.length);
    const pill = document.getElementById("status-health");
    pill.textContent = `${runtimeErrors.length} Runtime Error(s)`;
    pill.classList.add("err");
    logLine(`ERROR: ${msg}`);
  };

  window.__SIM_API__ = {
    dispatchSE,
    getErrors: () => runtimeErrors.slice(),
    getIframeDoc: () => iframe.contentDocument,
    setField: (k, v) => { fieldValues[k] = v; mountWidget(); },
  };

  // Sidebar Tabs
  document.querySelectorAll(".se-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".se-tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".se-tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`pane-${btn.dataset.pane}`).classList.add("active");
    });
  });

  document.getElementById("field-search").addEventListener("input", (e) => {
    renderSEFieldsPanel(e.target.value);
  });
  document.getElementById("btn-reset-fields").addEventListener("click", () => {
    initFieldValues();
    renderSEFieldsPanel(document.getElementById("field-search").value);
    mountWidget();
  });

  // Preview Resolution & Background
  document.querySelectorAll("[data-res]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-res]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      previewRes = btn.dataset.res;
      fieldValues.layoutMode = previewRes;
      const lmSel = document.getElementById("se-f-layoutMode");
      if (lmSel) lmSel.value = previewRes;
      fitCanvas();
      mountWidget();
    });
  });
  document.getElementById("bg-select").addEventListener("change", (e) => {
    obsCanvas.className = `obs-canvas ${e.target.value}`;
  });
  const dragModeBtn = document.getElementById("btn-drag-mode");
  if (dragModeBtn) {
    dragModeBtn.addEventListener("click", () => {
      const next = !Boolean(fieldValues.enableDragMode);
      fieldValues.enableDragMode = next;
      dragModeBtn.classList.toggle("active", next);
      const cb = document.querySelector('input[data-field="enableDragMode"]');
      if (cb) cb.checked = next;
      mountWidget();
    });
  }
  document.getElementById("btn-reload").addEventListener("click", mountWidget);
  document.getElementById("btn-zoom-village").addEventListener("click", (e) => {
    villageZoom = !villageZoom;
    e.currentTarget.classList.toggle("active", villageZoom);
    fitCanvas();
  });

  // Authentic StreamElements Emulate Bar
  document.getElementById("ev-follow").addEventListener("click", () =>
    dispatchSE("follower-latest", { name: "WillowFan" })
  );
  document.getElementById("ev-sub").addEventListener("click", () =>
    dispatchSE("subscriber-latest", { name: "MossMage", amount: 1, tier: "1000" })
  );
  document.getElementById("ev-gift5").addEventListener("click", () => {
    dispatchSE("subscriber-latest", { name: "CovenPatron", amount: 5, bulkGifted: true, gifted: true });
    dispatchSE("subscriber-latest", { name: "LuckyViewer1", amount: 1, isCommunityGift: true, gifted: true });
  });
  document.getElementById("ev-bits").addEventListener("click", () =>
    dispatchSE("cheer-latest", { name: "AmberSpark", amount: 200 })
  );
  document.getElementById("ev-tip").addEventListener("click", () =>
    dispatchSE("tip-latest", { name: "OakPatron", amount: 5 })
  );
  document.getElementById("ev-raid").addEventListener("click", () =>
    dispatchSE("raid-latest", { name: "StarlightCoven", amount: 15 })
  );
  document.getElementById("ev-redeem").addEventListener("click", () =>
    dispatchSE("redemption-latest", { name: "TeaDrinker", item: fieldValues.rewardName || "Harvest Rain" })
  );
  document.getElementById("ev-dance-redeem").addEventListener("click", () =>
    dispatchSE("redemption-latest", { name: "GrooveWitch", item: fieldValues.danceRewardName || "Village Dance Party" })
  );

  // Chat Emulator
  function sendChat(text) {
    const role = document.getElementById("chat-role").value;
    const nick = role === "bot" ? "Nightbot" : role === "mod" ? "ModWitch" : "CozyViewer";
    const badges = role === "mod" ? [{ type: "moderator" }] : [];
    const tags = role === "mod" ? { mod: "1" } : {};
    dispatchSE("message", { data: { nick, displayName: nick, text, badges, tags } });
  }
  document.getElementById("chat-send").addEventListener("click", () => {
    sendChat(document.getElementById("chat-input").value);
  });
  document.querySelectorAll(".chat-quick").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("chat-input").value = btn.dataset.cmd;
      sendChat(btn.dataset.cmd);
    });
  });

  // Universal File Loader
  document.getElementById("file-loader").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) {
      const text = await f.text();
      if (f.name.endsWith(".html")) WIDGET_HTML = text;
      if (f.name.endsWith(".css")) WIDGET_CSS = text;
      if (f.name.endsWith(".js")) WIDGET_JS = text;
      if (f.name.endsWith(".json")) {
        try { FIELDS_JSON = JSON.parse(text); } catch (err) { window.__SIM_ERROR__(String(err)); }
      }
    }
    mockStore = {};
    initFieldValues();
    renderSEFieldsPanel();
    mountWidget();
    logLine(`Loaded ${files.length} custom widget file(s).`);
  });

  document.getElementById("btn-reset-store").addEventListener("click", () => {
    mockStore = {};
    mountWidget();
  });

  setInterval(() => {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      document.getElementById("d-nodes").textContent = String(doc.querySelectorAll("*").length);
      document.getElementById("d-comps").textContent = String(doc.querySelectorAll(".companion-wrap").length);
      const wrap = doc.getElementById("mascot-wrap");
      if (wrap) {
        const st = Array.from(wrap.classList).find((c) => c.startsWith("state-")) || "state-idle";
        const dir = wrap.classList.contains("facing-left") ? "L" : "R";
        document.getElementById("d-state").textContent = `${st.replace("state-", "")} (${dir})`;
      }
      document.getElementById("store-dump").textContent = JSON.stringify(mockStore, null, 2);
    } catch {
      // ignore cross-frame reload tick
    }
  }, 400);

  new ResizeObserver(fitCanvas).observe(shell);
  initFieldValues();
  renderSEFieldsPanel();
  fitCanvas();
  mountWidget();
})();
</script>
</body>
</html>
"""
    return (
        template
        .replace("__TITLE__", title)
        .replace("__WIDGET_HTML__", safe_json(widget_html))
        .replace("__WIDGET_CSS__", safe_json(widget_css))
        .replace("__WIDGET_JS__", safe_json(widget_js))
        .replace("__FIELDS_JSON__", safe_json(fields_data))
        .replace("__SPRITE_MAP__", safe_json(sprite_map))
        .replace("__EXPANSIONS__", safe_json(expansions))
        .replace("__DEFAULT_LEVEL__", str(default_level))
    )


def main():
    # 1. Build universal dev-preview.html if skill staging folder exists
    starter_dir = "skills/streamelements-widget-animator/assets/starter"
    if os.path.isdir(starter_dir):
        with open(f"{starter_dir}/widget.html", "r", encoding="utf-8") as f: s_html = f.read()
        with open(f"{starter_dir}/widget.css", "r", encoding="utf-8") as f: s_css = f.read()
        with open(f"{starter_dir}/widget.js", "r", encoding="utf-8") as f: s_js = f.read()
        with open(f"{starter_dir}/fields.json", "r", encoding="utf-8") as f: s_fields = json.load(f)
        universal_html = build_simulator_html(
            title="StreamElements Custom Widget",
            widget_html=s_html,
            widget_css=s_css,
            widget_js=s_js,
            fields_data=s_fields,
            sprite_map={},
            expansions={},
            default_level=17,
        )
        with open("skills/streamelements-widget-animator/assets/dev-preview.html", "w", encoding="utf-8") as f:
            f.write(universal_html)
        print("Built universal skills/streamelements-widget-animator/assets/dev-preview.html")

    # 2. Build Autumn Herb Witch Village Simulator with 29 wired sprites + Expansions
    proj_code = "autumn_herb_witch_village/01_StreamElements_Code"
    proj_sprites = "autumn_herb_witch_village/02_Sprites"

    with open(f"{proj_code}/widget.html", "r", encoding="utf-8") as f: w_html = f.read()
    with open(f"{proj_code}/widget.css", "r", encoding="utf-8") as f: w_css = f.read()
    with open(f"{proj_code}/widget.js", "r", encoding="utf-8") as f: w_js = f.read()
    with open(f"{proj_code}/fields.json", "r", encoding="utf-8") as f: w_fields = json.load(f)

    slot_files = {
        "mascotIdle": "01_Hero_Witch_Idle.webp",
        "mascotWalk": "02_Hero_Witch_Walk.webp",
        "mascotHappy": "03_Hero_Witch_Celebrate.webp",
        "mascotSleep": "04_Hero_Witch_Sleep.webp",
        "houseTier1": "05_Sanctuary_Tier1_Forager_Tent.webp",
        "houseTier2": "06_Sanctuary_Tier2_Hollow_Oak_Hut.webp",
        "houseTier3": "07_Sanctuary_Tier3_Apothecary_Cottage.webp",
        "houseTier4": "08_Sanctuary_Tier4_Greenhouse_Manor.webp",
        "decor1": "09_Prop1_Herb_Drying_Rack.webp",
        "decor2": "10_Prop2_Pumpkin_Lantern_Post.webp",
        "decor3": "11_Prop3_Toadstool_Berry_Patch.webp",
        "decor4": "12_Prop4_Copper_Witch_Cauldron.webp",
        "decor5": "13_Prop5_Apothecary_Workbench.webp",
        "decor6": "14_Prop6_Broomstick_Basket_Stand.webp",
        "companion1": "15_Companion1_Sage_Leaf_Witch.webp",
        "companion2": "16_Companion2_Bunny_Hat_Herbalist.webp",
        "companion3": "17_Companion3_Blonde_Lantern_Witch.webp",
        "companion4": "18_Familiar4_Autumn_Red_Fox.webp",
        "companion5": "19_Familiar5_Moss_Hat_Barn_Owl.webp",
        "companion6": "20_Familiar6_Marigold_Lop_Bunny.webp",
        "collectibleCommon": "21_Collectible_Common_Maple_Leaf.webp",
        "collectibleRare": "22_Collectible_Rare_Herbal_Elixir.webp",
        "collectibleLegendary": "23_Collectible_Legendary_Acorn_Relic.webp",
        "mascotRaid": "24_Hero_Witch_Raid_Broomstick.webp",
        "mascotHarvest": "25_Hero_Witch_Foraging_Harvest.webp",
        "mascotSupport": "26_Hero_Witch_Brewing_Support.webp",
        "companion1Idle": "27_Companion1_Sage_Watering.webp",
        "companion2Idle": "28_Companion2_Bunny_Reading.webp",
        "companion3Idle": "29_Companion3_Blonde_Fireflies.webp",
    }

    sprite_map = {k: encode_file_data_uri(os.path.join(proj_sprites, v)) for k, v in slot_files.items()}
    # All 15 studio MP3s are now embedded directly inside widget.js as zero-setup defaults;
    # leave fields.json sound-input slots empty so Simulator matches real StreamElements out of the box.

    def load_expansion(subdir):
        items = []
        folder = os.path.join(proj_sprites, subdir)
        if os.path.isdir(folder):
            for fname in sorted(os.listdir(folder)):
                if fname.endswith(".webp"):
                    items.append({"name": fname[:-5].replace("_", " "), "uri": encode_file_data_uri(os.path.join(folder, fname))})
        return items

    expansions = {
        "props": load_expansion("Expansion_Props"),
        "familiars": load_expansion("Expansion_Familiars"),
        "collectibles": load_expansion("Expansion_Collectibles"),
    }

    out_path = "artifacts/file_generation/ttl=63d/output/Autumn_Herb_Witch_Village_Studio_Simulator.html"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    autumn_html = build_simulator_html(
        title="Autumn Herb Witch Village",
        widget_html=w_html,
        widget_css=w_css,
        widget_js=w_js,
        fields_data=w_fields,
        sprite_map=sprite_map,
        expansions=expansions,
        default_level=17,
    )
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(autumn_html)
    print(f"Built {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB, {len(sprite_map)} wired sprites)")


if __name__ == "__main__":
    main()
