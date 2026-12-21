#!/usr/bin/env python3
"""v3.4 Task 3: Passive Chat Keyword Reactions (cooldown-gated gg/hype/<3/gn)."""

import json
from pathlib import Path

PACK_CODE = Path("autumn_herb_witch_village/01_StreamElements_Code")


def insert_dict_after(d: dict, after_key: str, new_items: list[tuple[str, dict]]) -> dict:
    out = {}
    inserted = False
    for k, v in d.items():
        out[k] = v
        if k == after_key:
            for nk, nv in new_items:
                out[nk] = nv
            inserted = True
    if not inserted:
        raise ValueError(f"Key {after_key!r} not found in fields.json")
    return out


def upgrade_fields() -> None:
    p = PACK_CODE / "fields.json"
    fields = json.loads(p.read_text(encoding="utf-8"))

    if "enableKeywordReactions" not in fields:
        fields = insert_dict_after(
            fields,
            "enableGoldenHunt",
            [
                (
                    "enableKeywordReactions",
                    {
                        "type": "checkbox",
                        "label": "Enable Passive Chat Keyword Reactions (gg / <3 / gn)",
                        "value": True,
                        "group": "2. Stream Goals & Alerts",
                    },
                )
            ],
        )

    if "keywordReactionCooldownSec" not in fields:
        fields = insert_dict_after(
            fields,
            "brbLightingMode",
            [
                (
                    "keywordReactionCooldownSec",
                    {
                        "type": "slider",
                        "label": "Passive Keyword Reaction Cooldown (Seconds)",
                        "value": 20,
                        "min": 5,
                        "max": 120,
                        "step": 5,
                        "group": "Adv B. Companions & Ambient Tuning",
                    },
                )
            ],
        )

    if "testKeywordReact" not in fields:
        fields = insert_dict_after(
            fields,
            "testVibePreset",
            [
                (
                    "testKeywordReact",
                    {
                        "type": "button",
                        "label": "Test Passive Keyword Reaction (Cycle gg / <3 / gn)",
                        "value": "Test Keyword Reaction",
                        "group": "6. Test & Progress",
                    },
                )
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] Updated cleanly ({len(fields)} fields).")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Add state vars
    if "let lastKeywordReactionTime = 0;" not in js:
        anchor = "  let vibePresetCycleIdx = 0;"
        assert anchor in js, "vibePresetCycleIdx anchor missing"
        js = js.replace(
            anchor,
            anchor
            + "\n  let lastKeywordReactionTime = 0;\n  let keywordTestIdx = 0;",
            1,
        )

    # 2. Add keyword matcher & reaction handler right after applyVibePreset
    if "function detectChatKeywordMood(" not in js:
        anchor = "  function renderHudAndBuilding(upgraded) {"
        assert anchor in js, "renderHudAndBuilding anchor missing"
        helper = """  const PASSIVE_KEYWORD_RULES = [
    {
      mood: "hype",
      pattern: /\\b(?:gg|ggs|hype|pog|poggers|lets\\s+go|let's\\s+go|w\\s+stream)\\b/i,
      state: "cheer",
      icon: "★",
      sfx: "sparkle",
      label: "Hype Cheer",
    },
    {
      mood: "love",
      pattern: /(?:<3|❤️|🧡|💛|💚|💙|💜|🤍|💖|💕|\\b(?:love|cozy|wholesome|adorable|aww+)\\b)/i,
      state: "hearts",
      icon: "♥",
      sfx: "chime",
      label: "Cozy Love",
    },
    {
      mood: "bye",
      pattern: /\\b(?:gn|goodnight|good\\s+night|bye|cya|nighty|see\\s+ya)\\b/i,
      state: "wave",
      icon: "🌙",
      sfx: "chime",
      label: "Cozy Wave",
    },
  ];

  function detectChatKeywordMood(rawText) {
    const clean = String(rawText || "").trim();
    if (!clean || clean.startsWith("!")) return null;
    for (let i = 0; i < PASSIVE_KEYWORD_RULES.length; i++) {
      if (PASSIVE_KEYWORD_RULES[i].pattern.test(clean)) {
        return PASSIVE_KEYWORD_RULES[i];
      }
    }
    return null;
  }

  function handlePassiveKeywordReaction(rawText, sender, forceTest) {
    if (!forceTest && (!config.enableKeywordReactions || brbModeActive)) return false;
    const now = Date.now();
    if (!forceTest && now - lastKeywordReactionTime < config.keywordReactionCooldownSec * 1000) {
      return false;
    }
    const match = detectChatKeywordMood(rawText);
    if (!match) return false;
    lastKeywordReactionTime = now;
    lastActivityTime = now;
    spawnSparkles(mascotX, match.icon);
    spawnMoodBubble(mascotX, 78, match.icon);
    if (!isProcessingQueue && (mascotState === "idle" || mascotState === "walking" || forceTest)) {
      setMascotState(match.state, 1600);
    }
    if (!config.muteAudio) {
      playSynthSfx(match.sfx);
    }
    if (forceTest) {
      showToast(`💬 Keyword Reaction (${match.label}): "${rawText}"`);
    }
    return match.mood;
  }

"""
        js = js.replace(anchor, helper + anchor, 1)

    # 3. Parse config in onWidgetLoad
    if "enableKeywordReactions:" not in js:
        anchor = "      vibePreset: str(f.vibePreset, \"custom\"),"
        assert anchor in js, "vibePreset config anchor missing"
        js = js.replace(
            anchor,
            anchor
            + "\n      enableKeywordReactions: bool(f.enableKeywordReactions, true),"
            + "\n      keywordReactionCooldownSec: Math.max(5, Math.min(120, num(f.keywordReactionCooldownSec, 20))),",
            1,
        )

    # 4. Add testKeywordReact button handler
    if 'event.field === "testKeywordReact"' not in js:
        anchor = '      if (event.field === "testVibePreset") {'
        assert anchor in js, "testVibePreset button anchor missing"
        btn_code = """      if (event.field === "testKeywordReact") {
        const samples = ["gg lets go!", "so cozy <3", "gn everyone!"];
        const sample = samples[keywordTestIdx % samples.length];
        keywordTestIdx += 1;
        handlePassiveKeywordReaction(sample, "Viewer", true);
        return;
      }
"""
        js = js.replace(anchor, btn_code + anchor, 1)

    # 5. Wire passive keyword check at the end of message listener
    if 'else if (!rawText.startsWith("!"))' not in js:
        anchor = """      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {
        setLevelDirectly(1, 0);
        showToast("Sanctuary reset by moderator.");
      }"""
        assert anchor in js, "resetCommand message listener anchor missing"
        replacement = anchor + """ else if (!rawText.startsWith("!")) {
        handlePassiveKeywordReaction(rawText, event?.data?.displayName || event?.data?.nick || "Chat", false);
      }"""
        js = js.replace(anchor, replacement, 1)

    p.write_text(js, encoding="utf-8")
    print("[widget.js] Updated cleanly with Passive Chat Keyword Reactions.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_js()
