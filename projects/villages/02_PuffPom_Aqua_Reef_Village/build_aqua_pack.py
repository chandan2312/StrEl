#!/usr/bin/env python3
"""
StreamElements Widget Factory v4.0 Compiler
Usage:
  python3 build_theme.py autumn-herb-witch
  python3 build_theme.py --new-theme cozy-cyber-cafe --name "Cozy Cyber Cafe"
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CORE = ROOT / "src/core"
ANIMS = ROOT / "src/animations"
THEMES = ROOT / "src/themes"
DIST = ROOT / "dist"


def deep_merge_fields(base_fields: OrderedDict, overrides: dict) -> OrderedDict:
    merged = OrderedDict()
    for k, v in base_fields.items():
        if k in overrides and isinstance(v, dict) and isinstance(overrides[k], dict):
            item = dict(v)
            item.update(overrides[k])
            merged[k] = item
        else:
            merged[k] = v
    for k, v in overrides.items():
        if k not in merged:
            merged[k] = v
    return merged


def scaffold_new_theme(theme_id: str, display_name: str):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,48}", theme_id):
        raise SystemExit("Theme ID must be lowercase alphanumeric + hyphens (e.g. cozy-cyber-cafe).")
    dst = THEMES / theme_id
    if dst.exists():
        raise SystemExit(f"Theme already exists: {dst}")
    shutil.copytree(THEMES / "_template_starter", dst)
    cfg_path = dst / "theme.config.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    cfg["themeId"] = theme_id
    cfg["displayName"] = display_name or theme_id.replace("-", " ").title()
    camel = "".join(p.capitalize() for p in theme_id.split("-"))
    cfg["storeKey"] = camel[0].lower() + camel[1:] + "V1"
    cfg_path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Created new modular theme at {dst}")
    print(f"     Edit theme.css, theme.animations.css, theme.hooks.js, and theme.fields.json, then run:")
    print(f"     python3 build_theme.py {theme_id}")


def compile_theme(theme_id: str):
    theme_dir = THEMES / theme_id
    if not theme_dir.exists():
        raise SystemExit(f"Theme not found: {theme_dir}")
    cfg = json.loads((theme_dir / "theme.config.json").read_text(encoding="utf-8"))
    store_key = cfg.get("storeKey", "myStreamVillageV1")
    if not re.fullmatch(r"[A-Za-z0-9]+", store_key):
        raise SystemExit(f"Invalid storeKey '{store_key}': must be strictly alphanumeric for SE_API.store.")

    out_code = DIST / theme_id / "01_StreamElements_Code"
    out_code.mkdir(parents=True, exist_ok=True)

    # 1. Compile HTML
    base_html = (CORE / "html/base.html").read_text(encoding="utf-8")
    theme_html = (theme_dir / "theme.html").read_text(encoding="utf-8").strip() if (theme_dir / "theme.html").exists() else ""
    compiled_html = base_html.replace("{{THEME_BG_LAYER}}", "").replace("{{THEME_FX_LAYER}}", theme_html)
    (out_code / "widget.html").write_text(compiled_html.strip() + "\n", encoding="utf-8")

    # 2. Compile CSS (Core + Enabled Animation Packs + Theme CSS + Theme Animations)
    anim_packs = set(cfg.get("animationPacks", []))
    css_parts = []
    # Preserve exact semantic cascade order
    ordered_css = [
        CORE / "css/01_stage_layout.css",
        CORE / "css/02_entities_props.css",
        ANIMS / "01_core_keyframes.css",
        ANIMS / "02_dances_group.css",
        ANIMS / "03_emotes_fx.css",
        CORE / "css/03_ambient_lighting.css",
        CORE / "css/04_hud_safezones.css",
        CORE / "css/05_toast_suite.css",
        ANIMS / "04_toast_fx.css",
        CORE / "css/06_width_alignment.css",
        CORE / "css/07_drag_mode.css",
    ]
    for p in ordered_css:
        if p.parent == ANIMS and p.stem not in anim_packs:
            continue
        if p.exists():
            css_parts.append(p.read_text(encoding="utf-8"))
    for extra in [theme_dir / "theme.css", theme_dir / "theme.animations.css"]:
        if extra.exists():
            css_parts.append("\n" + extra.read_text(encoding="utf-8"))
    (out_code / "widget.css").write_text("".join(css_parts), encoding="utf-8")

    # 3. Compile JS (ThemeHooks + Core JS modules with STORE_KEY injected)
    js_parts = []
    hooks_file = theme_dir / "theme.hooks.js"
    if hooks_file.exists():
        js_parts.append(hooks_file.read_text(encoding="utf-8") + "\n")
    for p in sorted((CORE / "js").glob("*.js")):
        txt = p.read_text(encoding="utf-8").replace("{{STORE_KEY}}", store_key)
        js_parts.append(txt)
    compiled_js = "".join(js_parts)
    (out_code / "widget.js").write_text(compiled_js, encoding="utf-8")

    # 4. Compile fields.json (Deep merge core_fields + theme.fields)
    core_fields = json.loads((CORE / "fields/core_fields.json").read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)
    theme_fields = json.loads((theme_dir / "theme.fields.json").read_text(encoding="utf-8"), object_pairs_hook=OrderedDict) if (theme_dir / "theme.fields.json").exists() else {}
    merged_fields = deep_merge_fields(core_fields, theme_fields)

    # Validate fields.json (supports StreamElements "header" fields cleanly)
    valid_types = {"text", "number", "slider", "checkbox", "dropdown", "colorpicker", "image-input", "sound-input", "video-input", "button", "header", "googleFont", "hidden"}
    for fk, fv in merged_fields.items():
        t = fv.get("type")
        if t not in valid_types:
            raise SystemExit(f"Invalid field type '{t}' on '{fk}'")
    (out_code / "fields.json").write_text(json.dumps(merged_fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # 5. Syntax verification with Node if available
    if shutil.which("node"):
        res = subprocess.run(["node", "--check", str(out_code / "widget.js")], capture_output=True, text=True)
        if res.returncode != 0:
            raise SystemExit(f"JS syntax check failed:\n{res.stderr}")
        print("[PASS] node --check passed on compiled widget.js")

    print(f"[OK] Compiled '{theme_id}' -> {out_code} ({len(merged_fields)} fields, storeKey={store_key})")
    return out_code


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Compile or scaffold modular StreamElements themes.")
    ap.add_argument("theme_id", nargs="?", help="Theme ID under src/themes/ (e.g. autumn-herb-witch)")
    ap.add_argument("--new-theme", dest="new_theme", help="Scaffold a new theme ID from _template_starter")
    ap.add_argument("--name", dest="display_name", default="", help="Display name for --new-theme")
    args = ap.parse_args()
    if args.new_theme:
        scaffold_new_theme(args.new_theme, args.display_name)
    elif args.theme_id:
        compile_theme(args.theme_id)
    else:
        ap.print_help()
        sys.exit(1)
