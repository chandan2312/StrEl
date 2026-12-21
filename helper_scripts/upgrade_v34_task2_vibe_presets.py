#!/usr/bin/env python3
"""v3.4 Task 2 Upgrade: 1-Click Vibe & Mood Presets (Group 1 dropdown + live preview cycler)."""
import json
import os

BASE = os.path.join(os.getcwd(), "autumn_herb_witch_village", "01_StreamElements_Code")
JS_PATH = os.path.join(BASE, "widget.js")
FIELDS_PATH = os.path.join(BASE, "fields.json")


def insert_after(text, anchor, addition, label):
    if (anchor + addition) in text:
        print(f"  [skip] {label} already present")
        return text
    idx = text.find(anchor)
    if idx == -1:
        raise RuntimeError(f"Anchor not found for {label}: {anchor[:80]!r}")
    pos = idx + len(anchor)
    return text[:pos] + addition + text[pos:]


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. State var
    js = insert_after(
        js,
        "let goldenHuntInterval = null;",
        "\n  let vibePresetCycleIdx = 0;",
        "vibePresetCycleIdx var",
    )

    # 2. VIBE_PRESETS + applyVibePreset helper right after claimGoldenHunt
    anchor_after_hunt = """    showToast(`🏆 ${winner} caught the Golden Harvest (+${bonusXp} ${config.xpLabel})!`);
    return true;
  }"""

    helper = """

  const VIBE_PRESETS = {
    "autumn-hearth": {
      label: "🍂 Autumn Hearth",
      accentColor: "#d97742",
      hudBgColor: "#261f1c",
      hudTextColor: "#fbf4e9",
      bubbleBorderColor: "#e29d52",
      propGlowColor1: "#ff9e44",
      propGlowColor2: "#4ade80",
      weatherMode: "leaves",
      timeOfDayMood: "sunset",
    },
    "midnight-coven": {
      label: "🌙 Midnight Coven",
      accentColor: "#a855f7",
      hudBgColor: "#1b1428",
      hudTextColor: "#f5efff",
      bubbleBorderColor: "#c084fc",
      propGlowColor1: "#c084fc",
      propGlowColor2: "#38bdf8",
      weatherMode: "fireflies",
      timeOfDayMood: "night",
    },
    "rainy-apothecary": {
      label: "🌧️ Rainy Apothecary",
      accentColor: "#4d9078",
      hudBgColor: "#182422",
      hudTextColor: "#eefbf6",
      bubbleBorderColor: "#74c69d",
      propGlowColor1: "#fbbf24",
      propGlowColor2: "#5eead4",
      weatherMode: "rain",
      timeOfDayMood: "twilight",
    },
    "sakura-morning": {
      label: "🌸 Blossom Morning",
      accentColor: "#e879a0",
      hudBgColor: "#2b1c24",
      hudTextColor: "#fff4f8",
      bubbleBorderColor: "#f9a8d4",
      propGlowColor1: "#fda4af",
      propGlowColor2: "#fde047",
      weatherMode: "petals",
      timeOfDayMood: "day",
    },
    "winter-frost": {
      label: "❄️ Winter Frost",
      accentColor: "#38bdf8",
      hudBgColor: "#14202e",
      hudTextColor: "#f0f9ff",
      bubbleBorderColor: "#7dd3fc",
      propGlowColor1: "#93c5fd",
      propGlowColor2: "#e0f2fe",
      weatherMode: "snow",
      timeOfDayMood: "twilight",
    },
  };

  function applyVibePreset(presetKey, announce) {
    const preset = VIBE_PRESETS[presetKey];
    if (!preset) return false;
    config.accentColor = preset.accentColor;
    config.hudBgColor = preset.hudBgColor;
    config.hudTextColor = preset.hudTextColor;
    config.bubbleBorderColor = preset.bubbleBorderColor;
    config.propGlowColor1 = preset.propGlowColor1;
    config.propGlowColor2 = preset.propGlowColor2;
    config.weatherMode = preset.weatherMode;
    config.timeOfDay = preset.timeOfDayMood;
    config.timeOfDayMood = preset.timeOfDayMood;
    applyTheme();
    applyTimeOfDay(preset.timeOfDayMood);
    renderPropGlows();
    if (announce) {
      startAmbientLoops();
      showToast(`🎨 Vibe Preset: ${preset.label}`);
    }
    return true;
  }"""

    js = insert_after(js, anchor_after_hunt, helper, "VIBE_PRESETS helper")

    # 3. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      layoutMode: str(f.layoutMode, "horizontal"),',
        '\n      vibePreset: str(f.vibePreset, "custom"),',
        "onWidgetLoad vibePreset config",
    )

    # 4. Apply preset on load if not "custom"
    js = insert_after(
        js,
        "    applyTheme();",
        '\n    if (config.vibePreset && config.vibePreset !== "custom") applyVibePreset(config.vibePreset, false);',
        "onWidgetLoad applyVibePreset",
    )

    # 5. Test preview button
    js = insert_after(
        js,
        """      if (event.field === "testGoldenHunt") {
        if (activeGoldenHunt) {
          claimGoldenHunt("PreviewChatter");
        } else {
          spawnGoldenHunt(true);
        }
      }""",
        """
      if (event.field === "testVibePreset") {
        const keys = Object.keys(VIBE_PRESETS);
        const nextKey = keys[vibePresetCycleIdx++ % keys.length];
        applyVibePreset(nextKey, true);
      }""",
        "testVibePreset button handler",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "vibePreset",
            {
                "type": "dropdown",
                "label": "1-Click Vibe & Mood Preset",
                "value": "custom",
                "options": {
                    "custom": "Custom (Use Individual Colors & Weather)",
                    "autumn-hearth": "🍂 Autumn Hearth (Amber + Leaves + Sunset)",
                    "midnight-coven": "🌙 Midnight Coven (Amethyst + Fireflies + Night)",
                    "rainy-apothecary": "🌧️ Rainy Apothecary (Sage + Rain + Twilight)",
                    "sakura-morning": "🌸 Blossom Morning (Rose + Petals + Day)",
                    "winter-frost": "❄️ Winter Frost (Ice Blue + Snow + Twilight)",
                },
                "group": "1. Quick Setup (Start Here)",
            },
            "layoutMode",
        ),
        (
            "testVibePreset",
            {
                "type": "button",
                "label": "Cycle 1-Click Vibe Preset",
                "value": "Cycle Vibe Preset",
                "group": "6. Test & Progress",
            },
            "testGoldenHunt",
        ),
    ]

    for key, spec, after_key in new_entries:
        if key in fields:
            print(f"  [skip] fields.json {key} already present")
            continue
        new_dict = {}
        inserted = False
        for k, v in fields.items():
            new_dict[k] = v
            if k == after_key:
                new_dict[key] = spec
                inserted = True
        if not inserted:
            new_dict[key] = spec
        fields = new_dict

    with open(FIELDS_PATH, "w", encoding="utf-8") as f:
        json.dump(fields, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"Updated fields.json ({len(fields)} fields)")


if __name__ == "__main__":
    upgrade_js()
    upgrade_fields()
    print("v3.4 Task 2 upgrade complete.")
