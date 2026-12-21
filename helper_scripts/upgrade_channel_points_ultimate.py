#!/usr/bin/env python3
"""Upgrade Autumn Herb Witch Village to Channel Points Ultimate (v3.2).

Adds 6 high-impact Twitch Channel Point features:
1. 1-Click custom-reward-id Finder (!lastrewardid mod command + cpDebugShowRewardId toggle)
2. Multi-Reward custom-reward-id Map (cpRewardIdMap: id=slot comma-separated)
3. Mystery Dye / Color Potion Spell (Slot 8: temporary --mascot-hue/--mascot-sat dye + viewer color keywords)
4. 2x XP Harvest Frenzy Community Buff (Slot 9: 2x XP + 2x faster spawns + glowing HUD 2x XP pill)
5. Channel Point Redemptions Stream Goal Option (streamGoalType: 'channelpoints')
6. Cozy Roleplay Redeems (Slot 10: Tuck the Witch In + Slot 11: Summon Sky Flock)
"""

import json
import os
import subprocess
import sys

CODE_DIR = "/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/01_StreamElements_Code"
WIDGET_HTML = os.path.join(CODE_DIR, "widget.html")
WIDGET_CSS = os.path.join(CODE_DIR, "widget.css")
WIDGET_JS = os.path.join(CODE_DIR, "widget.js")
FIELDS_JSON = os.path.join(CODE_DIR, "fields.json")


def upgrade_html() -> None:
    with open(WIDGET_HTML, "r", encoding="utf-8") as f:
        html = f.read()
    anchor = '<span id="hud-xp" class="hud-xp">0 / 100 XP</span>'
    addition = '<span id="hud-xp" class="hud-xp">0 / 100 XP</span>\n        <span id="hud-frenzy" class="hud-frenzy" style="display:none;">2x XP</span>'
    if 'id="hud-frenzy"' not in html:
        assert anchor in html, "hud-xp anchor not found in widget.html"
        html = html.replace(anchor, addition, 1)
        with open(WIDGET_HTML, "w", encoding="utf-8") as f:
            f.write(html)
    print("[OK] Updated widget.html with #hud-frenzy pill")


def upgrade_css() -> None:
    with open(WIDGET_CSS, "r", encoding="utf-8") as f:
        css = f.read()
    if ".hud-frenzy" not in css:
        css += """
/* === Channel Points Ultimate (v3.2): 2x XP Frenzy HUD Badge (GPU-only) === */
.hud-frenzy {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.4px;
  background: linear-gradient(135deg, #f59e0b, #ef4444);
  color: #fffaf3;
  will-change: transform, opacity;
  animation: frenzyPulse 1.15s ease-in-out infinite;
}

@keyframes frenzyPulse {
  0%, 100% { transform: scale(1); opacity: 0.94; }
  50% { transform: scale(1.09); opacity: 1; }
}
"""
        with open(WIDGET_CSS, "w", encoding="utf-8") as f:
            f.write(css)
    print("[OK] Updated widget.css with GPU-safe .hud-frenzy badge")


def upgrade_fields_json() -> None:
    with open(FIELDS_JSON, "r", encoding="utf-8") as f:
        fields = json.load(f)

    # 1. Add 'channelpoints' option to streamGoalType in Group 2
    if "streamGoalType" in fields and "options" in fields["streamGoalType"]:
        fields["streamGoalType"]["options"]["channelpoints"] = "Channel Point Redeems Goal"

    # 2. Update header label for Adv C Channel Points
    if "hdrAdvRewards" in fields:
        fields["hdrAdvRewards"]["label"] = "Twitch Channel Points Ultimate (11 Rewards + ID Finder + Catch-All)"

    # 3. Insert new Channel Points Ultimate fields right after cpMessageRewardId / cpCatchAllToast in Adv C
    new_fields = {}
    inserted_extras = False
    for k, v in fields.items():
        new_fields[k] = v
        if k == "cpMessageToast" and not inserted_extras:
            extras = {
                "dyeRewardName": {
                    "type": "text",
                    "label": "Slot 8 Title: Mystery Dye / Color Potion",
                    "value": "Color Potion",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpDyeDurationSec": {
                    "type": "slider",
                    "label": "Slot 8 Dye Duration (sec)",
                    "value": 90,
                    "min": 15,
                    "max": 300,
                    "step": 5,
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpDyeXp": {
                    "type": "number",
                    "label": "Slot 8 Bonus XP",
                    "value": 12,
                    "min": 0,
                    "max": 200,
                    "step": 1,
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpDyeToast": {
                    "type": "text",
                    "label": "Slot 8 Toast ({user}, {color})",
                    "value": "🎨 {user} brewed a {color} Dye Potion!",
                    "group": "Adv C. Commands & Channel Points",
                },
                "frenzyRewardName": {
                    "type": "text",
                    "label": "Slot 9 Title: 2x XP Harvest Frenzy",
                    "value": "2x Harvest Frenzy",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpFrenzyDurationSec": {
                    "type": "slider",
                    "label": "Slot 9 Frenzy Duration (sec)",
                    "value": 60,
                    "min": 15,
                    "max": 300,
                    "step": 5,
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpFrenzyToast": {
                    "type": "text",
                    "label": "Slot 9 Toast ({user}, {duration})",
                    "value": "⚡ {user} activated 2x XP HARVEST FRENZY ({duration}s)!",
                    "group": "Adv C. Commands & Channel Points",
                },
                "tuckInRewardName": {
                    "type": "text",
                    "label": "Slot 10 Title: Tuck the Witch In (Cozy Nap)",
                    "value": "Tuck the Witch In",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpTuckInXp": {
                    "type": "number",
                    "label": "Slot 10 Bonus XP",
                    "value": 8,
                    "min": 0,
                    "max": 200,
                    "step": 1,
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpTuckInToast": {
                    "type": "text",
                    "label": "Slot 10 Toast ({user})",
                    "value": "🌙 {user} tucked the village in for a cozy nap...",
                    "group": "Adv C. Commands & Channel Points",
                },
                "skyFlockRewardName": {
                    "type": "text",
                    "label": "Slot 11 Title: Summon Sky Flock",
                    "value": "Summon Sky Flock",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpSkyFlockXp": {
                    "type": "number",
                    "label": "Slot 11 Bonus XP",
                    "value": 10,
                    "min": 0,
                    "max": 200,
                    "step": 1,
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpSkyFlockToast": {
                    "type": "text",
                    "label": "Slot 11 Toast ({user})",
                    "value": "🦋 {user} summoned a magical flock across the sky!",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpRewardIdMap": {
                    "type": "text",
                    "label": "Multi-Reward Twitch custom-reward-id Map (id=slot, comma-separated)",
                    "value": "",
                    "group": "Adv C. Commands & Channel Points",
                },
                "lastRewardIdCommand": {
                    "type": "text",
                    "label": "Show Last Twitch Reward ID Command (Mods)",
                    "value": "!lastrewardid",
                    "group": "Adv C. Commands & Channel Points",
                },
                "cpDebugShowRewardId": {
                    "type": "checkbox",
                    "label": "Setup Helper: Show Twitch Reward ID Toast on Redeem",
                    "value": False,
                    "group": "Adv C. Commands & Channel Points",
                },
            }
            for ek, ev in extras.items():
                new_fields[ek] = ev
            inserted_extras = True

    assert inserted_extras, "cpMessageToast anchor not found in fields.json"
    with open(FIELDS_JSON, "w", encoding="utf-8") as f:
        json.dump(new_fields, f, indent=2, ensure_ascii=False)
    print(f"[OK] Updated fields.json ({len(new_fields)} entries)")


def upgrade_widget_js() -> None:
    with open(WIDGET_JS, "r", encoding="utf-8") as f:
        js = f.read()

    # 1. Add state vars for Dye Potion, 2x Frenzy, and Last Seen Reward ID
    anchor_vars = "  let cpPrankCycleIdx = 0;"
    assert anchor_vars in js, "anchor_vars not found"
    if "lastSeenRewardId" not in js:
        js = js.replace(
            anchor_vars,
            """  let cpPrankCycleIdx = 0;
  let cpDyeTimer = null;
  let cpDyeCycleIdx = 0;
  let frenzyUntil = 0;
  let frenzyTimer = null;
  let lastSeenRewardId = "";
  let lastSeenRewardTitle = "";""",
            1,
        )

    # 2. Cache els.hudFrenzy in cacheDom()
    anchor_dom = '    els.hudXp = document.getElementById("hud-xp");'
    assert anchor_dom in js, "anchor_dom not found"
    if "els.hudFrenzy" not in js:
        js = js.replace(
            anchor_dom,
            '    els.hudXp = document.getElementById("hud-xp");\n    els.hudFrenzy = document.getElementById("hud-frenzy");',
            1,
        )

    # 3. Add channelpoints icon to renderGoalBar
    old_icons = 'const icons = { follow: "♥", sub: "★", bits: "✦", tip: "✧", xp: "❀" };'
    assert old_icons in js, "old_icons not found"
    js = js.replace(
        old_icons,
        'const icons = { follow: "♥", sub: "★", bits: "✦", tip: "✧", xp: "❀", channelpoints: "✦" };',
        1,
    )

    # 4. Upgrade awardXp to apply 2x XP during Harvest Frenzy
    old_award = """  function awardXp(amount, label, popupX) {
    lastActivityTime = Date.now();
    const xpNeeded = getXpPerLevel();
    state.xp += Math.max(1, Math.round(amount));"""
    assert old_award in js, "old_award not found"
    new_award = """  function awardXp(amount, label, popupX) {
    lastActivityTime = Date.now();
    const xpNeeded = getXpPerLevel();
    const frenzyActive = Date.now() < frenzyUntil;
    const finalAmount = Math.max(1, Math.round(amount * (frenzyActive ? 2 : 1)));
    state.xp += finalAmount;"""
    js = js.replace(old_award, new_award, 1)

    old_popup_goal = """    const px = Number.isFinite(popupX) ? popupX : mascotX + 32;
    showXpPopup(px, label || `+${amount} ${config.xpLabel}`);
    renderHudAndBuilding(upgraded);
    advanceStreamGoal("xp", amount);"""
    assert old_popup_goal in js, "old_popup_goal not found"
    new_popup_goal = """    const px = Number.isFinite(popupX) ? popupX : mascotX + 32;
    const displayLabel = frenzyActive
      ? `+${finalAmount} ${config.xpLabel} (2x!)`
      : (label || `+${finalAmount} ${config.xpLabel}`);
    showXpPopup(px, displayLabel);
    renderHudAndBuilding(upgraded);
    advanceStreamGoal("xp", finalAmount);"""
    js = js.replace(old_popup_goal, new_popup_goal, 1)

    # 5. Add Dye Potion, 2x Frenzy, Tuck-In, Sky Flock, and Multi-ID Map helpers right before handleChannelPointRedemption
    anchor_cp_fn = "  function handleChannelPointRedemption(rawRewardTitle, viewerName, userMessage, rewardId, bypassCooldown) {"
    assert anchor_cp_fn in js, "anchor_cp_fn not found"

    ultimate_helpers = """  const CP_DYE_PRESETS = [
    { name: "Violet", hue: 265, sat: 130 },
    { name: "Rose Pink", hue: 318, sat: 135 },
    { name: "Emerald", hue: 115, sat: 125 },
    { name: "Ocean Blue", hue: 195, sat: 130 },
    { name: "Golden Amber", hue: 32, sat: 145 },
    { name: "Ruby Red", hue: 345, sat: 140 },
    { name: "Mint Teal", hue: 155, sat: 125 },
    { name: "Midnight", hue: 228, sat: 75 },
  ];
  const CP_DYE_KEYWORDS = {
    purple: { name: "Violet", hue: 265, sat: 130 },
    violet: { name: "Violet", hue: 265, sat: 130 },
    pink: { name: "Rose Pink", hue: 318, sat: 135 },
    rose: { name: "Rose Pink", hue: 318, sat: 135 },
    green: { name: "Emerald", hue: 115, sat: 125 },
    emerald: { name: "Emerald", hue: 115, sat: 125 },
    blue: { name: "Ocean Blue", hue: 195, sat: 130 },
    cyan: { name: "Mint Teal", hue: 155, sat: 125 },
    teal: { name: "Mint Teal", hue: 155, sat: 125 },
    gold: { name: "Golden Amber", hue: 32, sat: 145 },
    amber: { name: "Golden Amber", hue: 32, sat: 145 },
    red: { name: "Ruby Red", hue: 345, sat: 140 },
    midnight: { name: "Midnight", hue: 228, sat: 75 },
    mono: { name: "Monochrome", hue: 0, sat: 10 },
    gray: { name: "Monochrome", hue: 0, sat: 10 },
  };

  function parseRewardIdMap(raw) {
    const map = {};
    String(raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((entry) => {
        const eq = entry.indexOf("=");
        if (eq > 0) {
          const id = entry.slice(0, eq).trim().toLowerCase();
          const slot = entry.slice(eq + 1).trim().toLowerCase();
          if (id && slot) map[id] = slot;
        }
      });
    return map;
  }

  function triggerDyePotionSpell(user, userMessage) {
    clearTimeout(cpDyeTimer);
    const words = String(userMessage || "").toLowerCase().split(/\\s+/);
    let chosen = null;
    for (const w of words) {
      if (CP_DYE_KEYWORDS[w]) {
        chosen = CP_DYE_KEYWORDS[w];
        break;
      }
    }
    if (!chosen) {
      chosen = CP_DYE_PRESETS[cpDyeCycleIdx++ % CP_DYE_PRESETS.length];
    }
    const root = document.documentElement.style;
    root.setProperty("--mascot-hue", `${chosen.hue}deg`);
    root.setProperty("--mascot-sat", `${chosen.sat}%`);
    setMascotState("magic", 1450);
    spawnSparkles(mascotX + 18, "🎨");
    playSfx("", "magic");
    showShoutoutBubble(`🎨 ${chosen.name} look!`, mascotX + 74, 166, 3000);
    showToast(
      formatTemplate(config.cpDyeToast || "🎨 {user} brewed a {color} Dye Potion!", {
        user: user || "Viewer",
        color: chosen.name,
      })
    );
    const bonus = Math.max(0, num(config.cpDyeXp, 12));
    if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);

    const durMs = Math.max(15, Math.min(300, num(config.cpDyeDurationSec, 90))) * 1000;
    cpDyeTimer = setTimeout(() => {
      root.setProperty("--mascot-hue", `${config.mascotHue}deg`);
      root.setProperty("--mascot-sat", `${config.mascotSaturation}%`);
    }, durMs);
  }

  function syncFrenzySpawnTimer() {
    clearInterval(spawnTimer);
    const active = Date.now() < frenzyUntil;
    const ms = active
      ? Math.max(2000, Math.round(config.spawnIntervalSec * 500))
      : config.spawnIntervalSec * 1000;
    spawnTimer = setInterval(() => spawnCollectible(), ms);
    if (els.hudFrenzy) {
      els.hudFrenzy.style.display = active ? "inline-flex" : "none";
    }
  }

  function triggerHarvestFrenzy(user) {
    const durSec = Math.max(15, Math.min(300, num(config.cpFrenzyDurationSec, 60)));
    frenzyUntil = Date.now() + durSec * 1000;
    clearTimeout(frenzyTimer);
    syncFrenzySpawnTimer();
    frenzyTimer = setTimeout(() => {
      frenzyUntil = 0;
      syncFrenzySpawnTimer();
    }, durSec * 1000 + 80);

    triggerEventAction("magic", 4, formatTemplate(config.cpFrenzyToast || "⚡ {user} activated 2x XP HARVEST FRENZY ({duration}s)!", {
      user: user || "Viewer",
      duration: durSec,
    }), "rare");
    showShoutoutBubble("⚡ 2x XP FRENZY!", mascotX + 74, 168, 3400);
  }

  function triggerTuckInNap(user) {
    stopGroupDance();
    clearTimeout(teleportTimer);
    rainTimers.forEach((tid) => clearTimeout(tid));
    rainTimers = [];
    collectibles.forEach((c) => c.el.remove());
    collectibles = [];
    const bonus = Math.max(0, num(config.cpTuckInXp, 8));
    if (bonus > 0) {
      // Award XP first, then immediately settle into cozy sleep
      awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
    }
    lastActivityTime = 0;
    setMascotState("sleeping");
    spawnSparkles(mascotX + 16, "🌙");
    showToast(formatTemplate(config.cpTuckInToast || "🌙 {user} tucked the village in for a cozy nap...", { user: user || "Viewer" }));
  }

  function triggerSkyFlockSpell(user) {
    lastActivityTime = Date.now();
    playSfx("", "magic");
    showToast(formatTemplate(config.cpSkyFlockToast || "🦋 {user} summoned a magical flock across the sky!", { user: user || "Viewer" }));
    const prevSky = config.enableSkyVisitors;
    config.enableSkyVisitors = true;
    for (let i = 0; i < 7; i += 1) {
      setTimeout(() => {
        const saved = config.enableSkyVisitors;
        config.enableSkyVisitors = true;
        spawnSkyVisitor();
        config.enableSkyVisitors = saved;
      }, i * 240);
    }
    config.enableSkyVisitors = prevSky;
    spawnSparkles(mascotX + 18, "🦋");
    const bonus = Math.max(0, num(config.cpSkyFlockXp, 10));
    if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
  }

"""

    if "triggerDyePotionSpell" not in js:
        js = js.replace(anchor_cp_fn, ultimate_helpers + anchor_cp_fn, 1)

    # 6. Replace handleChannelPointRedemption body cleanly to support all 11 slots + Multi-ID Map + Debug ID + Stream Goal
    start_idx = js.index(anchor_cp_fn)
    end_marker = "  function maybeGreetFirstChatter(userData) {"
    end_idx = js.index(end_marker, start_idx)

    new_cp_handler = """  function handleChannelPointRedemption(rawRewardTitle, viewerName, userMessage, rewardId, bypassCooldown) {
    const idTrim = String(rewardId || "").trim();
    const titleRaw = String(rawRewardTitle || "").trim();
    if (idTrim) {
      lastSeenRewardId = idTrim;
      lastSeenRewardTitle = titleRaw || "Twitch Reward";
      if (config.cpDebugShowRewardId) {
        showToast(`🔑 Reward ID: ${idTrim}`);
      }
    }

    if (!config.enableChannelPoints && !bypassCooldown) return false;
    const now = Date.now();
    const cooldownMs = Math.max(0, num(config.cpCooldownSec, 4)) * 1000;
    if (!bypassCooldown && cooldownMs > 0 && now - lastCpTriggerAt < cooldownMs) return false;

    const who = String(viewerName || "Viewer").trim() || "Viewer";
    const titleLower = titleRaw.toLowerCase();
    const cleanMsg = String(userMessage || "").replace(/\\s+/g, " ").trim().slice(0, 80);
    const idLower = idTrim.toLowerCase();
    const mappedSlot = idLower && config.cpRewardIdMap ? (config.cpRewardIdMap[idLower] || "") : "";

    const matchesTitle = (configured) => Boolean(configured && titleLower && titleLower.includes(configured));
    const matchesSlot = (slotNames, configuredTitle) =>
      slotNames.includes(mappedSlot) || matchesTitle(configuredTitle);

    const recordSuccess = () => {
      lastCpTriggerAt = now;
      advanceStreamGoal("channelpoints", 1);
      return true;
    };

    // Slot 7: Witch's Spell Message (Twitch custom-reward-id OR map OR title)
    if (
      (config.cpMessageRewardId && idLower && idLower === config.cpMessageRewardId) ||
      matchesSlot(["message", "spell", "slot7"], config.cpMessageRewardName)
    ) {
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
      return recordSuccess();
    }

    // Slot 8: Mystery Dye / Color Potion Spell
    if (matchesSlot(["dye", "color", "potion", "slot8"], config.dyeRewardName)) {
      enqueueAlert(() => triggerDyePotionSpell(who, cleanMsg));
      return recordSuccess();
    }

    // Slot 9: 2x XP Harvest Frenzy
    if (matchesSlot(["frenzy", "2x", "boost", "slot9"], config.frenzyRewardName)) {
      enqueueAlert(() => triggerHarvestFrenzy(who));
      return recordSuccess();
    }

    // Slot 10: Tuck the Witch In (Cozy Nap)
    if (matchesSlot(["tuckin", "nap", "sleep", "slot10"], config.tuckInRewardName)) {
      enqueueAlert(() => triggerTuckInNap(who));
      return recordSuccess();
    }

    // Slot 11: Summon Sky Flock
    if (matchesSlot(["flock", "sky", "butterflies", "slot11"], config.skyFlockRewardName)) {
      enqueueAlert(() => triggerSkyFlockSpell(who));
      return recordSuccess();
    }

    // Slot 2: Village Dance Party
    if (matchesSlot(["dance", "slot2"], config.danceRewardName)) {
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
      return recordSuccess();
    }

    // Slot 3: Spawn Rare Rain
    if (matchesSlot(["rarerain", "rare", "slot3"], config.rareRainRewardName)) {
      const toastMsg = formatTemplate(config.cpRareRainToast || "🌟 {user} summoned {reward}!", {
        user: who,
        reward: titleRaw || config.rareRainRewardName,
      });
      enqueueAlert(() => {
        triggerEventAction("magic", Math.max(1, num(config.cpRareRainDrops, 6)), toastMsg, "rare");
        const bonus = Math.max(0, num(config.cpRareRainXp, 18));
        if (bonus > 0) awardXp(bonus, `+${bonus} ${config.xpLabel}`, mascotX + 28);
      });
      return recordSuccess();
    }

    // Slot 4: Feed / Treat the Witch
    if (matchesSlot(["feed", "treat", "slot4"], config.feedWitchRewardName)) {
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
      return recordSuccess();
    }

    // Slot 5: Village Weather / Sky Spell
    if (matchesSlot(["weather", "sky", "slot5"], config.weatherRewardName)) {
      enqueueAlert(() => {
        triggerTemporaryWeatherSpell(
          config.cpWeatherSpellMode,
          config.cpWeatherDurationSec,
          who,
          titleRaw || config.weatherRewardName
        );
      });
      return recordSuccess();
    }

    // Slot 6: Playful Prank / Chaos
    if (matchesSlot(["prank", "chaos", "bonk", "slot6"], config.prankRewardName)) {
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
      return recordSuccess();
    }

    // Slot 1: Harvest Rain (Primary Channel Point Reward)
    if (matchesSlot(["harvest", "rain", "slot1"], config.rewardName)) {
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
      return recordSuccess();
    }

    // Optional Catch-All Mode for ANY unmatched Channel Point redemption
    if (config.cpCatchAllEnabled && (titleRaw || idLower)) {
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
      return recordSuccess();
    }

    return false;
  }

"""
    js = js[:start_idx] + new_cp_handler + js[end_idx:]

    # 7. Parse new config fields
    cfg_anchor = '      cpCatchAllToast: str(f.cpCatchAllToast, "✨ {user} redeemed {reward}!"),'
    assert cfg_anchor in js, "cfg_anchor not found"
    if "dyeRewardName:" not in js:
        js = js.replace(
            cfg_anchor,
            cfg_anchor + """
      dyeRewardName: str(f.dyeRewardName, "Color Potion").toLowerCase(),
      cpDyeDurationSec: Math.max(15, num(f.cpDyeDurationSec, 90)),
      cpDyeXp: Math.max(0, num(f.cpDyeXp, 12)),
      cpDyeToast: str(f.cpDyeToast, "🎨 {user} brewed a {color} Dye Potion!"),
      frenzyRewardName: str(f.frenzyRewardName, "2x Harvest Frenzy").toLowerCase(),
      cpFrenzyDurationSec: Math.max(15, num(f.cpFrenzyDurationSec, 60)),
      cpFrenzyToast: str(f.cpFrenzyToast, "⚡ {user} activated 2x XP HARVEST FRENZY ({duration}s)!"),
      tuckInRewardName: str(f.tuckInRewardName, "Tuck the Witch In").toLowerCase(),
      cpTuckInXp: Math.max(0, num(f.cpTuckInXp, 8)),
      cpTuckInToast: str(f.cpTuckInToast, "🌙 {user} tucked the village in for a cozy nap..."),
      skyFlockRewardName: str(f.skyFlockRewardName, "Summon Sky Flock").toLowerCase(),
      cpSkyFlockXp: Math.max(0, num(f.cpSkyFlockXp, 10)),
      cpSkyFlockToast: str(f.cpSkyFlockToast, "🦋 {user} summoned a magical flock across the sky!"),
      cpRewardIdMap: parseRewardIdMap(f.cpRewardIdMap),
      lastRewardIdCommand: str(f.lastRewardIdCommand, "!lastrewardid").toLowerCase(),
      cpDebugShowRewardId: bool(f.cpDebugShowRewardId, false),""",
            1,
        )

    # 8. Update testChannelPoint button to cycle all 11 rewards
    old_test_samples = """          { title: config.cpMessageRewardName || "Witch's Spell Message", msg: "Cozy autumn vibes to the whole coven!" },
        ];"""
    assert old_test_samples in js, "old_test_samples not found"
    new_test_samples = """          { title: config.cpMessageRewardName || "Witch's Spell Message", msg: "Cozy autumn vibes to the whole coven!" },
          { title: config.dyeRewardName || "Color Potion", msg: "purple" },
          { title: config.frenzyRewardName || "2x Harvest Frenzy", msg: "" },
          { title: config.tuckInRewardName || "Tuck the Witch In", msg: "" },
          { title: config.skyFlockRewardName || "Summon Sky Flock", msg: "" },
        ];"""
    js = js.replace(old_test_samples, new_test_samples, 1)

    # 9. Add !lastrewardid mod command in message listener
    cmd_anchor = '      } else if (cmd === config.defineCommand && getUserRoles(event?.data).isMod) {'
    assert cmd_anchor in js, "cmd_anchor not found"
    if "lastRewardIdCommand" not in js[js.index(cmd_anchor) - 200 : js.index(cmd_anchor) + 200]:
        js = js.replace(
            cmd_anchor,
            """      } else if (cmd === config.lastRewardIdCommand && getUserRoles(event?.data).isMod) {
        if (lastSeenRewardId) {
          showToast(`🔑 Last Reward ID: ${lastSeenRewardId}`);
        } else {
          showToast("🔑 No Twitch Reward ID seen yet. Redeem a text-input reward first!");
        }
      } else if (cmd === config.defineCommand && getUserRoles(event?.data).isMod) {""",
            1,
        )

    with open(WIDGET_JS, "w", encoding="utf-8") as f:
        f.write(js)
    print(f"[OK] Updated widget.js ({len(js):,} bytes)")


def run_qa() -> None:
    res = subprocess.run(["node", "--check", WIDGET_JS], capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)
    print("[PASS] node --check")

    linter = "/working_dir/c_f1b3cc4894ee371b/skills/user/streamelements-widget-builder/scripts/lint_se_widget.py"
    sprites = "/working_dir/c_f1b3cc4894ee371b/autumn_herb_witch_village/02_Sprites"
    res = subprocess.run(["python3", "-B", linter, CODE_DIR, "--sprites-dir", sprites], capture_output=True, text=True)
    print(res.stdout, end="")
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)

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
fieldData.streamGoalType = "channelpoints";
fieldData.streamGoalTarget = 5;
fieldData.cpRewardIdMap = "uuid-dye-111=dye, uuid-frenzy-222=frenzy, uuid-flock-333=flock";
fieldData.cpDebugShowRewardId = true;

const listeners = {};
const toasts = [];
const bubbles = [];
const cssVars = {};
const storeSaved = [];

function makeEl(tag) {
  return {
    tagName: (tag || "div").toUpperCase(),
    className: "",
    textContent: "",
    innerHTML: "",
    src: "",
    style: { setProperty(k, v) { cssVars[k] = v; }, removeProperty() {}, display: "" },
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
      if (child.className === "toast-banner") toasts.push(child.textContent);
      if (child.className === "fx-shoutout-bubble") bubbles.push(child.textContent);
      return child;
    },
    replaceChildren() { this.children = []; },
    remove() {},
    setAttribute() {},
    removeAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    getBoundingClientRect() { return { width: 1280, height: 720 }; },
    querySelector() { return makeEl("div"); },
    querySelectorAll() { return []; },
  };
}

const byId = {};
const doc = {
  documentElement: { style: { setProperty(k, v) { cssVars[k] = v; } } },
  body: makeEl("body"),
  head: makeEl("head"),
  createElement(tag) { return makeEl(tag); },
  getElementById(id) {
    if (!byId[id]) byId[id] = makeEl("div");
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
    store: { get: async () => null, set: async (k, v) => { storeSaved.push(v); } },
    getOverlayStatus: () => ({ muted: false })
  }
};
ctx.window = ctx;
vm.runInNewContext(js, ctx);

ctx.dispatchEvent(new ctx.CustomEvent("onWidgetLoad", { detail: { fieldData, channel: { username: "tester" } } }));

function emit(listener, event) {
  ctx.dispatchEvent(new ctx.CustomEvent("onEventReceived", { detail: { listener, event } }));
}

// 1. Trigger Multi-ID Map: Dye Potion with viewer color keyword "emerald"
emit("message", { data: { displayName: "Luna", nick: "luna", text: "emerald please!", tags: { "custom-reward-id": "uuid-dye-111" }, badges: [] } });
// 2. Trigger Multi-ID Map: 2x XP Frenzy
emit("message", { data: { displayName: "Max", nick: "max", text: "go!", tags: { "custom-reward-id": "uuid-frenzy-222" }, badges: [] } });
// 3. Trigger Multi-ID Map: Sky Flock
emit("message", { data: { displayName: "Nova", nick: "nova", text: "fly!", tags: { "custom-reward-id": "uuid-flock-333" }, badges: [] } });
// 4. Trigger Tuck the Witch In via title
emit("redemption-latest", { item: "Tuck the Witch In", name: "CozyCat" });
// 5. Trigger Mod !lastrewardid command
emit("message", { data: { displayName: "ModWitch", nick: "modwitch", text: "!lastrewardid", badges: [{ type: "moderator" }], tags: { mod: "1" } } });
// 6. Trigger 5th redeem to verify Channel Points Stream Goal reaches 5/5!
emit("redemption-latest", { item: "Harvest Rain", name: "GoalFinisher" });

let flushed = 0;
while (timers.length && flushed < 250) {
  const t = timers.shift();
  // Skip long restore timers (>10s) so we inspect active Dye/Frenzy state
  if (t.ms >= 10000) continue;
  t.fn();
  flushed++;
}

console.log("[PASS] Channel Points Ultimate (v3.2) live Node VM QA passed!");
console.log("  Toasts:", toasts.length, toasts);
console.log("  Active --mascot-hue:", cssVars["--mascot-hue"], "| --mascot-sat:", cssVars["--mascot-sat"]);
console.log("  HUD Frenzy display:", byId["hud-frenzy"]?.style?.display);
console.log("  Last goalCurrent saved:", storeSaved.length ? storeSaved[storeSaved.length - 1].goalCurrent : 0);

if (cssVars["--mascot-hue"] !== "115deg") { console.error("Emerald dye hue mismatch!"); process.exit(1); }
if (byId["hud-frenzy"]?.style?.display !== "inline-flex") { console.error("HUD Frenzy badge not shown!"); process.exit(1); }
if (!toasts.some(t => t.includes("uuid-flock-333"))) { console.error("Missing !lastrewardid toast!"); process.exit(1); }
if (!toasts.some(t => t.includes("GOAL REACHED!"))) { console.error("Channel Points Stream Goal did not fire!"); process.exit(1); }
'''
    res = subprocess.run(["node", "-e", node_test], capture_output=True, text=True)
    print(res.stdout, end="")
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    upgrade_html()
    upgrade_css()
    upgrade_fields_json()
    upgrade_widget_js()
    run_qa()
