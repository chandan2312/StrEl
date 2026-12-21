#!/usr/bin/env python3
"""v3.5.2: Responsive Full-Width Edge-to-Edge Stage + Configurable Left/Right Edge Padding."""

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

    if "sidePadding" not in fields:
        fields = insert_dict_after(
            fields,
            "bottomOffset",
            [
                (
                    "sidePadding",
                    {
                        "type": "slider",
                        "label": "Left & Right Edge Padding (px)",
                        "value": 16,
                        "min": 0,
                        "max": 240,
                        "step": 4,
                        "group": "1. Quick Setup (Start Here)",
                    },
                )
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] sidePadding added cleanly ({len(fields)} fields).")


def upgrade_css() -> None:
    p = PACK_CODE / "widget.css"
    css = p.read_text(encoding="utf-8")

    marker = "/* === v3.5.2: Responsive Full-Width Stage & Edge Padding === */"
    if marker not in css:
        block = f"""

{marker}
:root {{
  --side-padding: 16px;
}}

.se-stage {{
  padding-left: var(--side-padding, 16px);
  padding-right: var(--side-padding, 16px);
}}

.se-stage[data-align="left"] {{
  justify-content: flex-start;
  padding-left: var(--side-padding, 16px);
}}

.se-stage[data-align="right"] {{
  justify-content: flex-end;
  padding-right: var(--side-padding, 16px);
}}

.village-root {{
  width: 100%;
  max-width: 100%;
}}

.se-stage[data-layout="vertical"] .village-root {{
  width: 100%;
  max-width: 640px;
}}

.se-stage[data-layout="compact"] .village-root {{
  width: 100%;
  max-width: 520px;
}}

.se-stage[data-sanctuary-pos="left"] .building-slot {{
  left: 8px;
}}

.se-stage[data-sanctuary-pos="right"] .building-slot {{
  right: 8px;
}}

.se-stage[data-hud-pos="above-sanctuary"] .hud-wrap {{
  left: 8px;
}}

.se-stage[data-hud-pos="above-sanctuary"][data-sanctuary-pos="right"] .hud-wrap {{
  left: auto;
  right: 8px;
}}
"""
        css = css.rstrip() + block
        p.write_text(css, encoding="utf-8")
        print("[widget.css] Responsive full-width stage & side padding added cleanly.")
    else:
        print("[widget.css] v3.5.2 CSS already present.")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Make getStageWidth() responsive to live container width
    old_fn = """  function getStageWidth() {
    if (config.layoutMode === "vertical") return 640;
    if (config.layoutMode === "compact") return 520;
    return 960;
  }"""
    new_fn = """  function getStageWidth() {
    const pad = Math.max(0, num(config.sidePadding, 16)) * 2;
    const rawW = (els.root && els.root.clientWidth > 0)
      ? els.root.clientWidth
      : Math.max(480, (window.innerWidth || 1280) - pad);
    if (config.layoutMode === "vertical") return Math.min(640, rawW);
    if (config.layoutMode === "compact") return Math.min(520, rawW);
    return Math.max(480, rawW);
  }"""
    if "els.root.clientWidth" not in js:
        assert old_fn in js, "getStageWidth anchor missing"
        js = js.replace(old_fn, new_fn, 1)

    # 2. Apply --side-padding in applyTheme()
    if "--side-padding" not in js:
        anchor = '    root.setProperty("--bottom-offset", `${config.bottomOffset}px`);'
        assert anchor in js, "bottom-offset anchor missing in applyTheme"
        js = js.replace(
            anchor,
            anchor + '\n    root.setProperty("--side-padding", `${config.sidePadding}px`);',
            1,
        )

    # 3. Parse sidePadding in onWidgetLoad
    if "sidePadding:" not in js:
        anchor = '      bottomOffset: num(f.bottomOffset, 0),'
        assert anchor in js, "bottomOffset config anchor missing"
        js = js.replace(
            anchor,
            anchor + "\n      sidePadding: Math.max(0, Math.min(240, num(f.sidePadding, 16))),",
            1,
        )

    # 4. Re-spread decor cleanly on window resize (debounced)
    if "let resizeRelayoutTimer = null;" not in js:
        anchor = "  let toastStyleTestIdx = 0;"
        assert anchor in js, "toastStyleTestIdx anchor missing"
        js = js.replace(anchor, anchor + "\n  let resizeRelayoutTimer = null;", 1)

    if 'window.addEventListener("resize"' not in js:
        anchor = '  window.addEventListener("onWidgetLoad",'
        assert anchor in js, "onWidgetLoad anchor missing"
        resize_hook = """  window.addEventListener("resize", () => {
    clearTimeout(resizeRelayoutTimer);
    resizeRelayoutTimer = setTimeout(() => {
      if (els.decorLayer) renderDecor(false);
    }, 140);
  });

"""
        js = js.replace(anchor, resize_hook + anchor, 1)

    p.write_text(js, encoding="utf-8")
    print("[widget.js] Responsive getStageWidth(), sidePadding & resize relayout wired cleanly.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_css()
    upgrade_js()
