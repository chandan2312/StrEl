#!/usr/bin/env python3
"""Package a validated StreamElements Custom Widget into a clean buyer ZIP.

Hard gate:
- Runs lint_se_widget.py on widget_dir and sprites_dir first; aborts if linting fails.

Output ZIP structure:
- 01_StreamElements_Code/ (widget.html, widget.css, widget.js, fields.json)
- 02_Sprites/             (clean sprites, excluding dev/cache files)
- 03_Setup_Guide/         (optional --pdf)
- 04_Bonus_Gift/          (optional --bonus-dir)
"""

import argparse
import os
import subprocess
import sys
import zipfile

ALLOWED_CODE_FILES = ("widget.html", "widget.css", "widget.js", "fields.json")
ALLOWED_SPRITE_EXTS = (".webp", ".png", ".gif", ".mp3", ".ogg", ".wav")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate and package a StreamElements buyer ZIP.")
    parser.add_argument("widget_dir", help="Directory containing the 4 widget files")
    parser.add_argument("sprites_dir", help="Directory containing sliced sprites")
    parser.add_argument("output_zip", help="Destination .zip file path")
    parser.add_argument("--pdf", default=None, help="Optional path to 3-page Setup Guide PDF")
    parser.add_argument("--bonus-dir", default=None, help="Optional directory of bonus gift PNGs")
    parser.add_argument("--audio-dir", default=None, help="Optional directory of 05_Sound_Effects MP3s")
    args = parser.parse_args()

    linter = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lint_se_widget.py")
    cmd = [sys.executable, "-B", linter, args.widget_dir, "--sprites-dir", args.sprites_dir]
    res = subprocess.run(cmd, capture_output=True, text=True)
    print(res.stdout, end="")
    if res.stderr:
        print(res.stderr, end="", file=sys.stderr)
    if res.returncode != 0:
        print("[ABORT] Packaging halted because lint_se_widget.py failed.", file=sys.stderr)
        return 1

    os.makedirs(os.path.dirname(os.path.abspath(args.output_zip)), exist_ok=True)
    added = 0

    with zipfile.ZipFile(args.output_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for fname in ALLOWED_CODE_FILES:
            fpath = os.path.join(args.widget_dir, fname)
            zf.write(fpath, arcname=f"01_StreamElements_Code/{fname}")
            added += 1

        for root, _, files in os.walk(args.sprites_dir):
            for fname in sorted(files):
                if fname.startswith(".") or not fname.lower().endswith(ALLOWED_SPRITE_EXTS):
                    continue
                fpath = os.path.join(root, fname)
                rel = os.path.relpath(fpath, args.sprites_dir)
                zf.write(fpath, arcname=f"02_Sprites/{rel}")
                added += 1

        if args.pdf:
            if not os.path.isfile(args.pdf):
                print(f"[ERROR] Setup PDF not found: {args.pdf}", file=sys.stderr)
                return 1
            zf.write(args.pdf, arcname=f"03_Setup_Guide/{os.path.basename(args.pdf)}")
            added += 1

        if args.bonus_dir:
            if not os.path.isdir(args.bonus_dir):
                print(f"[ERROR] Bonus directory not found: {args.bonus_dir}", file=sys.stderr)
                return 1
            for root, _, files in os.walk(args.bonus_dir):
                for fname in sorted(files):
                    if fname.startswith("."):
                        continue
                    fpath = os.path.join(root, fname)
                    rel = os.path.relpath(fpath, args.bonus_dir)
                    zf.write(fpath, arcname=f"04_Bonus_Gift/{rel}")
                    added += 1

        if args.audio_dir:
            if not os.path.isdir(args.audio_dir):
                print(f"[ERROR] Audio directory not found: {args.audio_dir}", file=sys.stderr)
                return 1
            for root, _, files in os.walk(args.audio_dir):
                for fname in sorted(files):
                    if fname.startswith(".") or not fname.lower().endswith((".mp3", ".ogg", ".wav")):
                        continue
                    fpath = os.path.join(root, fname)
                    rel = os.path.relpath(fpath, args.audio_dir)
                    zf.write(fpath, arcname=f"05_Sound_Effects/{rel}")
                    added += 1

    size_mb = os.path.getsize(args.output_zip) / (1024.0 * 1024.0)
    print(f"[OK] Packaged {added} files into {args.output_zip} ({size_mb:.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
