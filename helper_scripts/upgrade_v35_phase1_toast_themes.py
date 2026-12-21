#!/usr/bin/env python3
"""v3.5 Phase 1: Corner Placement, 5 Visual Toast Themes & Custom Toast Typography/Colors."""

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

    if "toastPosition" not in fields:
        fields = insert_dict_after(
            fields,
            "hudPosition",
            [
                (
                    "toastPosition",
                    {
                        "type": "dropdown",
                        "label": "Toast Notification Corner Position",
                        "value": "auto",
                        "options": {
                            "auto": "Auto-Follow HUD Corner (Default)",
                            "top-left": "Top-Left Corner",
                            "top-center": "Top-Center Banner",
                            "top-right": "Top-Right Corner",
                            "bottom-left": "Bottom-Left Corner",
                            "bottom-right": "Bottom-Right Corner",
                        },
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
                (
                    "toastTheme",
                    {
                        "type": "dropdown",
                        "label": "Toast Notification Visual Theme",
                        "value": "auto-match",
                        "options": {
                            "auto-match": "Auto-Match Vibe & Palette (Default)",
                            "cozy-parchment": "Cozy Parchment (Warm Cream)",
                            "dark-apothecary": "Dark Apothecary Glass (Gold Trim)",
                            "botanical-gold": "Botanical Sage & Gold",
                            "minimal-pill": "Minimal Frosted Pill",
                            "custom": "Custom Toast Colors (Group 4)",
                        },
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
            ],
        )

    if "toastFont" not in fields:
        fields = insert_dict_after(
            fields,
            "fontFamily",
            [
                (
                    "toastFont",
                    {
                        "type": "dropdown",
                        "label": "Toast Notification Font",
                        "value": "inherit",
                        "options": {
                            "inherit": "Match Widget Font (Default)",
                            "Fredoka": "Fredoka (Cozy Rounded)",
                            "Cinzel": "Cinzel (Mystic Serif)",
                            "Quicksand": "Quicksand (Soft Modern)",
                            "Playfair Display": "Playfair Display (Editorial)",
                            "Baloo 2": "Baloo 2 (Playful Chibi)",
                            "Comfortaa": "Comfortaa (Clean Geometric)",
                            "Nunito": "Nunito (Friendly Sans)",
                            "Lora": "Lora (Storybook Serif)",
                        },
                        "group": "4. Colors, Text & Style",
                    },
                ),
                (
                    "toastBgColor",
                    {
                        "type": "colorpicker",
                        "label": "Custom Toast Background Color",
                        "value": "#261f1c",
                        "group": "4. Colors, Text & Style",
                    },
                ),
                (
                    "toastTextColor",
                    {
                        "type": "colorpicker",
                        "label": "Custom Toast Text Color",
                        "value": "#fff7ed",
                        "group": "4. Colors, Text & Style",
                    },
                ),
                (
                    "toastBorderColor",
                    {
                        "type": "colorpicker",
                        "label": "Custom Toast Border Color",
                        "value": "#d97742",
                        "group": "4. Colors, Text & Style",
                    },
                ),
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] Phase 1 updated cleanly ({len(fields)} fields).")


def upgrade_css() -> None:
    p = PACK_CODE / "widget.css"
    css = p.read_text(encoding="utf-8")

    marker = "/* === v3.5 Phase 1: Corner Placement & Visual Toast Themes === */"
    if marker not in css:
        block = f"""

{marker}
:root {{
  --toast-bg: var(--hud-bg);
  --toast-text: var(--hud-text);
  --toast-border: var(--bubble-border);
  --toast-font: var(--widget-font);
  --toast-accent: var(--accent-color);
}}

.toast-banner {{
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(86vw, 560px);
  line-height: 1.3;
  overflow: hidden;
  font-family: var(--toast-font);
  background: var(--toast-bg);
  color: var(--toast-text);
  border: 2px solid var(--toast-border);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}}

/* Explicit Corner Placement with HUD Collision Safety */
.se-stage[data-toast-pos="top-left"] .toast-banner {{
  top: 16px;
  left: 16px;
  right: auto;
  bottom: auto;
}}
.se-stage[data-toast-pos="top-left"][data-hud-pos="top-left"] .toast-banner {{
  top: 58px;
}}
.se-stage[data-toast-pos="top-right"] .toast-banner {{
  top: 16px;
  right: 16px;
  left: auto;
  bottom: auto;
}}
.se-stage[data-toast-pos="top-right"][data-hud-pos="top-right"] .toast-banner {{
  top: 58px;
}}
.se-stage[data-toast-pos="top-center"] .toast-banner {{
  top: 16px;
  left: 0;
  right: 0;
  bottom: auto;
  margin-inline: auto;
  width: fit-content;
}}
.se-stage[data-toast-pos="bottom-left"] .toast-banner {{
  top: auto;
  bottom: 16px;
  left: 16px;
  right: auto;
}}
.se-stage[data-toast-pos="bottom-left"][data-hud-pos="bottom-left"] .toast-banner {{
  bottom: 60px;
}}
.se-stage[data-toast-pos="bottom-right"] .toast-banner {{
  top: auto;
  bottom: 16px;
  right: 16px;
  left: auto;
}}
.se-stage[data-toast-pos="bottom-right"][data-hud-pos="bottom-right"] .toast-banner {{
  bottom: 60px;
}}

/* 5 Visual Toast Themes */
.se-stage[data-toast-theme="cozy-parchment"] .toast-banner {{
  background: linear-gradient(135deg, #fdf6e7 0%, #f5e6cc 100%);
  color: #3b281d;
  border-color: #c48b5c;
  box-shadow: 0 8px 20px rgba(59, 40, 29, 0.24);
}}
.se-stage[data-toast-theme="dark-apothecary"] .toast-banner {{
  background: linear-gradient(135deg, rgba(28, 20, 32, 0.94) 0%, rgba(44, 28, 46, 0.94) 100%);
  color: #fef3c7;
  border-color: #eab308;
  box-shadow: 0 10px 24px rgba(15, 10, 22, 0.42);
}}
.se-stage[data-toast-theme="botanical-gold"] .toast-banner {{
  background: linear-gradient(135deg, rgba(22, 42, 36, 0.94) 0%, rgba(32, 58, 48, 0.94) 100%);
  color: #ecfdf5;
  border-color: #d4a373;
  box-shadow: 0 10px 24px rgba(12, 26, 22, 0.38);
}}
.se-stage[data-toast-theme="minimal-pill"] .toast-banner {{
  background: rgba(18, 18, 24, 0.78);
  color: #ffffff;
  border: 1.5px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  padding: 7px 16px;
}}
.se-stage[data-toast-theme="custom"] .toast-banner {{
  background: var(--toast-bg);
  color: var(--toast-text);
  border-color: var(--toast-border);
}}
"""
        css = css.rstrip() + block
        p.write_text(css, encoding="utf-8")
        print("[widget.css] Phase 1 corner placement & 5 themes added cleanly.")
    else:
        print("[widget.css] Phase 1 already present.")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Apply toast CSS vars & stage dataset inside applyTheme()
    if "--toast-font" not in js:
        anchor = '    loadGoogleFont(config.fontFamily);'
        assert anchor in js, "loadGoogleFont anchor missing in applyTheme"
        addition = """
    const resolvedToastFont = config.toastFont && config.toastFont !== "inherit" ? config.toastFont : config.fontFamily;
    root.setProperty("--toast-font", `"${resolvedToastFont}", system-ui, sans-serif`);
    root.setProperty("--toast-bg", config.toastTheme === "custom" ? config.toastBgColor : config.hudBgColor);
    root.setProperty("--toast-text", config.toastTheme === "custom" ? config.toastTextColor : config.hudTextColor);
    root.setProperty("--toast-border", config.toastTheme === "custom" ? config.toastBorderColor : config.bubbleBorderColor);
    root.setProperty("--toast-accent", config.accentColor);
    if (config.toastFont && config.toastFont !== "inherit") {
      loadGoogleFont(config.toastFont);
    }"""
        js = js.replace(anchor, anchor + addition, 1)

    if "els.stage.dataset.toastPos" not in js:
        anchor = '      els.stage.dataset.sanctuaryPos = config.sanctuaryPosition || "left";'
        assert anchor in js, "sanctuaryPos anchor missing in applyTheme"
        addition = """
      els.stage.dataset.toastPos = config.toastPosition || "auto";
      els.stage.dataset.toastTheme = config.toastTheme || "auto-match";"""
        js = js.replace(anchor, anchor + addition, 1)

    # 2. Parse new toast config fields in onWidgetLoad
    if "toastPosition:" not in js:
        anchor = '      fontFamily: str(f.fontFamily, "Fredoka"),'
        assert anchor in js, "fontFamily config anchor missing"
        cfg_add = """
      toastPosition: str(f.toastPosition, "auto"),
      toastTheme: str(f.toastTheme, "auto-match"),
      toastFont: str(f.toastFont, "inherit"),
      toastBgColor: str(f.toastBgColor, "#261f1c"),
      toastTextColor: str(f.toastTextColor, "#fff7ed"),
      toastBorderColor: str(f.toastBorderColor, "#d97742"),"""
        js = js.replace(anchor, anchor + cfg_add, 1)

    p.write_text(js, encoding="utf-8")
    print("[widget.js] Phase 1 toast theme & corner config wired cleanly.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_css()
    upgrade_js()
