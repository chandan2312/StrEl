#!/usr/bin/env python3
"""Localize PuffPom Aqua Reef modular core files to 100% pure aquatic theme.
Keeps internal CSS animation/state class names compatible while making every
user-visible label, default message, reward name, color, and sprite description
pure PuffPom Aqua Reef (zero witch/autumn/cat leftovers).
"""
import json
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CORE = ROOT / "src" / "core"


def replace_in_file(path: Path, pairs: list):
    text = path.read_text(encoding="utf-8")
    for old, new in pairs:
        text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")


def main():
    # 1. JS core files — user-visible labels, defaults, toasts, commands
    replace_in_file(CORE / "js/02_stage_theme_audio.js", [
        ('"dance-groove": "Coven Groove"', '"dance-groove": "Reef Groove"'),
    ])

    replace_in_file(CORE / "js/03_entities_fx.js", [
        ('label: "🍂 Autumn Hearth"', 'label: "🐠 Sunlit Coral Reef"'),
        ('label: "🌙 Midnight Coven"', 'label: "🌊 Midnight Trench"'),
        ('label: "🌧️ Rainy Apothecary"', 'label: "🌧️ Harbor Rain"'),
    ])

    replace_in_file(CORE / "js/04_store_drag.js", [
        ('leaves: "Autumn Leaves"', 'leaves: "Drifting Bubbles"'),
        ("Witch's Spell Message", "Bottle Message"),
        ("Tuck the Witch In", "Tuck PuffPom In"),
        ("Feed / Treat the Witch", "Feed PuffPom"),
    ])

    replace_in_file(CORE / "js/05_toast_minigames.js", [
        ('triggerSkyPatrol(reason || "Broomstick Sky Patrol!", dropCount, forceTier);',
         'triggerSkyPatrol(reason || "Manta Ray Reef Patrol!", dropCount, forceTier);'),
        ('triggerCovenFlight(reason || "Full-Cast Coven Sky Flight!", dropCount, forceTier);',
         'triggerCovenFlight(reason || "Full-Cast Reef Parade!", dropCount, forceTier);'),
        ('// Warm Sanctuary window/hearth glow', '// Warm Aqua Coral Castle window glow'),
    ])

    replace_in_file(CORE / "js/06_se_events_footer.js", [
        ('"Welcome to the coven, {user}!"', '"Welcome to the reef, {user}!"'),
        ('"New apothecary sub from {user}!"', '"New pearl sub from {user}!"'),
        ('"Broomstick Raid from {user}!"', '"Manta Raid from {user}!"'),
        ('"Feed the Witch"', '"Feed PuffPom"'),
        ('"Prank the Witch"', '"Splash PuffPom"'),
        ('"Witch\'s Spell Message"', '"Bottle Message"'),
        ('"Tuck the Witch In"', '"Tuck PuffPom In"'),
        ('"Herb Drying Rack"', '"Crystal Coral Grotto"'),
        ('"Autumn Mushroom Cluster"', '"Anchor Bottle Lantern"'),
        ('"Witch Broom Stand"', '"Reef Postbox Signpost"'),
        ('"Autumn Red Fox"', '"Giant Sparkle Puffer"'),
        ('"Cozy Barn Owl"', '"Silly Shark Pup"'),
        ('"Witch\'s Black Cat"', '"Coral Dumbo Octopus"'),
        ('"Pumpkin Toad Familiar"', '"Barnacle Treasure Chest"'),
        ('triggerSkyPatrol("Broomstick Sky Patrol!", 4, "rare")',
         'triggerSkyPatrol("Manta Ray Reef Patrol!", 4, "rare")'),
        ('triggerCovenFlight("Full-Cast Coven Sky Flight!", 5, "legendary")',
         'triggerCovenFlight("Full-Cast Reef Parade!", 5, "legendary")'),
        ('hearth: "Cozy Fireplace Crackle"', 'hearth: "Gentle Ocean Waves"'),
        ('rain: "Gentle Rain & Drizzle"', 'rain: "Harbor Rain on Sea"'),
        ('forest: "Enchanted Forest Wind & Chimes"', 'forest: "Underwater Reef Chimes"'),
        ('night: "Peaceful Night Crickets"', 'night: "Calm Night Tidepool"'),
        ('hearth: "Fireplace Crackle"', 'hearth: "Ocean Waves"'),
        ('rain: "Gentle Rain"', 'rain: "Harbor Rain"'),
        ('forest: "Forest Chimes"', 'forest: "Reef Chimes"'),
        ('night: "Night Crickets"', 'night: "Night Tidepool"'),
        ('"Cozy autumn vibes to the whole coven!"', '"Warm ocean bubbles to the whole reef!"'),
        ('"✨ Dark Apothecary · Magic Scale + Sparkles"', '"🌊 Deep Trench · Magic Scale + Sparkles"'),
        # Update default ocean/reef colors
        ('"#1f120b"', '"#0f2438"'),
        ('"#2c1a12"', '"#132a3e"'),
        ('"#f6a623"', '"#22b8cf"'),
        ('"#e07a3d"', '"#f6b26b"'),
        ('"#fff3e0"', '"#f0fbff"'),
    ])

    # 2. CSS core files — comments only (leave internal selector names intact)
    replace_in_file(CORE / "css/02_entities_props.css", [
        ("/* Main Hero Witch with direction-locked animations */",
         "/* Main Hero PuffPom with direction-locked animations */"),
    ])

    # 3. core_fields.json — 100% pure PuffPom Aqua Reef labels, defaults, descriptions
    fields_path = CORE / "fields/core_fields.json"
    fields = json.loads(fields_path.read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)

    # Exact string replacements in labels / descriptions / values / options
    text_swaps = [
        ("Autumn Herb Witch Village", "PuffPom Aqua Reef Village"),
        ("🍂 Autumn Hearth", "🐠 Sunlit Coral Reef"),
        ("Autumn Hearth", "Sunlit Coral Reef"),
        ("🌙 Midnight Coven", "🌊 Midnight Trench"),
        ("Midnight Coven", "Midnight Trench"),
        ("🌧️ Rainy Apothecary", "🌧️ Harbor Rain"),
        ("Rainy Apothecary", "Harbor Rain"),
        ("Dark Apothecary", "Deep Trench"),
        ("Coven Groove", "Reef Groove"),
        ("Welcome to the coven, {user}!", "Welcome to the reef, {user}!"),
        ("New apothecary sub from {user}!", "New pearl sub from {user}!"),
        ("Broomstick Raid from {user}!", "Manta Raid from {user}!"),
        ("Feed the Witch", "Feed PuffPom"),
        ("Prank the Witch", "Splash PuffPom"),
        ("Witch's Spell Message", "Bottle Message"),
        ("Tuck the Witch In", "Tuck PuffPom In"),
        ("Broomstick Sky Patrol", "Manta Ray Reef Patrol"),
        ("Full-Cast Coven Sky Flight", "Full-Cast Reef Parade"),
        ("Coven Flight", "Reef Parade"),
        ("Cozy Fireplace Crackle", "Gentle Ocean Waves"),
        ("Fireplace Crackle", "Ocean Waves"),
        ("Fireplace", "Ocean Waves"),
        ("Gentle Rain & Drizzle", "Harbor Rain on Sea"),
        ("Enchanted Forest Wind & Chimes", "Underwater Reef Chimes"),
        ("Forest Chimes", "Reef Chimes"),
        ("Peaceful Night Crickets", "Calm Night Tidepool"),
        ("Night Crickets", "Night Tidepool"),
        ("Autumn Leaves", "Drifting Bubbles"),
        ("Herb Drying Rack", "Crystal Coral Grotto"),
        ("Pumpkin Lantern Post", "Anchor Bottle Lantern"),
        ("Toadstool Berry Patch", "Driftwood Shell Lounge"),
        ("Copper Witch Cauldron", "Bubbling Clam Cauldron"),
        ("Apothecary Workbench", "Barnacle Treasure Chest"),
        ("Broomstick Basket Stand", "Reef Postbox Signpost"),
        ("Forager Tent", "Aqua Castle Lv1 (Coral Tent)"),
        ("Hollow Oak Hut", "Aqua Castle Lv2 (Shell Hut)"),
        ("Apothecary Cottage", "Aqua Castle Lv3 (Pearl Cottage)"),
        ("Greenhouse Manor", "Aqua Castle Lv4 (Grand Castle)"),
        ("Sage Leaf Witch", "Booted Blue Fish"),
        ("Bunny Hat Herbalist", "Rabbit Slug"),
        ("Blonde Lantern Witch", "Sea Angel Clione"),
        ("Autumn Red Fox", "Giant Sparkle Puffer"),
        ("Moss Hat Barn Owl", "Silly Shark Pup"),
        ("Marigold Lop Bunny", "Coral Dumbo Octopus"),
        ("Maple Leaf", "Nautilus Pearl"),
        ("Herbal Elixir", "Starfish Bottle"),
        ("Acorn Relic", "Crystal Star Relic"),
        ("Hero Witch", "Hero PuffPom"),
        ("Raid Broomstick", "Raid (Manta Ride)"),
        ("Foraging Harvest", "Harvest (Pearl Basket)"),
        ("Brewing Support", "Support (Bubble Wand)"),
        ("Sage Watering", "Booted Blue Fish (Boba Sip)"),
        ("Bunny Reading", "Rabbit Slug (Kelp Munch)"),
        ("Blonde Fireflies", "Sea Angel (Pearl Hug)"),
        ("witch", "reef"),
        ("Witch", "PuffPom"),
        ("coven", "reef"),
        ("Coven", "Reef"),
        ("autumn", "ocean"),
        ("Autumn", "Ocean"),
        ("apothecary", "coral"),
        ("Apothecary", "Coral"),
        ("broomstick", "manta"),
        ("Broomstick", "Manta"),
        ("acorn", "pearl"),
        ("Acorn", "Pearl"),
        ("maple", "coral"),
        ("Maple", "Coral"),
        ("herb", "kelp"),
        ("Herb", "Kelp"),
        ("pumpkin", "shell"),
        ("Pumpkin", "Shell"),
        ("toadstool", "coral"),
        ("Toadstool", "Coral"),
        ("greenhouse", "castle"),
        ("Greenhouse", "Castle"),
        ("hearth", "reef"),
        ("Hearth", "Reef"),
        ("forager", "diver"),
        ("Forager", "Diver"),
        ("fox", "puffer"),
        ("Fox", "Puffer"),
        ("owl", "shark"),
        ("Owl", "Shark"),
        ("bunny", "slug"),
        ("Bunny", "Slug"),
        ("marigold", "coral"),
        ("Marigold", "Coral"),
        ("sage", "blue"),
        ("Sage", "Blue"),
    ]

    def clean_str(s: str) -> str:
        for old, new in text_swaps:
            s = s.replace(old, new)
        return s

    def clean_obj(obj):
        if isinstance(obj, OrderedDict) or isinstance(obj, dict):
            new_d = OrderedDict()
            for k, v in obj.items():
                if k in ("label", "description") and isinstance(v, str):
                    new_d[k] = clean_str(v)
                elif k == "options" and isinstance(v, dict):
                    new_d[k] = OrderedDict((ok, clean_str(ov) if isinstance(ov, str) else ov) for ok, ov in v.items())
                elif k == "value" and isinstance(v, str):
                    # Preserve enum option keys & hex colors; clean user-facing text defaults
                    if not v.startswith("#") and v not in ("motion-bunny", "autumn-hearth", "dark-apothecary", "hearth"):
                        new_d[k] = clean_str(v)
                    else:
                        new_d[k] = v
                else:
                    new_d[k] = clean_obj(v)
            return new_d
        elif isinstance(obj, list):
            return [clean_obj(x) for x in obj]
        return obj

    cleaned_fields = clean_obj(fields)

    # Set crisp Aqua Reef defaults directly
    color_defaults = {
        "hudBgColor": "#132a3e",
        "hudAccentColor": "#22b8cf",
        "hudBorderColor": "#f6b26b",
        "hudTextColor": "#f0fbff",
        "propGlowColor1": "#ffd166",
        "propGlowColor2": "#5ce1e6",
        "toastBgColor": "#132a3e",
        "toastAccentColor": "#22b8cf",
        "toastBorderColor": "#f6b26b",
        "toastTextColor": "#f0fbff",
        "goalBarColor": "#22b8cf",
    }
    for ck, cv in color_defaults.items():
        if ck in cleaned_fields:
            cleaned_fields[ck]["value"] = cv

    # Set exact widgetName
    if "widgetName" in cleaned_fields:
        cleaned_fields["widgetName"]["value"] = "PuffPom Aqua Reef Village (v3.6)"

    fields_path.write_text(json.dumps(cleaned_fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[OK] Aqua Reef localization applied ({len(cleaned_fields)} fields in core_fields.json)")


if __name__ == "__main__":
    main()
