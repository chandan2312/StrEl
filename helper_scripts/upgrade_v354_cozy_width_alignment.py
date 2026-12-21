#!/usr/bin/env python3
"""Upgrade v3.5.4: Cozy Bounded Village Width Presets, Alignment Options (Left/Center/Right/Thirds) & Edge Padding."""
from pathlib import Path
import json
from collections import OrderedDict

ROOT = Path("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code")
css_path = ROOT / "widget.css"
js_path = ROOT / "widget.js"
fields_path = ROOT / "fields.json"

# 1. Update fields.json: promote horizontalAlign to Group 1, add villageWidth + customStageWidth, refine sidePadding
fields = json.loads(fields_path.read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)

# Remove old sidePadding & horizontalAlign so we can place them cleanly in order inside Group 1
fields.pop("sidePadding", None)
fields.pop("horizontalAlign", None)
fields.pop("villageWidth", None)
fields.pop("customStageWidth", None)

new_fields = OrderedDict()
for k, v in fields.items():
    new_fields[k] = v
    if k == "layoutMode":
        new_fields["villageWidth"] = {
            "type": "dropdown",
            "label": "Village Width / Compactness",
            "value": "cozy",
            "options": {
                "cozy": "Cozy Village (960px — Default, Best Density)",
                "balanced": "Balanced Village (1180px)",
                "wide": "Wide Village (1440px)",
                "full": "Full Screen Width (100%)",
                "custom": "Custom Width (Use Adv A Slider)",
            },
            "group": "1. Quick Setup (Start Here)",
        }
        new_fields["horizontalAlign"] = {
            "type": "dropdown",
            "label": "Village Horizontal Alignment",
            "value": "center",
            "options": {
                "left": "Left Side",
                "center": "Center (Default)",
                "right": "Right Side (Snaps Town Hall Right)",
                "left-third": "Left-Center (Clear Right Webcam)",
                "right-third": "Right-Center (Clear Left Webcam)",
            },
            "group": "1. Quick Setup (Start Here)",
        }
        new_fields["sidePadding"] = {
            "type": "slider",
            "label": "Left & Right Edge Padding (px)",
            "value": 48,
            "min": 0,
            "max": 320,
            "step": 4,
            "group": "1. Quick Setup (Start Here)",
        }
    elif k == "hdrAdvSizes":
        new_fields["customStageWidth"] = {
            "type": "slider",
            "label": "Custom Village Width (px — when Width = Custom)",
            "value": 1040,
            "min": 520,
            "max": 1920,
            "step": 20,
            "group": "Adv A. Sizes & Progression",
        }

fields_path.write_text(json.dumps(new_fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

# 2. Update widget.css: replace v3.5.2 full-width block with v3.5.4 bounded cozy width + 5 alignments + padding
css = css_path.read_text(encoding="utf-8")
marker = "/* === v3.5.2: Responsive Full-Width Stage & Edge Padding === */"
assert marker in css, "Could not find v3.5.2 CSS block"
css_before = css.split(marker)[0].rstrip()

v354_css = """

/* === v3.5.4: Cozy Bounded Village Width, Alignment & Edge Padding === */
:root {
  --side-padding: 48px;
  --stage-max-width: 960px;
}

.se-stage {
  padding-left: var(--side-padding, 48px);
  padding-right: var(--side-padding, 48px);
}

.se-stage[data-align="left"] {
  justify-content: flex-start;
  padding-left: var(--side-padding, 48px);
  padding-right: var(--side-padding, 48px);
}

.se-stage[data-align="center"] {
  justify-content: center;
  padding-left: var(--side-padding, 48px);
  padding-right: var(--side-padding, 48px);
}

.se-stage[data-align="right"] {
  justify-content: flex-end;
  padding-left: var(--side-padding, 48px);
  padding-right: var(--side-padding, 48px);
}

.se-stage[data-align="left-third"] {
  justify-content: flex-start;
  padding-left: calc(var(--side-padding, 48px) + 12%);
  padding-right: var(--side-padding, 48px);
}

.se-stage[data-align="right-third"] {
  justify-content: flex-end;
  padding-left: var(--side-padding, 48px);
  padding-right: calc(var(--side-padding, 48px) + 12%);
}

.se-stage[data-align="left-third"] .village-root { transform-origin: bottom left; }
.se-stage[data-align="right-third"] .village-root { transform-origin: bottom right; }

.village-root {
  width: min(100%, var(--stage-max-width, 960px));
  max-width: var(--stage-max-width, 960px);
}

.se-stage[data-layout="vertical"] .village-root {
  width: 100%;
  max-width: 640px;
}

.se-stage[data-layout="compact"] .village-root {
  width: 100%;
  max-width: 520px;
}

.se-stage[data-sanctuary-pos="left"] .building-slot {
  left: 8px;
  right: auto;
  transform-origin: bottom left;
}

.se-stage[data-sanctuary-pos="right"] .building-slot {
  left: auto;
  right: 8px;
  transform-origin: bottom right;
}

.se-stage[data-hud-pos="above-sanctuary"] .hud-wrap {
  left: 8px;
}

.se-stage[data-hud-pos="above-sanctuary"][data-sanctuary-pos="right"] .hud-wrap {
  left: auto;
  right: 8px;
}
"""
css_path.write_text(css_before + v354_css, encoding="utf-8")

# 3. Update widget.js: villageWidth + customStageWidth + right-third sanctuary snap + accurate getStageWidth()
js = js_path.read_text(encoding="utf-8")

old_helpers = """  function getStageWidth() {
    const pad = Math.max(0, num(config.sidePadding, 16)) * 2;
    const rawW = (els.root && els.root.clientWidth > 0)
      ? els.root.clientWidth
      : Math.max(480, (window.innerWidth || 1280) - pad);
    if (config.layoutMode === "vertical") return Math.min(640, rawW);
    if (config.layoutMode === "compact") return Math.min(520, rawW);
    return Math.max(480, rawW);
  }

  function getEffectiveSanctuaryPos() {
    const pos = config.sanctuaryPosition || "left";
    if (pos === "left" && config.horizontalAlign === "right") return "right";
    return pos;
  }"""

new_helpers = """  function getConfiguredStageMaxWidth() {
    if (config.layoutMode === "vertical") return 640;
    if (config.layoutMode === "compact") return 520;
    const mode = config.villageWidth || "cozy";
    if (mode === "full") return 0; // 100% full width
    if (mode === "balanced") return 1180;
    if (mode === "wide") return 1440;
    if (mode === "custom") return Math.max(520, Math.min(1920, num(config.customStageWidth, 1040)));
    return 960; // cozy default
  }

  function getStageWidth() {
    const pad = Math.max(0, num(config.sidePadding, 48)) * 2;
    const availW = Math.max(480, (window.innerWidth || 1280) - pad);
    const maxW = getConfiguredStageMaxWidth();
    const fallbackW = maxW > 0 ? Math.min(availW, maxW) : availW;
    const domW = (els.root && els.root.clientWidth > 0) ? els.root.clientWidth : fallbackW;
    const resolved = maxW > 0 ? Math.min(domW, maxW) : domW;
    return Math.max(480, resolved);
  }

  function getEffectiveSanctuaryPos() {
    const pos = config.sanctuaryPosition || "left";
    if (pos === "left" && (config.horizontalAlign === "right" || config.horizontalAlign === "right-third")) {
      return "right";
    }
    return pos;
  }"""

assert old_helpers in js, "Could not find getStageWidth/getEffectiveSanctuaryPos block"
js = js.replace(old_helpers, new_helpers, 1)

old_theme_pad = '    root.setProperty("--side-padding", `${config.sidePadding}px`);'
new_theme_pad = """    root.setProperty("--side-padding", `${config.sidePadding}px`);
    const stageMaxW = getConfiguredStageMaxWidth();
    root.setProperty("--stage-max-width", stageMaxW > 0 ? `${stageMaxW}px` : "100%");"""
assert old_theme_pad in js, "Could not find --side-padding in applyTheme()"
js = js.replace(old_theme_pad, new_theme_pad, 1)

old_cfg_pad = '      sidePadding: Math.max(0, Math.min(240, num(f.sidePadding, 16))),'
new_cfg_pad = """      villageWidth: str(f.villageWidth, "cozy"),
      customStageWidth: Math.max(520, Math.min(1920, num(f.customStageWidth, 1040))),
      sidePadding: Math.max(0, Math.min(320, num(f.sidePadding, 48))),"""
assert old_cfg_pad in js, "Could not find sidePadding config line"
js = js.replace(old_cfg_pad, new_cfg_pad, 1)

js_path.write_text(js, encoding="utf-8")
print(f"v3.5.4 applied cleanly! fields={len(new_fields)}")
