#!/usr/bin/env python3
"""
Commercial Village Upgrade v3.0 for Autumn Herb Witch Village & Starter Engine:
1. Optional Stream Goal / Target Bar (Follows, Subs, Bits, Tips, XP) with
   SE_API.store persistence, auto-celebration, auto-rollover, and !goalset/!goalreset.
2. Direct Twitch Channel Points Triggers (Harvest Rain, Village Dance Party,
   Spawn Rare Rain, Feed the Witch).
3. First-Chat "Welcome to the Village" Auto Check-In Greeting (session-tracked,
   bot-safe, non-interrupting, configurable XP boost & spacing cooldown).
4. Flexible Safe-Zone Layout Placement (Sanctuary Position + HUD Bar Position).
"""

import json
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
CODE_DIR = ROOT / "autumn_herb_witch_village/01_StreamElements_Code"
HTML_PATH = CODE_DIR / "widget.html"
CSS_PATH = CODE_DIR / "widget.css"
JS_PATH = CODE_DIR / "widget.js"
FIELDS_PATH = CODE_DIR / "fields.json"


def update_html() -> None:
    html = """<div id="se-stage" class="se-stage" data-align="center" data-layout="horizontal" data-hud-pos="top-left" data-sanctuary-pos="left">
  <div id="village-root" class="village-root">
    <div id="hud-wrap" class="hud-wrap">
      <div id="hud-bar" class="hud-bar">
        <span id="hud-level" class="hud-pill">Lv. 1</span>
        <div class="xp-track">
          <div id="xp-fill" class="xp-fill"></div>
        </div>
        <span id="hud-xp" class="hud-xp">0 / 100 XP</span>
      </div>

      <div id="goal-bar" class="goal-bar" style="display:none;">
        <span id="goal-icon" class="goal-icon">★</span>
        <span id="goal-label" class="goal-label">Follow Goal</span>
        <div class="goal-track">
          <div id="goal-fill" class="goal-fill"></div>
        </div>
        <span id="goal-count" class="goal-count">0 / 25</span>
      </div>
    </div>

    <div id="toast-layer" class="toast-layer" aria-live="polite"></div>

    <div id="world-floor" class="world-floor">
      <div id="ambient-sky-layer" class="ambient-sky-layer"></div>
      <div id="weather-layer" class="weather-layer"></div>
      <div id="glow-layer" class="glow-layer"></div>
      <div id="decor-layer" class="decor-layer"></div>

      <div id="building-slot" class="building-slot">
        <img id="building-img" class="building-img" alt="" />
        <div id="building-fallback" class="fallback-box">Tier 1</div>
      </div>

      <div id="companions-layer" class="companions-layer"></div>
      <div id="collectibles-layer" class="collectibles-layer"></div>

      <div id="mascot-wrap" class="mascot-wrap state-idle">
        <img id="mascot-img" class="mascot-img" alt="" />
        <div id="mascot-fallback" class="fallback-mascot"></div>
      </div>

      <div id="fx-layer" class="fx-layer"></div>
    </div>
  </div>
</div>
"""
    HTML_PATH.write_text(html, encoding="utf-8")
    print("[OK] widget.html updated with #hud-wrap & #goal-bar")


def update_css() -> None:
    css = CSS_PATH.read_text(encoding="utf-8")
    marker = "/* === Commercial Upgrade v3.0: Stream Goal Bar & Safe-Zone Placement === */"
    if marker in css:
        print("[SKIP] widget.css already has v3.0 block")
        return

    addition = """

/* === Commercial Upgrade v3.0: Stream Goal Bar & Safe-Zone Placement === */
.hud-wrap {
  position: absolute;
  top: 8px;
  left: 16px;
  z-index: 8;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.hud-wrap .hud-bar {
  position: static;
}

.se-stage[data-hud-pos="top-right"] .hud-wrap {
  left: auto;
  right: 16px;
  justify-content: flex-end;
}

.se-stage[data-hud-pos="bottom-left"] .hud-wrap {
  top: auto;
  bottom: 10px;
  left: 16px;
}

.se-stage[data-hud-pos="bottom-right"] .hud-wrap {
  top: auto;
  bottom: 10px;
  left: auto;
  right: 16px;
  justify-content: flex-end;
}

.se-stage[data-hud-pos="hidden"] .hud-wrap {
  display: none !important;
}

.se-stage[data-sanctuary-pos="center"] .building-slot {
  left: 50%;
  transform: translateX(-50%) scale(var(--building-scale));
  transform-origin: bottom center;
}

.se-stage[data-sanctuary-pos="right"] .building-slot {
  left: auto;
  right: 20px;
  transform-origin: bottom right;
}

.goal-bar {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--hud-bg);
  color: var(--hud-text);
  border: 2px solid var(--bubble-border);
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(24, 16, 12, 0.35);
}

.goal-icon {
  color: #f6ca6e;
  font-size: 14px;
}

.goal-track {
  width: 92px;
  height: 9px;
  background: rgba(251, 244, 233, 0.18);
  border-radius: 999px;
  overflow: hidden;
}

.goal-fill {
  width: 0%;
  height: 100%;
  background: linear-gradient(90deg, #f6ca6e, var(--accent-color));
  transition: width 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}

.goal-bar.goal-complete {
  animation: goalPopCelebrate 0.85s ease-in-out 2;
  border-color: #f6ca6e;
}

@keyframes goalPopCelebrate {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.08); opacity: 0.92; }
}
"""
    CSS_PATH.write_text(css + addition, encoding="utf-8")
    print("[OK] widget.css updated with Goal Bar & Safe-Zone Placement styles")


def update_fields() -> None:
    data = json.loads(FIELDS_PATH.read_text(encoding="utf-8"))

    layout_fields = {
        "sanctuaryPosition": {
            "type": "dropdown",
            "label": "Sanctuary Safe-Zone Position",
            "value": "left",
            "options": {
                "left": "Left (Default)",
                "center": "Center Stage",
                "right": "Right Side",
                "custom": "Custom X Offset (Slider below)"
            },
            "group": "1. Layout & Performance"
        },
        "hudPosition": {
            "type": "dropdown",
            "label": "HUD & Goal Bar Position",
            "value": "top-left",
            "options": {
                "top-left": "Top-Left (Default)",
                "top-right": "Top-Right",
                "bottom-left": "Bottom-Left",
                "bottom-right": "Bottom-Right",
                "hidden": "Hidden"
            },
            "group": "1. Layout & Performance"
        },
    }

    cp_fields = {
        "rareRainRewardName": {
            "type": "text",
            "label": "Twitch Channel Point Reward (Rare Rain)",
            "value": "Spawn Rare Rain",
            "group": "5. Platform Events & Chat"
        },
        "feedWitchRewardName": {
            "type": "text",
            "label": "Twitch Channel Point Reward (Feed / Treat Hero)",
            "value": "Feed the Witch",
            "group": "5. Platform Events & Chat"
        },
        "hdrFirstChat": {
            "type": "header",
            "label": "First-Chat Welcome Greeting (Auto Check-In)",
            "group": "5. Platform Events & Chat"
        },
        "enableFirstChatGreeting": {
            "type": "checkbox",
            "label": "Auto-Greet Viewers on First Chat of Stream",
            "value": True,
            "group": "5. Platform Events & Chat"
        },
        "firstChatGreetingText": {
            "type": "text",
            "label": "First-Chat Welcome Bubble ({user})",
            "value": "✨ Welcome to the village, {user}!",
            "group": "5. Platform Events & Chat"
        },
        "firstChatXpReward": {
            "type": "number",
            "label": "First-Chat Bonus Village XP (0 = off)",
            "value": 3,
            "min": 0,
            "max": 50,
            "step": 1,
            "group": "5. Platform Events & Chat"
        },
        "firstChatCooldownSec": {
            "type": "slider",
            "label": "First-Chat Greeting Spacing (seconds)",
            "value": 8,
            "min": 2,
            "max": 60,
            "step": 1,
            "group": "5. Platform Events & Chat"
        },
    }

    goal_fields = {
        "hdrStreamGoal": {
            "type": "header",
            "label": "Optional Stream Goal / Target Bar",
            "group": "5B. Stream Goal Target"
        },
        "streamGoalType": {
            "type": "dropdown",
            "label": "Stream Goal Tracker Type",
            "value": "off",
            "options": {
                "off": "Off (Hide Goal Bar)",
                "follow": "Follow Goal",
                "sub": "Sub / Member Goal",
                "bits": "Bits / Cheer Goal",
                "tip": "Tip / Donation Goal",
                "xp": "Village XP Goal"
            },
            "group": "5B. Stream Goal Target"
        },
        "streamGoalLabel": {
            "type": "text",
            "label": "Goal Bar Label",
            "value": "Follow Goal",
            "group": "5B. Stream Goal Target"
        },
        "streamGoalTarget": {
            "type": "number",
            "label": "Goal Target Amount",
            "value": 25,
            "min": 1,
            "max": 100000,
            "step": 1,
            "group": "5B. Stream Goal Target"
        },
        "streamGoalCurrent": {
            "type": "number",
            "label": "Starting Goal Progress",
            "value": 0,
            "min": 0,
            "max": 100000,
            "step": 1,
            "group": "5B. Stream Goal Target"
        },
        "streamGoalAutoStep": {
            "type": "number",
            "label": "Auto-Increase Target on 100% (0 = hold)",
            "value": 10,
            "min": 0,
            "max": 10000,
            "step": 1,
            "group": "5B. Stream Goal Target"
        },
        "streamGoalCelebration": {
            "type": "dropdown",
            "label": "Goal-Reached Celebration Animation",
            "value": "fireworks",
            "options": {
                "fireworks": "Fireworks Celebration",
                "dance-groove": "Group Dance: Groove",
                "dance-random": "Group Dance: Random Style",
                "magic": "Magic Sparkle Burst",
                "levelup": "Celebration Spin-Leap",
                "glitch": "Digital Glitch Warp"
            },
            "group": "5B. Stream Goal Target"
        },
        "goalSetCommand": {
            "type": "text",
            "label": "Mod Set Goal Command (!goalset <cur> <target>)",
            "value": "!goalset",
            "group": "5B. Stream Goal Target"
        },
        "goalResetCommand": {
            "type": "text",
            "label": "Mod Reset Goal Command",
            "value": "!goalreset",
            "group": "5B. Stream Goal Target"
        },
    }

    test_goal_fields = {
        "testGoalStep": {
            "type": "button",
            "label": "Preview Stream Goal (+1)",
            "value": "+1 Stream Goal",
            "group": "7. Testing & Migration"
        },
        "testGoalComplete": {
            "type": "button",
            "label": "Preview Goal Reached (100%)",
            "value": "Trigger Goal Reached",
            "group": "7. Testing & Migration"
        },
    }

    all_new_keys = set(layout_fields) | set(cp_fields) | set(goal_fields) | set(test_goal_fields)
    out = {}
    for k, v in data.items():
        if k in all_new_keys:
            continue
        out[k] = v
        if k == "horizontalAlign":
            out.update(layout_fields)
        elif k == "danceRewardName":
            out.update(cp_fields)
            out.update(goal_fields)
        elif k == "testSleep":
            out.update(test_goal_fields)

    FIELDS_PATH.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] fields.json updated ({len(out)} total fields)")


def update_js() -> None:
    src = JS_PATH.read_text(encoding="utf-8")

    # 1. Add session state for First-Chat Welcome & Stream Goal
    old_state = '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1 };'
    new_state = '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25 };'
    if "goalCurrent:" not in src:
        assert old_state in src, "Could not find DEFAULT_STATE"
        src = src.replace(old_state, new_state, 1)

    old_vars = '  let lastCommandTime = 0;'
    new_vars = """  let lastCommandTime = 0;
  let lastFirstChatAt = 0;
  let goalRolloverTimer = null;
  const greetedChatters = new Set();"""
    if "greetedChatters" not in src:
        assert old_vars in src, "Could not find lastCommandTime"
        src = src.replace(old_vars, new_vars, 1)

    # 2. Cache Goal Bar DOM elements
    old_cache = '    els.xpFill = document.getElementById("xp-fill");'
    new_cache = """    els.xpFill = document.getElementById("xp-fill");
    els.hudWrap = document.getElementById("hud-wrap");
    els.goalBar = document.getElementById("goal-bar");
    els.goalIcon = document.getElementById("goal-icon");
    els.goalLabel = document.getElementById("goal-label");
    els.goalFill = document.getElementById("goal-fill");
    els.goalCount = document.getElementById("goal-count");"""
    if "els.goalBar" not in src:
        assert old_cache in src, "Could not find els.xpFill in cacheDom"
        src = src.replace(old_cache, new_cache, 1)

    # 3. Apply Safe-Zone Placement attributes in applyTheme
    old_theme = """      els.stage.dataset.align = config.horizontalAlign;
      els.stage.dataset.layout = config.layoutMode;"""
    new_theme = """      els.stage.dataset.align = config.horizontalAlign;
      els.stage.dataset.layout = config.layoutMode;
      els.stage.dataset.hudPos = config.hudPosition || "top-left";
      els.stage.dataset.sanctuaryPos = config.sanctuaryPosition || "left";"""
    if "dataset.hudPos" not in src:
        assert old_theme in src, "Could not find dataset.layout in applyTheme"
        src = src.replace(old_theme, new_theme, 1)

    # 4. Persist goalCurrent & goalTarget in saveState/loadState + add Goal Bar helpers
    old_save_load = """  function saveState() {
    if (!window.SE_API?.store?.set) return;
    SE_API.store.set(STORE_KEY, {
      xp: state.xp,
      level: state.level,
      tier: state.tier,
    });
  }

  async function loadState() {
    if (!window.SE_API?.store?.get) return;
    try {
      const saved = await SE_API.store.get(STORE_KEY);
      if (saved && typeof saved === "object") {
        state = {
          xp: Math.max(0, num(saved.xp, 0)),
          level: Math.max(1, num(saved.level, 1)),
          tier: Math.max(1, Math.min(4, num(saved.tier, 1))),
        };
      }
    } catch {
      state = { ...DEFAULT_STATE };
    }
  }"""

    new_save_load = """  function saveState() {
    if (!window.SE_API?.store?.set) return;
    SE_API.store.set(STORE_KEY, {
      xp: state.xp,
      level: state.level,
      tier: state.tier,
      goalCurrent: state.goalCurrent,
      goalTarget: state.goalTarget,
    });
  }

  async function loadState() {
    const cfgCur = Math.max(0, num(config.streamGoalCurrent, 0));
    const cfgTarget = Math.max(1, num(config.streamGoalTarget, 25));
    state = { ...DEFAULT_STATE, goalCurrent: cfgCur, goalTarget: cfgTarget };
    if (!window.SE_API?.store?.get) return;
    try {
      const saved = await SE_API.store.get(STORE_KEY);
      if (saved && typeof saved === "object") {
        state = {
          xp: Math.max(0, num(saved.xp, 0)),
          level: Math.max(1, num(saved.level, 1)),
          tier: Math.max(1, Math.min(4, num(saved.tier, 1))),
          goalCurrent: Math.max(0, num(saved.goalCurrent, cfgCur)),
          goalTarget: Math.max(1, num(saved.goalTarget, cfgTarget)),
        };
      }
    } catch {
      state = { ...DEFAULT_STATE, goalCurrent: cfgCur, goalTarget: cfgTarget };
    }
  }

  function renderGoalBar(celebrated) {
    if (!els.goalBar) return;
    const type = config.streamGoalType || "off";
    if (type === "off") {
      els.goalBar.style.display = "none";
      return;
    }
    const icons = { follow: "♥", sub: "★", bits: "✦", tip: "✧", xp: "❀" };
    const target = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
    const current = Math.max(0, num(state.goalCurrent, 0));
    const pct = Math.min(100, Math.round((current / target) * 100));
    els.goalBar.style.display = "inline-flex";
    if (els.goalIcon) els.goalIcon.textContent = icons[type] || "★";
    if (els.goalLabel) els.goalLabel.textContent = config.streamGoalLabel || "Stream Goal";
    if (els.goalCount) {
      const curFmt = type === "tip" ? `$${current.toFixed(current % 1 ? 2 : 0)}` : String(Math.round(current));
      const tgtFmt = type === "tip" ? `$${target}` : String(Math.round(target));
      els.goalCount.textContent = `${curFmt} / ${tgtFmt}`;
    }
    if (els.goalFill) els.goalFill.style.width = `${pct}%`;
    if (celebrated && !config.lowGpuMode) {
      els.goalBar.classList.remove("goal-complete");
      void els.goalBar.offsetWidth;
      els.goalBar.classList.add("goal-complete");
    }
  }

  function advanceStreamGoal(goalKind, delta) {
    const activeType = config.streamGoalType || "off";
    if (activeType === "off") return;
    if (goalKind !== "any" && activeType !== goalKind) return;
    const inc = Math.max(0, num(delta, 0));
    if (inc <= 0) return;
    const prev = Math.max(0, num(state.goalCurrent, 0));
    const target = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
    state.goalCurrent = prev + inc;
    const hitGoal = prev < target && state.goalCurrent >= target;
    renderGoalBar(hitGoal);
    saveState();
    if (hitGoal) {
      triggerGoalReachedCelebration();
    }
  }

  function triggerGoalReachedCelebration() {
    const label = config.streamGoalLabel || "Stream Goal";
    const target = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
    const banner = `🎉 GOAL REACHED! ${label}: ${Math.round(state.goalCurrent)} / ${target}!`;
    playSfx(config.upgradeSfx, "upgrade", true);
    enqueueAlert(() => triggerEventAction(config.streamGoalCelebration || "fireworks", 6, banner, "legendary"));
    const step = Math.max(0, num(config.streamGoalAutoStep, 0));
    if (step > 0) {
      clearTimeout(goalRolloverTimer);
      goalRolloverTimer = setTimeout(() => {
        state.goalTarget = target + step;
        renderGoalBar(false);
        saveState();
        showToast(`Next ${label} target: ${state.goalTarget}!`);
      }, 4500);
    }
  }

  function maybeGreetFirstChatter(userData) {
    if (!config.enableFirstChatGreeting) return;
    const rawName = String(userData?.displayName || userData?.nick || "").trim();
    if (!rawName) return;
    const key = rawName.toLowerCase();
    if (greetedChatters.has(key)) return;
    greetedChatters.add(key);

    const now = Date.now();
    const spacingMs = Math.max(2, num(config.firstChatCooldownSec, 8)) * 1000;
    if (now - lastFirstChatAt < spacingMs) return;
    lastFirstChatAt = now;

    const msg = formatTemplate(config.firstChatGreetingText || "✨ Welcome to the village, {user}!", { user: rawName });
    if (typeof showSpeechBubble === "function") {
      showSpeechBubble(mascotX, msg);
    } else {
      showToast(msg);
    }
    if (!BUSY_STATES.has(mascotState) && mascotState !== "sleeping") {
      spawnSparkles(mascotX, "✨");
      playSfx("", "wave");
    }
    const bonus = Math.max(0, num(config.firstChatXpReward, 0));
    if (bonus > 0) {
      awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 26);
    }
  }"""

    if "renderGoalBar" not in src:
        assert old_save_load in src, "Could not find saveState/loadState block"
        src = src.replace(old_save_load, new_save_load, 1)

    # 5. Advance XP goal inside awardXp
    old_award_end = """    renderHudAndBuilding(upgraded);"""
    new_award_end = """    renderHudAndBuilding(upgraded);
    advanceStreamGoal("xp", amount);"""
    if 'advanceStreamGoal("xp"' not in src:
        assert old_award_end in src, "Could not find renderHudAndBuilding in awardXp"
        src = src.replace(old_award_end, new_award_end, 1)

    # 6. Render Goal Bar on onWidgetLoad & parse new config fields
    old_load_cfg = """      horizontalAlign: str(f.horizontalAlign, "center"),"""
    new_load_cfg = """      horizontalAlign: str(f.horizontalAlign, "center"),
      sanctuaryPosition: str(f.sanctuaryPosition, "left"),
      hudPosition: str(f.hudPosition, "top-left"),"""
    if "sanctuaryPosition:" not in src:
        assert old_load_cfg in src, "Could not find horizontalAlign in onWidgetLoad"
        src = src.replace(old_load_cfg, new_load_cfg, 1)

    old_cp_cfg = """      danceRewardName: str(f.danceRewardName, "Village Dance Party").toLowerCase(),"""
    new_cp_cfg = """      danceRewardName: str(f.danceRewardName, "Village Dance Party").toLowerCase(),
      rareRainRewardName: str(f.rareRainRewardName, "Spawn Rare Rain").toLowerCase(),
      feedWitchRewardName: str(f.feedWitchRewardName, "Feed the Witch").toLowerCase(),
      enableFirstChatGreeting: bool(f.enableFirstChatGreeting, true),
      firstChatGreetingText: str(f.firstChatGreetingText, "✨ Welcome to the village, {user}!"),
      firstChatXpReward: Math.max(0, num(f.firstChatXpReward, 3)),
      firstChatCooldownSec: Math.max(2, num(f.firstChatCooldownSec, 8)),
      streamGoalType: str(f.streamGoalType, "off"),
      streamGoalLabel: str(f.streamGoalLabel, "Follow Goal"),
      streamGoalTarget: Math.max(1, num(f.streamGoalTarget, 25)),
      streamGoalCurrent: Math.max(0, num(f.streamGoalCurrent, 0)),
      streamGoalAutoStep: Math.max(0, num(f.streamGoalAutoStep, 10)),
      streamGoalCelebration: str(f.streamGoalCelebration, "fireworks"),
      goalSetCommand: str(f.goalSetCommand, "!goalset").toLowerCase(),
      goalResetCommand: str(f.goalResetCommand, "!goalreset").toLowerCase(),"""
    if "rareRainRewardName:" not in src:
        assert old_cp_cfg in src, "Could not find danceRewardName in onWidgetLoad"
        src = src.replace(old_cp_cfg, new_cp_cfg, 1)

    old_init_render = """    setMascotState("idle");
    renderHudAndBuilding(false);"""
    new_init_render = """    setMascotState("idle");
    renderHudAndBuilding(false);
    renderGoalBar(false);"""
    if "renderGoalBar(false);" not in src:
        assert old_init_render in src, "Could not find initial renderHudAndBuilding"
        src = src.replace(old_init_render, new_init_render, 1)

    # 7. Add Goal Test buttons in widget-button listener
    old_test_sleep = '      if (event.field === "testSleep") {'
    new_test_sleep = """      if (event.field === "testGoalStep") {
        if (config.streamGoalType === "off") {
          config.streamGoalType = "follow";
          renderGoalBar(false);
        }
        advanceStreamGoal("any", 1);
        showToast(`Stream Goal: ${Math.round(state.goalCurrent)} / ${state.goalTarget}`);
      }
      if (event.field === "testGoalComplete") {
        if (config.streamGoalType === "off") config.streamGoalType = "follow";
        const tgt = Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25));
        state.goalCurrent = Math.max(0, tgt - 1);
        advanceStreamGoal("any", 1);
      }
      if (event.field === "testSleep") {"""
    if 'event.field === "testGoalStep"' not in src:
        assert old_test_sleep in src, "Could not find testSleep button handler"
        src = src.replace(old_test_sleep, new_test_sleep, 1)

    # 8. Wire Stream Goal increments into follower, sub, cheer/tip listeners
    old_follow = '    if (listener === "follower-latest" && config.enableFollow) {'
    new_follow = """    if (listener === "follower-latest" && config.enableFollow) {
      advanceStreamGoal("follow", 1);"""
    if 'advanceStreamGoal("follow"' not in src:
        assert old_follow in src, "Could not find follower-latest"
        src = src.replace(old_follow, new_follow, 1)

    old_sub_count = '      const count = event?.bulkGifted ? Math.min(10, Math.max(1, num(event?.amount, 1))) : 1;'
    new_sub_count = """      const count = event?.bulkGifted ? Math.min(10, Math.max(1, num(event?.amount, 1))) : 1;
      advanceStreamGoal("sub", count);"""
    if 'advanceStreamGoal("sub"' not in src:
        assert old_sub_count in src, "Could not find sub count line"
        src = src.replace(old_sub_count, new_sub_count, 1)

    old_support_amt = '      const amt = num(event?.amount, 0);'
    new_support_amt = """      const amt = num(event?.amount, 0);
      if (listener === "cheer-latest") advanceStreamGoal("bits", amt);
      if (listener === "tip-latest" || listener === "superchat-latest") advanceStreamGoal("tip", amt);"""
    if 'advanceStreamGoal("bits"' not in src:
        assert old_support_amt in src, "Could not find support amt line"
        src = src.replace(old_support_amt, new_support_amt, 1)

    # 9. Add 2 new Channel Point rewards (Spawn Rare Rain + Feed the Witch)
    old_redemption = """      if (config.danceRewardName && itemName.includes(config.danceRewardName)) {
        enqueueAlert(() => triggerGroupDance("", `${event?.name || "Viewer"} redeemed ${config.danceRewardName}!`));
      } else if (config.rewardName && itemName.includes(config.rewardName)) {"""
    new_redemption = """      if (config.danceRewardName && itemName.includes(config.danceRewardName)) {
        enqueueAlert(() => triggerGroupDance("", `${event?.name || "Viewer"} redeemed ${config.danceRewardName}!`));
      } else if (config.rareRainRewardName && itemName.includes(config.rareRainRewardName)) {
        enqueueAlert(() => triggerEventAction("magic", 6, `✨ ${event?.name || "Viewer"} summoned a Rare Harvest Rain!`, "rare"));
      } else if (config.feedWitchRewardName && itemName.includes(config.feedWitchRewardName)) {
        const who = event?.name || "Viewer";
        enqueueAlert(() => {
          triggerWaveEmote(who, 0, null);
          awardXp(15, `+15 ${config.xpLabel}`, mascotX + 28);
          showToast(`🍂 ${who} treated the village!`);
        });
      } else if (config.rewardName && itemName.includes(config.rewardName)) {"""
    if "rareRainRewardName && itemName.includes" not in src:
        assert old_redemption in src, "Could not find redemption-latest block"
        src = src.replace(old_redemption, new_redemption, 1)

    # 10. Wire First-Chat Auto-Greeting + Mod !goalset / !goalreset commands in message listener
    old_msg_start = """      const parts = lower.split(/\\s+/);
      const cmd = parts[0] || "";"""
    new_msg_start = """      const parts = lower.split(/\\s+/);
      const cmd = parts[0] || "";
      if (rawText && !rawText.startsWith("!")) {
        maybeGreetFirstChatter(event?.data);
      }"""
    if "maybeGreetFirstChatter" not in src:
        assert old_msg_start in src, "Could not find message listener start"
        src = src.replace(old_msg_start, new_msg_start, 1)

    old_mod_reset = """      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {"""
    new_mod_reset = """      } else if (config.goalSetCommand && cmd === config.goalSetCommand && getUserRoles(event?.data).isMod) {
        const newCur = num(parts[1], NaN);
        const newTgt = num(parts[2], NaN);
        if (Number.isFinite(newCur) && newCur >= 0) {
          state.goalCurrent = newCur;
          if (Number.isFinite(newTgt) && newTgt >= 1) state.goalTarget = newTgt;
          if (config.streamGoalType === "off") config.streamGoalType = "follow";
          renderGoalBar(false);
          saveState();
          showToast(`Goal updated: ${Math.round(state.goalCurrent)} / ${state.goalTarget}`);
        }
      } else if (config.goalResetCommand && cmd === config.goalResetCommand && getUserRoles(event?.data).isMod) {
        state.goalCurrent = 0;
        renderGoalBar(false);
        saveState();
        showToast("Stream Goal reset to 0.");
      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {"""
    if "goalSetCommand && cmd ===" not in src:
        assert old_mod_reset in src, "Could not find mod resetCommand handler"
        src = src.replace(old_mod_reset, new_mod_reset, 1)

    JS_PATH.write_text(src, encoding="utf-8")
    print("[OK] widget.js upgraded with Stream Goal, Channel Points, First-Chat Welcome & Safe-Zone Placement")


def main() -> None:
    update_html()
    update_css()
    update_fields()
    update_js()


if __name__ == "__main__":
    main()
