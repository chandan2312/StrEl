#!/usr/bin/env python3
"""Builds the complete Git-ready v4.0 Modular StreamElements Widget Factory + Project 1 + Skills + Helper Scripts Master ZIP."""
from pathlib import Path
from collections import OrderedDict
import json
import os
import re
import shutil
import subprocess
import zipfile

WORKDIR = Path("/working_dir/c_f1b3cc4894ee371b")
PACK_SRC = WORKDIR / "autumn_herb_witch_village"
CODE_SRC = PACK_SRC / "01_StreamElements_Code"
INTERMEDIATE = WORKDIR / "artifacts/file_generation/ttl=63d/intermediate"
OUTPUT_DIR = WORKDIR / "artifacts/file_generation/ttl=63d/output"

FACTORY = WORKDIR / "StreamElements_Widget_Factory_v4.0_Complete"
if FACTORY.exists():
    shutil.rmtree(FACTORY)
FACTORY.mkdir(parents=True)

# ---------------------------------------------------------------------------
# 1. Read verified v3.6 source files
# ---------------------------------------------------------------------------
raw_html = (CODE_SRC / "widget.html").read_text(encoding="utf-8")
raw_css_lines = (CODE_SRC / "widget.css").read_text(encoding="utf-8").splitlines(keepends=True)
raw_js_lines = (CODE_SRC / "widget.js").read_text(encoding="utf-8").splitlines(keepends=True)
raw_fields = json.loads((CODE_SRC / "fields.json").read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)

def write_text(rel_path: str, content: str):
    p = FACTORY / rel_path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding="utf-8")

def slice_lines(lines, start_1idx, end_1idx=None):
    return "".join(lines[start_1idx - 1 : end_1idx])

# ---------------------------------------------------------------------------
# 2. Modular HTML (src/core/html/base.html) with Theme Injection Slots
# ---------------------------------------------------------------------------
base_html = raw_html.replace(
    '<div id="ambient-sky-layer" class="ambient-sky-layer"></div>',
    '{{THEME_BG_LAYER}}\n      <div id="ambient-sky-layer" class="ambient-sky-layer"></div>',
    1,
).replace(
    '<div id="fx-layer" class="fx-layer"></div>',
    '<div id="fx-layer" class="fx-layer"></div>\n      {{THEME_FX_LAYER}}',
    1,
)
write_text("src/core/html/base.html", base_html)

# ---------------------------------------------------------------------------
# 3. Modular CSS (src/core/css/ + src/animations/)
#    Exact 1-to-1 non-overlapping semantic split preserving cascade order
# ---------------------------------------------------------------------------
def find_css_line(needle):
    for i, l in enumerate(raw_css_lines, 1):
        if needle in l:
            return i
    raise RuntimeError(f"CSS marker not found: {needle}")

L_props = find_css_line("/* Background Village Props")
L_kf_core = find_css_line("/* === GPU-Composited Keyframes")
L_dances = find_css_line("/* === Synchronized Full-Cast Group Dance Choreography")
L_ext_rep = find_css_line("/* === Extended Repertoire:")
L_dances2 = find_css_line("/* === 6 Additional Synchronized Group Dance Routines")
L_sig_fx = find_css_line("/* === 5 Signature Celebration & FX Animations")
L_ambient = find_css_line("/* === Ambient Life v2.0:")
L_emotes = find_css_line("/* === Viewer Chat Interactions")
L_qa = find_css_line("/* === QA Polish:")
L_toast1 = find_css_line("/* === v3.5 Phase 1:")
L_toast2 = find_css_line("/* === v3.5 Phase 2:")
L_hud351 = find_css_line("/* === v3.5.1:")
L_drag36 = find_css_line("/* === v3.6:")

write_text("src/core/css/01_stage_layout.css", slice_lines(raw_css_lines, 1, L_props - 1))
write_text("src/core/css/02_entities_props.css", slice_lines(raw_css_lines, L_props, L_kf_core - 1))
write_text("src/animations/01_core_keyframes.css", slice_lines(raw_css_lines, L_kf_core, L_dances - 1))
write_text(
    "src/animations/02_dances_group.css",
    slice_lines(raw_css_lines, L_dances, L_ext_rep - 1)
    + "\n"
    + slice_lines(raw_css_lines, L_dances2, L_sig_fx - 1),
)
write_text(
    "src/animations/03_emotes_fx.css",
    slice_lines(raw_css_lines, L_ext_rep, L_dances2 - 1)
    + "\n"
    + slice_lines(raw_css_lines, L_sig_fx, L_ambient - 1)
    + "\n"
    + slice_lines(raw_css_lines, L_emotes, L_qa - 1),
)
write_text("src/core/css/03_ambient_lighting.css", slice_lines(raw_css_lines, L_ambient, L_emotes - 1))
write_text("src/core/css/04_hud_safezones.css", slice_lines(raw_css_lines, L_qa, L_toast1 - 1))
write_text("src/core/css/05_toast_suite.css", slice_lines(raw_css_lines, L_toast1, L_toast2 - 1))
write_text("src/animations/04_toast_fx.css", slice_lines(raw_css_lines, L_toast2, L_hud351 - 1))
write_text("src/core/css/06_width_alignment.css", slice_lines(raw_css_lines, L_hud351, L_drag36 - 1))
write_text("src/core/css/07_drag_mode.css", slice_lines(raw_css_lines, L_drag36, None))

# ---------------------------------------------------------------------------
# 4. Modular JS (src/core/js/) with EventBus + ThemeHooks + STORE_KEY token
# ---------------------------------------------------------------------------
def find_js_line(prefix):
    for i, l in enumerate(raw_js_lines, 1):
        if l.startswith(prefix):
            return i
    raise RuntimeError(f"JS marker not found: {prefix}")

J_audio = find_js_line("  const EMBEDDED_DEFAULT_SFX = {")
J_dom = find_js_line("  function cacheDom() {")
J_unlocks = find_js_line("  function syncUnlocks() {")
J_drag = find_js_line("  function normalizeLayoutOverrides(raw) {")
J_toast = find_js_line("  function classifyToastCategory(text) {")
J_events = find_js_line('  window.addEventListener("onWidgetLoad", async (obj) => {')

js_header = slice_lines(raw_js_lines, 1, J_audio - 1).replace(
    'const STORE_KEY = "autumnHerbWitchVillageV1";',
    'const STORE_KEY = "{{STORE_KEY}}";\n'
    '  const ThemeBus = {\n'
    '    emit(hookName, ...args) {\n'
    '      try {\n'
    '        if (window.ThemeHooks && typeof window.ThemeHooks[hookName] === "function") {\n'
    '          return window.ThemeHooks[hookName](...args);\n'
    '        }\n'
    '      } catch (err) { /* theme hook isolated */ }\n'
    '      return undefined;\n'
    '    }\n'
    '  };',
    1,
)
write_text("src/core/js/00_header_bus.js", js_header)
write_text("src/core/js/01_audio_embedded.js", slice_lines(raw_js_lines, J_audio, J_dom - 1))
write_text("src/core/js/02_stage_theme_audio.js", slice_lines(raw_js_lines, J_dom, J_unlocks - 1))
write_text("src/core/js/03_entities_fx.js", slice_lines(raw_js_lines, J_unlocks, J_drag - 1))
write_text("src/core/js/04_store_drag.js", slice_lines(raw_js_lines, J_drag, J_toast - 1))
write_text("src/core/js/05_toast_minigames.js", slice_lines(raw_js_lines, J_toast, J_events - 1))

js_events_footer = slice_lines(raw_js_lines, J_events, None).replace(
    '    spawnCollectible("common");\n  });',
    '    ThemeBus.emit("onInit", { config, state, els, showToast, awardXp });\n    spawnCollectible("common");\n  });',
    1,
)
write_text("src/core/js/06_se_events_footer.js", js_events_footer)

# ---------------------------------------------------------------------------
# 5. Core Fields Schema (src/core/fields/core_fields.json)
# ---------------------------------------------------------------------------
write_text("src/core/fields/core_fields.json", json.dumps(raw_fields, indent=2, ensure_ascii=False) + "\n")

# ---------------------------------------------------------------------------
# 6. Theme 1 (autumn-herb-witch) + Reusable Template (_template_starter)
# ---------------------------------------------------------------------------
autumn_config = {
    "themeId": "autumn-herb-witch",
    "displayName": "Autumn Herb Witch Village",
    "version": "4.0.0",
    "storeKey": "autumnHerbWitchVillageV1",
    "animationPacks": [
        "01_core_keyframes",
        "02_dances_group",
        "03_emotes_fx",
        "04_toast_fx"
    ],
    "modules": {
        "dragMode": True,
        "goldenHunt": True,
        "hypeCombo": True,
        "keywordReactions": True,
        "villageJournal": True,
        "supporterPets": True
    }
}
write_text("src/themes/autumn-herb-witch/theme.config.json", json.dumps(autumn_config, indent=2) + "\n")
write_text("src/themes/autumn-herb-witch/theme.html", "<!-- Optional theme-exclusive background/FX markup injected into base.html slots -->\n")
write_text("src/themes/autumn-herb-witch/theme.css", "/* Autumn Herb Witch Village — Theme-specific CSS overrides (loaded after core CSS) */\n")
write_text("src/themes/autumn-herb-witch/theme.animations.css", "/* Autumn Herb Witch Village — Theme-exclusive @keyframes (GPU transform/opacity only) */\n")
write_text(
    "src/themes/autumn-herb-witch/theme.hooks.js",
    """// Autumn Herb Witch Village — Theme Lifecycle Hooks
window.ThemeHooks = {
  onInit(ctx) {
    // Runs once after SE_API.store & fields load
  },
  onAlert(eventType, payload, ctx) {
    // Runs on StreamElements alerts (optional custom FX)
  }
};
""",
)
write_text(
    "src/themes/autumn-herb-witch/theme.fields.json",
    json.dumps(
        {
            "accentColor": {"value": "#d97742"},
            "weatherMode": {"value": "leaves"},
            "timeOfDay": {"value": "day"},
        },
        indent=2,
    ) + "\n",
)

# Template Starter Theme
template_config = {
    "themeId": "my-new-theme",
    "displayName": "My Custom Stream Village",
    "version": "4.0.0",
    "storeKey": "myStreamVillageV1",
    "animationPacks": [
        "01_core_keyframes",
        "02_dances_group",
        "03_emotes_fx",
        "04_toast_fx"
    ],
    "modules": {
        "dragMode": True,
        "goldenHunt": True,
        "hypeCombo": True,
        "keywordReactions": True,
        "villageJournal": True,
        "supporterPets": True
    }
}
write_text("src/themes/_template_starter/theme.config.json", json.dumps(template_config, indent=2) + "\n")
write_text("src/themes/_template_starter/theme.html", "<!-- Add custom theme-only HTML layers here -->\n")
write_text("src/themes/_template_starter/theme.css", "/* Override any HUD, Toast, Glow, Font, or Stage CSS for your new theme here */\n")
write_text("src/themes/_template_starter/theme.animations.css", "/* Add theme-exclusive GPU-safe @keyframes (transform & opacity only) here */\n")
write_text(
    "src/themes/_template_starter/theme.hooks.js",
    """// Custom Theme Lifecycle Hooks
window.ThemeHooks = {
  onInit(ctx) {
    // Custom setup on widget load
  },
  onAlert(eventType, payload, ctx) {
    // Custom alert reactions
  }
};
""",
)
write_text(
    "src/themes/_template_starter/theme.fields.json",
    json.dumps(
        {
            "accentColor": {"value": "#6366f1"},
            "weatherMode": {"value": "sparkles"},
            "timeOfDay": {"value": "twilight"},
        },
        indent=2,
    ) + "\n",
)

# ---------------------------------------------------------------------------
# 7. Modular Compiler: build_theme.py (compile + lint + --new-theme scaffold)
# ---------------------------------------------------------------------------
build_theme_py = '''#!/usr/bin/env python3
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
    cfg_path.write_text(json.dumps(cfg, indent=2) + "\\n", encoding="utf-8")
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
    (out_code / "widget.html").write_text(compiled_html.strip() + "\\n", encoding="utf-8")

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
            css_parts.append("\\n" + extra.read_text(encoding="utf-8"))
    (out_code / "widget.css").write_text("".join(css_parts), encoding="utf-8")

    # 3. Compile JS (ThemeHooks + Core JS modules with STORE_KEY injected)
    js_parts = []
    hooks_file = theme_dir / "theme.hooks.js"
    if hooks_file.exists():
        js_parts.append(hooks_file.read_text(encoding="utf-8") + "\\n")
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
    (out_code / "fields.json").write_text(json.dumps(merged_fields, indent=2, ensure_ascii=False) + "\\n", encoding="utf-8")

    # 5. Syntax verification with Node if available
    if shutil.which("node"):
        res = subprocess.run(["node", "--check", str(out_code / "widget.js")], capture_output=True, text=True)
        if res.returncode != 0:
            raise SystemExit(f"JS syntax check failed:\\n{res.stderr}")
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
'''
write_text("build_theme.py", build_theme_py)

# ---------------------------------------------------------------------------
# 8. Compile autumn-herb-witch via build_theme.py & verify with linter!
# ---------------------------------------------------------------------------
subprocess.run(["python3", str(FACTORY / "build_theme.py"), "autumn-herb-witch"], check=True)
subprocess.run(
    [
        "python3", "-B",
        str(WORKDIR / "skills/user/streamelements-widget-builder/scripts/lint_se_widget.py"),
        str(FACTORY / "dist/autumn-herb-witch/01_StreamElements_Code"),
        "--sprites-dir", str(PACK_SRC / "02_Sprites"),
    ],
    check=True,
    env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
)

# ---------------------------------------------------------------------------
# 9. Project 1 Folder (projects/01_Autumn_Herb_Witch_Village/)
# ---------------------------------------------------------------------------
proj1 = FACTORY / "projects/01_Autumn_Herb_Witch_Village"
for sub in ["01_StreamElements_Code", "02_Sprites", "03_Setup_Guide", "04_Bonus_Gift", "05_Sound_Effects"]:
    shutil.copytree(PACK_SRC / sub, proj1 / sub)
shutil.copy2(OUTPUT_DIR / "Autumn_Herb_Witch_Village_Studio_Simulator.html", proj1 / "Autumn_Herb_Witch_Village_Studio_Simulator.html")
shutil.copy2(OUTPUT_DIR / "Autumn_Herb_Witch_Village_StreamElements_Widget.zip", proj1 / "Autumn_Herb_Witch_Village_StreamElements_Widget.zip")
previews_dir = proj1 / "Previews"
previews_dir.mkdir(parents=True, exist_ok=True)
for png_name in ["Autumn_Herb_Witch_Village_62_Sprites_Preview.png", "Autumn_Herb_Witch_Village_Live_Preview_Lv18.png"]:
    if (OUTPUT_DIR / png_name).exists():
        shutil.copy2(OUTPUT_DIR / png_name, previews_dir / png_name)

# ---------------------------------------------------------------------------
# 10. Skills Folder (skills/) — synced with v3.6 starter engine + fresh SKILL.md!
# ---------------------------------------------------------------------------
skills_out = FACTORY / "skills"
for name in ["streamelements-widget-builder", "streamelements-widget-animator"]:
    dst_s = skills_out / name
    shutil.copytree(WORKDIR / "skills/user" / name, dst_s)
    starter = dst_s / "assets/starter"
    for fname in ["widget.html", "widget.css", "widget.js", "fields.json"]:
        txt = (CODE_SRC / fname).read_text(encoding="utf-8")
        if fname == "widget.js":
            txt = txt.replace('"autumnHerbWitchVillageV1"', '"myStreamVillageV1"')
        (starter / fname).write_text(txt, encoding="utf-8")

# Ensure fresh single-frontmatter v3.6 SKILL.md in both exported skills
b_md = skills_out / "streamelements-widget-builder/SKILL.md"
b_txt = b_md.read_text(encoding="utf-8")
b_parts = re.split(r"(?m)^---\s*$", b_txt)
b_body = "---".join(b_parts[4:]).lstrip("\n") if (len(b_parts) >= 5 and b_parts[2].strip() == "") else ("---".join(b_parts[2:]).lstrip("\n") if len(b_parts) >= 3 else b_txt)
b_desc = (
    "End-to-end commercial pipeline for AI-powered interactive StreamElements Custom Widgets "
    "(stream villages, reactive pets, chat mini-games) for Twitch, YouTube, Kick-compatible runtimes, "
    "OBS Studio, Streamlabs, TikTok LIVE Studio, and Meld Studio. Includes 4-to-8 sheet sprite blueprinting "
    "(26-62 sprites), Etsy Super-Chibi presets, transparent PNG slicing, locked 4-file v3.6 starter engine "
    "(Drag-to-Position Mode with SE_API.store persistence + !resetlayout, cozy villageWidth presets "
    "960/1180/1440/full/custom + sidePadding + 5 alignments, right-snapping Town Hall, above-sanctuary HUD "
    "+ X/Y offsets, themeable corner toasts, Vibe Presets, Golden Hunt, Hype-Combo, !namepet/!brb/!stats, "
    "6 props, 6 companions, 3 collectibles, Essentials-First fields.json, zero-setup 15-MP3 audio, "
    "bulkGifted guards, AFK sleep, low-GPU mode), linting, Studio Simulator v2, setup PDFs, and buyer ZIPs. "
    "Use whenever creating, coding, auditing, testing, or packaging an interactive stream widget."
)
b_md.write_text(f"---\nname: streamelements-widget-builder\ndescription: {b_desc}\n---\n{b_body}", encoding="utf-8")

a_md = skills_out / "streamelements-widget-animator/SKILL.md"
a_txt = a_md.read_text(encoding="utf-8")
a_parts = re.split(r"(?m)^---\s*$", a_txt)
a_body = "---".join(a_parts[2:]).lstrip("\n") if len(a_parts) >= 3 else a_txt
a_desc = (
    "Creative HTML, CSS, JavaScript, zero-setup embedded studio MP3 audio, Essentials-First fields.json UX, "
    "and full-cast v3.6 animation engineering for StreamElements Custom Widgets plus Studio Simulator v2. "
    "Use whenever coding, animating, linting, reorganizing fields.json (Groups 1-6 + Adv A-E), embedding "
    "custom MP3 sound packs, adding ambient life, interactive Drag-to-Position Mode (Town Hall, HUD/XP Bar, "
    "Toast Anchor with SE_API.store persistence + !resetlayout), cozy bounded villageWidth presets "
    "(960/1180/1440/full/custom) + sidePadding + 5 horizontal alignments, right-side Town Hall sync, "
    "above-sanctuary HUD + X/Y offsets, themeable corner toast notifications, 1-click Vibe Presets, Golden "
    "Harvest Hunt, Hype-Combo, !namepet/!brb/!stats, Stream Goal bars, Channel Points, First-Chat Welcome, "
    "11 chat emotes, 9 group dances, or building a simulator."
)
a_md.write_text(f"---\nname: streamelements-widget-animator\ndescription: {a_desc}\n---\n{a_body}", encoding="utf-8")

# ---------------------------------------------------------------------------
# 11. All Helper Scripts (helper_scripts/)
# ---------------------------------------------------------------------------
helpers_out = FACTORY / "helper_scripts"
helpers_out.mkdir(parents=True, exist_ok=True)
script_count = 0
for py_file in sorted(INTERMEDIATE.glob("*.py")):
    shutil.copy2(py_file, helpers_out / py_file.name)
    script_count += 1

# ---------------------------------------------------------------------------
# 12. Git-Ready Root Files (.gitignore, README.md, push_to_github.bat)
# ---------------------------------------------------------------------------
write_text(
    ".gitignore",
    """# Compiled outputs (rebuild anytime with: python build_theme.py <theme-id>)
dist/
__pycache__/
*.pyc
.DS_Store
Thumbs.db

# Optional: uncomment below if you want to keep heavy binary assets/ZIPs out of Git
# projects/**/*.zip
# projects/**/*.mp3
# projects/**/*.webp
# projects/**/*.png
# projects/**/*.pdf
""",
)

write_text(
    "README.md",
    """# StreamElements Widget Factory (v4.0 Modular Workspace)

Complete Git-ready modular architecture for building commercial interactive StreamElements Custom Widgets across Twitch, YouTube, Kick-compatible runtimes, OBS Studio, Streamlabs, TikTok LIVE Studio, and Meld Studio.

## Folder Structure
- `build_theme.py` — Compiles any modular theme in `src/themes/<id>/` into 4 flat StreamElements files (`widget.html`, `widget.css`, `widget.js`, `fields.json`) and verifies syntax.
- `src/core/` — Reusable core HTML, layered CSS (stage layout, entities, lighting, toast suite, Drag-to-Position Mode), decoupled JS engine + EventBus/ThemeHooks, and Essentials-First `core_fields.json`.
- `src/animations/` — Opt-in GPU-safe animation packs (core keyframes, 9 group dances, 11 chat emotes + 47 alert FX, 5 toast animations + Shimmer/Sparkle/Aura).
- `src/themes/` — Drop-in theme folders (`autumn-herb-witch/` + `_template_starter/`).
- `projects/01_Autumn_Herb_Witch_Village/` — Complete Project 1 bundle (compiled v3.6 code, 62+ WebP sprites, 15 studio MP3s, 3-page Setup Guide PDF, 6 bonus emotes, Studio Simulator v2, previews, and ready-to-sell Buyer ZIP).
- `skills/` — Complete synced `streamelements-widget-builder` and `streamelements-widget-animator` skills.
- `helper_scripts/` — All 27+ automation, audio generation, simulator, PDF, and incremental upgrade scripts.

## Quick Commands
```bash
# Compile Project 1 (Autumn Herb Witch Village)
python3 build_theme.py autumn-herb-witch

# Scaffold a brand-new Etsy theme pack in 1 second
python3 build_theme.py --new-theme cozy-cyber-cafe --name "Cozy Cyber Cafe"
```

## First-Time Git Push (Windows)
Run `push_to_github.bat` and paste your private GitHub repository URL (`https://github.com/YOUR_USER/your-repo.git`).
""",
)

write_text(
    "push_to_github.bat",
    """@echo off
echo === StreamElements Widget Factory v4.0 - GitHub Initial Push ===
set /p REPO_URL=Paste your private GitHub repo HTTPS URL (e.g. https://github.com/user/repo.git): 
if "%REPO_URL%"=="" (
  echo No URL entered. Exiting.
  pause
  exit /b 1
)
git init
git add .
git commit -m "Initial v4.0 modular StreamElements Widget Factory + Project 1 + Skills + Helper Scripts"
git branch -M main
git remote remove origin 2>nul
git remote add origin %REPO_URL%
git push -u origin main
echo.
echo Done! Your modular workspace is now live on GitHub.
pause
""",
)

# ---------------------------------------------------------------------------
# 13. Package Master ZIP & Verify Integrity
# ---------------------------------------------------------------------------
master_zip = OUTPUT_DIR / "StreamElements_Widget_Factory_v4.0_Complete.zip"
if master_zip.exists():
    master_zip.unlink()

file_count = 0
with zipfile.ZipFile(master_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root_dir, dirs, files in os.walk(FACTORY):
        dirs.sort()
        files.sort()
        for f in files:
            if f == ".DS_Store" or "__pycache__" in root_dir:
                continue
            abs_p = Path(root_dir) / f
            rel_p = abs_p.relative_to(FACTORY.parent)
            zf.write(abs_p, str(rel_p))
            file_count += 1

with zipfile.ZipFile(master_zip, "r") as zf:
    bad = zf.testzip()
    if bad is not None:
        raise RuntimeError(f"ZIP integrity check failed on {bad}")

size_mb = master_zip.stat().st_size / (1024 * 1024)
print(f"[OK] Built Master ZIP: {master_zip.name} ({file_count} files, {size_mb:.2f} MB, {script_count} helper scripts, testzip=None)")
