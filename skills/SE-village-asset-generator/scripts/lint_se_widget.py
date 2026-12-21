#!/usr/bin/env python3
"""Strict static linter for StreamElements Custom Widgets.

Validates:
- Presence of widget.html, widget.css, widget.js, fields.json.
- Valid JSON and official StreamElements field types in fields.json.
- Required hidden widgetName field.
- No forbidden browser storage APIs (localStorage, sessionStorage, document.cookie, IndexedDB).
- No raw {{field}} template syntax inside widget.js.
- Transparent background in widget.css.
- No GPU-heavy CSS animations (box-shadow, filter: blur) inside @keyframes.
- No relative asset paths (./sprites/, ../images/) inside HTML/CSS/JS.
- bulkGifted duplicate guard and DOM .remove() cleanup in widget.js.
- Optional --sprites-dir check enforcing <= 500 KB per sprite file.
"""

import argparse
import json
import os
import re
import sys

VALID_FIELD_TYPES = {
    "text",
    "number",
    "slider",
    "checkbox",
    "colorpicker",
    "dropdown",
    "image-input",
    "video-input",
    "sound-input",
    "googleFont",
    "button",
    "hidden",
    "header",
}


def read_text(path: str) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def check_fields_json(path: str, errors: list, warnings: list) -> None:
    try:
        data = json.loads(read_text(path))
    except Exception as exc:
        errors.append(f"fields.json is not valid JSON: {exc}")
        return

    if not isinstance(data, dict):
        errors.append("fields.json root must be a JSON object.")
        return

    if "widgetName" not in data:
        errors.append("fields.json is missing required 'widgetName' hidden field.")

    for key, spec in data.items():
        if not isinstance(spec, dict):
            errors.append(f"fields.json['{key}'] must be an object.")
            continue
        ftype = spec.get("type")
        if ftype not in VALID_FIELD_TYPES:
            errors.append(f"fields.json['{key}'] uses unsupported type '{ftype}'.")
        if ftype == "dropdown" and not isinstance(spec.get("options"), dict):
            errors.append(f"fields.json['{key}'] is a dropdown but lacks an 'options' object.")
        if ftype == "slider":
            for req in ("min", "max"):
                if req not in spec:
                    warnings.append(f"fields.json['{key}'] slider is missing '{req}'.")


def check_js(text: str, errors: list, warnings: list) -> None:
    forbidden = [
        (r"\blocalStorage\b", "localStorage is blocked in StreamElements; use SE_API.store."),
        (r"\bsessionStorage\b", "sessionStorage is blocked in StreamElements; use SE_API.store."),
        (r"\bdocument\.cookie\b", "document.cookie is blocked in StreamElements; use SE_API.store."),
        (r"\bindexedDB\b|\bIndexedDB\b", "IndexedDB is blocked in StreamElements; use SE_API.store."),
    ]
    for pattern, msg in forbidden:
        if re.search(pattern, text):
            errors.append(f"widget.js: {msg}")

    if re.search(r"\{\{[a-zA-Z0-9_]+\}\}", text):
        errors.append("widget.js contains '{{...}}' template placeholders; read fields from onWidgetLoad detail.fieldData instead.")

    if "bulkGifted" not in text:
        errors.append("widget.js is missing bulkGifted guard (causes duplicate gift-bomb XP).")

    if ".remove()" not in text:
        warnings.append("widget.js does not call .remove() to clean up temporary DOM nodes.")

    if re.search(r"['\"](\./|\.\./)(sprites|images|assets|audio)/", text):
        errors.append("widget.js contains relative local asset paths; use fields.json image-input/sound-input URLs.")


def check_css(text: str, errors: list, warnings: list) -> None:
    if not re.search(r"background(?:-color)?\s*:\s*transparent", text, re.IGNORECASE):
        errors.append("widget.css must explicitly set 'background: transparent' for OBS Browser Sources.")

    # Inspect @keyframes blocks for GPU-heavy properties
    keyframes_blocks = re.findall(r"@keyframes\s+[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}", text, re.DOTALL)
    for block in keyframes_blocks:
        if re.search(r"\bbox-shadow\s*:", block, re.IGNORECASE):
            errors.append("widget.css animates 'box-shadow' inside @keyframes (causes OBS frame drops).")
        if re.search(r"\bfilter\s*:\s*[^;]*blur\s*\(", block, re.IGNORECASE):
            errors.append("widget.css animates 'filter: blur()' inside @keyframes (causes OBS frame drops).")

    if re.search(r"url\(['\"]?(\./|\.\./)(sprites|images|assets)/", text):
        errors.append("widget.css contains relative local asset URLs; bind images via fields.json.")


def check_html(text: str, errors: list) -> None:
    if re.search(r"(src|href)=['\"](\./|\.\./)(sprites|images|assets)/", text):
        errors.append("widget.html contains relative local asset paths; inject via fields.json.")


def check_sprites(sprites_dir: str, errors: list, warnings: list) -> None:
    if not os.path.isdir(sprites_dir):
        errors.append(f"Sprites directory not found: {sprites_dir}")
        return
    count = 0
    for root, _, files in os.walk(sprites_dir):
        for fname in sorted(files):
            if fname.lower().endswith((".png", ".webp", ".gif", ".jpg", ".jpeg")):
                count += 1
                fpath = os.path.join(root, fname)
                size_kb = os.path.getsize(fpath) / 1024.0
                if size_kb > 500:
                    errors.append(f"Sprite '{fname}' is {size_kb:.1f} KB (exceeds 500 KB OBS limit).")
    if count == 0:
        warnings.append(f"No image files found in sprites directory: {sprites_dir}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Lint a StreamElements Custom Widget directory.")
    parser.add_argument("widget_dir", help="Directory containing widget.html, widget.css, widget.js, fields.json")
    parser.add_argument("--sprites-dir", default=None, help="Optional directory of exported sprites to weight-check")
    args = parser.parse_args()

    errors = []
    warnings = []

    required = ["widget.html", "widget.css", "widget.js", "fields.json"]
    paths = {name: os.path.join(args.widget_dir, name) for name in required}
    for name, p in paths.items():
        if not os.path.isfile(p):
            errors.append(f"Missing required file: {name}")

    if os.path.isfile(paths["fields.json"]):
        check_fields_json(paths["fields.json"], errors, warnings)
    if os.path.isfile(paths["widget.js"]):
        check_js(read_text(paths["widget.js"]), errors, warnings)
    if os.path.isfile(paths["widget.css"]):
        check_css(read_text(paths["widget.css"]), errors, warnings)
    if os.path.isfile(paths["widget.html"]):
        check_html(read_text(paths["widget.html"]), errors)

    if args.sprites_dir:
        check_sprites(args.sprites_dir, errors, warnings)

    for w in warnings:
        print(f"[WARN] {w}")
    for e in errors:
        print(f"[FAIL] {e}")

    if errors:
        print(f"[RESULT] FAILED with {len(errors)} error(s) and {len(warnings)} warning(s).")
        return 1

    print(f"[PASS] StreamElements widget passed all checks ({len(warnings)} warning(s)).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
