#!/usr/bin/env python3
"""Slice AI-generated sprite sheets into clean, baseline-aligned OBS sprites.

Features:
- Strips faint alpha-dust pixels (default threshold: 25/255).
- Optional --remove-white border flood-fill fallback for opaque white sheets.
- Optional --flip <indices> (1-based) to mirror left-facing poses to face right.
- Connected-component detection (with grid fallback) sorted top-to-bottom, left-to-right.
- Tight bounding-box crop + bottom-baseline floor alignment.
- Exports WebP or PNG and warns if any sprite exceeds 500 KB (OBS-safe limit).
"""

import argparse
import os
import sys
from collections import deque

from PIL import Image


def remove_white_border(img: Image.Image, tolerance: int = 240) -> Image.Image:
    """Flood-fill near-white background connected to image borders to alpha=0."""
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    visited = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg(r: int, g: int, b: int, a: int) -> bool:
        return a == 0 or (r >= tolerance and g >= tolerance and b >= tolerance)

    for x in range(w):
        for y in (0, h - 1):
            if not visited[y][x] and is_bg(*px[x, y]):
                visited[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x] and is_bg(*px[x, y]):
                visited[y][x] = True
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        r, g, b, _ = px[cx, cy]
        px[cx, cy] = (r, g, b, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                if is_bg(*px[nx, ny]):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    return rgba


def clean_alpha_dust(img: Image.Image, alpha_threshold: int) -> Image.Image:
    """Zero out pixels whose alpha is below alpha_threshold."""
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < alpha_threshold:
                px[x, y] = (0, 0, 0, 0)
    return rgba


def find_sprite_bboxes(img: Image.Image, min_area: int = 400, pad: int = 4):
    """Find connected opaque regions via BFS and return sorted bounding boxes."""
    w, h = img.size
    alpha = img.getchannel("A")
    apx = alpha.load()
    visited = [[False] * w for _ in range(h)]
    boxes = []

    for y in range(h):
        for x in range(w):
            if apx[x, y] > 0 and not visited[y][x]:
                q = deque([(x, y)])
                visited[y][x] = True
                min_x = max_x = x
                min_y = max_y = y
                count = 0
                while q:
                    cx, cy = q.popleft()
                    count += 1
                    if cx < min_x:
                        min_x = cx
                    if cx > max_x:
                        max_x = cx
                    if cy < min_y:
                        min_y = cy
                    if cy > max_y:
                        max_y = cy
                    for nx, ny in (
                        (cx + 1, cy),
                        (cx - 1, cy),
                        (cx, cy + 1),
                        (cx, cy - 1),
                    ):
                        if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx] and apx[nx, ny] > 0:
                            visited[ny][nx] = True
                            q.append((nx, ny))
                if count >= min_area:
                    boxes.append((
                        max(0, min_x - pad),
                        max(0, min_y - pad),
                        min(w, max_x + pad + 1),
                        min(h, max_y + pad + 1),
                    ))

    # Merge overlapping or nearly touching boxes (e.g., floating sparkles above a sprite)
    merged = True
    margin = 12
    while merged:
        merged = False
        out = []
        used = [False] * len(boxes)
        for i in range(len(boxes)):
            if used[i]:
                continue
            ax1, ay1, ax2, ay2 = boxes[i]
            for j in range(i + 1, len(boxes)):
                if used[j]:
                    continue
                bx1, by1, bx2, by2 = boxes[j]
                if not (ax2 + margin < bx1 or bx2 + margin < ax1 or ay2 + margin < by1 or by2 + margin < ay1):
                    ax1 = min(ax1, bx1)
                    ay1 = min(ay1, by1)
                    ax2 = max(ax2, bx2)
                    ay2 = max(ay2, by2)
                    used[j] = True
                    merged = True
            used[i] = True
            out.append((ax1, ay1, ax2, ay2))
        boxes = out

    # Sort row-major (bucket by vertical center tolerance)
    if not boxes:
        return []
    avg_h = sum(b[3] - b[1] for b in boxes) / len(boxes)
    row_tol = max(40, int(avg_h * 0.45))
    boxes.sort(key=lambda b: ((b[1] + b[3]) // (2 * row_tol), b[0]))
    return boxes


def normalize_sprite(
    sprite: Image.Image,
    target_height: int,
    bottom_pad: int = 8,
    flip_horizontal: bool = False,
) -> Image.Image:
    """Resize sprite to target_height and snap bottom edge to a shared floor baseline."""
    if flip_horizontal:
        sprite = sprite.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    bbox = sprite.getbbox()
    if not bbox:
        return sprite
    cropped = sprite.crop(bbox)
    cw, ch = cropped.size
    inner_h = max(16, target_height - bottom_pad * 2)
    scale = inner_h / float(ch)
    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas_w = max(new_w + 16, target_height)
    canvas = Image.new("RGBA", (canvas_w, target_height), (0, 0, 0, 0))
    paste_x = (canvas_w - new_w) // 2
    paste_y = target_height - bottom_pad - new_h
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas


def main() -> int:
    parser = argparse.ArgumentParser(description="Slice and normalize OBS sprite sheets.")
    parser.add_argument("input_sheet", help="Path to input sprite sheet PNG/WebP")
    parser.add_argument("output_dir", help="Directory for sliced sprites")
    parser.add_argument("--prefix", default="sprite", help="Output filename prefix")
    parser.add_argument("--alpha-threshold", type=int, default=25, help="Alpha dust threshold (0-255)")
    parser.add_argument("--target-height", type=int, default=512, help="Normalized canvas height in px")
    parser.add_argument("--format", choices=["webp", "png"], default="webp", help="Output format")
    parser.add_argument("--remove-white", action="store_true", help="Fallback: flood-fill white borders to transparent")
    parser.add_argument("--white-tolerance", type=int, default=240, help="RGB threshold for --remove-white")
    parser.add_argument("--flip", type=int, nargs="*", default=[], help="1-based sprite indices to flip horizontally")
    parser.add_argument("--min-area", type=int, default=400, help="Minimum opaque pixel area per sprite")
    args = parser.parse_args()

    if not os.path.isfile(args.input_sheet):
        print(f"[ERROR] Input sheet not found: {args.input_sheet}", file=sys.stderr)
        return 1

    os.makedirs(args.output_dir, exist_ok=True)
    img = Image.open(args.input_sheet).convert("RGBA")

    if args.remove_white:
        img = remove_white_border(img, tolerance=args.white_tolerance)

    img = clean_alpha_dust(img, alpha_threshold=args.alpha_threshold)
    boxes = find_sprite_bboxes(img, min_area=args.min_area)

    if not boxes:
        print("[ERROR] No sprites detected. Try --remove-white or lower --min-area.", file=sys.stderr)
        return 1

    flip_set = set(args.flip)
    oversized = []

    for idx, box in enumerate(boxes, start=1):
        crop = img.crop(box)
        norm = normalize_sprite(
            crop,
            target_height=args.target_height,
            flip_horizontal=(idx in flip_set),
        )
        out_name = f"{args.prefix}_{idx:02d}.{args.format}"
        out_path = os.path.join(args.output_dir, out_name)
        if args.format == "webp":
            norm.save(out_path, format="WEBP", quality=90, method=6)
        else:
            norm.save(out_path, format="PNG", optimize=True)

        size_kb = os.path.getsize(out_path) / 1024.0
        tag = " [FLIPPED]" if idx in flip_set else ""
        warn = " [WARN >500KB]" if size_kb > 500 else ""
        if size_kb > 500:
            oversized.append(out_name)
        print(f"  {idx:02d}: {out_name} ({norm.size[0]}x{norm.size[1]}, {size_kb:.1f} KB){tag}{warn}")

    print(f"[OK] Exported {len(boxes)} sprites to {args.output_dir}")
    if oversized:
        print(f"[WARN] {len(oversized)} sprite(s) exceed 500 KB: {', '.join(oversized)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
