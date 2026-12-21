#!/usr/bin/env python3
"""
Compresses the 15 custom studio MP3s in 05_Sound_Effects/ into lightweight
embedded-grade MP3 Base64 data URIs and injects them cleanly between
// === EMBEDDED_DEFAULT_SFX_START === and // === EMBEDDED_DEFAULT_SFX_END ===
inside StreamElements widget.js files.

Buyers get all 15 real acoustic & Foley sounds out of the box with ZERO upload
required, while still being able to override any slot via fields.json sound-input.
"""

import argparse
import base64
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

SLOT_FILE_MAP = [
    ("collectSfx", "01_Aqua_Pearl_Drop_Chime.mp3", "sfx"),
    ("upgradeSfx", "02_Aqua_Tide_Fanfare.mp3", "sfx"),
    ("bonkSfx", "03_Aqua_Splash_Boop.mp3", "sfx"),
    ("petSfx", "04_Aqua_Water_Drop_Pat.mp3", "sfx"),
    ("hugSfx", "05_Aqua_Coral_Bubble_Hug.mp3", "sfx"),
    ("bubbleSfx", "06_Aqua_Big_Bubble_Pop.mp3", "sfx"),
    ("fireworksSfx", "07_Aqua_Tsunami_Splash_Crash.mp3", "sfx"),
    ("magicSfx", "08_Aqua_Whirlpool_Swirl_Whoosh.mp3", "sfx"),
    ("glitchSfx", "09_Aqua_Dolphin_Sonar_Zap.mp3", "sfx"),
    ("faintSfx", "10_Aqua_Deep_Dive_Plunge.mp3", "sfx"),
    ("danceSfx", "11_Aqua_Reef_Bubbles_Dance.mp3", "sfx"),
    ("ambientHearthSfx", "12_Ambient_Ocean_Waves_Loop.mp3", "ambient"),
    ("ambientRainSfx", "13_Ambient_Rain_On_Ocean_Loop.mp3", "ambient"),
    ("ambientForestSfx", "14_Ambient_Underwater_Current_Loop.mp3", "ambient"),
    ("ambientNightSfx", "15_Ambient_Night_Tidepool_Bubbles_Loop.mp3", "ambient"),
]

START_MARKER = "  // === EMBEDDED_DEFAULT_SFX_START ==="
END_MARKER = "  // === EMBEDDED_DEFAULT_SFX_END ==="


def compress_mp3_to_data_uri(src_path: Path, kind: str) -> tuple[str, int]:
    """Compress MP3 for compact, crisp inline embedding inside widget.js."""
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        if kind == "ambient":
            # 40k joint-stereo @ 24kHz keeps cozy ambient beds warm & lightweight
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", str(src_path),
                "-ar", "24000", "-ac", "2", "-b:a", "40k",
                "-write_xing", "0",
                tmp_path,
            ]
        else:
            # 48k mono @ 24kHz keeps acoustic plucks, chimes & Foley crisp & tiny
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", str(src_path),
                "-ar", "24000", "-ac", "1", "-b:a", "48k",
                "-write_xing", "0",
                tmp_path,
            ]
        subprocess.run(cmd, check=True)
        raw = Path(tmp_path).read_bytes()
        b64 = base64.b64encode(raw).decode("ascii")
        return f"data:audio/mpeg;base64,{b64}", len(raw)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


def build_embedded_block(sfx_dir: Path) -> tuple[str, int, int]:
    mapping = {}
    total_raw = 0
    for slot_key, filename, kind in SLOT_FILE_MAP:
        fp = sfx_dir / filename
        if not fp.exists():
            raise FileNotFoundError(f"Missing sound file: {fp}")
        uri, raw_len = compress_mp3_to_data_uri(fp, kind)
        mapping[slot_key] = uri
        total_raw += raw_len
        print(f"  + {slot_key:18s} <- {filename:36s} ({raw_len / 1024:5.1f} KB)")

    lines = [START_MARKER, "  const EMBEDDED_DEFAULT_SFX = {"]
    for slot_key, uri in mapping.items():
        lines.append(f'    {slot_key}: {json.dumps(uri)},')
    lines.append("  };")
    lines.append(END_MARKER)
    block = "\n".join(lines)
    return block, total_raw, len(block.encode("utf-8"))


def inject_into_widget(widget_js: Path, block: str) -> None:
    src = widget_js.read_text(encoding="utf-8")
    pattern = re.compile(
        r"  // === EMBEDDED_DEFAULT_SFX_START ===.*?  // === EMBEDDED_DEFAULT_SFX_END ===",
        re.DOTALL,
    )
    if pattern.search(src):
        updated = pattern.sub(lambda _: block, src, count=1)
    else:
        anchor = "  const sfxPool ="
        if anchor not in src:
            raise ValueError(f"Could not find anchor '{anchor}' in {widget_js}")
        updated = src.replace(anchor, block + "\n\n" + anchor, 1)
    widget_js.write_text(updated, encoding="utf-8")
    print(f"  [OK] Updated {widget_js} ({len(updated.encode('utf-8')) / 1024:.1f} KB total)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Embed compressed default MP3s into widget.js")
    parser.add_argument("--sfx-dir", required=True, help="Path to 05_Sound_Effects directory")
    parser.add_argument("--widget-js", nargs="+", required=True, help="One or more widget.js files to update")
    args = parser.parse_args()

    sfx_dir = Path(args.sfx_dir)
    print(f"Compressing 15 studio sounds from {sfx_dir}...")
    block, total_raw, block_bytes = build_embedded_block(sfx_dir)
    print(f"Total embedded MP3 bytes: {total_raw / 1024:.1f} KB | JS block: {block_bytes / 1024:.1f} KB")
    for target in args.widget_js:
        inject_into_widget(Path(target), block)


if __name__ == "__main__":
    main()
