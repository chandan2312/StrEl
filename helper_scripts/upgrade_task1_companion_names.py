#!/usr/bin/env python3
"""Task 1 Upgrade: Supporter-Named Companions ('Adopted by @Viewer' tags + !namepet + SE_API.store persistence)."""
import json
import os
import sys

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


def replace_once(text, old, new, label):
    if new in text:
        print(f"  [skip] {label} already updated")
        return text
    if old not in text:
        raise RuntimeError(f"Target not found for {label}: {old[:80]!r}")
    return text.replace(old, new, 1)


def upgrade_css():
    with open(CSS_PATH, "r", encoding="utf-8") as f:
        css = f.read()

    anchor = ".companion-wrap.facing-left .companion-fallback {\n  transform: scaleX(-1);\n}"
    addition = """

/* Supporter-Named Companion Floating Tag (non-flipped sibling of img) */
.comp-nametag {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 50%;
  transform: translateX(-50%);
  background: var(--hud-bg);
  color: var(--hud-text);
  border: 2px solid var(--hud-border);
  border-radius: 999px;
  padding: 1px 8px;
  font-family: var(--font-family);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
  max-width: 136px;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  z-index: 6;
  opacity: 0.94;
}

.comp-nametag.nametag-pop {
  animation: nameTagPop 0.65s ease-out;
}

@keyframes nameTagPop {
  0% { opacity: 0; transform: translateX(-50%) translateY(6px) scale(0.72); }
  55% { opacity: 1; transform: translateX(-50%) translateY(-4px) scale(1.1); }
  100% { opacity: 0.94; transform: translateX(-50%) translateY(0px) scale(1); }
}"""

    css = insert_after(css, anchor, addition, "CSS .comp-nametag")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css)
    print("Updated widget.css")


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. DEFAULT_STATE + cursor
    js = replace_once(
        js,
        "const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25 };",
        'const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""] };',
        "DEFAULT_STATE companionNames",
    )

    js = insert_after(
        js,
        "let state = { ...DEFAULT_STATE };",
        "\n  let companionNameCursor = 0;\n  let compNameTestIdx = 0;",
        "companionNameCursor vars",
    )

    # 2. Companion nametag DOM inside syncUnlocks + helper functions
    old_comp_block = """        els.companionsLayer.appendChild(el);
        companions.push({
          el,
          img: imgEl,"""
    new_comp_block = """        const nameTag = document.createElement("div");
        nameTag.className = "comp-nametag";
        nameTag.style.display = "none";
        el.appendChild(nameTag);
        els.companionsLayer.appendChild(el);
        companions.push({
          el,
          img: imgEl,
          nameTag,"""
    js = replace_once(js, old_comp_block, new_comp_block, "syncUnlocks nameTag creation")

    old_sync_end = """      if (mascotState === "sleeping") setCompanionsSleeping(true);
    }
  }"""
    new_sync_end = """      if (mascotState === "sleeping") setCompanionsSleeping(true);
    }
    renderCompanionNameTags(-1);
  }

  function normalizeCompanionNames(arr) {
    const out = ["", "", "", "", "", ""];
    if (!Array.isArray(arr)) return out;
    for (let i = 0; i < 6; i += 1) {
      out[i] = typeof arr[i] === "string" ? arr[i].trim().slice(0, 20) : "";
    }
    return out;
  }

  function sanitizeSupporterName(raw) {
    return String(raw || "")
      .replace(/^[\\s@]+/, "")
      .replace(/[\\r\\n\\t]+/g, " ")
      .trim()
      .slice(0, 18);
  }

  function renderCompanionNameTags(popIdx) {
    const names = normalizeCompanionNames(state.companionNames);
    const enabled = config.enableCompanionNames !== false;
    const fmt = config.companionNameFormat || "♥ {name}";
    companions.forEach((c, i) => {
      if (!c.nameTag) return;
      const n = names[i] || "";
      if (!enabled || !n) {
        c.nameTag.style.display = "none";
        c.nameTag.textContent = "";
        return;
      }
      c.nameTag.textContent = fmt.replace(/\\{name\\}/g, n);
      c.nameTag.style.display = "block";
      if (i === popIdx && !config.lowGpuMode) {
        c.nameTag.classList.remove("nametag-pop");
        void c.nameTag.offsetWidth;
        c.nameTag.classList.add("nametag-pop");
      }
    });
  }

  function assignCompanionName(supporterName, slotIndex, announce) {
    const clean = sanitizeSupporterName(supporterName);
    if (!clean) return -1;
    state.companionNames = normalizeCompanionNames(state.companionNames);
    let target = -1;
    if (Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < 6) {
      target = slotIndex;
    } else {
      const unlockedCount = Math.max(1, companions.length);
      for (let i = 0; i < unlockedCount; i += 1) {
        if (!state.companionNames[i]) {
          target = i;
          break;
        }
      }
      if (target === -1) {
        target = companionNameCursor % unlockedCount;
        companionNameCursor = (companionNameCursor + 1) % 6;
      }
    }
    state.companionNames[target] = clean;
    renderCompanionNameTags(target);
    saveState();
    if (companions[target]) {
      spawnSparkles(companions[target].x, "♥");
    }
    if (announce) {
      const msg = formatTemplate(config.companionAdoptToast || "🐾 {user} adopted Familiar #{slot}!", {
        user: clean,
        slot: target + 1,
      });
      showToast(msg);
    }
    return target;
  }"""
    js = replace_once(js, old_sync_end, new_sync_end, "syncUnlocks helper functions")

    # 3. saveState & loadState persistence
    js = replace_once(
        js,
        """      goalCurrent: state.goalCurrent,
      goalTarget: state.goalTarget,
    });""",
        """      goalCurrent: state.goalCurrent,
      goalTarget: state.goalTarget,
      companionNames: normalizeCompanionNames(state.companionNames),
    });""",
        "saveState companionNames",
    )

    js = replace_once(
        js,
        """          goalCurrent: Math.max(0, num(saved.goalCurrent, cfgCur)),
          goalTarget: Math.max(1, num(saved.goalTarget, cfgTarget)),
        };""",
        """          goalCurrent: Math.max(0, num(saved.goalCurrent, cfgCur)),
          goalTarget: Math.max(1, num(saved.goalTarget, cfgTarget)),
          companionNames: normalizeCompanionNames(saved.companionNames),
        };""",
        "loadState companionNames",
    )

    # 4. Preserve companionNames in setLevelDirectly
    js = replace_once(
        js,
        """      goalCurrent: Math.max(0, num(state.goalCurrent, 0)),
      goalTarget: Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25)),
    };""",
        """      goalCurrent: Math.max(0, num(state.goalCurrent, 0)),
      goalTarget: Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25)),
      companionNames: normalizeCompanionNames(state.companionNames),
    };""",
        "setLevelDirectly preserve companionNames",
    )

    # 5. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      streamGoalCelebration: str(f.streamGoalCelebration, "fireworks"),',
        """
      enableCompanionNames: bool(f.enableCompanionNames, true),
      autoAdoptOnSupport: bool(f.autoAdoptOnSupport, true),
      companionNameFormat: str(f.companionNameFormat, "♥ {name}"),
      companionAdoptToast: str(f.companionAdoptToast, "🐾 {user} adopted Familiar #{slot}!"),
      namePetCommand: str(f.namePetCommand, "!namepet").toLowerCase(),""",
        "onWidgetLoad companion name config",
    )

    # 6. Test button handler
    js = insert_after(
        js,
        '        handleChannelPointRedemption(pick.title, "PreviewViewer", pick.msg, "", true);\n      }',
        """
      if (event.field === "testCompanionName") {
        const demoNames = ["StarWitch", "MapleFae", "CozyOwl", "MoonBrew", "HerbSage", "CinderCat"];
        const pickName = demoNames[compNameTestIdx++ % demoNames.length];
        const slot = assignCompanionName(pickName, -1, false);
        if (companions.length === 0) {
          const reqLvl = (config.companionUnlockLevels && config.companionUnlockLevels[0]) || 3;
          showToast(`🐾 Familiar #${slot + 1} named '${pickName}' (unlocks at ${config.levelLabel} ${reqLvl})`);
        } else {
          showToast(formatTemplate(config.companionAdoptToast || "🐾 {user} adopted Familiar #{slot}!", { user: pickName, slot: slot + 1 }));
        }
      }""",
        "testCompanionName button handler",
    )

    # 7. Auto-adopt on Sub & Support events
    js = insert_after(
        js,
        '      advanceStreamGoal("sub", count);',
        """
      if (config.enableCompanionNames && config.autoAdoptOnSupport && event?.name) {
        assignCompanionName(event.name, -1, false);
      }""",
        "sub auto-adopt hook",
    )

    js = insert_after(
        js,
        '      if ((listener === "tip-latest" || listener === "superchat-latest") && amt < config.minTipAmount) return;',
        """
      if (config.enableCompanionNames && config.autoAdoptOnSupport && event?.name) {
        assignCompanionName(event.name, -1, false);
      }""",
        "support auto-adopt hook",
    )

    # 8. Mod !namepet chat command
    js = insert_after(
        js,
        """      } else if (config.goalResetCommand && cmd === config.goalResetCommand && getUserRoles(event?.data).isMod) {
        state.goalCurrent = 0;
        renderGoalBar(false);
        saveState();
        showToast("Stream Goal reset to 0.");""",
        """
      } else if (config.namePetCommand && cmd === config.namePetCommand && getUserRoles(event?.data).isMod) {
        const rawArgs = rawText.slice(cmd.length).trim();
        const rawTokens = rawArgs ? rawArgs.split(/\\s+/) : [];
        if (rawTokens.length === 0) {
          showToast(`Usage: ${config.namePetCommand} [1-6] <name> | clear | clearall`);
        } else if (rawTokens[0].toLowerCase() === "clearall") {
          state.companionNames = ["", "", "", "", "", ""];
          renderCompanionNameTags(-1);
          saveState();
          showToast("🐾 Cleared all familiar name tags.");
        } else {
          const maybeSlot = Number(rawTokens[0]);
          if (Number.isInteger(maybeSlot) && maybeSlot >= 1 && maybeSlot <= 6) {
            const rest = rawTokens.slice(1).join(" ").trim();
            if (!rest || rest.toLowerCase() === "clear") {
              state.companionNames = normalizeCompanionNames(state.companionNames);
              state.companionNames[maybeSlot - 1] = "";
              renderCompanionNameTags(-1);
              saveState();
              showToast(`🐾 Cleared Familiar #${maybeSlot} name tag.`);
            } else {
              assignCompanionName(rest, maybeSlot - 1, true);
            }
          } else {
            assignCompanionName(rawArgs, -1, true);
          }
        }""",
        "!namepet mod command",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "enableCompanionNames",
            {
                "type": "checkbox",
                "label": "Supporter-Named Companions (Adopted Tags)",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            },
            "enableFirstChatGreeting",
        ),
        (
            "autoAdoptOnSupport",
            {
                "type": "checkbox",
                "label": "Auto-Adopt Familiar on Sub / Bits / Tip",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            },
            "enableCompanionNames",
        ),
        (
            "companionNameFormat",
            {
                "type": "text",
                "label": "Companion Name Tag Format ({name})",
                "value": "♥ {name}",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "companionSpeedMultiplier",
        ),
        (
            "companionAdoptToast",
            {
                "type": "text",
                "label": "Companion Adoption Toast ({user}, {slot})",
                "value": "🐾 {user} adopted Familiar #{slot}!",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "companionNameFormat",
        ),
        (
            "namePetCommand",
            {
                "type": "text",
                "label": "Name Familiar Command (Mod: !namepet 1 Name)",
                "value": "!namepet",
                "group": "Adv C. Commands & Channel Points",
            },
            "goalResetCommand",
        ),
        (
            "testCompanionName",
            {
                "type": "button",
                "label": "Test Supporter Name Tag",
                "value": "Name Familiar",
                "group": "6. Test & Progress",
            },
            "testChannelPoint",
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
    print("Task 1 upgrade complete.")
