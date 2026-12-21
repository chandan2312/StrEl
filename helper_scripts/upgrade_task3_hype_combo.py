#!/usr/bin/env python3
"""Task 3 Upgrade: Auto Hype-Combo Meter ('Hype x3 -> Party!' rolling-window HUD pill + full-cast celebration)."""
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

    anchor = '<span id="hud-frenzy" class="hud-frenzy" style="display:none;">2x XP</span>'
    addition = '\n        <span id="hud-combo" class="hud-combo" style="display:none;">🔥 x2</span>'
    html = insert_after(html, anchor, addition, "HTML #hud-combo")

    with open(HTML_PATH, "w", encoding="utf-8") as f:
        f.write(html)
    print("Updated widget.html")


def upgrade_css():
    with open(CSS_PATH, "r", encoding="utf-8") as f:
        css = f.read()

    anchor = """@keyframes frenzyPulse {
  0%, 100% { transform: scale(1); opacity: 0.94; }
  50% { transform: scale(1.09); opacity: 1; }
}"""
    addition = """

.hud-combo {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.35px;
  background: linear-gradient(135deg, #c2410c, #f59e0b);
  color: #fffaf3;
  border: 1.5px solid rgba(255, 248, 236, 0.55);
  white-space: nowrap;
  will-change: transform, opacity;
  animation: comboPulse 0.85s ease-in-out infinite;
}

@keyframes comboPulse {
  0%, 100% { transform: scale(1); opacity: 0.94; }
  50% { transform: scale(1.1); opacity: 1; }
}"""

    css = insert_after(css, anchor, addition, "CSS .hud-combo")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css)
    print("Updated widget.css")


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. State vars
    js = insert_after(
        js,
        "let milestoneTestIdx = 0;",
        "\n  let hypeComboTimestamps = [];\n  let hypeComboTimer = null;\n  let hypeComboCooldownUntil = 0;",
        "hypeCombo state vars",
    )

    # 2. Cache DOM element
    js = insert_after(
        js,
        '    els.hudFrenzy = document.getElementById("hud-frenzy");',
        '\n    els.hudCombo = document.getElementById("hud-combo");',
        "cache #hud-combo",
    )

    # 3. Hype Combo helper functions right after checkMilestoneUnlocks
    anchor_after_milestone = """      if (order === 0) {
        celebrateMilestoneUnlock(item.kind, item.idx, item.name);
      } else {
        setTimeout(() => celebrateMilestoneUnlock(item.kind, item.idx, item.name), order * 450);
      }
    });
  }"""

    helpers = """

  function updateHypeComboHud() {
    if (!els.hudCombo) return;
    const windowMs = Math.max(15, num(config.hypeComboWindowSec, 60)) * 1000;
    const cutoff = Date.now() - windowMs;
    hypeComboTimestamps = hypeComboTimestamps.filter((ts) => ts >= cutoff);
    const count = hypeComboTimestamps.length;
    if (!config.enableHypeCombo || count < 2) {
      els.hudCombo.style.display = "none";
      return;
    }
    const target = Math.max(2, num(config.hypeComboThreshold, 5));
    els.hudCombo.textContent = `🔥 x${count} / ${target}`;
    els.hudCombo.style.display = "inline-flex";
  }

  function recordHypeEvent(bypassCooldown) {
    if (!config.enableHypeCombo) return;
    const now = Date.now();
    const windowMs = Math.max(15, num(config.hypeComboWindowSec, 60)) * 1000;
    const threshold = Math.max(2, num(config.hypeComboThreshold, 5));
    hypeComboTimestamps = hypeComboTimestamps.filter((ts) => ts >= now - windowMs);
    hypeComboTimestamps.push(now);
    clearTimeout(hypeComboTimer);
    hypeComboTimer = setTimeout(updateHypeComboHud, windowMs + 100);
    updateHypeComboHud();

    if (hypeComboTimestamps.length >= threshold && (bypassCooldown || now >= hypeComboCooldownUntil)) {
      const hitCount = hypeComboTimestamps.length;
      hypeComboTimestamps = [];
      hypeComboCooldownUntil = now + 25000;
      updateHypeComboHud();
      const toastMsg = formatTemplate(config.hypeComboToast || "🔥 HYPE COMBO x{count}! Village Party!", {
        count: hitCount,
      });
      enqueueAlert(() => {
        if (config.hypeComboBonusXp > 0) {
          awardXp(config.hypeComboBonusXp, `🔥 Hype +${config.hypeComboBonusXp} ${config.xpLabel}`);
        }
        triggerFireworks(toastMsg, 5, "legendary");
      });
    }
  }"""

    js = insert_after(js, anchor_after_milestone, helpers, "hypeCombo helper functions")

    # 4. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      companionUnlockToast: str(f.companionUnlockToast, "🦊 New Familiar Joined: {name}!"),',
        """
      enableHypeCombo: bool(f.enableHypeCombo, true),
      hypeComboThreshold: Math.max(2, Math.min(20, num(f.hypeComboThreshold, 5))),
      hypeComboWindowSec: Math.max(15, Math.min(300, num(f.hypeComboWindowSec, 60))),
      hypeComboBonusXp: Math.max(0, num(f.hypeComboBonusXp, 25)),
      hypeComboToast: str(f.hypeComboToast, "🔥 HYPE COMBO x{count}! Village Party!"),""",
        "onWidgetLoad hypeCombo config",
    )

    # 5. Test button handler
    js = insert_after(
        js,
        '        celebrateMilestoneUnlock(isComp ? "companion" : "prop", idx, name);\n      }',
        """
      if (event.field === "testHypeCombo") {
        recordHypeEvent(true);
        if (hypeComboTimestamps.length > 0) {
          showToast(`🔥 Hype Combo: ${hypeComboTimestamps.length} / ${config.hypeComboThreshold}`);
        }
      }""",
        "testHypeCombo button handler",
    )

    # 6. Hook recordHypeEvent into Follow, Sub, Support, Raid, and Channel Points
    js = insert_after(
        js,
        '      advanceStreamGoal("follow", 1);',
        "\n      recordHypeEvent(false);",
        "follow hype hook",
    )
    js = insert_after(
        js,
        '      advanceStreamGoal("sub", count);',
        "\n      recordHypeEvent(false);",
        "sub hype hook",
    )
    js = insert_after(
        js,
        '      if (config.enableCompanionNames && config.autoAdoptOnSupport && event?.name) {\n        assignCompanionName(event.name, -1, false);\n      }\n      enqueueAlert(() =>\n        triggerEventAction(\n          config.supportAnimation,',
        "",
        "noop",
    ) if False else js

    # Insert cleanly right before support enqueueAlert
    support_anchor = """      if ((listener === "tip-latest" || listener === "superchat-latest") && amt < config.minTipAmount) return;"""
    js = insert_after(
        js,
        support_anchor,
        "\n      recordHypeEvent(false);",
        "support hype hook",
    )

    raid_anchor = """      if (viewers < config.minRaidViewers) return;"""
    js = insert_after(
        js,
        raid_anchor,
        "\n      recordHypeEvent(false);",
        "raid hype hook",
    )

    cp_anchor = """      advanceStreamGoal("channelpoints", 1);"""
    js = insert_after(
        js,
        cp_anchor,
        "\n      if (!bypassCooldown) recordHypeEvent(false);",
        "channelpoints hype hook",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "enableHypeCombo",
            {
                "type": "checkbox",
                "label": "Auto Hype-Combo Meter (Hype x5 -> Party!)",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            },
            "enableUnlockCelebrations",
        ),
        (
            "hypeComboThreshold",
            {
                "type": "number",
                "label": "Events Needed for Hype Party",
                "value": 5,
                "min": 2,
                "max": 20,
                "step": 1,
                "group": "2. Stream Goals & Alerts",
            },
            "enableHypeCombo",
        ),
        (
            "hypeComboWindowSec",
            {
                "type": "number",
                "label": "Hype-Combo Time Window (seconds)",
                "value": 60,
                "min": 15,
                "max": 300,
                "step": 5,
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "companionUnlockToast",
        ),
        (
            "hypeComboBonusXp",
            {
                "type": "number",
                "label": "Hype Party Bonus XP",
                "value": 25,
                "min": 0,
                "max": 200,
                "step": 5,
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "hypeComboWindowSec",
        ),
        (
            "hypeComboToast",
            {
                "type": "text",
                "label": "Hype Party Toast ({count})",
                "value": "🔥 HYPE COMBO x{count}! Village Party!",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "hypeComboBonusXp",
        ),
        (
            "testHypeCombo",
            {
                "type": "button",
                "label": "Test Hype-Combo (+1)",
                "value": "Build Hype +1",
                "group": "6. Test & Progress",
            },
            "testMilestoneUnlock",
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
    print("Task 3 upgrade complete.")
