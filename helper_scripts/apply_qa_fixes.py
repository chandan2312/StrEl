#!/usr/bin/env python3
"""
Applies all 5 QA audit fixes to Autumn Herb Witch Village & Starter Engine:
1. Preserves goalCurrent & goalTarget inside setLevelDirectly().
2. Polishes Safe-Zone Placement (explicit Left vs Custom Sanctuary snap,
   dynamic prop & companion spacing for Left/Center/Right, and HUD-aware
   toast positioning including 9:16 vertical clearance).
3. Expands streamGoalCelebration to all 47 event animation options.
4. Adds testFirstChat & testChannelPoint preview buttons in Group 7.
5. Removes retired f.enableBuiltInAudio / f.soundTheme reads for 100% parity.
"""

import json
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
CODE_DIR = ROOT / "autumn_herb_witch_village/01_StreamElements_Code"
CSS_PATH = CODE_DIR / "widget.css"
JS_PATH = CODE_DIR / "widget.js"
FIELDS_PATH = CODE_DIR / "fields.json"


def update_fields() -> None:
    data = json.loads(FIELDS_PATH.read_text(encoding="utf-8"))

    # 3. Expand streamGoalCelebration to all 47 options from followAnimation
    if "followAnimation" in data and "streamGoalCelebration" in data:
        data["streamGoalCelebration"]["options"] = dict(data["followAnimation"]["options"])

    # 4. Add testFirstChat & testChannelPoint buttons in Group 7 right after testGoalComplete
    new_btns = {
        "testFirstChat": {
            "type": "button",
            "label": "Preview First-Chat Welcome",
            "value": "Test First-Chat Wave",
            "group": "7. Testing & Migration",
        },
        "testChannelPoint": {
            "type": "button",
            "label": "Preview Channel Point Reward",
            "value": "Cycle Channel Points",
            "group": "7. Testing & Migration",
        },
    }

    out = {}
    for k, v in data.items():
        if k in new_btns:
            continue
        out[k] = v
        if k == "testGoalComplete":
            out.update(new_btns)

    FIELDS_PATH.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] fields.json updated ({len(out)} fields, streamGoalCelebration={len(out['streamGoalCelebration']['options'])} opts)")


def update_css() -> None:
    css = CSS_PATH.read_text(encoding="utf-8")
    marker = "/* === QA Polish: Explicit Left/Custom Sanctuary Snap & HUD-Aware Toasts === */"
    if marker in css:
        print("[SKIP] widget.css already has QA Polish block")
        return

    addition = """

/* === QA Polish: Explicit Left/Custom Sanctuary Snap & HUD-Aware Toasts === */
.se-stage[data-sanctuary-pos="left"] .building-slot {
  left: 20px;
}

.se-stage[data-sanctuary-pos="custom"] .building-slot {
  left: var(--building-x);
}

.se-stage[data-hud-pos="top-right"] .toast-banner {
  left: auto;
  right: 16px;
}

.se-stage[data-hud-pos="bottom-left"] .toast-banner {
  top: auto;
  bottom: 56px;
  left: 16px;
}

.se-stage[data-hud-pos="bottom-right"] .toast-banner {
  top: auto;
  bottom: 56px;
  left: auto;
  right: 16px;
}

.se-stage[data-layout="vertical"] .toast-banner,
.se-stage[data-layout="compact"] .toast-banner {
  top: 84px;
}

.se-stage[data-layout="vertical"][data-hud-pos="bottom-left"] .toast-banner,
.se-stage[data-layout="vertical"][data-hud-pos="bottom-right"] .toast-banner,
.se-stage[data-layout="compact"][data-hud-pos="bottom-left"] .toast-banner,
.se-stage[data-layout="compact"][data-hud-pos="bottom-right"] .toast-banner {
  top: auto;
  bottom: 84px;
}
"""
    CSS_PATH.write_text(css + addition, encoding="utf-8")
    print("[OK] widget.css updated with explicit Left/Custom snap & HUD-aware toasts")


def update_js() -> None:
    src = JS_PATH.read_text(encoding="utf-8")

    # 1. Preserve goalCurrent & goalTarget inside setLevelDirectly()
    old_set_level = """  function setLevelDirectly(newLevel, newXp) {
    const safeLevel = Math.max(1, Math.min(500, Math.round(newLevel)));
    const xpNeeded = getXpPerLevel();
    state = {
      level: safeLevel,
      xp: Math.max(0, Math.min(xpNeeded - 1, Math.round(newXp || 0))),
      tier: getTierForLevel(safeLevel),
    };
    renderHudAndBuilding(true);
    saveState();
  }"""
    new_set_level = """  function setLevelDirectly(newLevel, newXp) {
    const safeLevel = Math.max(1, Math.min(500, Math.round(newLevel)));
    const xpNeeded = getXpPerLevel();
    state = {
      ...state,
      level: safeLevel,
      xp: Math.max(0, Math.min(xpNeeded - 1, Math.round(newXp || 0))),
      tier: getTierForLevel(safeLevel),
      goalCurrent: Math.max(0, num(state.goalCurrent, 0)),
      goalTarget: Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25)),
    };
    renderHudAndBuilding(true);
    saveState();
  }"""
    assert old_set_level in src, "Could not find setLevelDirectly"
    src = src.replace(old_set_level, new_set_level, 1)

    # 2. Dynamic prop spacing & companion patrol bounds based on sanctuaryPosition
    old_decor = "    const decorFractions = [0.24, 0.37, 0.50, 0.64, 0.78, 0.91];"
    new_decor = """    const decorFractions =
      config.sanctuaryPosition === "right"
        ? [0.06, 0.19, 0.32, 0.46, 0.60, 0.72]
        : config.sanctuaryPosition === "center"
          ? [0.06, 0.17, 0.28, 0.69, 0.80, 0.90]
          : [0.24, 0.37, 0.50, 0.64, 0.78, 0.91];"""
    if 'config.sanctuaryPosition === "right"' not in src:
        assert old_decor in src, "Could not find decorFractions"
        src = src.replace(old_decor, new_decor, 1)

    # Add helper for sanctuary-aware patrol bounds
    old_minx = """      const stageW = getStageWidth();
      const minX = stageW >= 800 ? 255 : 175;
      const maxW = Math.max(280, stageW - 86);"""
    new_minx = """      const stageW = getStageWidth();
      const minX = config.sanctuaryPosition === "right" || config.sanctuaryPosition === "center" ? 42 : (stageW >= 800 ? 255 : 175);
      const maxW = config.sanctuaryPosition === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);"""
    if old_minx in src:
        src = src.replace(old_minx, new_minx, 1)

    old_step_bounds = """    const stageW = getStageWidth();
    const maxW = Math.max(280, stageW - 86);
    const minX = stageW >= 800 ? 255 : 175;"""
    new_step_bounds = """    const stageW = getStageWidth();
    const maxW = config.sanctuaryPosition === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);
    const minX = config.sanctuaryPosition === "right" || config.sanctuaryPosition === "center" ? 42 : (stageW >= 800 ? 255 : 175);"""
    if old_step_bounds in src:
        src = src.replace(old_step_bounds, new_step_bounds, 1)

    # 4. Add testFirstChat & testChannelPoint button handlers
    old_cp_var = "  let lastFirstChatAt = 0;"
    new_cp_var = """  let lastFirstChatAt = 0;
  let cpTestCycleIdx = 0;"""
    if "cpTestCycleIdx" not in src:
        assert old_cp_var in src, "Could not find lastFirstChatAt"
        src = src.replace(old_cp_var, new_cp_var, 1)

    old_goal_done_btn = """      if (event.field === "testGoalComplete") {
        if (config.streamGoalType === "off") config.streamGoalType = "follow";
        const tgt = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
        state.goalCurrent = Math.max(0, tgt - 1);
        advanceStreamGoal("any", 1);
      }"""
    new_goal_done_btn = """      if (event.field === "testGoalComplete") {
        if (config.streamGoalType === "off") config.streamGoalType = "follow";
        const tgt = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
        state.goalCurrent = Math.max(0, tgt - 1);
        advanceStreamGoal("any", 1);
      }
      if (event.field === "testFirstChat") {
        const sampleNames = ["MapleViewer", "SageSprout", "CozyOwl", "AcornFan"];
        const name = sampleNames[cpTestCycleIdx++ % sampleNames.length];
        greetedChatters.delete(name.toLowerCase());
        lastFirstChatAt = 0;
        maybeGreetFirstChatter({ displayName: name, nick: name.toLowerCase() });
      }
      if (event.field === "testChannelPoint") {
        const rewards = [
          config.rewardName || "Harvest Rain",
          config.danceRewardName || "Village Dance Party",
          config.rareRainRewardName || "Spawn Rare Rain",
          config.feedWitchRewardName || "Feed the Witch",
        ];
        const chosen = rewards[cpTestCycleIdx++ % rewards.length];
        const lowerChosen = chosen.toLowerCase();
        if (config.danceRewardName && lowerChosen.includes(config.danceRewardName)) {
          enqueueAlert(() => triggerGroupDance("", `Preview redeemed ${chosen}!`));
        } else if (config.rareRainRewardName && lowerChosen.includes(config.rareRainRewardName)) {
          enqueueAlert(() => triggerEventAction("magic", 6, `✨ Preview summoned ${chosen}!`, "rare"));
        } else if (config.feedWitchRewardName && lowerChosen.includes(config.feedWitchRewardName)) {
          enqueueAlert(() => { triggerWaveEmote("PreviewViewer", 0, null); awardXp(15, `+15 ${config.xpLabel}`, mascotX + 28); showToast(`🍂 PreviewViewer redeemed ${chosen}!`); });
        } else {
          enqueueAlert(() => triggerEventAction(config.rewardAnimation, config.supportDrops, `Preview cast ${chosen}!`, "rare"));
        }
      }"""
    if 'event.field === "testFirstChat"' not in src:
        assert old_goal_done_btn in src, "Could not find testGoalComplete handler"
        src = src.replace(old_goal_done_btn, new_goal_done_btn, 1)

    # 5. Clean up retired f.enableBuiltInAudio & f.soundTheme reads
    old_legacy = """      enableBuiltInAudio: bool(f.enableBuiltInAudio, true),
      soundTheme: str(f.soundTheme, "cozy"),"""
    new_legacy = """      enableBuiltInAudio: true,
      soundTheme: "cozy","""
    if old_legacy in src:
        src = src.replace(old_legacy, new_legacy, 1)

    JS_PATH.write_text(src, encoding="utf-8")
    print("[OK] widget.js updated with all 5 QA fixes")


def main() -> None:
    update_fields()
    update_css()
    update_js()


if __name__ == "__main__":
    main()
