#!/usr/bin/env python3
"""v3.5 Phase 2: 5 GPU-Safe Toast Animations, 4 Ambient Effects, Event Accents & Preview Cycler."""

import json
from pathlib import Path

PACK_CODE = Path("autumn_herb_witch_village/01_StreamElements_Code")


def insert_dict_after(d: dict, after_key: str, new_items: list[tuple[str, dict]]) -> dict:
    out = {}
    inserted = False
    for k, v in d.items():
        out[k] = v
        if k == after_key:
            for nk, nv in new_items:
                out[nk] = nv
            inserted = True
    if not inserted:
        raise ValueError(f"Key {after_key!r} not found in fields.json")
    return out


def upgrade_fields() -> None:
    p = PACK_CODE / "fields.json"
    fields = json.loads(p.read_text(encoding="utf-8"))

    if "toastAnimation" not in fields:
        fields = insert_dict_after(
            fields,
            "toastTheme",
            [
                (
                    "toastAnimation",
                    {
                        "type": "dropdown",
                        "label": "Toast Notification Entrance Animation",
                        "value": "slide-pop",
                        "options": {
                            "slide-pop": "Slide Pop (Default)",
                            "magic-scale": "Magic Scale-In",
                            "bounce-drop": "Cozy Bounce Drop",
                            "ribbon-unroll": "Ribbon Unroll",
                            "float-rise": "Gentle Float Rise",
                        },
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
                (
                    "toastEffect",
                    {
                        "type": "dropdown",
                        "label": "Toast Notification Visual Effect",
                        "value": "shimmer",
                        "options": {
                            "shimmer": "Shimmer Sheen Sweep (Default)",
                            "sparkle-burst": "Corner Sparkle Burst",
                            "aura-pulse": "Soft Aura Pulse",
                            "none": "Clean (No Extra Effect)",
                        },
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
            ],
        )

    if "testToastStyle" not in fields:
        fields = insert_dict_after(
            fields,
            "testVillageStats",
            [
                (
                    "testToastStyle",
                    {
                        "type": "button",
                        "label": "Preview Toast Corner, Theme, Animation & Effect",
                        "value": "Cycle Toast Style & FX",
                        "group": "6. Test & Progress",
                    },
                )
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] Phase 2 updated cleanly ({len(fields)} fields).")


def upgrade_css() -> None:
    p = PACK_CODE / "widget.css"
    css = p.read_text(encoding="utf-8")

    marker = "/* === v3.5 Phase 2: GPU-Safe Toast Animations, Effects & Event Accents === */"
    if marker not in css:
        block = f"""

{marker}
.toast-banner {{
  --toast-cat-accent: var(--toast-accent);
  border-left: 5px solid var(--toast-cat-accent);
}}

.toast-banner[data-toast-cat="sub"] {{ --toast-cat-accent: #f59e0b; }}
.toast-banner[data-toast-cat="follow"] {{ --toast-cat-accent: #34d399; }}
.toast-banner[data-toast-cat="raid"] {{ --toast-cat-accent: #a855f7; }}
.toast-banner[data-toast-cat="hunt"] {{ --toast-cat-accent: #fbbf24; }}
.toast-banner[data-toast-cat="milestone"] {{ --toast-cat-accent: #fb7185; }}
.toast-banner[data-toast-cat="brb"] {{ --toast-cat-accent: #818cf8; }}
.toast-banner[data-toast-cat="stats"] {{ --toast-cat-accent: #10b981; }}

/* 5 GPU-Only Entrance/Exit Animations (transform & opacity only) */
.toast-banner.toast-anim-slide-pop {{
  animation: toastSlidePop 3.4s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}}
.toast-banner.toast-anim-magic-scale {{
  animation: toastMagicScale 3.4s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}}
.toast-banner.toast-anim-bounce-drop {{
  animation: toastBounceDrop 3.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}}
.toast-banner.toast-anim-ribbon-unroll {{
  transform-origin: left center;
  animation: toastRibbonUnroll 3.4s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}}
.toast-banner.toast-anim-float-rise {{
  animation: toastFloatRise 3.4s ease-out forwards;
}}

@keyframes toastSlidePop {{
  0% {{ opacity: 0; transform: translateY(-14px) scale(0.96); }}
  10% {{ opacity: 1; transform: translateY(2px) scale(1.01); }}
  16%, 86% {{ opacity: 1; transform: translateY(0) scale(1); }}
  100% {{ opacity: 0; transform: translateY(-10px) scale(0.97); }}
}}

@keyframes toastMagicScale {{
  0% {{ opacity: 0; transform: scale(0.84) translateY(6px); }}
  12% {{ opacity: 1; transform: scale(1.03) translateY(-1px); }}
  18%, 86% {{ opacity: 1; transform: scale(1) translateY(0); }}
  100% {{ opacity: 0; transform: scale(0.92) translateY(-4px); }}
}}

@keyframes toastBounceDrop {{
  0% {{ opacity: 0; transform: translateY(-24px) scale(0.94); }}
  11% {{ opacity: 1; transform: translateY(4px) scale(1.02); }}
  17% {{ opacity: 1; transform: translateY(-2px) scale(0.99); }}
  22%, 86% {{ opacity: 1; transform: translateY(0) scale(1); }}
  100% {{ opacity: 0; transform: translateY(-12px) scale(0.96); }}
}}

@keyframes toastRibbonUnroll {{
  0% {{ opacity: 0; transform: scaleX(0.65) scaleY(0.92); }}
  14% {{ opacity: 1; transform: scaleX(1.02) scaleY(1); }}
  20%, 86% {{ opacity: 1; transform: scaleX(1) scaleY(1); }}
  100% {{ opacity: 0; transform: scaleX(0.88) scaleY(0.94); }}
}}

@keyframes toastFloatRise {{
  0% {{ opacity: 0; transform: translateY(16px); }}
  14%, 84% {{ opacity: 1; transform: translateY(0); }}
  100% {{ opacity: 0; transform: translateY(-10px); }}
}}

/* Ambient Toast Effects (GPU-safe transform/opacity only, skipped in low-fx) */
.se-stage:not(.low-fx) .toast-banner.toast-fx-shimmer::after {{
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.28) 50%, transparent 75%);
  animation: toastShimmerSweep 1.6s ease-in-out 0.2s 1 forwards;
}}

@keyframes toastShimmerSweep {{
  0% {{ opacity: 0; transform: translateX(-130%); }}
  25% {{ opacity: 1; }}
  100% {{ opacity: 0; transform: translateX(130%); }}
}}

.se-stage:not(.low-fx) .toast-banner.toast-fx-aura::before {{
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: 2px solid var(--toast-cat-accent);
  pointer-events: none;
  animation: toastAuraPulse 1.5s ease-in-out infinite;
}}

@keyframes toastAuraPulse {{
  0%, 100% {{ opacity: 0.22; transform: scale(1); }}
  50% {{ opacity: 0.72; transform: scale(1.01); }}
}}

.toast-sparkle-dot {{
  position: absolute;
  font-size: 11px;
  color: var(--toast-cat-accent);
  pointer-events: none;
  animation: toastSparklePop 1.2s ease-out forwards;
}}
.toast-sparkle-dot.sp-1 {{ top: 2px; right: 8px; animation-delay: 0.05s; }}
.toast-sparkle-dot.sp-2 {{ bottom: 2px; right: 24px; animation-delay: 0.18s; }}
.toast-sparkle-dot.sp-3 {{ top: 3px; left: 10px; animation-delay: 0.12s; }}

@keyframes toastSparklePop {{
  0% {{ opacity: 0; transform: scale(0.4) translateY(4px); }}
  35% {{ opacity: 1; transform: scale(1.15) translateY(-2px); }}
  100% {{ opacity: 0; transform: scale(0.7) translateY(-8px); }}
}}
"""
        css = css.rstrip() + block
        p.write_text(css, encoding="utf-8")
        print("[widget.css] Phase 2 GPU-safe toast animations & effects added cleanly.")
    else:
        print("[widget.css] Phase 2 already present.")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Add preview cycle index
    if "let toastStyleTestIdx = 0;" not in js:
        anchor = "  let keywordTestIdx = 0;"
        assert anchor in js, "keywordTestIdx anchor missing"
        js = js.replace(anchor, anchor + "\n  let toastStyleTestIdx = 0;", 1)

    # 2. Upgrade showToast() with classifyToastCategory, animations & effects
    old_show_toast = """  function showToast(text) {
    if (!text || !config.enableToasts) return;
    const node = document.createElement("div");
    node.className = "toast-banner";
    node.textContent = text;
    spawnTransientNode(els.toastLayer, node, 3600);
  }"""
    new_show_toast = """  function classifyToastCategory(text) {
    const t = String(text || "").toLowerCase();
    if (/golden harvest|caught|hunt/.test(t)) return "hunt";
    if (/day streak|harvests/.test(t)) return "stats";
    if (/brb|welcome back/.test(t)) return "brb";
    if (/unlocked|hype party|level|sanctuary/.test(t)) return "milestone";
    if (/raid|coven/.test(t)) return "raid";
    if (/sub|patron|gifted|bits|tip/.test(t)) return "sub";
    if (/follow|welcome/.test(t)) return "follow";
    return "default";
  }

  function showToast(text, forcedCat) {
    if (!text || !config.enableToasts) return;
    const anim = config.toastAnimation || "slide-pop";
    const fx = config.toastEffect || "shimmer";
    const fxClass = fx === "shimmer" ? "toast-fx-shimmer" : fx === "aura-pulse" ? "toast-fx-aura" : "";
    const node = document.createElement("div");
    node.className = `toast-banner toast-anim-${anim}${fxClass ? " " + fxClass : ""}`;
    node.dataset.toastCat = forcedCat || classifyToastCategory(text);
    node.textContent = text;
    if (!config.lowGpuMode && fx === "sparkle-burst") {
      ["✦", "✧", "★"].forEach((glyph, idx) => {
        const sp = document.createElement("span");
        sp.className = `toast-sparkle-dot sp-${idx + 1}`;
        sp.textContent = glyph;
        node.appendChild(sp);
      });
    }
    spawnTransientNode(els.toastLayer, node, 3600);
  }"""
    if "function classifyToastCategory(" not in js:
        assert old_show_toast in js, "old_show_toast anchor missing"
        js = js.replace(old_show_toast, new_show_toast, 1)

    # 3. Parse toastAnimation and toastEffect in onWidgetLoad
    if "toastAnimation:" not in js:
        anchor = '      toastBorderColor: str(f.toastBorderColor, "#d97742"),'
        assert anchor in js, "toastBorderColor config anchor missing"
        js = js.replace(
            anchor,
            anchor
            + '\n      toastAnimation: str(f.toastAnimation, "slide-pop"),'
            + '\n      toastEffect: str(f.toastEffect, "shimmer"),',
            1,
        )

    # 4. Wire testToastStyle preview cycler button
    if 'event.field === "testToastStyle"' not in js:
        anchor = '      if (event.field === "testVillageStats") {'
        assert anchor in js, "testVillageStats button anchor missing"
        btn = """      if (event.field === "testToastStyle") {
        const combos = [
          { theme: "cozy-parchment", anim: "slide-pop", fx: "shimmer", msg: "🌿 Cozy Parchment · Slide Pop + Shimmer", cat: "follow" },
          { theme: "dark-apothecary", anim: "magic-scale", fx: "sparkle-burst", msg: "✨ Dark Apothecary · Magic Scale + Sparkles", cat: "sub" },
          { theme: "botanical-gold", anim: "bounce-drop", fx: "aura-pulse", msg: "🏆 Botanical Gold · Bounce Drop + Aura", cat: "hunt" },
          { theme: "minimal-pill", anim: "ribbon-unroll", fx: "shimmer", msg: "🔮 Minimal Pill · Ribbon Unroll + Shimmer", cat: "raid" },
          { theme: "auto-match", anim: "float-rise", fx: "sparkle-burst", msg: "🌙 Auto-Match Vibe · Float Rise + Sparkles", cat: "milestone" },
        ];
        const pick = combos[toastStyleTestIdx % combos.length];
        toastStyleTestIdx += 1;
        config.toastTheme = pick.theme;
        config.toastAnimation = pick.anim;
        config.toastEffect = pick.fx;
        applyTheme();
        showToast(pick.msg, pick.cat);
        return;
      }
"""
        js = js.replace(anchor, btn + anchor, 1)

    p.write_text(js, encoding="utf-8")
    print("[widget.js] Phase 2 toast animations, effects & preview cycler wired cleanly.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_css()
    upgrade_js()
