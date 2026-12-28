/**
 * Generates an authentic StreamElements-style Split Studio Simulator (`demo.html`)
 * for every product category so shoppers visualize exactly how the widget looks live on stream.
 *
 * Left: Realistic 16:9 / 9:16 OBS-style stream viewport with mock webcam, chat, alerts, and backdrops.
 * Right: StreamElements-style collapsible Custom Fields accordion sidebar (native <details>/<summary>).
 */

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

export function buildStudioSimulatorHtml(item) {
  const theme = item.theme || {};
  const isPet = item.category === 'stream-pets';
  const cfg = {
    slug: item.slug,
    name: item.name,
    subtitle: item.subtitle,
    category: item.category,
    primary: theme.primary || theme.accent || '#74C496',
    accent: theme.accent && theme.accent !== theme.primary ? theme.accent : '#FF8FA8',
    soft: theme.soft || '#FFF4EC',
    sky: theme.sky || '#E3F4FF',
    ink: theme.dark || '#1A1A22',
    isBunny: ['clover', 'bao', 'ruby_hare'].includes(item.slug),
    hasHalo: item.slug === 'catangel',
    hasHeadphones: item.slug === 'beatcat',
    outfits: item.features?.outfits || ['Lv.1 Starter', 'Lv.2 Cozy', 'Lv.3 Signature', 'Lv.4 Festive', 'Lv.5 Royal'],
    animations: item.features?.animations || ['Idle Breathe', 'Happy Bounce', 'Wiggle Dance', 'Wave', 'Spin', 'Sleepy Nap'],
    expressions: item.features?.expressions || ['Smile', 'Blink', 'Excited', 'Sleepy', 'Blush', 'Wink'],
    gags: item.features?.gags || ['Heart Shower', 'Drink Sip', 'Confetti Pop', 'Star Bonk', 'Petal Rain', 'Level-Up'],
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(item.name)} — StreamElements Studio Simulator | Streamochi</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root{--ui-bg:#111319;--panel:#181B24;--panel-2:#202431;--line:rgba(255,255,255,.1);--txt:#F4F6FB;--muted:#9CA3B8;--brand:${esc(cfg.primary)};--accent:${esc(cfg.accent)}}
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;font-family:'Plus Jakarta Sans',system-ui,sans-serif;background:var(--ui-bg);color:var(--txt);overflow:hidden}
  .studio{display:grid;grid-template-columns:minmax(0,1fr) 316px;height:100vh}
  .studio.is-fs-fallback{position:fixed;inset:0;z-index:9999;height:100dvh;width:100vw;background:var(--ui-bg)}
  .ev-btn.fs-btn{background:rgba(107,189,246,.16);border-color:rgba(107,189,246,.45);color:#CBEBFF}
  .mobile-canvas-toggle{display:none}
  .sb-search{width:100%;margin-top:7px;padding:6px 9px;border-radius:7px;border:1px solid var(--line);background:#12141C;color:var(--txt);font:inherit;font-size:12px}
  .se-acc[hidden],.fld[hidden]{display:none!important}

  /* ---- Left Studio Canvas Column ---- */
  .viewport-col{display:flex;flex-direction:column;min-width:0;min-height:0;background:radial-gradient(circle at top,#1D2130,#0E1016)}
  .topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px;border-bottom:1px solid var(--line);background:#141720;font-size:12px}
  .topbar-left{display:flex;align-items:center;gap:10px;min-width:0}
  .live-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:rgba(61,166,114,.18);color:#6EE7B7;font-weight:800;font-size:11px;white-space:nowrap}
  .live-badge::before{content:"";width:7px;height:7px;border-radius:50%;background:#34D399}
  .scene-title{font-weight:700;color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .topbar-actions{display:flex;flex-wrap:wrap;gap:5px}
  .ev-btn{padding:5px 9px;border-radius:7px;border:1px solid var(--line);background:var(--panel-2);color:var(--txt);font:inherit;font-size:11px;font-weight:700;cursor:pointer}
  .ev-btn:hover{border-color:var(--accent);background:#292E3F}
  .ev-btn.active{background:var(--brand);color:#0D1310;border-color:var(--brand)}

  .canvas-wrap{flex:1;display:flex;align-items:center;justify-content:center;padding:16px;min-height:300px;overflow:hidden}
  .stream-frame{position:relative;width:100%;max-width:960px;aspect-ratio:16/9;border-radius:14px;overflow:hidden;border:2px solid rgba(255,255,255,.16);box-shadow:0 24px 60px rgba(0,0,0,.55);background:#1B1D26;transition:aspect-ratio .22s ease,max-width .22s ease}
  .stream-frame.vertical{aspect-ratio:9/16;max-width:300px}

  /* Realistic Stream Backdrops */
  .stream-bg{position:absolute;inset:0;overflow:hidden}
  .bg-cozy{background:linear-gradient(155deg,#2F263B 0%,#1F2B3F 55%,#1B1829 100%)}
  .bg-cozy::before{content:"";position:absolute;inset:auto 8% 12% 8%;height:32%;border-radius:18px;background:linear-gradient(180deg,#4A3B58,#2D2337);box-shadow:0 0 0 2px rgba(255,214,170,.16)}
  .bg-cozy::after{content:"";position:absolute;right:14%;top:12%;width:180px;height:180px;border-radius:50%;background:radial-gradient(circle,rgba(255,198,145,.34),transparent 68%)}
  .bg-game{background:linear-gradient(180deg,#0E1824 0%,#162436 52%,#0B1018 100%)}
  .bg-game::before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(107,189,246,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(107,189,246,.08) 1px,transparent 1px);background-size:44px 44px}
  .bg-game::after{content:"MATCH LIVE · 12:41";position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:4px 12px;border-radius:6px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.16);font-size:10px;font-weight:800;letter-spacing:.08em;color:#8ED0FA}
  .bg-pastel{background:linear-gradient(175deg,#CFEAFF 0%,#FFF2F6 62%,#D9F5E5 100%)}
  .bg-pastel::before{content:"";position:absolute;left:-10%;right:-10%;bottom:-14%;height:42%;border-radius:50% 50% 0 0;background:#9ADBAE}
  .bg-checker{background-color:#F2F0EC;background-image:linear-gradient(45deg,#DCD8D0 25%,transparent 25%),linear-gradient(-45deg,#DCD8D0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#DCD8D0 75%),linear-gradient(-45deg,transparent 75%,#DCD8D0 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0}
  .bg-green{background:#00B140}

  /* Mock Streamer Elements */
  .mock-cam{position:absolute;top:16px;right:16px;width:24%;min-width:110px;aspect-ratio:16/9;border-radius:10px;background:linear-gradient(145deg,#252A3A,#141822);border:2.5px solid var(--accent);display:flex;align-items:flex-end;justify-content:center;overflow:hidden;box-shadow:0 10px 24px rgba(0,0,0,.35);z-index:2}
  .mock-cam-sil{width:46%;height:68%;border-radius:50% 50% 10px 10px;background:linear-gradient(180deg,rgba(255,255,255,.26),rgba(255,255,255,.08));position:relative}
  .mock-cam-tag{position:absolute;top:5px;left:6px;padding:1px 6px;border-radius:4px;background:rgba(0,0,0,.6);font-size:9px;font-weight:800;letter-spacing:.04em;color:#FFF}
  .mock-chat{position:absolute;top:16px;left:16px;width:28%;min-width:130px;max-width:220px;display:flex;flex-direction:column;gap:5px;z-index:2;pointer-events:none}
  .m-msg{padding:5px 8px;border-radius:8px;background:rgba(16,18,26,.78);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.12);font-size:10px;color:#F3F4F6;line-height:1.3}
  .m-msg b{color:var(--accent)}
  .mock-bar{position:absolute;top:0;left:0;right:0;height:24px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;background:rgba(12,14,20,.65);font-size:10px;font-weight:700;color:rgba(255,255,255,.85);z-index:3}
  .mock-hidden{display:none!important}

  .alert-banner{position:absolute;top:36px;left:50%;transform:translateX(-50%) translateY(-14px);z-index:9;padding:9px 18px;border-radius:999px;background:rgba(20,22,30,.94);border:2px solid var(--accent);color:#FFF;font-size:12px;font-weight:800;box-shadow:0 12px 30px rgba(0,0,0,.45);opacity:0;transition:opacity .2s ease,transform .2s ease;pointer-events:none;white-space:nowrap}
  .alert-banner.show{opacity:1;transform:translateX(-50%) translateY(0)}

  /* Positioned Widget Layer */
  .widget-anchor{position:absolute;z-index:5;transform-origin:center center;transition:left .14s ease,top .14s ease,opacity .15s ease;pointer-events:none}
  .widget-inner{display:flex;flex-direction:column;align-items:center;gap:6px;transform-origin:center center}
  .widget-hud{display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.94);color:#1A1A22;font-size:11px;font-weight:800;box-shadow:0 4px 14px rgba(0,0,0,.22);white-space:nowrap}
  .xp-track{width:54px;height:6px;border-radius:999px;background:rgba(26,26,34,.14);overflow:hidden}
  .xp-fill{height:100%;background:var(--brand);transition:width .3s ease}

  /* Pet Animations */
  .pet-wrap.anim-0{animation:breathe 2.4s ease-in-out infinite}
  .pet-wrap.anim-1{animation:bounce .55s ease-in-out infinite}
  .pet-wrap.anim-2{animation:dance .65s ease-in-out infinite}
  .pet-wrap.anim-3{animation:wave .9s ease-in-out infinite}
  .pet-wrap.anim-4{animation:spin .95s ease-in-out infinite}
  .pet-wrap.anim-5{animation:nap 2.8s ease-in-out infinite}
  .pet-wrap.talking{transform:scale(1.07) translateY(-9px)!important}
  @keyframes breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.03,.97)}}
  @keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-20px) scale(.96,1.05)}}
  @keyframes dance{0%,100%{transform:rotate(-6deg) translateX(-7px)}50%{transform:rotate(6deg) translateX(7px) translateY(-10px)}}
  @keyframes wave{0%,100%{transform:rotate(0)}25%{transform:rotate(7deg)}75%{transform:rotate(-7deg)}}
  @keyframes spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}
  @keyframes nap{0%,100%{transform:scale(1.05,.94)}50%{transform:scale(1.08,.91)}}

  .particle{position:absolute;font-size:20px;z-index:8;pointer-events:none;animation:pop 1.05s ease-out forwards}
  @keyframes pop{0%{opacity:1;transform:translate(0,0) scale(.6)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.2)}}

  /* Non-pet Widget Cards inside Stream Canvas */
  .sim-card{min-width:250px;max-width:390px;padding:14px 16px;border-radius:16px;background:rgba(255,255,255,.95);color:#1A1A22;border:2.5px solid var(--brand);box-shadow:0 14px 36px rgba(0,0,0,.32)}
  .sim-card.dark{background:rgba(22,24,34,.92);color:#F4F6FB}
  .sim-card.berry{background:rgba(255,238,244,.96);color:#2B1620}
  .sim-card h3{font-family:'Fredoka',sans-serif;font-size:1.15rem;margin:0 0 4px}
  .goal-track{height:12px;border-radius:999px;background:rgba(0,0,0,.14);overflow:hidden;margin-top:6px}
  .goal-fill{height:100%;background:var(--accent);transition:width .3s ease}
  .chat-item{margin-top:6px;padding:6px 9px;border-radius:10px;background:rgba(0,0,0,.06);font-size:11px;display:flex;gap:6px;align-items:center}
  .sim-card.dark .chat-item{background:rgba(255,255,255,.08)}
  .role-pill{padding:1px 6px;border-radius:999px;background:var(--brand);color:#FFF;font-size:9px;font-weight:800}
  .crowd-strip{display:flex;gap:10px;align-items:flex-end;justify-content:center;padding:6px 10px}
  .chibi{display:flex;flex-direction:column;align-items:center;transition:transform .25s ease}
  .chibi .head{width:34px;height:30px;border-radius:16px;background:#FFF;border:2.5px solid #1A1A22;display:grid;place-items:center;font-size:10px;color:#1A1A22;font-weight:800}
  .chibi .tag{margin-top:2px;padding:1px 6px;border-radius:999px;background:#1A1A22;color:#FFF;font-size:9px;font-weight:700;white-space:nowrap}
  .chibi.hop{animation:hop .42s ease-in-out 2}
  @keyframes hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-24px)}}

  .bottom-status{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 14px;border-top:1px solid var(--line);background:#141720;font-size:11px;color:var(--muted)}

  /* ---- Right StreamElements-Style Custom Fields Sidebar ---- */
  .sidebar{display:flex;flex-direction:column;background:var(--panel);border-left:1px solid var(--line);min-height:0;height:100%}
  .sb-head{padding:12px 14px;border-bottom:1px solid var(--line);background:#141720}
  .sb-head-eyebrow{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#8ED0FA;font-weight:800}
  .sb-head h1{font-family:'Fredoka',sans-serif;font-size:1.08rem;margin:2px 0 0;color:var(--txt)}
  .sb-scroll{flex:1;overflow-y:auto;padding:8px}

  .se-acc{border:1px solid var(--line);border-radius:10px;background:var(--panel-2);margin-bottom:7px;overflow:hidden}
  .se-acc summary{list-style:none;display:flex;align-items:center;gap:7px;padding:9px 11px;font-size:12px;font-weight:800;color:var(--txt);cursor:pointer;user-select:none}
  .se-acc summary::-webkit-details-marker{display:none}
  .se-acc summary::before{content:"▸";display:inline-block;font-size:11px;color:var(--muted);transition:transform .16s ease}
  .se-acc[open] summary::before{transform:rotate(90deg);color:var(--accent)}
  .se-acc::details-content{interpolate-size:allow-keywords;overflow:clip;contain:layout}
  .se-acc:not([open])::details-content{block-size:0}
  @media(prefers-reduced-motion:no-preference){
    .se-acc::details-content{transition:block-size,content-visibility,display;transition-duration:.22s;transition-behavior:allow-discrete}
  }
  .se-body{padding:2px 11px 11px;display:flex;flex-direction:column;gap:9px;border-top:1px solid var(--line)}

  .fld{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--muted);font-weight:600}
  .fld-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--muted);font-weight:600}
  .fld-val{color:var(--txt);font-weight:800;font-variant-numeric:tabular-nums}
  input[type=text],select{width:100%;padding:6px 8px;border-radius:7px;border:1px solid var(--line);background:#12141C;color:var(--txt);font:inherit;font-size:12px}
  input[type=range]{width:100%;accent-color:var(--brand);cursor:pointer}
  input[type=color]{width:38px;height:26px;padding:1px;border-radius:6px;border:1px solid var(--line);background:#12141C;cursor:pointer}
  .check-row{display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--txt);font-weight:600;cursor:pointer}
  .check-row input{accent-color:var(--brand);width:15px;height:15px}
  .pill-grid{display:flex;flex-wrap:wrap;gap:5px}
  .p-btn{padding:5px 8px;border-radius:7px;border:1px solid var(--line);background:#12141C;color:var(--txt);font:inherit;font-size:11px;font-weight:700;cursor:pointer}
  .p-btn:hover{border-color:var(--accent)}
  .p-btn.active{background:var(--brand);color:#0D1310;border-color:var(--brand)}
  .p-btn.gag{background:rgba(255,143,168,.16);border-color:var(--accent)}
  .pos-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
  .color-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .sb-foot{padding:9px 12px;border-top:1px solid var(--line);background:#141720;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px;color:var(--muted)}

  @media(max-width:780px){
    html,body{overflow:hidden;height:100dvh}
    .studio{display:flex;flex-direction:column;height:100dvh;min-height:0;overflow:hidden}
    /* Dedicated Mobile Fullscreen Split: desktop 16:9 canvas pinned at top, scrollable settings below */
    .viewport-col{flex:0 0 auto;z-index:20;box-shadow:0 10px 26px rgba(0,0,0,.5)}
    .topbar{padding:6px 9px;gap:5px}
    .scene-title{display:none}
    .topbar-actions{width:100%;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
    .topbar-actions::-webkit-scrollbar{display:none}
    .ev-btn{flex-shrink:0;padding:6px 10px;font-size:11px}
    .mobile-canvas-toggle{display:inline-flex}
    .canvas-wrap{flex:0 0 auto;padding:7px 9px;min-height:0}
    .stream-frame{max-width:100%;border-radius:10px}
    .stream-frame.vertical{max-width:140px;max-height:240px}
    .studio.compact-canvas .canvas-wrap{padding:5px 8px}
    .studio.compact-canvas .stream-frame{max-width:250px}
    .bottom-status{display:none}
    .sidebar{flex:1 1 auto;min-height:0;border-left:0;border-top:1px solid var(--line);height:auto}
    .sb-head{padding:8px 10px}
    .sb-scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 10px 24px}
    .p-btn{padding:9px 11px;font-size:12px}
    input[type=text],select,.sb-search{font-size:16px;padding:8px 10px}
  }
</style>
</head>
<body>
<div class="studio">
  <section class="viewport-col" aria-label="Simulated Live Stream Canvas">
    <div class="topbar">
      <div class="topbar-left">
        <span class="live-badge">OBS PREVIEW</span>
        <span class="scene-title" id="top-title">${esc(item.name)} · 16:9</span>
      </div>
      <div class="topbar-actions">
        <button type="button" class="ev-btn" data-event="follow">Follow</button>
        <button type="button" class="ev-btn" data-event="sub">Sub</button>
        <button type="button" class="ev-btn" data-event="raid">Raid</button>
        <button type="button" class="ev-btn" data-event="tip">Tip $5</button>
        <button type="button" class="ev-btn mobile-canvas-toggle" id="canvas-size-btn">Compact</button>
        <button type="button" class="ev-btn fs-btn" id="fs-btn" aria-pressed="false">⛶ Fullscreen</button>
      </div>
    </div>

    <div class="canvas-wrap">
      <div class="stream-frame" id="stream-frame">
        <div class="stream-bg bg-cozy" id="stream-bg"></div>
        <div class="mock-bar" id="mock-bar"><span>● LIVE · twitch.tv/yourchannel</span><span id="viewer-count">128 viewers</span></div>
        <div class="mock-chat" id="mock-chat">
          <div class="m-msg"><b>MochiMod:</b> Welcome to the cozy stream!</div>
          <div class="m-msg"><b>Strawberry:</b> Obsessed with this overlay!</div>
        </div>
        <div class="mock-cam" id="mock-cam">
          <span class="mock-cam-tag">CAM</span>
          <div class="mock-cam-sil"></div>
        </div>
        <div class="alert-banner" id="alert-banner"></div>
        <div class="widget-anchor" id="widget-anchor">
          <div class="widget-inner" id="widget-inner"></div>
        </div>
      </div>
    </div>

    <div class="bottom-status">
      <span id="status-line">Ready · Drag sliders on the right just like StreamElements Custom Fields</span>
      <span id="pos-readout">X 50% · Y 72% · 100%</span>
    </div>
  </section>

  <aside class="sidebar" aria-label="StreamElements Custom Fields Panel">
    <div class="sb-head">
      <div class="sb-head-eyebrow">StreamElements Settings Panel</div>
      <h1>${esc(item.name)} Fields</h1>
      <input type="search" class="sb-search" id="field-search" placeholder="Search settings…" aria-label="Search widget settings">
    </div>

    <div class="sb-scroll">
      <details class="se-acc" open>
        <summary>General &amp; Transform</summary>
        <div class="se-body">
          <label class="fld">Display Name
            <input type="text" id="ctrl-name" value="${esc(item.name)}" maxlength="32">
          </label>
          <div class="fld">
            <div class="fld-row"><span>Scale</span><span class="fld-val" id="val-scale">100%</span></div>
            <input type="range" id="ctrl-scale" min="55" max="150" value="100">
          </div>
          <div class="fld">
            <span>Quick Position Presets</span>
            <div class="pos-grid">
              <button type="button" class="p-btn" data-pos="18,28">TL</button>
              <button type="button" class="p-btn" data-pos="82,28">TR</button>
              <button type="button" class="p-btn" data-pos="50,55">C</button>
              <button type="button" class="p-btn" data-pos="20,76">BL</button>
              <button type="button" class="p-btn" data-pos="80,76">BR</button>
            </div>
          </div>
          <div class="fld">
            <div class="fld-row"><span>Horizontal (X)</span><span class="fld-val" id="val-x">50%</span></div>
            <input type="range" id="ctrl-x" min="10" max="90" value="50">
          </div>
          <div class="fld">
            <div class="fld-row"><span>Vertical (Y)</span><span class="fld-val" id="val-y">70%</span></div>
            <input type="range" id="ctrl-y" min="15" max="88" value="70">
          </div>
          <div class="fld">
            <div class="fld-row"><span>Opacity</span><span class="fld-val" id="val-op">100%</span></div>
            <input type="range" id="ctrl-op" min="35" max="100" value="100">
          </div>
          <label class="check-row"><span>Flip Horizontally</span><input type="checkbox" id="ctrl-flip"></label>
          <label class="check-row"><span>Show HUD / Nameplate</span><input type="checkbox" id="ctrl-hud" checked></label>
        </div>
      </details>

      <details class="se-acc" open>
        <summary>Stream Scene Backdrop</summary>
        <div class="se-body">
          <label class="fld">Background Preset
            <select id="ctrl-bg">
              <option value="bg-cozy" selected>Cozy Desk / Just Chatting</option>
              <option value="bg-game">Dark FPS Gameplay</option>
              <option value="bg-pastel">Pastel Indie Game</option>
              <option value="bg-checker">Transparent Checker</option>
              <option value="bg-green">Chroma Key Green</option>
            </select>
          </label>
          <div class="pill-grid">
            <button type="button" class="p-btn active" data-aspect="16:9">16:9 Desktop</button>
            <button type="button" class="p-btn" data-aspect="9:16">9:16 Vertical</button>
          </div>
          <label class="check-row"><span>Show Mock Webcam</span><input type="checkbox" id="ctrl-cam" checked></label>
          <label class="check-row"><span>Show Mock Chat Box</span><input type="checkbox" id="ctrl-chat" checked></label>
          <label class="check-row"><span>Show Live Top Bar</span><input type="checkbox" id="ctrl-bar" checked></label>
        </div>
      </details>

      <details class="se-acc" open>
        <summary>${isPet ? 'Pet Outfits, Dances &amp; Voice' : 'Widget Controls'}</summary>
        <div class="se-body" id="product-controls"></div>
      </details>

      <details class="se-acc">
        <summary>Colors &amp; Theme</summary>
        <div class="se-body">
          <div class="color-pair">
            <label class="fld">Primary <input type="color" id="ctrl-primary" value="${esc(cfg.primary)}"></label>
            <label class="fld">Accent <input type="color" id="ctrl-accent" value="${esc(cfg.accent)}"></label>
          </div>
        </div>
      </details>

      <details class="se-acc">
        <summary>Chat Command Simulator</summary>
        <div class="se-body">
          <label class="fld">Send Chat Message
            <input type="text" id="chat-input" value="This looks so cute on stream!">
          </label>
          <button type="button" class="p-btn active" id="send-chat-btn">Send as Viewer</button>
        </div>
      </details>
    </div>

    <div class="sb-foot">
      <span>Mirrors SE Custom Widget Panel</span>
      <button type="button" class="ev-btn" id="reset-btn">Reset</button>
    </div>
  </aside>
</div>

<script>
const CFG = ${safeJsonScript(cfg)};
const state = {
  name: CFG.name,
  scale: 100,
  x: 50,
  y: CFG.category === 'chat-widgets' ? 54 : 68,
  opacity: 100,
  flip: false,
  showHud: true,
  primary: CFG.primary,
  accent: CFG.accent,
  outfit: 0,
  anim: 0,
  expr: 0,
  xp: 25,
  level: 1,
  talking: false,
  biome: 'Spring Blossom',
  villagers: 4,
  coins: 120,
  crowd: ['Mochi', 'Kiko', 'Yuzu', 'Pipo'],
  showBadges: true,
  widgetTheme: 'light',
  goal: 72,
  sceneIdx: 0,
};

const frame = document.getElementById('stream-frame');
const bgEl = document.getElementById('stream-bg');
const anchor = document.getElementById('widget-anchor');
const inner = document.getElementById('widget-inner');
const prodCtrls = document.getElementById('product-controls');
const statusLine = document.getElementById('status-line');
const alertBanner = document.getElementById('alert-banner');
const mockChat = document.getElementById('mock-chat');
let talkTimer = null;
let alertTimer = null;

function setStatus(msg){ statusLine.textContent = msg; }
function showAlert(msg){
  alertBanner.textContent = msg;
  alertBanner.classList.add('show');
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => alertBanner.classList.remove('show'), 2100);
}
function appendChat(user, text){
  const el = document.createElement('div');
  el.className = 'm-msg';
  const b = document.createElement('b');
  b.textContent = user + ': ';
  el.appendChild(b);
  el.appendChild(document.createTextNode(text));
  mockChat.appendChild(el);
  while (mockChat.children.length > 4) mockChat.firstChild.remove();
}
function spawnParticles(syms){
  const list = syms || ['♥','✦','●','✿'];
  for (let i = 0; i < 9; i++) {
    const p = document.createElement('span');
    p.className = 'particle';
    p.textContent = list[i % list.length];
    p.style.color = i % 2 === 0 ? state.accent : state.primary;
    p.style.left = state.x + '%';
    p.style.top = (state.y - 6) + '%';
    p.style.setProperty('--dx', ((Math.random() - 0.5) * 180) + 'px');
    p.style.setProperty('--dy', (-50 - Math.random() * 110) + 'px');
    frame.appendChild(p);
    setTimeout(() => p.remove(), 1100);
  }
}

function applyTransform(){
  document.documentElement.style.setProperty('--brand', state.primary);
  document.documentElement.style.setProperty('--accent', state.accent);
  anchor.style.left = state.x + '%';
  anchor.style.top = state.y + '%';
  anchor.style.opacity = String(state.opacity / 100);
  anchor.style.transform = 'translate(-50%, -50%) scale(' + (state.scale / 100) + ') ' + (state.flip ? 'scaleX(-1)' : '');
  document.getElementById('val-scale').textContent = state.scale + '%';
  document.getElementById('val-x').textContent = state.x + '%';
  document.getElementById('val-y').textContent = state.y + '%';
  document.getElementById('val-op').textContent = state.opacity + '%';
  document.getElementById('pos-readout').textContent = 'X ' + state.x + '% · Y ' + state.y + '% · ' + state.scale + '%';
}

function petSvgMarkup(){
  const ears = CFG.isBunny
    ? '<ellipse cx="92" cy="52" rx="22" ry="44" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6"/><ellipse cx="168" cy="52" rx="22" ry="44" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6"/><ellipse cx="92" cy="56" rx="10" ry="26" fill="' + state.accent + '"/><ellipse cx="168" cy="56" rx="10" ry="26" fill="' + state.accent + '"/>'
    : '<polygon points="64,104 78,36 118,80" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6" stroke-linejoin="round"/><polygon points="196,104 182,36 142,80" fill="#FFF" stroke="' + CFG.ink + '" stroke-width="6" stroke-linejoin="round"/><polygon points="78,94 84,54 108,82" fill="' + state.accent + '"/><polygon points="182,94 176,54 152,82" fill="' + state.accent + '"/>';
  const halo = CFG.hasHalo ? '<ellipse cx="130" cy="30" rx="44" ry="11" fill="none" stroke="#F6C453" stroke-width="7"/>' : '';
  const crown = state.outfit === 4 ? '<path d="M98 76 L108 42 L130 62 L152 42 L162 76 Z" fill="#F6C453" stroke="' + CFG.ink + '" stroke-width="5" stroke-linejoin="round"/>'
    : state.outfit === 2 ? '<ellipse cx="130" cy="70" rx="50" ry="18" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="5"/>'
    : state.outfit === 0 ? '<ellipse cx="116" cy="68" rx="16" ry="9" transform="rotate(-20 116 68)" fill="' + state.primary + '" stroke="' + CFG.ink + '" stroke-width="4"/><ellipse cx="144" cy="68" rx="16" ry="9" transform="rotate(20 144 68)" fill="' + state.primary + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const cape = state.outfit >= 3 ? '<path d="M56 168 Q130 140 204 168 L216 216 Q130 228 44 216 Z" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="5"/>' : '';
  const scarf = state.outfit >= 1 ? '<rect x="64" y="164" width="132" height="28" rx="14" fill="' + state.primary + '" stroke="' + CFG.ink + '" stroke-width="5"/><rect x="112" y="176" width="26" height="44" rx="10" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const phones = CFG.hasHeadphones ? '<path d="M56 130 C56 54 204 54 204 130" fill="none" stroke="' + CFG.ink + '" stroke-width="10" stroke-linecap="round"/><rect x="40" y="114" width="24" height="44" rx="12" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/><rect x="196" y="114" width="24" height="44" rx="12" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>' : '';
  const eyes = state.expr === 3
    ? '<path d="M90 132 Q102 140 114 132" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/><path d="M146 132 Q158 140 170 132" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/>'
    : state.expr === 5
      ? '<circle cx="102" cy="130" r="9" fill="' + CFG.ink + '"/><circle cx="99" cy="126" r="3" fill="#FFF"/><path d="M146 130 Q158 118 170 130" fill="none" stroke="' + CFG.ink + '" stroke-width="5" stroke-linecap="round"/>'
      : state.expr === 2
        ? '<path d="M90 132 Q102 116 114 132" fill="none" stroke="' + CFG.ink + '" stroke-width="6" stroke-linecap="round"/><path d="M146 132 Q158 116 170 132" fill="none" stroke="' + CFG.ink + '" stroke-width="6" stroke-linecap="round"/>'
        : '<circle cx="102" cy="130" r="' + (state.expr === 1 ? 3 : 9) + '" fill="' + CFG.ink + '"/><circle cx="99" cy="126" r="3" fill="#FFF"/><circle cx="158" cy="130" r="' + (state.expr === 1 ? 3 : 9) + '" fill="' + CFG.ink + '"/><circle cx="155" cy="126" r="3" fill="#FFF"/>';
  const mouth = state.expr === 2 || state.talking
    ? '<ellipse cx="130" cy="154" rx="12" ry="10" fill="' + state.accent + '" stroke="' + CFG.ink + '" stroke-width="4"/>'
    : '<path d="M116 148 Q130 164 144 148" fill="none" stroke="' + CFG.ink + '" stroke-width="4.5" stroke-linecap="round"/>';
  return '<svg viewBox="0 0 260 250" width="166" height="160" aria-label="' + escapeHtml(CFG.name) + '">'
    + '<ellipse cx="130" cy="220" rx="76" ry="14" fill="rgba(0,0,0,.25)"/>'
    + halo + cape + ears + phones
    + '<rect x="54" y="72" width="152" height="132" rx="64" fill="#FFFFFF" stroke="' + CFG.ink + '" stroke-width="6"/>'
    + crown
    + '<ellipse cx="80" cy="146" rx="15" ry="9" fill="' + state.accent + '" opacity="' + (state.expr === 4 ? '.95' : '.62') + '"/>'
    + '<ellipse cx="180" cy="146" rx="15" ry="9" fill="' + state.accent + '" opacity="' + (state.expr === 4 ? '.95' : '.62') + '"/>'
    + eyes + mouth + scarf + '</svg>';
}

function renderWidget(){
  applyTransform();
  if (CFG.category === 'stream-pets') {
    const hud = state.showHud
      ? '<div class="widget-hud"><span>' + escapeHtml(state.name) + ' · Lv.' + state.level + '</span><div class="xp-track"><div class="xp-fill" style="width:' + state.xp + '%"></div></div></div>'
      : '';
    inner.innerHTML = hud + '<div class="pet-wrap anim-' + state.anim + (state.talking ? ' talking' : '') + '">' + petSvgMarkup() + '</div>';
  } else if (CFG.category === 'stream-villages') {
    const colors = { 'Spring Blossom':'#E9F9EF', 'Summer Breeze':'#E3F4FF', 'Autumn Maple':'#FFF0E0', 'Winter Snow':'#EEF3FF' };
    const cardBg = colors[state.biome] || '#E9F9EF';
    inner.innerHTML = '<div class="sim-card" style="background:' + cardBg + ';text-align:center;min-width:290px">'
      + (state.showHud ? '<div style="font-size:10px;font-weight:800;opacity:.7;letter-spacing:.06em">' + escapeHtml(state.name).toUpperCase() + '</div>' : '')
      + '<h3>' + escapeHtml(state.biome) + '</h3>'
      + '<div style="font-size:12px;font-weight:700;margin-bottom:8px">' + state.villagers + ' Villagers · ' + state.coins + ' Coins</div>'
      + '<div style="font-size:22px;letter-spacing:4px">' + '🏠'.repeat(Math.min(6, state.villagers)) + '</div></div>';
  } else if (CFG.category === 'avatars-army') {
    const roles = ['VIP','MOD','SUB','VIEW'];
    inner.innerHTML = (state.showHud ? '<div class="widget-hud">' + escapeHtml(state.name) + ' · ' + state.crowd.length + ' Active</div>' : '')
      + '<div class="crowd-strip">'
      + state.crowd.slice(-6).map((n,i)=>'<div class="chibi"><div class="head" style="border-color:' + (i%2?state.accent:state.primary) + '">•‿•</div>'
      + (state.showHud ? '<span class="tag">' + (state.showBadges ? roles[i%4]+' · ' : '') + escapeHtml(n) + '</span>' : '') + '</div>').join('')
      + '</div>';
  } else if (CFG.category === 'chat-widgets') {
    const cls = state.widgetTheme === 'dark' ? ' dark' : state.widgetTheme === 'berry' ? ' berry' : '';
    inner.innerHTML = '<div class="sim-card' + cls + '">'
      + (state.showHud ? '<div style="font-size:10px;font-weight:800;display:flex;justify-content:space-between"><span>' + escapeHtml(state.name) + ' GOAL</span><span>' + state.goal + ' / 100</span></div><div class="goal-track"><div class="goal-fill" style="width:' + state.goal + '%"></div></div>' : '')
      + '<div class="chat-item">' + (state.showBadges ? '<span class="role-pill">MOD</span>' : '') + '<span><b>MochiMod:</b> Cozy vibes!</span></div>'
      + '<div class="chat-item">' + (state.showBadges ? '<span class="role-pill" style="background:var(--accent)">SUB</span>' : '') + '<span><b>CloudKoi:</b> Super clean chat box!</span></div></div>';
  } else {
    const scenes = CFG.category === 'bundles'
      ? [['Clover Pet', '5 Outfits + Auto Voice Mode'], ['Sky Mochi Scenes', 'Starting Soon · BRB · Ending'], ['Strawberry Chat', 'Bubble Chat, Alerts & Goals']]
      : [['Starting Soon', 'Live in 04:58 · Grab tea'], ['Just Chatting', 'Dual-frame cam & readable chat'], ['Gameplay HUD', 'Clean 16:9 & 4:3 webcam border'], ['Be Right Back', 'Quick stretch break'], ['Stream Ending', 'Thanks for hanging out!']];
    const s = scenes[state.sceneIdx % scenes.length];
    inner.innerHTML = '<div class="sim-card" style="text-align:center;min-width:290px">'
      + (state.showHud ? '<div class="role-pill" style="display:inline-block;margin-bottom:6px">' + escapeHtml(state.name) + '</div>' : '')
      + '<h3>' + escapeHtml(s[0]) + '</h3><div style="font-size:12px;opacity:.78">' + escapeHtml(s[1]) + '</div></div>';
  }
}

function escapeHtml(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function addXp(gain){
  state.xp += gain;
  while (state.xp >= 100) {
    state.xp -= 100;
    state.level = Math.min(5, state.level + 1);
    state.outfit = state.level - 1;
    showAlert('🎉 ' + state.name + ' evolved to Lv.' + state.level + '!');
    spawnParticles(['✦','★','♥','✿']);
  }
  const sel = document.getElementById('ctrl-outfit');
  if (sel) sel.value = String(state.outfit);
  renderWidget();
}

function mkEl(tag, attrs, text){
  const el = document.createElement(tag);
  if (attrs) Object.entries(attrs).forEach(([k,v]) => el.setAttribute(k, v));
  if (text != null) el.textContent = text;
  return el;
}

function buildProductControls(){
  prodCtrls.innerHTML = '';
  if (CFG.category === 'stream-pets') {
    const lblO = mkEl('label', { class: 'fld' }, 'Evolving Rank Outfit');
    const selO = mkEl('select', { id: 'ctrl-outfit' });
    CFG.outfits.forEach((o,i) => { const opt = mkEl('option', { value: String(i) }, o); selO.appendChild(opt); });
    selO.onchange = () => { state.outfit = Number(selO.value); state.level = state.outfit + 1; renderWidget(); setStatus('Switched to ' + CFG.outfits[state.outfit]); };
    lblO.appendChild(selO); prodCtrls.appendChild(lblO);

    const lblA = mkEl('label', { class: 'fld' }, 'Animation / Dance');
    const selA = mkEl('select', { id: 'ctrl-anim' });
    CFG.animations.forEach((a,i) => selA.appendChild(mkEl('option', { value: String(i) }, a)));
    selA.onchange = () => { state.anim = Number(selA.value); renderWidget(); setStatus('Playing: ' + CFG.animations[state.anim]); };
    lblA.appendChild(selA); prodCtrls.appendChild(lblA);

    const lblE = mkEl('label', { class: 'fld' }, 'Mood Expression');
    const selE = mkEl('select', { id: 'ctrl-expr' });
    CFG.expressions.forEach((x,i) => selE.appendChild(mkEl('option', { value: String(i) }, x)));
    selE.onchange = () => { state.expr = Number(selE.value); renderWidget(); };
    lblE.appendChild(selE); prodCtrls.appendChild(lblE);

    const gagWrap = mkEl('div', { class: 'fld' }, 'Trigger Visual Gag (+25 XP)');
    const gagGrid = mkEl('div', { class: 'pill-grid' });
    CFG.gags.forEach((g) => {
      const b = mkEl('button', { type: 'button', class: 'p-btn gag' }, g);
      b.onclick = () => { spawnParticles(); showAlert(g + ' (+25 XP)'); addXp(25); setStatus('Triggered gag: ' + g); };
      gagGrid.appendChild(b);
    });
    gagWrap.appendChild(gagGrid); prodCtrls.appendChild(gagWrap);

    const voiceBtn = mkEl('button', { type: 'button', class: 'p-btn', id: 'voice-btn' }, 'PNGTuber+ Auto Voice: OFF');
    voiceBtn.onclick = () => {
      if (talkTimer) {
        clearInterval(talkTimer); talkTimer = null; state.talking = false;
        voiceBtn.textContent = 'PNGTuber+ Auto Voice: OFF'; voiceBtn.classList.remove('active');
        renderWidget();
      } else {
        voiceBtn.textContent = 'PNGTuber+ Auto Voice: TALKING'; voiceBtn.classList.add('active');
        talkTimer = setInterval(() => { state.talking = !state.talking; renderWidget(); }, 220);
      }
    };
    prodCtrls.appendChild(voiceBtn);
  } else if (CFG.category === 'stream-villages') {
    const lblB = mkEl('label', { class: 'fld' }, 'Seasonal Biome');
    const selB = mkEl('select', {});
    ['Spring Blossom','Summer Breeze','Autumn Maple','Winter Snow'].forEach(b => selB.appendChild(mkEl('option', { value: b }, b)));
    selB.onchange = () => { state.biome = selB.value; renderWidget(); setStatus('Biome: ' + state.biome); };
    lblB.appendChild(selB); prodCtrls.appendChild(lblB);
    const grid = mkEl('div', { class: 'pill-grid' });
    [
      ['!join', () => { state.villagers++; state.coins += 20; appendChat('Viewer', '!join'); showAlert('New villager joined!'); renderWidget(); }],
      ['!fish', () => { state.coins += 35; appendChat('Viewer', '!fish'); showAlert('Caught golden koi! +35'); renderWidget(); }],
      ['!build', () => { state.coins += 50; showAlert('Cottage upgraded!'); renderWidget(); }],
      ['Raid Fireworks', () => { state.coins += 100; spawnParticles(['✦','★','●']); showAlert('Festival fireworks!'); renderWidget(); }],
    ].forEach(([lbl, fn]) => { const b = mkEl('button', { type: 'button', class: 'p-btn gag' }, lbl); b.onclick = fn; grid.appendChild(b); });
    prodCtrls.appendChild(grid);
  } else if (CFG.category === 'avatars-army') {
    const badgeLbl = mkEl('label', { class: 'check-row' });
    badgeLbl.appendChild(mkEl('span', {}, 'Show Role Badges'));
    const chk = mkEl('input', { type: 'checkbox', checked: '' });
    chk.onchange = () => { state.showBadges = chk.checked; renderWidget(); };
    badgeLbl.appendChild(chk); prodCtrls.appendChild(badgeLbl);
    const grid = mkEl('div', { class: 'pill-grid' });
    [
      ['Spawn Viewer', () => { const pool = ['Taro','Boba','Sora','Kimi','Hana']; state.crowd.push(pool[state.crowd.length%pool.length]); renderWidget(); }],
      ['!jump Wave', () => { inner.querySelectorAll('.chibi').forEach(c => { c.classList.remove('hop'); void c.offsetWidth; c.classList.add('hop'); }); showAlert('Crowd Jump Wave!'); }],
      ['Raid Stampede', () => { state.crowd.push('Raid1','Raid2'); spawnParticles(); showAlert('Raid Stampede!'); renderWidget(); }],
    ].forEach(([lbl, fn]) => { const b = mkEl('button', { type: 'button', class: 'p-btn gag' }, lbl); b.onclick = fn; grid.appendChild(b); });
    prodCtrls.appendChild(grid);
  } else if (CFG.category === 'chat-widgets') {
    const lblT = mkEl('label', { class: 'fld' }, 'Widget Theme');
    const selT = mkEl('select', {});
    [['light','Cream Light'],['dark','Midnight Dark'],['berry','Strawberry Milk']].forEach(([v,l]) => selT.appendChild(mkEl('option', { value: v }, l)));
    selT.onchange = () => { state.widgetTheme = selT.value; renderWidget(); };
    lblT.appendChild(selT); prodCtrls.appendChild(lblT);
    const gWrap = mkEl('div', { class: 'fld' });
    const gRow = mkEl('div', { class: 'fld-row' }); gRow.appendChild(mkEl('span', {}, 'Goal Progress')); const gv = mkEl('span', { class: 'fld-val' }, state.goal + '%'); gRow.appendChild(gv);
    const gr = mkEl('input', { type: 'range', min: '0', max: '100', value: String(state.goal) });
    gr.oninput = () => { state.goal = Number(gr.value); gv.textContent = state.goal + '%'; renderWidget(); };
    gWrap.appendChild(gRow); gWrap.appendChild(gr); prodCtrls.appendChild(gWrap);
    const chkLbl = mkEl('label', { class: 'check-row' }); chkLbl.appendChild(mkEl('span', {}, 'Show Role Badges'));
    const chk = mkEl('input', { type: 'checkbox', checked: '' }); chk.onchange = () => { state.showBadges = chk.checked; renderWidget(); };
    chkLbl.appendChild(chk); prodCtrls.appendChild(chkLbl);
  } else {
    const list = CFG.category === 'bundles' ? ['Clover Pet','Sky Mochi Scenes','Strawberry Chat'] : ['Starting Soon','Just Chatting','Gameplay HUD','BRB','Ending'];
    const grid = mkEl('div', { class: 'pill-grid' });
    list.forEach((lbl,i) => {
      const b = mkEl('button', { type: 'button', class: 'p-btn' + (i===0?' active':'') }, lbl);
      b.onclick = () => { state.sceneIdx = i; [...grid.children].forEach((x,j)=>x.classList.toggle('active',j===i)); renderWidget(); };
      grid.appendChild(b);
    });
    prodCtrls.appendChild(grid);
  }
}

// Wire General & Scene controls
document.getElementById('ctrl-name').oninput = (e) => { state.name = e.target.value || CFG.name; renderWidget(); };
document.getElementById('ctrl-scale').oninput = (e) => { state.scale = Number(e.target.value); applyTransform(); };
document.getElementById('ctrl-x').oninput = (e) => { state.x = Number(e.target.value); applyTransform(); };
document.getElementById('ctrl-y').oninput = (e) => { state.y = Number(e.target.value); applyTransform(); };
document.getElementById('ctrl-op').oninput = (e) => { state.opacity = Number(e.target.value); applyTransform(); };
document.getElementById('ctrl-flip').onchange = (e) => { state.flip = e.target.checked; applyTransform(); };
document.getElementById('ctrl-hud').onchange = (e) => { state.showHud = e.target.checked; renderWidget(); };
document.getElementById('ctrl-primary').oninput = (e) => { state.primary = e.target.value; renderWidget(); };
document.getElementById('ctrl-accent').oninput = (e) => { state.accent = e.target.value; renderWidget(); };
document.getElementById('ctrl-bg').onchange = (e) => { bgEl.className = 'stream-bg ' + e.target.value; setStatus('Backdrop: ' + e.target.options[e.target.selectedIndex].text); };
document.getElementById('ctrl-cam').onchange = (e) => document.getElementById('mock-cam').classList.toggle('mock-hidden', !e.target.checked);
document.getElementById('ctrl-chat').onchange = (e) => document.getElementById('mock-chat').classList.toggle('mock-hidden', !e.target.checked);
document.getElementById('ctrl-bar').onchange = (e) => document.getElementById('mock-bar').classList.toggle('mock-hidden', !e.target.checked);

document.querySelectorAll('[data-pos]').forEach((b) => {
  b.onclick = () => {
    const [px, py] = b.dataset.pos.split(',').map(Number);
    state.x = px; state.y = py;
    document.getElementById('ctrl-x').value = String(px);
    document.getElementById('ctrl-y').value = String(py);
    applyTransform();
  };
});

document.querySelectorAll('[data-aspect]').forEach((b) => {
  b.onclick = () => {
    const isVert = b.dataset.aspect === '9:16';
    frame.classList.toggle('vertical', isVert);
    document.getElementById('top-title').textContent = state.name + ' · ' + b.dataset.aspect;
    document.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('active', x === b));
  };
});

document.querySelectorAll('[data-event]').forEach((b) => {
  b.onclick = () => {
    const ev = b.dataset.event;
    if (ev === 'follow') { showAlert('♥ New Follower: CozyViewer!'); appendChat('Alert', 'CozyViewer followed!'); if (CFG.category==='stream-pets') addXp(15); if (CFG.category==='chat-widgets') { state.goal = Math.min(100, state.goal + 2); renderWidget(); } }
    if (ev === 'sub') { showAlert('★ New Subscriber: CloudKoi!'); appendChat('Alert', 'CloudKoi subscribed!'); spawnParticles(['★','✦','♥']); if (CFG.category==='stream-pets') addXp(35); }
    if (ev === 'raid') { showAlert('⚡ Raid Party of 25 from MochiSquad!'); appendChat('Alert', 'MochiSquad raided with 25 viewers!'); spawnParticles(['⚡','✦','●','✿']); if (CFG.category==='stream-pets') addXp(50); }
    if (ev === 'tip') { showAlert('💎 Tip $5.00 from BerryFan!'); appendChat('Alert', 'BerryFan tipped $5.00!'); spawnParticles(['💎','♥','✦']); if (CFG.category==='stream-pets') addXp(30); }
  };
});

document.getElementById('send-chat-btn').onclick = () => {
  const inp = document.getElementById('chat-input');
  const txt = (inp.value || '').trim();
  if (!txt) return;
  appendChat('Viewer', txt);
  setStatus('Chat event sent: "' + txt + '"');
  if (CFG.category === 'stream-pets') addXp(10);
};

document.getElementById('reset-btn').onclick = () => {
  if (talkTimer) { clearInterval(talkTimer); talkTimer = null; }
  state.name = CFG.name; state.scale = 100; state.x = 50; state.y = CFG.category === 'chat-widgets' ? 54 : 68;
  state.opacity = 100; state.flip = false; state.showHud = true; state.primary = CFG.primary; state.accent = CFG.accent;
  state.outfit = 0; state.anim = 0; state.expr = 0; state.xp = 25; state.level = 1; state.talking = false;
  document.getElementById('ctrl-name').value = state.name;
  document.getElementById('ctrl-scale').value = '100';
  document.getElementById('ctrl-x').value = '50';
  document.getElementById('ctrl-y').value = String(state.y);
  document.getElementById('ctrl-op').value = '100';
  document.getElementById('ctrl-flip').checked = false;
  document.getElementById('ctrl-hud').checked = true;
  document.getElementById('ctrl-primary').value = state.primary;
  document.getElementById('ctrl-accent').value = state.accent;
  buildProductControls();
  renderWidget();
  setStatus('Reset to default StreamElements settings.');
};

buildProductControls();
renderWidget();
// Fullscreen toggle with iOS fixed-viewport fallback
(function(){
  const root = document.querySelector('.studio');
  const fsBtn = document.getElementById('fs-btn');
  const szBtn = document.getElementById('canvas-size-btn');
  let fsFallback = false;
  function syncFs(on){ if (fsBtn) { fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); fsBtn.textContent = on ? '✕ Exit FS' : '⛶ Fullscreen'; } }
  if (fsBtn && root) {
    fsBtn.onclick = async () => {
      if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); syncFs(false); return; }
      if (fsFallback) { fsFallback = false; root.classList.remove('is-fs-fallback'); syncFs(false); return; }
      if (root.requestFullscreen) { try { await root.requestFullscreen(); syncFs(true); return; } catch {} }
      fsFallback = true; root.classList.add('is-fs-fallback'); syncFs(true);
    };
    document.addEventListener('fullscreenchange', () => syncFs(Boolean(document.fullscreenElement)));
  }
  if (szBtn && root) {
    szBtn.onclick = () => { const c = root.classList.toggle('compact-canvas'); szBtn.textContent = c ? 'Full 16:9' : 'Compact'; };
  }
  const searchInp = document.getElementById('field-search');
  if (searchInp) {
    searchInp.oninput = () => {
      const q = searchInp.value.trim().toLowerCase();
      document.querySelectorAll('.se-acc').forEach((det) => {
        const sumTxt = (det.querySelector('summary')?.textContent || '').toLowerCase();
        let any = false;
        det.querySelectorAll('.fld, .check-row').forEach((f) => {
          const hit = !q || f.textContent.toLowerCase().includes(q) || sumTxt.includes(q);
          f.hidden = !hit;
          if (hit) any = true;
        });
        det.hidden = Boolean(q && !any && !sumTxt.includes(q));
        if (q && any) det.open = true;
      });
    };
  }
})();
// Dedicated mobile default: keep only Widget Controls expanded initially so mobile canvas + controls fit comfortably
if (window.innerWidth <= 780) {
  const accs = document.querySelectorAll('.se-acc');
  accs.forEach((d, idx) => { d.open = idx === 2; });
}
</script>
</body>
</html>`;
}
