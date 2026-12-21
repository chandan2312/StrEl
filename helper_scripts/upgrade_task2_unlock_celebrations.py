#!/usr/bin/env python3
"""Task 2 Upgrade: Named Milestone Unlock Celebrations (Prop & Familiar unlock fanfare, sparkles, and editable names)."""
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

    anchor = """@keyframes nameTagPop {
  0% { opacity: 0; transform: translateX(-50%) translateY(6px) scale(0.72); }
  55% { opacity: 1; transform: translateX(-50%) translateY(-4px) scale(1.1); }
  100% { opacity: 0.94; transform: translateX(-50%) translateY(0px) scale(1); }
}"""
    addition = """

/* Named Milestone Unlock Pop (GPU-only transform + opacity) */
.unlock-pop {
  animation: milestoneUnlockPop 0.9s cubic-bezier(0.22, 1.25, 0.36, 1);
}

@keyframes milestoneUnlockPop {
  0% { opacity: 0; transform: translateY(18px) scale(0.55); }
  55% { opacity: 1; transform: translateY(-10px) scale(1.14); }
  100% { opacity: 1; transform: translateY(0px) scale(1); }
}"""

    css = insert_after(css, anchor, addition, "CSS .unlock-pop")
    with open(CSS_PATH, "w", encoding="utf-8") as f:
        f.write(css)
    print("Updated widget.css")


def upgrade_js():
    with open(JS_PATH, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. Add test cycle counter
    js = insert_after(
        js,
        "let compNameTestIdx = 0;",
        "\n  let milestoneTestIdx = 0;",
        "milestoneTestIdx var",
    )

    # 2. Add parseNameList & celebrateMilestoneUnlock helpers right after assignCompanionName
    anchor_after_assign = """    if (announce) {
      const msg = formatTemplate(config.companionAdoptToast || "🐾 {user} adopted Familiar #{slot}!", {
        user: clean,
        slot: target + 1,
      });
      showToast(msg);
    }
    return target;
  }"""

    helpers = """

  function parseNameList(raw, fallback) {
    const items = String(raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return fallback.map((fb, idx) => items[idx] || fb);
  }

  function celebrateMilestoneUnlock(kind, idx, displayName) {
    const isComp = kind === "companion";
    const template = isComp
      ? config.companionUnlockToast || "🦊 New Familiar Joined: {name}!"
      : config.propUnlockToast || "🏡 New Village Prop Unlocked: {name}!";
    showToast(formatTemplate(template, { name: displayName, slot: idx + 1, level: state.level }));
    playSfx(isComp ? config.upgradeSfx : config.magicSfx, isComp ? "upgrade" : "magic");
    let fxX = mascotX + 36;
    if (isComp && companions[idx]) {
      fxX = companions[idx].x;
      if (!config.lowGpuMode && companions[idx].el) {
        companions[idx].el.classList.remove("unlock-pop");
        void companions[idx].el.offsetWidth;
        companions[idx].el.classList.add("unlock-pop");
      }
    } else if (!isComp && els.decorLayer && els.decorLayer.children && els.decorLayer.children[idx]) {
      const node = els.decorLayer.children[idx];
      const parsedLeft = parseFloat(node.style.left);
      if (Number.isFinite(parsedLeft)) fxX = parsedLeft + 24;
      if (!config.lowGpuMode) {
        node.classList.remove("unlock-pop");
        void node.offsetWidth;
        node.classList.add("unlock-pop");
      }
    }
    spawnSparkles(fxX, isComp ? "🐾" : "✨");
  }

  function checkMilestoneUnlocks(prevLevel, nextLevel) {
    if (!config.enableUnlockCelebrations || nextLevel <= prevLevel) return;
    const unlockedQueue = [];
    const decorLevels = config.decorUnlockLevels || [];
    const decorNames = config.decorDisplayNames || [];
    for (let i = 0; i < decorLevels.length; i += 1) {
      if (decorLevels[i] > prevLevel && decorLevels[i] <= nextLevel) {
        unlockedQueue.push({ kind: "prop", idx: i, name: decorNames[i] || `Village Prop #${i + 1}` });
      }
    }
    const compLevels = config.companionUnlockLevels || [];
    const compNames = config.companionDisplayNames || [];
    for (let i = 0; i < compLevels.length; i += 1) {
      if (compLevels[i] > prevLevel && compLevels[i] <= nextLevel) {
        unlockedQueue.push({ kind: "companion", idx: i, name: compNames[i] || `Familiar #${i + 1}` });
      }
    }
    unlockedQueue.forEach((item, order) => {
      if (order === 0) {
        celebrateMilestoneUnlock(item.kind, item.idx, item.name);
      } else {
        setTimeout(() => celebrateMilestoneUnlock(item.kind, item.idx, item.name), order * 450);
      }
    });
  }"""

    js = insert_after(js, anchor_after_assign, helpers, "milestone unlock helpers")

    # 3. Hook checkMilestoneUnlocks inside awardXp
    old_award = """    state.xp += finalAmount;
    let leveledUp = false;
    let upgraded = false;
    while (state.xp >= xpNeeded) {"""
    new_award = """    const prevLevel = state.level;
    state.xp += finalAmount;
    let leveledUp = false;
    let upgraded = false;
    while (state.xp >= xpNeeded) {"""
    js = replace_once(js, old_award, new_award, "awardXp prevLevel capture")

    js = insert_after(
        js,
        """    if (leveledUp) {
      setMascotState("levelup", 1180);
      spawnSparkles(mascotX, "★");
      triggerCompanionChorus("levelup", 1080);
    }""",
        """
    if (leveledUp) {
      checkMilestoneUnlocks(prevLevel, state.level);
    }""",
        "awardXp checkMilestoneUnlocks call",
    )

    # 4. Config parsing in onWidgetLoad
    js = insert_after(
        js,
        '      namePetCommand: str(f.namePetCommand, "!namepet").toLowerCase(),',
        """
      enableUnlockCelebrations: bool(f.enableUnlockCelebrations, true),
      decorDisplayNames: parseNameList(f.decorDisplayNames, [
        "Herb Drying Rack",
        "Autumn Mushroom Cluster",
        "Copper Brew Cauldron",
        "Lantern Garden Post",
        "Alchemist Workbench",
        "Witch Broom Stand",
      ]),
      companionDisplayNames: parseNameList(f.companionDisplayNames, [
        "Autumn Red Fox",
        "Cozy Barn Owl",
        "Witch's Black Cat",
        "Cinnamon Hedgehog",
        "Lantern Moth Spirit",
        "Pumpkin Toad Familiar",
      ]),
      propUnlockToast: str(f.propUnlockToast, "🏡 New Village Prop Unlocked: {name}!"),
      companionUnlockToast: str(f.companionUnlockToast, "🦊 New Familiar Joined: {name}!"),""",
        "onWidgetLoad milestone config",
    )

    # 5. Test button handler
    js = insert_after(
        js,
        '          showToast(formatTemplate(config.companionAdoptToast || "🐾 {user} adopted Familiar #{slot}!", { user: pickName, slot: slot + 1 }));\n        }\n      }',
        """
      if (event.field === "testMilestoneUnlock") {
        const isComp = milestoneTestIdx % 2 === 1;
        const idx = Math.floor(milestoneTestIdx / 2) % 6;
        milestoneTestIdx += 1;
        const list = isComp ? config.companionDisplayNames : config.decorDisplayNames;
        const name = (list && list[idx]) || (isComp ? `Familiar #${idx + 1}` : `Prop #${idx + 1}`);
        celebrateMilestoneUnlock(isComp ? "companion" : "prop", idx, name);
      }""",
        "testMilestoneUnlock button handler",
    )

    with open(JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print("Updated widget.js")


def upgrade_fields():
    with open(FIELDS_PATH, "r", encoding="utf-8") as f:
        fields = json.load(f)

    new_entries = [
        (
            "enableUnlockCelebrations",
            {
                "type": "checkbox",
                "label": "Named Milestone Unlock Celebrations",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            },
            "autoAdoptOnSupport",
        ),
        (
            "decorDisplayNames",
            {
                "type": "text",
                "label": "6 Village Prop Names (comma-separated)",
                "value": "Herb Drying Rack, Autumn Mushroom Cluster, Copper Brew Cauldron, Lantern Garden Post, Alchemist Workbench, Witch Broom Stand",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "companionAdoptToast",
        ),
        (
            "companionDisplayNames",
            {
                "type": "text",
                "label": "6 Familiar Names (comma-separated)",
                "value": "Autumn Red Fox, Cozy Barn Owl, Witch's Black Cat, Cinnamon Hedgehog, Lantern Moth Spirit, Pumpkin Toad Familiar",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "decorDisplayNames",
        ),
        (
            "propUnlockToast",
            {
                "type": "text",
                "label": "Prop Unlock Toast ({name}, {level})",
                "value": "🏡 New Village Prop Unlocked: {name}!",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "companionDisplayNames",
        ),
        (
            "companionUnlockToast",
            {
                "type": "text",
                "label": "Familiar Unlock Toast ({name}, {level})",
                "value": "🦊 New Familiar Joined: {name}!",
                "group": "Adv B. Companions & Ambient Tuning",
            },
            "propUnlockToast",
        ),
        (
            "testMilestoneUnlock",
            {
                "type": "button",
                "label": "Test Milestone Unlock Fanfare",
                "value": "Preview Unlock",
                "group": "6. Test & Progress",
            },
            "testCompanionName",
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
    print("Task 2 upgrade complete.")
