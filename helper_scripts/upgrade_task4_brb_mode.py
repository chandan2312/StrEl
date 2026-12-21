#!/usr/bin/env python3
"""Task 4 Upgrade: Cozy !brb / !back Scene Mode (lantern-lit twilight chill state, custom BRB banner, ambient quiet, clean restore)."""
import json
import os

BASE = os.path.join(os.getcwd(), "autumn_herb_witch_village", "01_StreamElements_Code")
HTML_PATH = os.path.join(BASE, "widget.html")
CSS_PATH = os.path.join(BASE, "widget.css")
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


def upgrade_html():
    with open(HTML_PATH, "r", encoding="utf-8") as f:
        html = f.read()

    anchor = '<div id="toast-layer" class="toast-layer" aria-live="polite"></div>'
    addition = '\n    <div id="brb-banner" class="brb-banner" style="display:none;">🌙 Cozy BRB — Be Right Back!</div>'
    html = insert_after(html, anchor, addition, "HTML #brb-banner")

    with open(HTML_PATH, "w", encoding="utf-8") as f:
        f.write(html)
    print("Updated widget.html")


def upgrade_css():
    with open(CSS_PATH, "r", encoding="utf-8") as f:
        css = f.read()

    anchor = """@keyframes comboPulse {
  0%, 100% { transform: scale(1); opacity: 0.94; }
  50% { transform: scale(1.1); opacity: 1; }
}"""
    addition = """

/* Cozy !brb / !back Floating Banner (GPU-only transform + opacity) */
.brb-banner {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 18px;
  border-radius: 999px;
  background: rgba(31, 21, 36, 0.88);
  color: #fde68a;
  border: 2px solid #f59e0b;
  font-family: var(--font-family);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.35px;
  white-space: nowrap;
  pointer-events: none;
  will-change: transform, opacity;
  animation: brbFloat 2.8s ease-in-out infinite;
}

@keyframes brbFloat {
  0%, 100% { transform: translateX(-50%) translateY(0px); opacity: 0.92; }
  50% { transform: translateX(-50%) translateY(-4px); opacity: 1; }
}"""

    css = insert_after(css, anchor, addition, "CSS .brb-banner")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css)
    print("Updated widget.css")


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. State vars
    js = insert_after(
        js,
        "let hypeComboCooldownUntil = 0;",
        "\n  let brbModeActive = false;\n  let brbSavedTod = null;",
        "brb state vars",
    )

    # 2. Cache #brb-banner
    js = insert_after(
        js,
        '    els.hudCombo = document.getElementById("hud-combo");',
        '\n    els.brbBanner = document.getElementById("brb-banner");',
        "cache #brb-banner",
    )

    # 3. setBrbMode helper right after recordHypeEvent
    anchor_after_hype = """        triggerFireworks(toastMsg, 5, "legendary");
      });
    }
  }"""

    helper = """

  function setBrbMode(enable, customText, announce) {
    if (enable) {
      if (!brbModeActive) {
        brbSavedTod = currentTod;
      }
      brbModeActive = true;
      if (els.stage) els.stage.classList.add("is-brb");
      stopGroupDance();
      applyTimeOfDay(config.brbLightingMode || "twilight");
      setMascotState("sleeping");
      spawnSleepZzz(mascotX + 82, 118);
      syncAmbientAudio();
      if (els.brbBanner) {
        const label = customText ? `🌙 ${customText}` : (config.brbBannerText || "🌙 Cozy BRB — Be Right Back!");
        els.brbBanner.textContent = label;
        els.brbBanner.style.display = "inline-flex";
      }
      if (announce) {
        showToast("🌙 Cozy BRB mode enabled. Village is resting...");
      }
      return;
    }
    if (!brbModeActive) return;
    brbModeActive = false;
    if (els.stage) els.stage.classList.remove("is-brb");
    if (els.brbBanner) {
      els.brbBanner.style.display = "none";
    }
    const restoreTod = brbSavedTod || (config.timeOfDayMood === "auto" ? resolveAutoTod() : config.timeOfDayMood);
    brbSavedTod = null;
    applyTimeOfDay(restoreTod || "day");
    lastActivityTime = Date.now();
    setMascotState("celebrating", 1400);
    triggerCompanionChorus("celebrate", 1200);
    syncAmbientAudio();
    if (announce) {
      showToast("☀️ Welcome back! The village is awake again!");
    }
  }"""

    js = insert_after(js, anchor_after_hype, helper, "setBrbMode helper")

    # 4. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      hypeComboToast: str(f.hypeComboToast, "🔥 HYPE COMBO x{count}! Village Party!"),',
        """
      brbCommand: str(f.brbCommand, "!brb").toLowerCase(),
      backCommand: str(f.backCommand, "!back").toLowerCase(),
      brbBannerText: str(f.brbBannerText, "🌙 Cozy BRB — Be Right Back!"),
      brbLightingMode: str(f.brbLightingMode, "twilight"),""",
        "onWidgetLoad brb config",
    )

    # 5. Test toggle button
    js = insert_after(
        js,
        '          showToast(`🔥 Hype Combo: ${hypeComboTimestamps.length} / ${config.hypeComboThreshold}`);\n        }\n      }',
        """
      if (event.field === "testBrbMode") {
        setBrbMode(!brbModeActive, "", true);
      }""",
        "testBrbMode button handler",
    )

    # 6. Mod !brb and !back commands
    js = insert_after(
        js,
        """            assignCompanionName(rawArgs, -1, true);
          }
        }""",
        """
      } else if (config.brbCommand && cmd === config.brbCommand && getUserRoles(event?.data).isMod) {
        const customBrb = rawText.slice(cmd.length).trim().slice(0, 60);
        setBrbMode(true, customBrb, true);
      } else if (config.backCommand && cmd === config.backCommand && getUserRoles(event?.data).isMod) {
        setBrbMode(false, "", true);""",
        "!brb / !back mod commands",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "brbBannerText",
            {
                "type": "text",
                "label": "Cozy BRB Banner Text",
                "value": "🌙 Cozy BRB — Be Right Back!",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "hypeComboToast",
        ),
        (
            "brbLightingMode",
            {
                "type": "dropdown",
                "label": "BRB Scene Lighting Mood",
                "value": "twilight",
                "options": {
                    "twilight": "Lantern Twilight (Default)",
                    "night": "Starry Midnight",
                    "sunset": "Warm Golden Sunset",
                },
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "brbBannerText",
        ),
        (
            "brbCommand",
            {
                "type": "text",
                "label": "Cozy BRB Scene Command (Mod)",
                "value": "!brb",
                "group": "Adv C. Commands & Channel Points",
            },
            "namePetCommand",
        ),
        (
            "backCommand",
            {
                "type": "text",
                "label": "Exit BRB Scene Command (Mod)",
                "value": "!back",
                "group": "Adv C. Commands & Channel Points",
            },
            "brbCommand",
        ),
        (
            "testBrbMode",
            {
                "type": "button",
                "label": "Toggle Cozy BRB Mode",
                "value": "Toggle BRB Scene",
                "group": "6. Test & Progress",
            },
            "testHypeCombo",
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
    upgrade_html()
    upgrade_css()
    upgrade_js()
    upgrade_fields()
    print("Task 4 upgrade complete.")
