#!/usr/bin/env python3
"""v3.4 Task 1 Upgrade: Chat Mini-Game — Golden Harvest Hunt (!catch / !forage + Mod !hunt + 2-click preview)."""
import json
import os

BASE = os.path.join(os.getcwd(), "autumn_herb_witch_village", "01_StreamElements_Code")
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


def upgrade_css():
    with open(CSS_PATH, "r", encoding="utf-8") as f:
        css = f.read()

    anchor = """@keyframes brbFloat {
  0%, 100% { transform: translateX(-50%) translateY(0px); opacity: 0.92; }
  50% { transform: translateX(-50%) translateY(-4px); opacity: 1; }
}"""
    addition = """

/* Chat Mini-Game: Golden Harvest Hunt Target (GPU-only transform + opacity keyframes) */
.golden-hunt-target {
  position: absolute;
  bottom: 24px;
  width: 68px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  pointer-events: none;
  z-index: 7;
  will-change: transform, opacity;
  animation: goldenHuntBob 1.35s ease-in-out infinite;
}

.golden-hunt-badge {
  background: rgba(31, 21, 36, 0.92);
  color: #fde68a;
  border: 1.5px solid #f59e0b;
  border-radius: 999px;
  padding: 1px 7px;
  font-family: var(--font-family);
  font-size: 10px;
  font-weight: 800;
  white-space: nowrap;
  margin-bottom: 3px;
}

.golden-hunt-target img {
  max-width: 50px;
  max-height: 50px;
  width: auto;
  height: auto;
  filter: drop-shadow(0 0 8px rgba(250, 204, 21, 0.85)) brightness(1.12);
}

.golden-hunt-fallback {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #fef08a, #f59e0b);
  border: 2px solid #78350f;
}

@keyframes goldenHuntBob {
  0%, 100% { transform: translateY(0px) scale(1); opacity: 0.95; }
  50% { transform: translateY(-9px) scale(1.08); opacity: 1; }
}"""

    css = insert_after(css, anchor, addition, "CSS .golden-hunt-target")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css)
    print("Updated widget.css")


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. State vars
    js = insert_after(
        js,
        "let brbSavedTod = null;",
        "\n  let activeGoldenHunt = null;\n  let goldenHuntInterval = null;",
        "goldenHunt state vars",
    )

    # 2. Helper functions right after setBrbMode
    anchor_after_brb = """    if (announce) {
      showToast("☀️ Welcome back! The village is awake again!");
    }
  }"""

    helpers = """

  function clearGoldenHunt() {
    if (!activeGoldenHunt) return;
    clearTimeout(activeGoldenHunt.timeoutId);
    if (activeGoldenHunt.el) activeGoldenHunt.el.remove();
    activeGoldenHunt = null;
  }

  function spawnGoldenHunt(force) {
    if (!config.enableGoldenHunt && !force) return false;
    if (activeGoldenHunt) return false;
    if (brbModeActive && !force) return false;
    if (!els.fxLayer) return false;

    const stageW = getStageWidth();
    const minX = stageW >= 800 ? 250 : 120;
    const maxW = Math.max(minX + 120, stageW - 110);
    const x = Math.round(minX + Math.random() * (maxW - minX));

    const wrap = document.createElement("div");
    wrap.className = "golden-hunt-target";
    wrap.style.left = `${x}px`;

    const badge = document.createElement("div");
    badge.className = "golden-hunt-badge";
    badge.textContent = `✨ ${config.catchCommand || "!catch"}`;
    wrap.appendChild(badge);

    const spriteUrl = config.collectibleLegendary || config.collectibleRare || config.collectibleCommon;
    if (spriteUrl) {
      const img = document.createElement("img");
      img.src = spriteUrl;
      img.alt = "";
      wrap.appendChild(img);
    } else {
      const fb = document.createElement("div");
      fb.className = "golden-hunt-fallback";
      wrap.appendChild(fb);
    }

    els.fxLayer.appendChild(wrap);
    const durSec = Math.max(10, Math.min(60, num(config.goldenHuntDurationSec, 20)));
    const timeoutId = setTimeout(() => {
      if (!activeGoldenHunt) return;
      clearGoldenHunt();
      showToast("🍂 The Golden Harvest slipped back into the woods...");
    }, durSec * 1000);

    activeGoldenHunt = { el: wrap, x, expiresAt: Date.now() + durSec * 1000, timeoutId };
    playSfx(config.magicSfx, "magic");
    spawnSparkles(x, "✨");
    showToast(`✨ Golden Harvest appeared! Type ${config.catchCommand || "!catch"} within ${durSec}s to claim it!`);
    return true;
  }

  function claimGoldenHunt(viewerName) {
    if (!activeGoldenHunt) return false;
    const huntX = activeGoldenHunt.x;
    clearGoldenHunt();
    const winner = String(viewerName || "Viewer").trim().slice(0, 22) || "Viewer";
    const bonusXp = Math.max(5, num(config.goldenHuntXp, 30));
    awardXp(bonusXp, `🏆 +${bonusXp} ${config.xpLabel}`, huntX);
    playSfx(config.upgradeSfx, "upgrade");
    spawnSparkles(huntX, "🏆");
    setMascotState("celebrating", 1200);
    triggerCompanionChorus("follow", 1050);
    showShoutoutBubble(`🏆 ${winner} caught it!`, huntX, 148);
    showToast(`🏆 ${winner} caught the Golden Harvest (+${bonusXp} ${config.xpLabel})!`);
    return true;
  }"""

    js = insert_after(js, anchor_after_brb, helpers, "goldenHunt helpers")

    # 3. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      brbLightingMode: str(f.brbLightingMode, "twilight"),',
        """
      enableGoldenHunt: bool(f.enableGoldenHunt, true),
      goldenHuntIntervalMin: Math.max(0, Math.min(60, num(f.goldenHuntIntervalMin, 10))),
      goldenHuntDurationSec: Math.max(10, Math.min(60, num(f.goldenHuntDurationSec, 20))),
      goldenHuntXp: Math.max(5, Math.min(200, num(f.goldenHuntXp, 30))),
      catchCommand: str(f.catchCommand, "!catch").toLowerCase(),
      huntStartCommand: str(f.huntStartCommand, "!hunt").toLowerCase(),""",
        "onWidgetLoad goldenHunt config",
    )

    # 4. Auto-spawn interval setup in onWidgetLoad
    js = insert_after(
        js,
        "    startAmbientLoops();",
        """
    clearInterval(goldenHuntInterval);
    if (config.enableGoldenHunt && config.goldenHuntIntervalMin > 0) {
      goldenHuntInterval = setInterval(() => spawnGoldenHunt(false), config.goldenHuntIntervalMin * 60 * 1000);
    }""",
        "onWidgetLoad goldenHunt interval",
    )

    # 5. Test button handler (2-click: spawn if idle, claim if active!)
    js = insert_after(
        js,
        """      if (event.field === "testBrbMode") {
        setBrbMode(!brbModeActive, "", true);
      }""",
        """
      if (event.field === "testGoldenHunt") {
        if (activeGoldenHunt) {
          claimGoldenHunt("PreviewChatter");
        } else {
          spawnGoldenHunt(true);
        }
      }""",
        "testGoldenHunt button handler",
    )

    # 6. Chat commands (!catch / !forage and Mod !hunt)
    js = insert_after(
        js,
        """      } else if (config.backCommand && cmd === config.backCommand && getUserRoles(event?.data).isMod) {
        setBrbMode(false, "", true);""",
        """
      } else if (activeGoldenHunt && (cmd === config.catchCommand || cmd === "!forage")) {
        const sender = event?.data?.displayName || event?.data?.nick || "Viewer";
        claimGoldenHunt(sender);
      } else if (config.huntStartCommand && cmd === config.huntStartCommand && getUserRoles(event?.data).isMod) {
        spawnGoldenHunt(true);""",
        "!catch / !hunt chat commands",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "enableGoldenHunt",
            {
                "type": "checkbox",
                "label": "Chat Mini-Game: Golden Harvest Hunt (!catch)",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            },
            "hypeComboThreshold",
        ),
        (
            "goldenHuntIntervalMin",
            {
                "type": "number",
                "label": "Golden Hunt Auto-Spawn (min, 0 = Mod Only)",
                "value": 10,
                "min": 0,
                "max": 60,
                "step": 1,
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "brbLightingMode",
        ),
        (
            "goldenHuntDurationSec",
            {
                "type": "number",
                "label": "Golden Hunt Claim Window (seconds)",
                "value": 20,
                "min": 10,
                "max": 60,
                "step": 5,
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "goldenHuntIntervalMin",
        ),
        (
            "goldenHuntXp",
            {
                "type": "number",
                "label": "Golden Hunt Winner Bonus XP",
                "value": 30,
                "min": 5,
                "max": 200,
                "step": 5,
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "goldenHuntDurationSec",
        ),
        (
            "catchCommand",
            {
                "type": "text",
                "label": "Golden Hunt Claim Command (also !forage)",
                "value": "!catch",
                "group": "Adv C. Commands & Channel Points",
            },
            "backCommand",
        ),
        (
            "huntStartCommand",
            {
                "type": "text",
                "label": "Start Golden Hunt Command (Mod)",
                "value": "!hunt",
                "group": "Adv C. Commands & Channel Points",
            },
            "catchCommand",
        ),
        (
            "testGoldenHunt",
            {
                "type": "button",
                "label": "Test Golden Hunt (Click 1: Spawn, Click 2: Win)",
                "value": "Test Golden Hunt",
                "group": "6. Test & Progress",
            },
            "testBrbMode",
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
    upgrade_css()
    upgrade_js()
    upgrade_fields()
    print("v3.4 Task 1 upgrade complete.")
