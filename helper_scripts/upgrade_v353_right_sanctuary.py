#!/usr/bin/env python3
"""Upgrade v3.5.3: Right-Side Town Hall / Sanctuary Alignment + Glow/Wisp/Mascot Sync."""
from pathlib import Path
import json

ROOT = Path("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code")
css_path = ROOT / "widget.css"
js_path = ROOT / "widget.js"
fields_path = ROOT / "fields.json"

# 1. Update fields.json labels for clarity
fields = json.loads(fields_path.read_text(encoding="utf-8"))
if "sanctuaryPosition" in fields:
    fields["sanctuaryPosition"]["label"] = "Town Hall / Sanctuary Position"
if "horizontalAlign" in fields:
    fields["horizontalAlign"]["label"] = "Horizontal Alignment (Also Snaps Town Hall Right)"
fields_path.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

# 2. Update widget.css to guarantee left: auto + right: 8px + transform-origin: bottom right
css = css_path.read_text(encoding="utf-8")
old_css_block = """.se-stage[data-sanctuary-pos="right"] .building-slot {
  right: 8px;
}"""
new_css_block = """.se-stage[data-sanctuary-pos="right"] .building-slot {
  left: auto;
  right: 8px;
  transform-origin: bottom right;
}"""
assert old_css_block in css, "Could not find v3.5.2 right building-slot CSS block"
css = css.replace(old_css_block, new_css_block, 1)
css_path.write_text(css, encoding="utf-8")

# 3. Update widget.js with getEffectiveSanctuaryPos(), getDecorFractions(), getSanctuaryCenterX()
js = js_path.read_text(encoding="utf-8")

anchor_stage_w = """  function getStageWidth() {
    const pad = Math.max(0, num(config.sidePadding, 16)) * 2;
    const rawW = (els.root && els.root.clientWidth > 0)
      ? els.root.clientWidth
      : Math.max(480, (window.innerWidth || 1280) - pad);
    if (config.layoutMode === "vertical") return Math.min(640, rawW);
    if (config.layoutMode === "compact") return Math.min(520, rawW);
    return Math.max(480, rawW);
  }"""

new_stage_helpers = anchor_stage_w + """

  function getEffectiveSanctuaryPos() {
    const pos = config.sanctuaryPosition || "left";
    if (pos === "left" && config.horizontalAlign === "right") return "right";
    return pos;
  }

  function getDecorFractions() {
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return [0.06, 0.19, 0.32, 0.46, 0.60, 0.72];
    if (pos === "center") return [0.06, 0.17, 0.28, 0.69, 0.80, 0.90];
    return [0.24, 0.37, 0.50, 0.64, 0.78, 0.91];
  }

  function getSanctuaryCenterX() {
    const stageW = getStageWidth();
    const halfBldg = Math.round(92 * (config.buildingScale / 100));
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return Math.max(80, stageW - 8 - halfBldg);
    if (pos === "center") return Math.round(stageW * 0.5);
    if (pos === "custom") return config.buildingOffsetX + halfBldg;
    return 8 + halfBldg;
  }"""

assert anchor_stage_w in js, "Could not find getStageWidth() in widget.js"
js = js.replace(anchor_stage_w, new_stage_helpers, 1)

# applyTheme() dataset.sanctuaryPos
old_apply_pos = '      els.stage.dataset.sanctuaryPos = config.sanctuaryPosition || "left";'
new_apply_pos = '      els.stage.dataset.sanctuaryPos = getEffectiveSanctuaryPos();'
assert old_apply_pos in js, "Could not find dataset.sanctuaryPos in applyTheme()"
js = js.replace(old_apply_pos, new_apply_pos, 1)

# syncUnlocks() decorFractions + companion bounds
old_decor_frac = """    const decorFractions =
      config.sanctuaryPosition === "right"
        ? [0.06, 0.19, 0.32, 0.46, 0.60, 0.72]
        : config.sanctuaryPosition === "center"
          ? [0.06, 0.17, 0.28, 0.69, 0.80, 0.90]
          : [0.24, 0.37, 0.50, 0.64, 0.78, 0.91];"""
new_decor_frac = "    const decorFractions = getDecorFractions();"
assert old_decor_frac in js, "Could not find decorFractions block in syncUnlocks()"
js = js.replace(old_decor_frac, new_decor_frac, 1)

old_comp_bounds_1 = """      const minX = config.sanctuaryPosition === "right" || config.sanctuaryPosition === "center" ? 42 : (stageW >= 800 ? 255 : 175);
      const maxW = config.sanctuaryPosition === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);"""
new_comp_bounds_1 = """      const sPos = getEffectiveSanctuaryPos();
      const minX = sPos === "right" || sPos === "center" ? 42 : (stageW >= 800 ? 255 : 175);
      const maxW = sPos === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);"""
assert old_comp_bounds_1 in js, "Could not find companion bounds 1 in widget.js"
js = js.replace(old_comp_bounds_1, new_comp_bounds_1, 1)

old_comp_bounds_2 = """    const maxW = config.sanctuaryPosition === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);
    const minX = config.sanctuaryPosition === "right" || config.sanctuaryPosition === "center" ? 42 : (stageW >= 800 ? 255 : 175);"""
new_comp_bounds_2 = """    const sPos = getEffectiveSanctuaryPos();
    const maxW = sPos === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);
    const minX = sPos === "right" || sPos === "center" ? 42 : (stageW >= 800 ? 255 : 175);"""
assert old_comp_bounds_2 in js, "Could not find companion bounds 2 in widget.js"
js = js.replace(old_comp_bounds_2, new_comp_bounds_2, 1)

# Sanctuary ambience wisps
old_wisps = """    if (config.enableSanctuaryAmbience) {
      if (state.tier >= 2 && Math.random() < 0.65) {
        const bX = config.buildingOffsetX + Math.round(92 * (config.buildingScale / 100));
        const bY = Math.round(162 * (config.buildingScale / 100));
        spawnAmbientWisp(bX, bY, state.tier >= 4 && Math.random() < 0.45 ? "✦" : "☁");
      }
      if (renderedDecorCount >= 4 && Math.random() < 0.55) {
        const stageW = getStageWidth();
        const cauldronX = Math.round(stageW * 0.64) + 26;
        spawnAmbientWisp(cauldronX, 58, Math.random() < 0.5 ? "✦" : "☁");
      }
    }"""
new_wisps = """    if (config.enableSanctuaryAmbience) {
      if (state.tier >= 2 && Math.random() < 0.65) {
        const bX = getSanctuaryCenterX();
        const bY = Math.round(162 * (config.buildingScale / 100));
        spawnAmbientWisp(bX, bY, state.tier >= 4 && Math.random() < 0.45 ? "✦" : "☁");
      }
      if (renderedDecorCount >= 4 && Math.random() < 0.55) {
        const stageW = getStageWidth();
        const fracs = getDecorFractions();
        const cauldronX = Math.round(stageW * fracs[3]) + 26;
        spawnAmbientWisp(cauldronX, 58, Math.random() < 0.5 ? "✦" : "☁");
      }
    }"""
assert old_wisps in js, "Could not find sanctuary wisps block in widget.js"
js = js.replace(old_wisps, new_wisps, 1)

# renderPropGlows()
old_glows = """    // Warm Sanctuary window/hearth glow
    const bX = config.buildingOffsetX + Math.round(92 * (config.buildingScale / 100));
    addGlow(bX, 24, 150, "rgba(255, 206, 118, 0.36)", "rgba(232, 144, 62, 0.14)", "4.6s");
    // Prop 2 (Lantern / Lamp) customizable glow halo
    if (renderedDecorCount >= 2) {
      addGlow(stageW * 0.37 + 24, 18, 88, hexToRgba(config.propGlowColor1, 0.44), hexToRgba(config.propGlowColor1, 0.16), "3.4s");
    }
    // Prop 4 (Cauldron / Accent) customizable glow halo
    if (renderedDecorCount >= 4) {
      addGlow(stageW * 0.64 + 26, 12, 92, hexToRgba(config.propGlowColor2, 0.38), hexToRgba(config.propGlowColor2, 0.14), "3.9s");
    }"""
new_glows = """    // Warm Sanctuary window/hearth glow
    const fracs = getDecorFractions();
    const bX = getSanctuaryCenterX();
    addGlow(bX, 24, 150, "rgba(255, 206, 118, 0.36)", "rgba(232, 144, 62, 0.14)", "4.6s");
    // Prop 2 (Lantern / Lamp) customizable glow halo
    if (renderedDecorCount >= 2) {
      addGlow(stageW * fracs[1] + 24, 18, 88, hexToRgba(config.propGlowColor1, 0.44), hexToRgba(config.propGlowColor1, 0.16), "3.4s");
    }
    // Prop 4 (Cauldron / Accent) customizable glow halo
    if (renderedDecorCount >= 4) {
      addGlow(stageW * fracs[3] + 26, 12, 92, hexToRgba(config.propGlowColor2, 0.38), hexToRgba(config.propGlowColor2, 0.14), "3.9s");
    }"""
assert old_glows in js, "Could not find renderPropGlows block in widget.js"
js = js.replace(old_glows, new_glows, 1)

# onWidgetLoad: position mascot near Town Hall and reset renderedDecorCount
old_onload = """    setMascotState("idle");
    renderHudAndBuilding(false);"""
new_onload = """    const initPos = getEffectiveSanctuaryPos();
    const initStageW = getStageWidth();
    mascotX = initPos === "right"
      ? Math.max(120, initStageW - 340)
      : initPos === "center"
        ? Math.max(120, Math.round(initStageW * 0.5) - 180)
        : 280;
    renderedDecorCount = -1;
    setMascotState("idle");
    if (els.mascotWrap) {
      els.mascotWrap.style.left = `${mascotX}px`;
      els.mascotWrap.classList.toggle("facing-left", initPos === "right");
    }
    renderHudAndBuilding(false);"""
assert old_onload in js, "Could not find onWidgetLoad setMascotState anchor"
js = js.replace(old_onload, new_onload, 1)

js_path.write_text(js, encoding="utf-8")
print(f"v3.5.3 applied cleanly! fields={len(fields)}")
