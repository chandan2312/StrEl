#!/usr/bin/env python3
"""Upgrade v3.6 Phase 2: Keyboard-Focusable Drag Targets, !resetlayout Mod Command & Studio Simulator Drag Mode Button."""
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code")
html_path = ROOT / "widget.html"
js_path = ROOT / "widget.js"
sim_path = Path("/working_dir/c_f1b3cc4894ee371b/artifacts/file_generation/ttl=63d/intermediate/build_simulators.py")

# 1. widget.html: add tabindex="0" to #hud-wrap and #building-slot for arrow-key nudging
html = html_path.read_text(encoding="utf-8")
html = html.replace('<div id="hud-wrap" class="hud-wrap">', '<div id="hud-wrap" class="hud-wrap" tabindex="0">', 1)
html = html.replace('<div id="building-slot" class="building-slot">', '<div id="building-slot" class="building-slot" tabindex="0">', 1)
html_path.write_text(html, encoding="utf-8")

# 2. widget.js: add !resetlayout mod chat command
js = js_path.read_text(encoding="utf-8")
anchor_cmd = '      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {'
if 'cmd === "!resetlayout"' not in js:
    assert anchor_cmd in js, "Could not find resetCommand branch in widget.js"
    inject_cmd = (
        '      } else if (cmd === "!resetlayout" && getUserRoles(event?.data).isMod) {\n'
        '        resetDraggedLayout(true);\n'
        + anchor_cmd
    )
    js = js.replace(anchor_cmd, inject_cmd, 1)
    js_path.write_text(js, encoding="utf-8")

# 3. build_simulators.py: add 1-click Drag Mode toggle button in topbar synced with enableDragMode
sim = sim_path.read_text(encoding="utf-8")
if 'id="btn-drag-mode"' not in sim:
    old_btn = '        <button id="btn-zoom-village" class="se-top-btn" title="Zoom into the bottom village area">Zoom Village</button>'
    new_btn = (
        '        <button id="btn-drag-mode" class="se-top-btn" title="Toggle interactive Drag-to-Position Mode (Town Hall, XP Bar, Toast)">✋ Drag Mode</button>\n'
        + old_btn
    )
    assert old_btn in sim, "Could not find btn-zoom-village in build_simulators.py"
    sim = sim.replace(old_btn, new_btn, 1)

    old_reload_wire = '  document.getElementById("btn-reload").addEventListener("click", mountWidget);'
    new_reload_wire = (
        '  const dragModeBtn = document.getElementById("btn-drag-mode");\n'
        '  if (dragModeBtn) {\n'
        '    dragModeBtn.addEventListener("click", () => {\n'
        '      const next = !Boolean(fieldValues.enableDragMode);\n'
        '      fieldValues.enableDragMode = next;\n'
        '      dragModeBtn.classList.toggle("active", next);\n'
        '      const cb = document.querySelector(\'input[data-field="enableDragMode"]\');\n'
        '      if (cb) cb.checked = next;\n'
        '      mountWidget();\n'
        '    });\n'
        '  }\n'
        + old_reload_wire
    )
    assert old_reload_wire in sim, "Could not find btn-reload listener in build_simulators.py"
    sim = sim.replace(old_reload_wire, new_reload_wire, 1)
    sim_path.write_text(sim, encoding="utf-8")

print("v3.6 Phase 2 applied cleanly!")
