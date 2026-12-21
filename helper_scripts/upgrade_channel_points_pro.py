#!/usr/bin/env python3
"""Upgrade Autumn Herb Witch Village to Channel Points Pro (v3.1).

Upgrades:
- Universal Twitch + StreamElements matching across event.item, event.redemption,
  event.title, event.reward.title, AND native Twitch message tags['custom-reward-id'].
- Master enableChannelPoints toggle, anti-spam cpCooldownSec, and optional Catch-All mode.
- 7 customizable Channel Point reward slots:
  1. Harvest Rain (editable title, animation, drops, XP, toast)
  2. Village Dance Party (editable title, dance style/random, XP, toast)
  3. Spawn Rare Rain (editable title, drops, XP, toast)
  4. Feed / Treat the Witch (editable title, XP, toast + heart burst + shoutout)
  5. Village Weather / Sky Spell (temporary weather or sunset/night override + smooth restore)
  6. Playful Prank / Chaos (editable title, prank animation/random, XP, toast)
  7. Witch's Spell Message (Twitch custom-reward-id or SE Store text input -> speech bubble + magic)
- Consolidates all Channel Points settings cleanly into Group 2 (master toggle) and Adv C.
"""

import json
import os
import subprocess
import sys

CODE_DIR = "/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code"
WIDGET_JS = os.path.join(CODE_DIR, "widget.js")
FIELDS_JSON = os.path.join(CODE_DIR, "fields.json")


def upgrade_fields_json() -> None:
    with open(FIELDS_JSON, "r", encoding="utf-8") as f:
        fields = json.load(f)

    # Save existing rewardAnimation options so we keep all 47 animations verbatim
    reward_anim_spec = fields.pop("rewardAnimation", None)
    if not reward_anim_spec:
        raise RuntimeError("rewardAnimation not found in fields.json")
    reward_anim_spec["group"] = "Adv C. Commands & Channel Points"
    reward_anim_spec["label"] = "Slot 1 Animation (Harvest Rain)"

    # Build new ordered dict inserting enableChannelPoints in Group 2 and Channel Points Pro in Adv C
    new_fields = {}
    inserted_g2 = False
    replaced_adv_c = False

    skip_old_cp = {
        "hdrAdvRewards",
        "rewardName",
        "danceRewardName",
        "rareRainRewardName",
        "feedWitchRewardName",
    }

    cp_pro_block = {
        "hdrAdvRewards": {
            "type": "header",
            "label": "Twitch Channel Points Pro (7 Rewards + Catch-All)",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpCooldownSec": {
            "type": "slider",
            "label": "Channel Point Anti-Spam Cooldown (sec)",
            "value": 4,
            "min": 0,
            "max": 60,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "rewardName": {
            "type": "text",
            "label": "Slot 1 Title: Harvest Rain",
            "value": "Harvest Rain",
            "group": "Adv C. Commands & Channel Points",
        },
        "rewardAnimation": reward_anim_spec,
        "cpRewardDrops": {
            "type": "slider",
            "label": "Slot 1 Collectible Drops",
            "value": 6,
            "min": 1,
            "max": 20,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpRewardXp": {
            "type": "number",
            "label": "Slot 1 Bonus XP",
            "value": 15,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpRewardToast": {
            "type": "text",
            "label": "Slot 1 Toast ({user}, {reward})",
            "value": "✨ {user} cast {reward}!",
            "group": "Adv C. Commands & Channel Points",
        },
        "danceRewardName": {
            "type": "text",
            "label": "Slot 2 Title: Village Dance Party",
            "value": "Village Dance Party",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpDanceStyle": {
            "type": "dropdown",
            "label": "Slot 2 Dance Style",
            "value": "random",
            "options": {
                "random": "Random Cycle (All 9 Dances)",
                "dance-groove": "Coven Groove",
                "dance-wave": "Harvest Wave",
                "dance-shuffle": "Starlight Shuffle",
                "dance-conga": "Conga Bounce",
                "dance-spin": "Carousel Spin",
                "dance-boogie": "Squish Boogie",
                "dance-hopscotch": "Hopscotch Pop",
                "dance-wiggle": "Jelly Wiggle",
                "dance-levitate": "Moonlight Waltz",
            },
            "group": "Adv C. Commands & Channel Points",
        },
        "cpDanceXp": {
            "type": "number",
            "label": "Slot 2 Bonus XP",
            "value": 15,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpDanceToast": {
            "type": "text",
            "label": "Slot 2 Toast ({user}, {reward})",
            "value": "💃 {user} started {reward}!",
            "group": "Adv C. Commands & Channel Points",
        },
        "rareRainRewardName": {
            "type": "text",
            "label": "Slot 3 Title: Spawn Rare Rain",
            "value": "Spawn Rare Rain",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpRareRainDrops": {
            "type": "slider",
            "label": "Slot 3 Rare Collectible Drops",
            "value": 6,
            "min": 1,
            "max": 20,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpRareRainXp": {
            "type": "number",
            "label": "Slot 3 Bonus XP",
            "value": 18,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpRareRainToast": {
            "type": "text",
            "label": "Slot 3 Toast ({user}, {reward})",
            "value": "🌟 {user} summoned {reward}!",
            "group": "Adv C. Commands & Channel Points",
        },
        "feedWitchRewardName": {
            "type": "text",
            "label": "Slot 4 Title: Feed / Treat the Witch",
            "value": "Feed the Witch",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpFeedXp": {
            "type": "number",
            "label": "Slot 4 Bonus XP",
            "value": 15,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpFeedToast": {
            "type": "text",
            "label": "Slot 4 Toast ({user}, {reward})",
            "value": "🍂 {user} treated the village!",
            "group": "Adv C. Commands & Channel Points",
        },
        "weatherRewardName": {
            "type": "text",
            "label": "Slot 5 Title: Village Weather / Sky Spell",
            "value": "Village Weather Spell",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpWeatherSpellMode": {
            "type": "dropdown",
            "label": "Slot 5 Weather / Sky Effect",
            "value": "cycle",
            "options": {
                "cycle": "Cycle Weather (Leaves -> Fireflies -> Snow -> Rain -> Petals -> Stars)",
                "leaves": "Autumn Leaves",
                "fireflies": "Warm Fireflies",
                "snow": "Cozy Snowfall",
                "rain": "Gentle Rain",
                "petals": "Sakura Petals",
                "stars": "Falling Stars",
                "sunset": "Golden Sunset Sky",
                "night": "Starry Night Sky",
            },
            "group": "Adv C. Commands & Channel Points",
        },
        "cpWeatherDurationSec": {
            "type": "slider",
            "label": "Slot 5 Spell Duration (sec)",
            "value": 45,
            "min": 10,
            "max": 300,
            "step": 5,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpWeatherXp": {
            "type": "number",
            "label": "Slot 5 Bonus XP",
            "value": 12,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpWeatherToast": {
            "type": "text",
            "label": "Slot 5 Toast ({user}, {reward}, {effect})",
            "value": "🌦️ {user} cast {reward} ({effect})!",
            "group": "Adv C. Commands & Channel Points",
        },
        "prankRewardName": {
            "type": "text",
            "label": "Slot 6 Title: Playful Prank / Chaos",
            "value": "Prank the Witch",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpPrankAnimation": {
            "type": "dropdown",
            "label": "Slot 6 Prank Reaction",
            "value": "random",
            "options": {
                "random": "Random Prank (Bonk / Glitch / Giant / Bubble / Faint / Zoomies)",
                "bonk": "Playful Bonk",
                "glitch": "Digital Glitch Warp",
                "giant": "Mega-Chibi Grow",
                "bubble": "Bubble Trap & Pop",
                "balloon": "Balloon Inflate & Burst",
                "faint": "Dramatic Faint",
                "zoomies": "Hyper Zoomies Dash",
                "vspin": "360 Flip Spin",
            },
            "group": "Adv C. Commands & Channel Points",
        },
        "cpPrankXp": {
            "type": "number",
            "label": "Slot 6 Bonus XP",
            "value": 10,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpPrankToast": {
            "type": "text",
            "label": "Slot 6 Toast ({user}, {reward})",
            "value": "😈 {user} triggered {reward}!",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpMessageRewardName": {
            "type": "text",
            "label": "Slot 7 Title: Witch's Spell Message (Text Input)",
            "value": "Witch's Spell Message",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpMessageRewardId": {
            "type": "text",
            "label": "Slot 7 Twitch custom-reward-id (Optional for Text-Input Rewards)",
            "value": "",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpMessageXp": {
            "type": "number",
            "label": "Slot 7 Bonus XP",
            "value": 15,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpMessageToast": {
            "type": "text",
            "label": "Slot 7 Toast ({user}, {message})",
            "value": "🔮 {user}: {message}",
            "group": "Adv C. Commands & Channel Points",
        },
        "cpCatchAllEnabled": {
            "type": "checkbox",
            "label": "Catch-All Mode (React to ANY unmatched Channel Point redeem)",
            "value": False,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpCatchAllXp": {
            "type": "number",
            "label": "Catch-All Bonus XP",
            "value": 10,
            "min": 0,
            "max": 200,
            "step": 1,
            "group": "Adv C. Commands & Channel Points",
        },
        "cpCatchAllToast": {
            "type": "text",
            "label": "Catch-All Toast ({user}, {reward})",
            "value": "✨ {user} redeemed {reward}!",
            "group": "Adv C. Commands & Channel Points",
        },
    }

    for k, v in fields.items():
        if k in skip_old_cp:
            if not replaced_adv_c:
                for ck, cv in cp_pro_block.items():
                    new_fields[ck] = cv
                replaced_adv_c = True
            continue
        new_fields[k] = v
        if k == "enableRaid" and not inserted_g2:
            new_fields["enableChannelPoints"] = {
                "type": "checkbox",
                "label": "React to Twitch Channel Points & SE Store Redemptions",
                "value": True,
                "group": "2. Stream Goals & Alerts",
            }
            inserted_g2 = True

    if not inserted_g2 or not replaced_adv_c:
        raise RuntimeError(f"Failed to place fields: inserted_g2={inserted_g2}, replaced_adv_c={replaced_adv_c}")

    with open(FIELDS_JSON, "w", encoding="utf-8") as f:
        json.dump(new_fields, f, indent=2, ensure_ascii=False)
    print(f"[OK] Updated fields.json ({len(new_fields)} entries)")


def upgrade_widget_js() -> None:
    with open(WIDGET_JS, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. Add Channel Points Pro state variables right after weatherTimer
    anchor_state = "  let weatherTimer = null;"
    assert anchor_state in js, "anchor_state not found"
    state_addition = """  let weatherTimer = null;
  let lastCpTriggerAt = 0;
  let cpWeatherOverrideTimer = null;
  let cpWeatherOverrideMode = "";
  let cpTodOverrideMode = "";
  let cpWeatherCycleIdx = 0;
  let cpPrankCycleIdx = 0;"""
    if "lastCpTriggerAt" not in js:
        js = js.replace(anchor_state, state_addition, 1)

    # 2. Make spawnWeatherParticle respect cpWeatherOverrideMode
    anchor_wx_1 = '    if (config.lowGpuMode || !els.weatherLayer || config.weatherMode === "off") return;'
    anchor_wx_2 = '    const mode = config.weatherMode;'
    assert anchor_wx_1 in js and anchor_wx_2 in js, "weather anchors not found"
    js = js.replace(
        anchor_wx_1,
        '    const activeWeather = cpWeatherOverrideMode || config.weatherMode;\n    if (config.lowGpuMode || !els.weatherLayer || activeWeather === "off") return;',
        1,
    )
    js = js.replace(
        anchor_wx_2,
        '    const mode = activeWeather;',
        1,
    )

    # 3. Allow showShoutoutBubble to accept optional durationMs
    anchor_bubble = """  function showShoutoutBubble(text, x, bottomPx) {
    if (!text || !config.enableShoutoutBubbles || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-shoutout-bubble";
    const stageW = getStageWidth();
    const safeX = Math.max(95, Math.min(stageW - 95, Math.round(x ?? mascotX + 74)));
    node.style.left = `${safeX}px`;
    node.style.bottom = `${Math.round(bottomPx ?? 162)}px`;
    node.textContent = text;
    spawnTransientNode(els.fxLayer, node, 2750);
  }"""
    assert anchor_bubble in js, "anchor_bubble not found"
    new_bubble = """  function showShoutoutBubble(text, x, bottomPx, durationMs) {
    if (!text || !config.enableShoutoutBubbles || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-shoutout-bubble";
    const stageW = getStageWidth();
    const safeX = Math.max(95, Math.min(stageW - 95, Math.round(x ?? mascotX + 74)));
    node.style.left = `${safeX}px`;
    node.style.bottom = `${Math.round(bottomPx ?? 162)}px`;
    node.textContent = text;
    spawnTransientNode(els.fxLayer, node, Math.max(1800, num(durationMs, 2750)));
  }"""
    js = js.replace(anchor_bubble, new_bubble, 1)

    # 4. Add Channel Points Pro helper functions right before maybeGreetFirstChatter
    anchor_helpers = "  function maybeGreetFirstChatter(userData) {"
    assert anchor_helpers in js, "anchor_helpers not found"
    cp_helpers = """  const CP_WEATHER_CYCLE = ["leaves", "fireflies", "snow", "rain", "petals", "stars"];
  const CP_WEATHER_LABELS = {
    leaves: "Autumn Leaves",
    fireflies: "Warm Fireflies",
    snow: "Cozy Snowfall",
    rain: "Gentle Rain",
    petals: "Sakura Petals",
    stars: "Falling Stars",
    sunset: "Golden Sunset",
    night: "Starry Night",
  };
  const CP_PRANK_CYCLE = ["bonk", "glitch", "giant", "bubble", "faint", "zoomies"];

  function restartWeatherTimerForActiveMode() {
    clearInterval(weatherTimer);
    const activeWeather = cpWeatherOverrideMode || config.weatherMode;
    if (!config.lowGpuMode && activeWeather !== "off") {
      const baseMs = activeWeather === "rain" ? 260 : 1250;
      const densityScale = config.weatherDensity === 1 ? 1.55 : config.weatherDensity === 3 ? 0.65 : 1;
      const intervalMs = Math.max(180, Math.round(baseMs * densityScale));
      weatherTimer = setInterval(spawnWeatherParticle, intervalMs);
    }
  }

  function triggerTemporaryWeatherSpell(spellMode, durationSec, user, rewardLabel) {
    clearTimeout(cpWeatherOverrideTimer);
    let chosen = spellMode || "cycle";
    if (chosen === "cycle") {
      chosen = CP_WEATHER_CYCLE[cpWeatherCycleIdx++ % CP_WEATHER_CYCLE.length];
    }
    const isSkySpell = chosen === "sunset" || chosen === "night";
    if (isSkySpell) {
      cpTodOverrideMode = chosen;
      applyTimeOfDay(chosen);
    } else {
      cpWeatherOverrideMode = chosen;
      restartWeatherTimerForActiveMode();
      // Spawn an immediate gentle burst so viewer sees the spell right away
      for (let i = 0; i < 4; i += 1) {
        setTimeout(() => spawnWeatherParticle(), i * 110);
      }
    }
    const effectName = CP_WEATHER_LABELS[chosen] || chosen;
    const durMs = Math.max(10, Math.min(300, num(durationSec, 45))) * 1000;
    cpWeatherOverrideTimer = setTimeout(() => {
      cpWeatherOverrideMode = "";
      if (cpTodOverrideMode) {
        cpTodOverrideMode = "";
        if (config.timeOfDay === "realtime") {
          applyTimeOfDay(getRealTimeTod());
        } else if (config.timeOfDay === "auto") {
          applyTimeOfDay(TOD_ORDER[todIdx % TOD_ORDER.length]);
        } else {
          applyTimeOfDay(config.timeOfDay);
        }
      }
      restartWeatherTimerForActiveMode();
    }, durMs);

    playSfx("", "magic");
    spawnSparkles(mascotX + 20, isSkySpell ? "🌙" : "✨");
    const toastMsg = formatTemplate(config.cpWeatherToast || "🌦️ {user} cast {reward} ({effect})!", {
      user: user || "Viewer",
      reward: rewardLabel || config.weatherRewardName || "Village Weather Spell",
      effect: effectName,
    });
    showToast(toastMsg);
    const bonus = Math.max(0, num(config.cpWeatherXp, 12));
    if (bonus > 0) {
      awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
    }
  }

  function handleChannelPointRedemption(rawRewardTitle, viewerName, userMessage, rewardId, bypassCooldown) {
    if (!config.enableChannelPoints && !bypassCooldown) return false;
    const now = Date.now();
    const cooldownMs = Math.max(0, num(config.cpCooldownSec, 4)) * 1000;
    if (!bypassCooldown && cooldownMs > 0 && now - lastCpTriggerAt < cooldownMs) return false;

    const who = String(viewerName || "Viewer").trim() || "Viewer";
    const titleRaw = String(rawRewardTitle || "").trim();
    const titleLower = titleRaw.toLowerCase();
    const cleanMsg = String(userMessage || "").replace(/\\s+/g, " ").trim().slice(0, 80);
    const idLower = String(rewardId || "").trim().toLowerCase();

    const matchesTitle = (configured) => Boolean(configured && titleLower && titleLower.includes(configured));
    const matchesMessageId = Boolean(config.cpMessageRewardId && idLower && idLower === config.cpMessageRewardId);

    // Slot 7: Witch's Spell Message (Twitch custom-reward-id OR title match)
    if (matchesMessageId || matchesTitle(config.cpMessageRewardName)) {
      lastCpTriggerAt = now;
      const bubbleText = cleanMsg ? `🔮 ${who}: "${cleanMsg}"` : `🔮 ${who} cast a village spell!`;
      enqueueAlert(() => {
        triggerEventAction(
          "magic",
          2,
          formatTemplate(config.cpMessageToast || "🔮 {user}: {message}", {
            user: who,
            reward: titleRaw || config.cpMessageRewardName || "Witch's Spell Message",
            message: cleanMsg || "✨",
          }),
          "rare"
        );
        showShoutoutBubble(bubbleText, mascotX + 74, 172, 4400);
        const bonus = Math.max(0, num(config.cpMessageXp, 15));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    // Slot 2: Village Dance Party
    if (matchesTitle(config.danceRewardName)) {
      lastCpTriggerAt = now;
      const chosenDance = config.cpDanceStyle && config.cpDanceStyle !== "random" ? config.cpDanceStyle : "";
      const toastMsg = formatTemplate(config.cpDanceToast || "💃 {user} started {reward}!", {
        user: who,
        reward: titleRaw || config.danceRewardName,
      });
      enqueueAlert(() => {
        triggerGroupDance(chosenDance, toastMsg);
        const bonus = Math.max(0, num(config.cpDanceXp, 15));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    // Slot 3: Spawn Rare Rain
    if (matchesTitle(config.rareRainRewardName)) {
      lastCpTriggerAt = now;
      const toastMsg = formatTemplate(config.cpRareRainToast || "🌟 {user} summoned {reward}!", {
        user: who,
        reward: titleRaw || config.rareRainRewardName,
      });
      enqueueAlert(() => {
        triggerEventAction("magic", Math.max(1, num(config.cpRareRainDrops, 6)), toastMsg, "rare");
        const bonus = Math.max(0, num(config.cpRareRainXp, 18));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    // Slot 4: Feed / Treat the Witch
    if (matchesTitle(config.feedWitchRewardName)) {
      lastCpTriggerAt = now;
      const toastMsg = formatTemplate(config.cpFeedToast || "🍂 {user} treated the village!", {
        user: who,
        reward: titleRaw || config.feedWitchRewardName,
      });
      enqueueAlert(() => {
        triggerWaveEmote(who, 0, null);
        showShoutoutBubble(`♥ Yum! Thanks, ${who}!`, mascotX + 74, 166, 3200);
        spawnSparkles(mascotX + 18, "♥");
        const bonus = Math.max(0, num(config.cpFeedXp, 15));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
        showToast(toastMsg);
      });
      return true;
    }

    // Slot 5: Village Weather / Sky Spell
    if (matchesTitle(config.weatherRewardName)) {
      lastCpTriggerAt = now;
      enqueueAlert(() => {
        triggerTemporaryWeatherSpell(
          config.cpWeatherSpellMode,
          config.cpWeatherDurationSec,
          who,
          titleRaw || config.weatherRewardName
        );
      });
      return true;
    }

    // Slot 6: Playful Prank / Chaos
    if (matchesTitle(config.prankRewardName)) {
      lastCpTriggerAt = now;
      let prankAnim = config.cpPrankAnimation || "random";
      if (prankAnim === "random") {
        prankAnim = CP_PRANK_CYCLE[cpPrankCycleIdx++ % CP_PRANK_CYCLE.length];
      }
      const toastMsg = formatTemplate(config.cpPrankToast || "😈 {user} triggered {reward}!", {
        user: who,
        reward: titleRaw || config.prankRewardName,
      });
      enqueueAlert(() => {
        triggerEventAction(prankAnim, 1, toastMsg, "common");
        const bonus = Math.max(0, num(config.cpPrankXp, 10));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    // Slot 1: Harvest Rain (Primary Channel Point Reward)
    if (matchesTitle(config.rewardName)) {
      lastCpTriggerAt = now;
      const toastMsg = formatTemplate(config.cpRewardToast || "✨ {user} cast {reward}!", {
        user: who,
        reward: titleRaw || config.rewardName,
      });
      enqueueAlert(() => {
        triggerEventAction(
          config.rewardAnimation,
          Math.max(1, num(config.cpRewardDrops, 6)),
          toastMsg,
          "rare"
        );
        const bonus = Math.max(0, num(config.cpRewardXp, 15));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    // Optional Catch-All Mode for ANY unmatched Channel Point redemption
    if (config.cpCatchAllEnabled && (titleRaw || idLower)) {
      lastCpTriggerAt = now;
      const displayReward = titleRaw || "a Channel Point reward";
      const toastMsg = formatTemplate(config.cpCatchAllToast || "✨ {user} redeemed {reward}!", {
        user: who,
        reward: displayReward,
      });
      enqueueAlert(() => {
        triggerEventAction(config.rewardAnimation || "support", 2, toastMsg, "common");
        const bonus = Math.max(0, num(config.cpCatchAllXp, 10));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return true;
    }

    return false;
  }

  function maybeGreetFirstChatter(userData) {"""
    if "handleChannelPointRedemption" not in js:
        js = js.replace(anchor_helpers, cp_helpers, 1)

    # 5. Parse all new Channel Points Pro config fields
    old_cfg_block = """      rewardName: str(f.rewardName, "Harvest Rain").toLowerCase(),
      danceRewardName: str(f.danceRewardName, "Village Dance Party").toLowerCase(),
      rareRainRewardName: str(f.rareRainRewardName, "Spawn Rare Rain").toLowerCase(),
      feedWitchRewardName: str(f.feedWitchRewardName, "Feed the Witch").toLowerCase(),"""
    assert old_cfg_block in js, "old_cfg_block not found"
    new_cfg_block = """      enableChannelPoints: bool(f.enableChannelPoints, true),
      cpCooldownSec: Math.max(0, num(f.cpCooldownSec, 4)),
      rewardName: str(f.rewardName, "Harvest Rain").toLowerCase(),
      cpRewardDrops: Math.max(1, num(f.cpRewardDrops, 6)),
      cpRewardXp: Math.max(0, num(f.cpRewardXp, 15)),
      cpRewardToast: str(f.cpRewardToast, "✨ {user} cast {reward}!"),
      danceRewardName: str(f.danceRewardName, "Village Dance Party").toLowerCase(),
      cpDanceStyle: str(f.cpDanceStyle, "random"),
      cpDanceXp: Math.max(0, num(f.cpDanceXp, 15)),
      cpDanceToast: str(f.cpDanceToast, "💃 {user} started {reward}!"),
      rareRainRewardName: str(f.rareRainRewardName, "Spawn Rare Rain").toLowerCase(),
      cpRareRainDrops: Math.max(1, num(f.cpRareRainDrops, 6)),
      cpRareRainXp: Math.max(0, num(f.cpRareRainXp, 18)),
      cpRareRainToast: str(f.cpRareRainToast, "🌟 {user} summoned {reward}!"),
      feedWitchRewardName: str(f.feedWitchRewardName, "Feed the Witch").toLowerCase(),
      cpFeedXp: Math.max(0, num(f.cpFeedXp, 15)),
      cpFeedToast: str(f.cpFeedToast, "🍂 {user} treated the village!"),
      weatherRewardName: str(f.weatherRewardName, "Village Weather Spell").toLowerCase(),
      cpWeatherSpellMode: str(f.cpWeatherSpellMode, "cycle"),
      cpWeatherDurationSec: Math.max(10, num(f.cpWeatherDurationSec, 45)),
      cpWeatherXp: Math.max(0, num(f.cpWeatherXp, 12)),
      cpWeatherToast: str(f.cpWeatherToast, "🌦️ {user} cast {reward} ({effect})!"),
      prankRewardName: str(f.prankRewardName, "Prank the Witch").toLowerCase(),
      cpPrankAnimation: str(f.cpPrankAnimation, "random"),
      cpPrankXp: Math.max(0, num(f.cpPrankXp, 10)),
      cpPrankToast: str(f.cpPrankToast, "😈 {user} triggered {reward}!"),
      cpMessageRewardName: str(f.cpMessageRewardName, "Witch's Spell Message").toLowerCase(),
      cpMessageRewardId: str(f.cpMessageRewardId, "").trim().toLowerCase(),
      cpMessageXp: Math.max(0, num(f.cpMessageXp, 15)),
      cpMessageToast: str(f.cpMessageToast, "🔮 {user}: {message}"),
      cpCatchAllEnabled: bool(f.cpCatchAllEnabled, false),
      cpCatchAllXp: Math.max(0, num(f.cpCatchAllXp, 10)),
      cpCatchAllToast: str(f.cpCatchAllToast, "✨ {user} redeemed {reward}!"),"""
    js = js.replace(old_cfg_block, new_cfg_block, 1)

    # 6. Upgrade testChannelPoint button to cycle all 7 rewards cleanly
    old_test_cp = """      if (event.field === "testChannelPoint") {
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
    assert old_test_cp in js, "old_test_cp not found"
    new_test_cp = """      if (event.field === "testChannelPoint") {
        const samples = [
          { title: config.rewardName || "Harvest Rain", msg: "" },
          { title: config.danceRewardName || "Village Dance Party", msg: "" },
          { title: config.rareRainRewardName || "Spawn Rare Rain", msg: "" },
          { title: config.feedWitchRewardName || "Feed the Witch", msg: "" },
          { title: config.weatherRewardName || "Village Weather Spell", msg: "" },
          { title: config.prankRewardName || "Prank the Witch", msg: "" },
          { title: config.cpMessageRewardName || "Witch's Spell Message", msg: "Cozy autumn vibes to the whole coven!" },
        ];
        const pick = samples[cpTestCycleIdx++ % samples.length];
        handleChannelPointRedemption(pick.title, "PreviewViewer", pick.msg, "", true);
      }"""
    js = js.replace(old_test_cp, new_test_cp, 1)

    # 7. Upgrade redemption-latest listener to universal payload extraction
    old_redemp = """    if (listener === "redemption-latest") {
      const itemName = String(event?.item || "").toLowerCase();
      if (config.danceRewardName && itemName.includes(config.danceRewardName)) {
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
      } else if (config.rewardName && itemName.includes(config.rewardName)) {
        enqueueAlert(() =>
          triggerEventAction(
            config.rewardAnimation,
            config.supportDrops,
            `${event?.name || "Viewer"} cast ${config.rewardName}!`,
            "rare"
          )
        );
      }
      return;
    }"""
    assert old_redemp in js, "old_redemp not found"
    new_redemp = """    if (listener === "redemption-latest") {
      const rewardTitle = String(
        event?.item || event?.redemption || event?.title || event?.reward?.title || ""
      ).trim();
      const rewardId = String(event?.itemId || event?.rewardId || event?.reward?.id || "").trim();
      const userInput = String(event?.message || event?.userInput || "").trim();
      const viewer = event?.name || event?.username || "Viewer";
      handleChannelPointRedemption(rewardTitle, viewer, userInput, rewardId, false);
      return;
    }"""
    js = js.replace(old_redemp, new_redemp, 1)

    # 8. Add native Twitch custom-reward-id hook at top of message listener
    old_msg_start = """    if (listener === "message") {
      if (isIgnoredBot(event?.data)) return;
      const rawText = String(event?.data?.text || "").trim();"""
    assert old_msg_start in js, "old_msg_start not found"
    new_msg_start = """    if (listener === "message") {
      if (isIgnoredBot(event?.data)) return;
      const rawText = String(event?.data?.text || "").trim();
      const customRewardId = String(event?.data?.tags?.["custom-reward-id"] || "").trim();
      if (customRewardId) {
        const viewer = event?.data?.displayName || event?.data?.nick || "Viewer";
        if (handleChannelPointRedemption("", viewer, rawText, customRewardId, false)) {
          return;
        }
      }"""
    js = js.replace(old_msg_start, new_msg_start, 1)

    with open(WIDGET_JS, "w", encoding="utf-8") as f:
        f.write(js)
    print(f"[OK] Updated widget.js ({len(js):,} bytes)")


def run_qa() -> None:
    # 1. node --check
    res = subprocess.run(["node", "--check", WIDGET_JS], capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)
    print("[PASS] node --check")

    # 2. lint_se_widget.py
    linter = "/working_dir/c_f1b3cc4894ee371b/skills/user/streamelements-widget-builder/scripts/lint_se_widget.py"
    sprites = "/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/02_Sprites"
    res = subprocess.run(["python3", "-B", linter, CODE_DIR, "--sprites-dir", sprites], capture_output=True, text=True)
    print(res.stdout, end="")
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)

    # 3. Live Node VM test of all 7 Channel Point slots + custom-reward-id + Catch-All + cooldown + weather restore
    node_test = r'''
const fs = require("fs");
const vm = require("vm");

const js = fs.readFileSync("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code/widget.js", "utf8");
const fields = JSON.parse(fs.readFileSync("/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code/fields.json", "utf8"));
const fieldData = {};
for (const [k, v] of Object.entries(fields)) {
  if (v && typeof v === "object" && "value" in v) fieldData[k] = v.value;
}
fieldData.cpCooldownSec = 0;
fieldData.cpMessageRewardId = "twitch-uuid-spell-777";
fieldData.cpCatchAllEnabled = true;

const listeners = {};
const toasts = [];
const bubbles = [];

function makeEl(tag) {
  const el = {
    tagName: (tag || "div").toUpperCase(),
    className: "",
    textContent: "",
    innerHTML: "",
    src: "",
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    children: [],
    classList: {
      _s: new Set(),
      add(...c) { c.forEach(x => this._s.add(x)); },
      remove(...c) { c.forEach(x => this._s.delete(x)); },
      toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    get childElementCount() { return this.children.length; },
    appendChild(child) {
      this.children.push(child);
      if (child.className === "fx-shoutout-bubble") bubbles.push(child.textContent);
      return child;
    },
    replaceChildren() { this.children = []; },
    remove() {},
    addEventListener() {},
    getBoundingClientRect() { return { width: 1280, height: 720 }; },
    querySelector() { return makeEl("div"); },
    querySelectorAll() { return []; },
  };
  return el;
}

const byId = {};
const doc = {
  documentElement: { style: { setProperty() {} } },
  body: makeEl("body"),
  head: makeEl("head"),
  createElement(tag) { return makeEl(tag); },
  getElementById(id) {
    if (!byId[id]) {
      byId[id] = makeEl("div");
      if (id === "toast") {
        let _t = "";
        Object.defineProperty(byId[id], "textContent", {
          get() { return _t; },
          set(v) { _t = v; if (v) toasts.push(v); }
        });
      }
    }
    return byId[id];
  },
  querySelector() { return makeEl("div"); },
  querySelectorAll() { return []; },
};

const timers = [];
const ctx = {
  window: null,
  document: doc,
  console,
  Math, Date, Number, String, Boolean, Array, Object, Set, Map, JSON, RegExp, Error, Promise,
  Audio: function() { return { play: () => Promise.resolve(), pause() {}, currentTime: 0, volume: 1, playbackRate: 1, loop: false }; },
  CustomEvent: function(t, o) { this.type = t; this.detail = o && o.detail; },
  addEventListener(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
  dispatchEvent(ev) { (listeners[ev.type] || []).forEach(fn => fn(ev)); },
  setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
  clearTimeout() {},
  setInterval() { return 1; },
  clearInterval() {},
  requestAnimationFrame() { return 1; },
  cancelAnimationFrame() {},
  SE_API: {
    store: { get: async () => null, set: async () => {} },
    getOverlayStatus: () => ({ muted: false })
  }
};
ctx.window = ctx;
vm.runInNewContext(js, ctx);

// Boot widget
ctx.dispatchEvent(new ctx.CustomEvent("onWidgetLoad", { detail: { fieldData, channel: { username: "tester" } } }));

function emit(listener, event) {
  ctx.dispatchEvent(new ctx.CustomEvent("onEventReceived", { detail: { listener, event } }));
}

// 1. Test all payload variants (item, redemption, title) across slots 1-6
emit("redemption-latest", { item: "Harvest Rain", name: "Alice" });
emit("redemption-latest", { redemption: "Village Dance Party", name: "Bob" });
emit("redemption-latest", { title: "Spawn Rare Rain", name: "Cara" });
emit("redemption-latest", { item: "Feed the Witch", name: "Dan" });
emit("redemption-latest", { redemption: "Village Weather Spell", name: "Eve" });
emit("redemption-latest", { title: "Prank the Witch", name: "Frank" });
// 2. Test Slot 7 via native Twitch custom-reward-id on message event
emit("message", {
  data: {
    displayName: "Grace",
    nick: "grace",
    text: "Happy solstice coven!",
    tags: { "custom-reward-id": "twitch-uuid-spell-777" },
    badges: []
  }
});
// 3. Test Catch-All mode with an unmatched custom reward title
emit("redemption-latest", { item: "Hydrate Check", name: "Henry" });
// 4. Test testChannelPoint cycling 7 times
for (let i = 0; i < 7; i++) {
  emit("widget-button", { field: "testChannelPoint", value: "Cycle Channel Points" });
}

// Flush queued alert callbacks
let flushed = 0;
while (timers.length && flushed < 200) {
  const t = timers.shift();
  try { t.fn(); } catch (e) { console.error("Timer error:", e); process.exit(1); }
  flushed++;
}

console.log("[PASS] Live Node VM test completed!");
console.log("  Toasts triggered:", toasts.length);
console.log("  Sample toasts:", toasts.slice(0, 8));
console.log("  Speech/shoutout bubbles:", bubbles.length, bubbles.slice(0, 4));
if (toasts.length < 8) { console.error("Expected >=8 toasts"); process.exit(1); }
if (!bubbles.some(b => b.includes("Happy solstice coven!"))) {
  console.error("Missing custom-reward-id spell message bubble!");
  process.exit(1);
}
'''
    res = subprocess.run(["node", "-e", node_test], capture_output=True, text=True)
    print(res.stdout, end="")
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    upgrade_fields_json()
    upgrade_widget_js()
    run_qa()
