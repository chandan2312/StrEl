#!/usr/bin/env python3
"""Upgrade v3.6 Phase 1: Interactive Drag-to-Position Mode (Town Hall, HUD/XP Bar, Toast Anchor) + SE_API.store Persistence."""
from pathlib import Path
import json
from collections import OrderedDict

ROOT = Path("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code")
html_path = ROOT / "widget.html"
css_path = ROOT / "widget.css"
js_path = ROOT / "widget.js"
fields_path = ROOT / "fields.json"

# 1. widget.html: add drag-mode-banner + toast-drag-anchor inside #village-root
html = html_path.read_text(encoding="utf-8")
if 'id="drag-mode-banner"' not in html:
    anchor_html = '<div id="toast-layer" class="toast-layer" aria-live="polite"></div>'
    assert anchor_html in html, "Could not find toast-layer in widget.html"
    inject_html = (
        anchor_html
        + '\n    <div id="drag-mode-banner" class="drag-mode-banner" style="display:none;">✋ Drag Mode Active — Drag Town Hall, XP Bar, or Toast • Auto-Saves</div>'
        + '\n    <div id="toast-drag-anchor" class="toast-drag-anchor" style="display:none;" tabindex="0" data-drag-label="🔔 Toast Corner">🔔 Toast Corner (Drag Me)</div>'
    )
    html = html.replace(anchor_html, inject_html, 1)
    html_path.write_text(html, encoding="utf-8")

# 2. fields.json: add enableDragMode (Group 1) & resetDraggedPositions (Group 6)
fields = json.loads(fields_path.read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)
fields.pop("enableDragMode", None)
fields.pop("resetDraggedPositions", None)

new_fields = OrderedDict()
inserted_reset = False
for k, v in fields.items():
    new_fields[k] = v
    if k == "sidePadding":
        new_fields["enableDragMode"] = {
            "type": "checkbox",
            "label": "Drag-to-Position Mode (OBS Interact / Simulator)",
            "value": False,
            "group": "1. Quick Setup (Start Here)",
        }
    if k == "resetProgress":
        new_fields["resetDraggedPositions"] = {
            "type": "button",
            "label": "Reset Dragged Positions",
            "value": "Reset Dragged Layout",
            "group": "6. Test & Progress",
        }
        inserted_reset = True

if not inserted_reset:
    new_fields["resetDraggedPositions"] = {
        "type": "button",
        "label": "Reset Dragged Positions",
        "value": "Reset Dragged Layout",
        "group": "6. Test & Progress",
    }

fields_path.write_text(json.dumps(new_fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

# 3. widget.css: add Drag-to-Position Mode styles + custom toast anchor positioning
css = css_path.read_text(encoding="utf-8")
drag_marker = "/* === v3.6: Interactive Drag-to-Position Mode === */"
if drag_marker in css:
    css = css.split(drag_marker)[0].rstrip()

drag_css = """

/* === v3.6: Interactive Drag-to-Position Mode === */
.drag-mode-banner {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 25;
  background: rgba(24, 18, 15, 0.92);
  color: #fde68a;
  border: 2px solid #f6ca6e;
  border-radius: 999px;
  padding: 5px 14px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.2px;
  white-space: nowrap;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
  pointer-events: none;
}

.toast-drag-anchor {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 22;
  background: rgba(38, 31, 28, 0.92);
  color: #fbf4e9;
  border: 2px dashed #f6ca6e;
  border-radius: 14px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
  pointer-events: none;
  user-select: none;
  touch-action: none;
}

.se-stage.drag-mode-active .building-slot,
.se-stage.drag-mode-active .hud-wrap,
.se-stage.drag-mode-active .toast-drag-anchor {
  pointer-events: auto;
  cursor: grab;
  user-select: none;
  touch-action: none;
  outline: 2px dashed #f6ca6e;
  outline-offset: 4px;
  border-radius: 12px;
}

.se-stage.drag-mode-active .building-slot::after,
.se-stage.drag-mode-active .hud-wrap::after,
.se-stage.drag-mode-active .toast-drag-anchor::after {
  content: attr(data-drag-label);
  position: absolute;
  top: -24px;
  left: 0;
  background: rgba(24, 18, 15, 0.94);
  color: #fde68a;
  border: 1px solid #f6ca6e;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
  z-index: 26;
}

.se-stage.drag-mode-active .is-dragging {
  cursor: grabbing !important;
  outline-color: #7ee8a2 !important;
  z-index: 24 !important;
}

.se-stage.drag-mode-active .is-dragging::after {
  border-color: #7ee8a2;
  color: #bbf7d0;
}

.toast-banner.has-custom-pos {
  left: var(--toast-custom-x, 16px) !important;
  top: var(--toast-custom-y, 16px) !important;
  right: auto !important;
  bottom: auto !important;
}
"""
css_path.write_text(css + drag_css, encoding="utf-8")

# 4. widget.js: state persistence, applyLayoutOverrides, Pointer drag engine, reset handler
js = js_path.read_text(encoding="utf-8")

# 4a. DEFAULT_STATE
old_default_state = '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""], totalHarvests: 0, topSupporter: "", topSupporterScore: 0, supporterScores: {}, streamStreakDays: 1, lastStreamDate: "" };'
new_default_state = '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""], totalHarvests: 0, topSupporter: "", topSupporterScore: 0, supporterScores: {}, streamStreakDays: 1, lastStreamDate: "", layoutOverrides: { building: null, hud: null, toast: null } };'
assert old_default_state in js, "Could not find DEFAULT_STATE"
js = js.replace(old_default_state, new_default_state, 1)

# 4b. cacheDom
old_cache = '    els.toastLayer = document.getElementById("toast-layer");'
new_cache = (
    '    els.toastLayer = document.getElementById("toast-layer");\n'
    '    els.dragModeBanner = document.getElementById("drag-mode-banner");\n'
    '    els.toastDragAnchor = document.getElementById("toast-drag-anchor");'
)
assert old_cache in js, "Could not find els.toastLayer in cacheDom"
js = js.replace(old_cache, new_cache, 1)

# 4c. getSanctuaryCenterX: honor dragged building X
old_center_x = """  function getSanctuaryCenterX() {
    const stageW = getStageWidth();
    const halfBldg = Math.round(92 * (config.buildingScale / 100));
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return Math.max(80, stageW - 8 - halfBldg);
    if (pos === "center") return Math.round(stageW * 0.5);
    if (pos === "custom") return config.buildingOffsetX + halfBldg;
    return 8 + halfBldg;
  }"""

new_center_x = """  function getSanctuaryCenterX() {
    const stageW = getStageWidth();
    const halfBldg = Math.round(92 * (config.buildingScale / 100));
    const dragged = state?.layoutOverrides?.building;
    if (dragged && Number.isFinite(dragged.x)) {
      return Math.round(dragged.x) + halfBldg;
    }
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return Math.max(80, stageW - 8 - halfBldg);
    if (pos === "center") return Math.round(stageW * 0.5);
    if (pos === "custom") return config.buildingOffsetX + halfBldg;
    return 8 + halfBldg;
  }"""
assert old_center_x in js, "Could not find getSanctuaryCenterX"
js = js.replace(old_center_x, new_center_x, 1)

# 4d. applyTheme: toggle drag-mode-active class & banner/anchor visibility
old_apply_shadows = '      els.stage.classList.toggle("has-shadows", config.enableGroundShadows);'
new_apply_shadows = (
    '      els.stage.classList.toggle("has-shadows", config.enableGroundShadows);\n'
    '      els.stage.classList.toggle("drag-mode-active", Boolean(config.enableDragMode));\n'
    '      if (els.dragModeBanner) els.dragModeBanner.style.display = config.enableDragMode ? "block" : "none";\n'
    '      if (els.toastDragAnchor) els.toastDragAnchor.style.display = config.enableDragMode ? "block" : "none";'
)
assert old_apply_shadows in js, "Could not find has-shadows toggle in applyTheme"
js = js.replace(old_apply_shadows, new_apply_shadows, 1)

# 4e. normalizeLayoutOverrides + applyLayoutOverrides + drag controller right before loadState()
drag_engine_js = """  function normalizeLayoutOverrides(raw) {
    const cleanPoint = (p) => {
      if (!p || typeof p !== "object") return null;
      const x = Number(p.x);
      const y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x: Math.round(x), y: Math.round(y) };
    };
    if (!raw || typeof raw !== "object") return { building: null, hud: null, toast: null };
    return {
      building: cleanPoint(raw.building),
      hud: cleanPoint(raw.hud),
      toast: cleanPoint(raw.toast),
    };
  }

  function applyLayoutOverrides() {
    const ov = normalizeLayoutOverrides(state.layoutOverrides);
    state.layoutOverrides = ov;
    const rootStyle = document.documentElement.style;

    if (els.buildingSlot) {
      els.buildingSlot.dataset.dragLabel = ov.building
        ? `🏛 Town Hall (${ov.building.x}, ${ov.building.y})`
        : "🏛 Town Hall (Drag)";
      if (ov.building) {
        els.buildingSlot.style.left = `${ov.building.x}px`;
        els.buildingSlot.style.right = "auto";
        els.buildingSlot.style.bottom = `${ov.building.y}px`;
        els.buildingSlot.style.transformOrigin = "bottom left";
      } else {
        els.buildingSlot.style.left = "";
        els.buildingSlot.style.right = "";
        els.buildingSlot.style.bottom = "";
        els.buildingSlot.style.transformOrigin = "";
      }
    }

    if (els.hudWrap) {
      els.hudWrap.dataset.dragLabel = ov.hud
        ? `📊 XP Bar (${ov.hud.x}, ${ov.hud.y})`
        : "📊 Level & XP Bar (Drag)";
      if (ov.hud) {
        els.hudWrap.style.left = `${ov.hud.x}px`;
        els.hudWrap.style.top = `${ov.hud.y}px`;
        els.hudWrap.style.right = "auto";
        els.hudWrap.style.bottom = "auto";
        els.hudWrap.style.marginInline = "0";
      } else {
        els.hudWrap.style.left = "";
        els.hudWrap.style.top = "";
        els.hudWrap.style.right = "";
        els.hudWrap.style.bottom = "";
        els.hudWrap.style.marginInline = "";
      }
    }

    if (ov.toast) {
      rootStyle.setProperty("--toast-custom-x", `${ov.toast.x}px`);
      rootStyle.setProperty("--toast-custom-y", `${ov.toast.y}px`);
      if (els.toastDragAnchor) {
        els.toastDragAnchor.style.left = `${ov.toast.x}px`;
        els.toastDragAnchor.style.top = `${ov.toast.y}px`;
        els.toastDragAnchor.style.right = "auto";
        els.toastDragAnchor.style.bottom = "auto";
        els.toastDragAnchor.dataset.dragLabel = `🔔 Toast (${ov.toast.x}, ${ov.toast.y})`;
      }
    } else {
      rootStyle.removeProperty("--toast-custom-x");
      rootStyle.removeProperty("--toast-custom-y");
      if (els.toastDragAnchor) {
        els.toastDragAnchor.style.left = "16px";
        els.toastDragAnchor.style.top = "16px";
        els.toastDragAnchor.style.right = "auto";
        els.toastDragAnchor.style.bottom = "auto";
        els.toastDragAnchor.dataset.dragLabel = "🔔 Toast Corner (Drag)";
      }
    }
  }

  function resetDraggedLayout(announce) {
    state.layoutOverrides = { building: null, hud: null, toast: null };
    applyLayoutOverrides();
    renderPropGlows();
    saveState();
    if (announce) showToast("Dragged layout reset to default!", "milestone");
  }

  let dragHandlersBound = false;
  function bindDragHandlers() {
    if (dragHandlersBound) return;
    dragHandlersBound = true;

    const makeDraggable = (el, key, mode) => {
      if (!el || typeof el.addEventListener !== "function") return;
      let dragging = false;
      let startClientX = 0;
      let startClientY = 0;
      let originX = 0;
      let originY = 0;

      const getElPos = () => {
        const stageW = getStageWidth();
        const stageH = (els.root && els.root.clientHeight > 0) ? els.root.clientHeight : 360;
        const ov = state.layoutOverrides && state.layoutOverrides[key];
        if (ov && Number.isFinite(ov.x) && Number.isFinite(ov.y)) return { x: ov.x, y: ov.y };
        if (el.getBoundingClientRect && els.root && els.root.getBoundingClientRect) {
          const r = el.getBoundingClientRect();
          const p = els.root.getBoundingClientRect();
          const scale = Math.max(0.25, (config.widgetScale || 100) / 100);
          const leftPx = Math.round((r.left - p.left) / scale);
          if (mode === "bottom") {
            const bottomPx = Math.max(0, Math.round((p.bottom - r.bottom) / scale));
            return { x: leftPx, y: bottomPx };
          }
          const topPx = Math.round((r.top - p.top) / scale);
          return { x: leftPx, y: topPx };
        }
        return mode === "bottom" ? { x: 8, y: 0 } : { x: 16, y: 16 };
      };

      const commitPos = (nx, ny) => {
        const stageW = getStageWidth();
        const stageH = (els.root && els.root.clientHeight > 0) ? els.root.clientHeight : 360;
        const elW = Math.min(stageW - 20, el.offsetWidth || (key === "building" ? 184 : 220));
        const elH = Math.min(stageH - 20, el.offsetHeight || (key === "building" ? 195 : 44));
        const clampedX = Math.max(0, Math.min(Math.max(0, stageW - elW), Math.round(nx)));
        let clampedY = Math.max(0, Math.min(Math.max(0, stageH - elH), Math.round(ny)));
        if (mode === "bottom" && clampedY <= 14) clampedY = 0; // Snap Town Hall cleanly to floor
        state.layoutOverrides = normalizeLayoutOverrides(state.layoutOverrides);
        state.layoutOverrides[key] = { x: clampedX, y: clampedY };
        applyLayoutOverrides();
        if (key === "building") renderPropGlows();
      };

      el.addEventListener("pointerdown", (e) => {
        if (!config.enableDragMode) return;
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        startClientX = e.clientX;
        startClientY = e.clientY;
        const pos = getElPos();
        originX = pos.x;
        originY = pos.y;
        el.classList.add("is-dragging");
        if (typeof el.setPointerCapture === "function" && e.pointerId !== undefined) {
          try { el.setPointerCapture(e.pointerId); } catch {}
        }
      });

      el.addEventListener("pointermove", (e) => {
        if (!dragging || !config.enableDragMode) return;
        e.preventDefault();
        const scale = Math.max(0.25, (config.widgetScale || 100) / 100);
        const dx = (e.clientX - startClientX) / scale;
        const dy = (e.clientY - startClientY) / scale;
        const nextX = originX + dx;
        const nextY = mode === "bottom" ? originY - dy : originY + dy;
        commitPos(nextX, nextY);
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        el.classList.remove("is-dragging");
        if (typeof el.releasePointerCapture === "function" && e && e.pointerId !== undefined) {
          try { el.releasePointerCapture(e.pointerId); } catch {}
        }
        saveState();
      };

      el.addEventListener("pointerup", endDrag);
      el.addEventListener("pointercancel", endDrag);

      // Keyboard arrow-key nudging when focused in Drag Mode
      el.addEventListener("keydown", (e) => {
        if (!config.enableDragMode) return;
        const step = e.shiftKey ? 10 : 2;
        const pos = getElPos();
        if (e.key === "ArrowLeft") { e.preventDefault(); commitPos(pos.x - step, pos.y); saveState(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); commitPos(pos.x + step, pos.y); saveState(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); commitPos(pos.x, mode === "bottom" ? pos.y + step : pos.y - step); saveState(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); commitPos(pos.x, mode === "bottom" ? pos.y - step : pos.y + step); saveState(); }
      });
    };

    makeDraggable(els.buildingSlot, "building", "bottom");
    makeDraggable(els.hudWrap, "hud", "top");
    makeDraggable(els.toastDragAnchor, "toast", "top");
  }

"""

anchor_load_state = "  async function loadState() {"
assert anchor_load_state in js, "Could not find loadState()"
js = js.replace(anchor_load_state, drag_engine_js + anchor_load_state, 1)

# 4e2. saveState: persist layoutOverrides
old_save_tail = '      lastStreamDate: String(state.lastStreamDate || ""),\n    });'
new_save_tail = '      lastStreamDate: String(state.lastStreamDate || ""),\n      layoutOverrides: normalizeLayoutOverrides(state.layoutOverrides),\n    });'
assert old_save_tail in js, "Could not find saveState tail"
js = js.replace(old_save_tail, new_save_tail, 1)

# 4f. loadState: load layoutOverrides
old_load_tail = '          lastStreamDate: String(saved.lastStreamDate || ""),\n        };'
new_load_tail = '          lastStreamDate: String(saved.lastStreamDate || ""),\n          layoutOverrides: normalizeLayoutOverrides(saved.layoutOverrides),\n        };'
assert old_load_tail in js, "Could not find lastStreamDate in loadState()"
js = js.replace(old_load_tail, new_load_tail, 1)

# 4g. setLevelDirectly: preserve layoutOverrides
old_set_lvl = '      companionNames: normalizeCompanionNames(state.companionNames),\n    };'
new_set_lvl = '      companionNames: normalizeCompanionNames(state.companionNames),\n      layoutOverrides: normalizeLayoutOverrides(state.layoutOverrides),\n    };'
assert old_set_lvl in js, "Could not find companionNames in setLevelDirectly()"
js = js.replace(old_set_lvl, new_set_lvl, 1)

# 4h. showToast: apply custom dragged toast coordinates when present
old_toast_cls = '    node.className = `toast-banner toast-anim-${anim}${fxClass ? " " + fxClass : ""}`;'
new_toast_cls = '    const hasCustomToastPos = Boolean(state?.layoutOverrides?.toast);\n    node.className = `toast-banner toast-anim-${anim}${fxClass ? " " + fxClass : ""}${hasCustomToastPos ? " has-custom-pos" : ""}`;'
assert old_toast_cls in js, "Could not find toast node.className"
js = js.replace(old_toast_cls, new_toast_cls, 1)

# 4i. config parsing in onWidgetLoad: enableDragMode
old_cfg_sp = '      sidePadding: Math.max(0, Math.min(320, num(f.sidePadding, 48))),'
new_cfg_sp = '      sidePadding: Math.max(0, Math.min(320, num(f.sidePadding, 48))),\n      enableDragMode: bool(f.enableDragMode, false),'
assert old_cfg_sp in js, "Could not find sidePadding in config"
js = js.replace(old_cfg_sp, new_cfg_sp, 1)

# 4j. onWidgetLoad: bindDragHandlers() & applyLayoutOverrides() right after loadState()
old_after_load = '    await loadState();\n    updateStreamStreakOnLoad();'
new_after_load = '    await loadState();\n    bindDragHandlers();\n    applyLayoutOverrides();\n    updateStreamStreakOnLoad();'
assert old_after_load in js, "Could not find await loadState() in onWidgetLoad"
js = js.replace(old_after_load, new_after_load, 1)

# 4k. widget-button handler: resetDraggedPositions
old_btn_anchor = '      if (event.field === "testRain") enqueueAlert(() => triggerRain(5, "Test Harvest Rain!", "rare", "support", 1380));'
new_btn_anchor = '      if (event.field === "resetDraggedPositions") resetDraggedLayout(true);\n' + old_btn_anchor
assert old_btn_anchor in js, "Could not find testRain button handler"
js = js.replace(old_btn_anchor, new_btn_anchor, 1)

js_path.write_text(js, encoding="utf-8")
print(f"v3.6 Phase 1 applied cleanly! fields={len(new_fields)}")
