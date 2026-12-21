#!/usr/bin/env python3
"""v3.5.1: Cozy Above-Sanctuary HUD Default Placement + Fine X/Y Offset Controls."""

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

    # Update hudPosition options & default to above-sanctuary
    fields["hudPosition"] = {
        "type": "dropdown",
        "label": "HUD & XP Bar Position",
        "value": "above-sanctuary",
        "options": {
            "above-sanctuary": "Above Sanctuary / Town Hall (Default)",
            "top-left": "Top-Left Corner",
            "top-center": "Top-Center",
            "top-right": "Top-Right Corner",
            "bottom-left": "Bottom-Left Corner",
            "bottom-right": "Bottom-Right Corner",
            "hidden": "Hidden",
        },
        "group": "1. Quick Setup (Start Here)",
    }

    if "hudOffsetX" not in fields:
        fields = insert_dict_after(
            fields,
            "hudPosition",
            [
                (
                    "hudOffsetX",
                    {
                        "type": "slider",
                        "label": "HUD & XP Bar Horizontal Offset (px)",
                        "value": 0,
                        "min": -300,
                        "max": 600,
                        "step": 4,
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
                (
                    "hudOffsetY",
                    {
                        "type": "slider",
                        "label": "HUD & XP Bar Vertical Offset (px)",
                        "value": 0,
                        "min": -180,
                        "max": 180,
                        "step": 4,
                        "group": "1. Quick Setup (Start Here)",
                    },
                ),
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] HUD positioning updated cleanly ({len(fields)} fields).")


def upgrade_css() -> None:
    p = PACK_CODE / "widget.css"
    css = p.read_text(encoding="utf-8")

    marker = "/* === v3.5.1: Cozy Above-Sanctuary HUD Placement & X/Y Offset Controls === */"
    if marker not in css:
        block = f"""

{marker}
:root {{
  --hud-offset-x: 0px;
  --hud-offset-y: 0px;
}}

.hud-wrap {{
  transform: translate(var(--hud-offset-x, 0px), var(--hud-offset-y, 0px));
}}

/* Cozy default: sit right above the Sanctuary / Town Hall roof (~195px tall) */
.se-stage[data-hud-pos="above-sanctuary"] .hud-wrap {{
  top: auto;
  bottom: calc(198px * var(--building-scale, 1) + 8px);
  left: 16px;
  right: auto;
}}

.se-stage[data-hud-pos="above-sanctuary"][data-sanctuary-pos="center"] .hud-wrap {{
  left: 0;
  right: 0;
  margin-inline: auto;
  width: fit-content;
  justify-content: center;
}}

.se-stage[data-hud-pos="above-sanctuary"][data-sanctuary-pos="right"] .hud-wrap {{
  left: auto;
  right: 16px;
  justify-content: flex-end;
}}

.se-stage[data-hud-pos="above-sanctuary"][data-sanctuary-pos="custom"] .hud-wrap {{
  left: var(--building-x, 20px);
}}

/* Top-Center HUD option */
.se-stage[data-hud-pos="top-center"] .hud-wrap {{
  top: 10px;
  left: 0;
  right: 0;
  margin-inline: auto;
  width: fit-content;
  justify-content: center;
}}

/* Keep auto-positioned toast cleanly at top-left when HUD hovers above Sanctuary */
.se-stage[data-hud-pos="above-sanctuary"][data-toast-pos="auto"] .toast-banner {{
  top: 16px;
  left: 16px;
  right: auto;
  bottom: auto;
}}
"""
        css = css.rstrip() + block
        p.write_text(css, encoding="utf-8")
        print("[widget.css] Cozy Above-Sanctuary HUD placement & X/Y offsets added cleanly.")
    else:
        print("[widget.css] v3.5.1 HUD CSS already present.")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Apply --hud-offset-x and --hud-offset-y in applyTheme() + update default hudPosition fallback
    if "--hud-offset-x" not in js:
        anchor = '    root.setProperty("--building-x", `${config.buildingOffsetX}px`);'
        assert anchor in js, "building-x anchor missing in applyTheme"
        js = js.replace(
            anchor,
            anchor
            + '\n    root.setProperty("--hud-offset-x", `${config.hudOffsetX}px`);'
            + '\n    root.setProperty("--hud-offset-y", `${config.hudOffsetY}px`);',
            1,
        )

    js = js.replace(
        'els.stage.dataset.hudPos = config.hudPosition || "top-left";',
        'els.stage.dataset.hudPos = config.hudPosition || "above-sanctuary";',
    )

    # 2. Parse hudPosition default + hudOffsetX / hudOffsetY in onWidgetLoad
    js = js.replace(
        'hudPosition: str(f.hudPosition, "top-left"),',
        'hudPosition: str(f.hudPosition, "above-sanctuary"),',
    )
    if "hudOffsetX:" not in js:
        anchor = 'hudPosition: str(f.hudPosition, "above-sanctuary"),'
        assert anchor in js, "hudPosition config anchor missing"
        js = js.replace(
            anchor,
            anchor
            + "\n      hudOffsetX: Math.max(-300, Math.min(600, num(f.hudOffsetX, 0))),"
            + "\n      hudOffsetY: Math.max(-180, Math.min(180, num(f.hudOffsetY, 0))),",
            1,
        )

    p.write_text(js, encoding="utf-8")
    print("[widget.js] HUD above-sanctuary default & X/Y offset config wired cleanly.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_css()
    upgrade_js()
