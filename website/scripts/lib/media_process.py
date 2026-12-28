"""
Generates responsive WebP variants (e.g. 480w, 960w, 1600w) without upscaling.
Usage: python3 media_process.py <input_path> <output_dir> <widths_csv> <quality>
Outputs JSON: {"width": W, "height": H, "variants": [{"w": 480, "filename": "v-480w.webp"}, ...]}
"""
import json
import os
import sys
from PIL import Image, ImageOps


def main():
    in_path, out_dir, widths_csv, quality_str = sys.argv[1:5]
    quality = max(40, min(95, int(quality_str)))
    widths = sorted({int(x) for x in widths_csv.split(",") if x.strip().isdigit() and int(x) > 0})

    try:
        with Image.open(in_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            orig_w, orig_h = im.size
            variants = []
            for target_w in widths:
                if target_w >= orig_w:
                    continue
                target_h = max(1, int(round(orig_h * (target_w / orig_w))))
                resized = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
                fname = f"v-{target_w}w.webp"
                resized.save(os.path.join(out_dir, fname), "WEBP", quality=quality, method=4)
                variants.append({"w": target_w, "h": target_h, "filename": fname})
            print(json.dumps({"width": orig_w, "height": orig_h, "variants": variants}))
    except Exception:
        print(json.dumps({"width": 0, "height": 0, "variants": []}))


if __name__ == "__main__":
    main()
