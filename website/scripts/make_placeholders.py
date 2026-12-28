"""Generate clean 2000x2000 Sky Mochi & Strawberry preview JPG slides for all catalog products.

Outputs to public/p/<slug>/images/<seo_filename>.
Skips existing slide JPGs unless --force is passed so final artwork is never overwritten accidentally.
"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CATALOG_DIR = ROOT / "catalog"
PUBLIC_DIR = ROOT / "public"
SIZE = 2000

CATEGORY_LABELS = {
    "stream-pets": "Stream Pet",
    "stream-villages": "Stream Village",
    "avatars-army": "Avatars Army",
    "chat-widgets": "Chat Widgets",
    "overlays": "Overlay Pack",
    "bundles": "Creator Bundle",
}


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(3))


def load_font(size: int, bold: bool = False):
    candidates = (
        [
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_village_scene(img, draw, accent, soft, dark, rank):
    w, h = 1440, 780
    panel = Image.new("RGB", (w, h), mix(accent, (255, 255, 255), 0.72))
    pd = ImageDraw.Draw(panel)
    # Sun/Moon
    pd.ellipse((1140, 90, 1310, 260), fill=(255, 232, 150), outline=dark, width=8)
    # Rolling hills clipped cleanly inside panel
    pd.ellipse((-120, 380, 1040, 1060), fill=(154, 219, 170), outline=dark, width=8)
    pd.ellipse((500, 400, 1580, 1080), fill=(125, 202, 152), outline=dark, width=8)
    # Pond
    pd.ellipse((530, 560, 980, 720), fill=accent, outline=dark, width=8)
    # Cottages
    for cx, cy, roof in [(280, 445, (255, 132, 156)), (740, 385, (246, 196, 83)), (1160, 455, (166, 148, 252))]:
        pd.rounded_rectangle((cx - 110, cy - 10, cx + 110, cy + 145), radius=24, fill=(255, 252, 246), outline=dark, width=10)
        pd.polygon([(cx - 140, cy + 6), (cx, cy - 120), (cx + 140, cy + 6)], fill=roof, outline=dark)
        pd.line([(cx - 140, cy + 6), (cx, cy - 120), (cx + 140, cy + 6), (cx - 140, cy + 6)], fill=dark, width=10, joint="curve")
        pd.rounded_rectangle((cx - 28, cy + 62, cx + 28, cy + 145), radius=14, fill=dark)
        if rank % 2 == 0:
            pd.ellipse((cx - 22, cy - 176, cx + 22, cy - 132), fill=(255, 240, 170))
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), radius=64, fill=255)
    img.paste(panel, (280, 560), mask)
    draw.rounded_rectangle((280, 560, 1720, 1340), radius=64, outline=dark, width=12)


def draw_army_scene(draw, accent, soft, dark, rank):
    draw.rounded_rectangle((280, 560, 1720, 1340), radius=64, fill=soft, outline=dark, width=10)
    f_badge = load_font(34, bold=True)
    roles = ["VIP", "MOD", "SUB", "CHAT", "RAID"]
    colors = [accent, (107, 189, 246), (255, 110, 142), (116, 196, 150), (240, 155, 70)]
    for i in range(5):
        cx = 440 + i * 280
        cy = 1040 - (80 if (i + rank) % 2 == 0 else 0)
        # Shadow
        draw.ellipse((cx - 72, 1210, cx + 72, 1246), fill=mix(dark, (255, 255, 255), 0.8))
        # Speech bubble on 2 sprites
        if i in (1, 3):
            draw.rounded_rectangle((cx - 96, cy - 220, cx + 96, cy - 140), radius=32, fill=(255, 255, 255), outline=dark, width=7)
            draw.text((cx, cy - 180), "Hi chat!" if i == 1 else "GG!!", font=f_badge, fill=dark, anchor="mm")
        # Chibi body
        draw.rounded_rectangle((cx - 74, cy - 78, cx + 74, cy + 72), radius=56, fill=(255, 255, 255), outline=dark, width=10)
        draw.ellipse((cx - 32, cy - 24, cx - 12, cy - 4), fill=dark)
        draw.ellipse((cx + 12, cy - 24, cx + 32, cy - 4), fill=dark)
        draw.ellipse((cx - 50, cy + 2, cx - 26, cy + 20), fill=(255, 160, 180))
        draw.ellipse((cx + 26, cy + 2, cx + 50, cy + 20), fill=(255, 160, 180))
        # Role nameplate
        draw.rounded_rectangle((cx - 76, cy + 92, cx + 76, cy + 144), radius=26, fill=colors[i], outline=dark, width=6)
        draw.text((cx, cy + 118), roles[i], font=f_badge, fill=(255, 255, 255), anchor="mm")


def draw_chat_widgets_scene(draw, accent, soft, dark):
    draw.rounded_rectangle((280, 560, 1720, 1340), radius=64, fill=soft, outline=dark, width=10)
    f_md = load_font(40, bold=True)
    f_sm = load_font(34, bold=False)
    # Goal bar
    draw.rounded_rectangle((360, 640, 1640, 740), radius=50, fill=(255, 255, 255), outline=dark, width=8)
    draw.rounded_rectangle((374, 654, 1320, 726), radius=36, fill=accent)
    draw.text((1000, 690), "FOLLOWER GOAL · 78 / 100", font=f_md, fill=dark, anchor="mm")
    # Chat bubbles
    msgs = [
        ("MOD", (107, 189, 246), "MochiMod", "Welcome in everyone!"),
        ("SUB", accent, "Strawberry", "Love this cozy widget kit!"),
        ("VIP", (116, 196, 150), "CloudKoi", "So crisp & easy to read!"),
    ]
    for i, (role, col, user, text) in enumerate(msgs):
        y = 805 + i * 162
        draw.rounded_rectangle((380, y, 1620, y + 128), radius=38, fill=(255, 255, 255), outline=dark, width=8)
        draw.rounded_rectangle((416, y + 32, 540, y + 96), radius=26, fill=col)
        draw.text((478, y + 64), role, font=f_sm, fill=(255, 255, 255), anchor="mm")
        draw.text((576, y + 64), f"{user}:  {text}", font=f_md, fill=dark, anchor="lm")


def draw_overlay_scene(draw, accent, soft, dark, rank):
    draw.rounded_rectangle((280, 560, 1720, 1340), radius=64, fill=mix(accent, (255, 255, 255), 0.78), outline=dark, width=10)
    f_lg = load_font(78, bold=True)
    f_sm = load_font(40, bold=True)
    titles = ["Starting Soon", "Just Chatting", "Gameplay Frame", "Be Right Back", "Stream Ending"]
    label = titles[(rank - 1) % len(titles)]
    # 16:9 mock stage frame
    draw.rounded_rectangle((360, 650, 1260, 1210), radius=42, fill=(255, 255, 255), outline=dark, width=10)
    draw.text((810, 900), label, font=f_lg, fill=dark, anchor="mm")
    draw.rounded_rectangle((630, 978, 990, 1054), radius=38, fill=accent)
    draw.text((810, 1016), "1080p Full HD", font=f_sm, fill=(255, 255, 255), anchor="mm")
    # Side chat & webcam frame
    draw.rounded_rectangle((1310, 650, 1640, 880), radius=36, fill=soft, outline=dark, width=10)
    draw.text((1475, 765), "CAM", font=f_sm, fill=dark, anchor="mm")
    draw.rounded_rectangle((1310, 920, 1640, 1210), radius=36, fill=(255, 255, 255), outline=dark, width=10)
    draw.text((1475, 1065), "CHAT", font=f_sm, fill=dark, anchor="mm")


def draw_bundle_scene(draw, accent, soft, dark):
    draw.rounded_rectangle((280, 560, 1720, 1340), radius=64, fill=soft, outline=dark, width=10)
    f_md = load_font(44, bold=True)
    f_sm = load_font(34, bold=False)
    cards = [
        ("Clover Pet", "5 Outfits + Voice", (116, 196, 150)),
        ("5 Full Scenes", "Start · BRB · End", (107, 189, 246)),
        ("Chat & Goals", "Alerts + Ticker", accent),
    ]
    for i, (title, sub, col) in enumerate(cards):
        x0 = 340 + i * 450
        draw.rounded_rectangle((x0, 660, x0 + 410, 1230), radius=44, fill=(255, 255, 255), outline=dark, width=10)
        draw.rounded_rectangle((x0 + 36, 706, x0 + 374, 960), radius=32, fill=mix(col, (255, 255, 255), 0.55), outline=dark, width=6)
        draw.ellipse((x0 + 135, 760, x0 + 275, 900), fill=col, outline=dark, width=8)
        draw.text((x0 + 205, 1056), title, font=f_md, fill=dark, anchor="mm")
        draw.text((x0 + 205, 1130), sub, font=f_sm, fill=mix(dark, (255, 255, 255), 0.35), anchor="mm")


def render_slide(item: dict, slide: dict, out_path: Path):
    theme = item.get("theme", {})
    cat = item.get("category", "stream-pets")
    accent = hex_to_rgb(theme.get("accent", theme.get("primary", "#6BBDF6")))
    soft = hex_to_rgb(theme.get("soft", "#FFF4EC"))
    sky = hex_to_rgb(theme.get("sky", "#E3F4FF"))
    dark = hex_to_rgb(theme.get("dark", theme.get("ink", "#1A1A22")))
    rank = int(slide["rank"])

    img = Image.new("RGB", (SIZE, SIZE), soft)
    draw = ImageDraw.Draw(img)

    bg_a = mix(sky, (255, 255, 255), 0.25)
    bg_b = mix(accent, (255, 255, 255), 0.72)
    draw.ellipse((-260, -260, 1080, 1080), fill=bg_a)
    draw.ellipse((1120, 1080, 2320, 2280), fill=bg_b)
    draw.rounded_rectangle((110, 110, SIZE - 110, SIZE - 110), radius=96, fill=(255, 255, 255), outline=mix(dark, (255, 255, 255), 0.85), width=8)

    f_brand = load_font(42, bold=True)
    f_title = load_font(104 if rank == 1 else 86, bold=True)
    f_sub = load_font(50, bold=False)
    f_pill = load_font(36, bold=True)
    f_foot = load_font(36, bold=False)

    cat_label = CATEGORY_LABELS.get(cat, "StreamMochi")
    draw.rounded_rectangle((190, 190, 660, 278), radius=44, fill=sky)
    draw.text((425, 234), f"StreamMochi · {cat_label}", font=f_brand, fill=dark, anchor="mm")
    draw.rounded_rectangle((SIZE - 390, 190, SIZE - 190, 278), radius=44, fill=mix(accent, (255, 255, 255), 0.65))
    draw.text((SIZE - 290, 234), f"{rank:02d} / 10", font=f_pill, fill=dark, anchor="mm")

    if cat == "stream-villages":
        draw_village_scene(img, draw, accent, soft, dark, rank)
    elif cat == "avatars-army":
        draw_army_scene(draw, accent, soft, dark, rank)
    elif cat == "chat-widgets":
        draw_chat_widgets_scene(draw, accent, soft, dark)
    elif cat == "overlays":
        draw_overlay_scene(draw, accent, soft, dark, rank)
    elif cat == "bundles":
        draw_bundle_scene(draw, accent, soft, dark)
    else:
        draw.ellipse((620, 600, 1380, 1360), fill=mix(accent, (255, 255, 255), 0.8))
        draw.rounded_rectangle((740, 720, 1260, 1210), radius=210, fill=(255, 255, 255), outline=dark, width=16)

    headline = item["name"] if rank == 1 else slide["pin_title"].split("—")[0].strip()[:34]
    subtitle = item.get("subtitle", "") if rank == 1 else slide["pin_title"][:48]
    draw.text((1000, 1500), headline, font=f_title, fill=dark, anchor="mm")
    draw.text((1000, 1612), subtitle, font=f_sub, fill=mix(dark, (255, 255, 255), 0.34), anchor="mm")

    chips = ["Twitch", "YouTube", "Kick", "StreamElements"] if rank == 1 else ["OBS Studio", "Streamlabs", "1-Click Setup"]
    total_w = len(chips) * 320 + (len(chips) - 1) * 28
    start_x = (SIZE - total_w) // 2
    for i, c in enumerate(chips):
        x0 = start_x + i * 348
        draw.rounded_rectangle((x0, 1715, x0 + 320, 1795), radius=40, fill=dark if i == len(chips) - 1 else soft)
        draw.text((x0 + 160, 1755), c, font=f_foot, fill=(255, 255, 255) if i == len(chips) - 1 else dark, anchor="mm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "JPEG", quality=84, optimize=True)


def main():
    force = "--force" in sys.argv
    created = 0
    skipped = 0
    for json_path in sorted(CATALOG_DIR.glob("*.json")):
        item = json.loads(json_path.read_text(encoding="utf-8"))
        slug = item["slug"]
        for slide in item["slides"]:
            out_path = PUBLIC_DIR / "p" / slug / "images" / slide["seo_filename"]
            if out_path.exists() and not force:
                skipped += 1
                continue
            render_slide(item, slide, out_path)
            created += 1
    print(f"Created {created} new 2000x2000 JPG slides (skipped {skipped} existing).")


if __name__ == "__main__":
    main()
