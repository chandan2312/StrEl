  function syncUnlocks() {
    const decorLevels = config.decorUnlockLevels;
    const decorSprites = [config.decor1, config.decor2, config.decor3, config.decor4, config.decor5, config.decor6];
    const decorFractions = getDecorFractions();
    const unlockedDecor = decorLevels.filter((lvl) => state.level >= lvl).length;

    if (unlockedDecor !== renderedDecorCount) {
      els.decorLayer.replaceChildren();
      const stageW = getStageWidth();
      for (let i = 0; i < unlockedDecor; i += 1) {
        const wrap = document.createElement("div");
        wrap.className = i === 3 ? "decor-item prop-pulse" : "decor-item";
        wrap.style.left = `${Math.round(stageW * decorFractions[i])}px`;
        if (decorSprites[i]) {
          const img = document.createElement("img");
          img.src = decorSprites[i];
          img.alt = "";
          img.style.animationDelay = `${(i * 0.45).toFixed(2)}s`;
          wrap.appendChild(img);
        } else {
          const fb = document.createElement("div");
          fb.className = "decor-fallback";
          wrap.appendChild(fb);
        }
        els.decorLayer.appendChild(wrap);
      }
      renderedDecorCount = unlockedDecor;
      renderPropGlows();
    }

    const compLevels = config.companionUnlockLevels;
    const compSprites = [config.companion1, config.companion2, config.companion3, config.companion4, config.companion5, config.companion6];
    const compIdleSprites = [config.companion1Idle, config.companion2Idle, config.companion3Idle, "", "", ""];
    const compMotions = [
      config.companion1Gait,
      config.companion2Gait,
      config.companion3Gait,
      config.companion4Gait,
      config.companion5Gait,
      config.companion6Gait,
    ];
    const baseSpeeds = [1.5, 1.7, 1.4, 2.6, 2.2, 2.4];
    const speedMult = config.companionSpeedMultiplier / 100;
    const unlockedComp = compLevels.filter((lvl) => state.level >= lvl).length;

    if (unlockedComp !== companions.length) {
      companions.forEach((c) => {
        clearTimeout(c.reactTimer);
        c.el.remove();
      });
      companions = [];
      const stageW = getStageWidth();
      const sPos = getEffectiveSanctuaryPos();
      const minX = sPos === "right" || sPos === "center" ? 42 : (stageW >= 800 ? 255 : 175);
      const maxW = sPos === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);
      for (let i = 0; i < unlockedComp; i += 1) {
        const el = document.createElement("div");
        el.className = `companion-wrap ${compMotions[i] || "motion-stroll"}`;
        const startX = Math.min(maxW, minX + i * 88);
        const dir = i % 2 === 0 ? 1 : -1;
        el.style.left = `${startX}px`;
        el.classList.toggle("facing-left", dir < 0);
        let imgEl = null;
        if (compSprites[i]) {
          imgEl = document.createElement("img");
          imgEl.src = compSprites[i];
          imgEl.alt = "";
          el.appendChild(imgEl);
        } else {
          const fb = document.createElement("div");
          fb.className = "companion-fallback";
          el.appendChild(fb);
        }
        const nameTag = document.createElement("div");
        nameTag.className = "comp-nametag";
        nameTag.style.display = "none";
        el.appendChild(nameTag);
        els.companionsLayer.appendChild(el);
        companions.push({
          el,
          img: imgEl,
          nameTag,
          walkUrl: compSprites[i] || "",
          idleUrl: compIdleSprites[i] || "",
          activeSrc: compSprites[i] || "",
          x: startX,
          dir,
          speed: (baseSpeeds[i] || 1.8) * speedMult,
          pauseTicks: 0,
          reactUntil: 0,
          reactTimer: null,
          greetCooldownUntil: 0,
          huddleTargetX: null,
          huddleUntil: 0,
        });
      }
      if (mascotState === "sleeping") setCompanionsSleeping(true);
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
      .replace(/^[\s@]+/, "")
      .replace(/[\r\n\t]+/g, " ")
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
      c.nameTag.textContent = fmt.replace(/\{name\}/g, n);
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
  }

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
  }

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
  }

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
  }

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
    recordHarvest(1);
    awardXp(bonusXp, `🏆 +${bonusXp} ${config.xpLabel}`, huntX);
    playSfx(config.upgradeSfx, "upgrade");
    spawnSparkles(huntX, "🏆");
    setMascotState("celebrating", 1200);
    triggerCompanionChorus("follow", 1050);
    showShoutoutBubble(`🏆 ${winner} caught it!`, huntX, 148);
    showToast(`🏆 ${winner} caught the Golden Harvest (+${bonusXp} ${config.xpLabel})!`);
    return true;
  }

  const VIBE_PRESETS = {
    "autumn-hearth": {
      label: "🐠 Sunlit Coral Reef",
      accentColor: "#d97742",
      hudBgColor: "#261f1c",
      hudTextColor: "#fbf4e9",
      bubbleBorderColor: "#e29d52",
      propGlowColor1: "#ff9e44",
      propGlowColor2: "#4ade80",
      weatherMode: "leaves",
      timeOfDayMood: "sunset",
    },
    "midnight-coven": {
      label: "🌊 Midnight Trench",
      accentColor: "#a855f7",
      hudBgColor: "#1b1428",
      hudTextColor: "#f5efff",
      bubbleBorderColor: "#c084fc",
      propGlowColor1: "#c084fc",
      propGlowColor2: "#38bdf8",
      weatherMode: "fireflies",
      timeOfDayMood: "night",
    },
    "rainy-apothecary": {
      label: "🌧️ Harbor Rain",
      accentColor: "#4d9078",
      hudBgColor: "#182422",
      hudTextColor: "#eefbf6",
      bubbleBorderColor: "#74c69d",
      propGlowColor1: "#fbbf24",
      propGlowColor2: "#5eead4",
      weatherMode: "rain",
      timeOfDayMood: "twilight",
    },
    "sakura-morning": {
      label: "🌸 Blossom Morning",
      accentColor: "#e879a0",
      hudBgColor: "#2b1c24",
      hudTextColor: "#fff4f8",
      bubbleBorderColor: "#f9a8d4",
      propGlowColor1: "#fda4af",
      propGlowColor2: "#fde047",
      weatherMode: "petals",
      timeOfDayMood: "day",
    },
    "winter-frost": {
      label: "❄️ Winter Frost",
      accentColor: "#38bdf8",
      hudBgColor: "#14202e",
      hudTextColor: "#f0f9ff",
      bubbleBorderColor: "#7dd3fc",
      propGlowColor1: "#93c5fd",
      propGlowColor2: "#e0f2fe",
      weatherMode: "snow",
      timeOfDayMood: "twilight",
    },
  };

  function applyVibePreset(presetKey, announce) {
    const preset = VIBE_PRESETS[presetKey];
    if (!preset) return false;
    config.accentColor = preset.accentColor;
    config.hudBgColor = preset.hudBgColor;
    config.hudTextColor = preset.hudTextColor;
    config.bubbleBorderColor = preset.bubbleBorderColor;
    config.propGlowColor1 = preset.propGlowColor1;
    config.propGlowColor2 = preset.propGlowColor2;
    config.weatherMode = preset.weatherMode;
    config.timeOfDay = preset.timeOfDayMood;
    config.timeOfDayMood = preset.timeOfDayMood;
    applyTheme();
    applyTimeOfDay(preset.timeOfDayMood);
    renderPropGlows();
    if (announce) {
      startAmbientLoops();
      showToast(`🎨 Vibe Preset: ${preset.label}`);
    }
    return true;
  }

  const PASSIVE_KEYWORD_RULES = [
    {
      mood: "hype",
      pattern: /\b(?:gg|ggs|hype|pog|poggers|lets\s+go|let's\s+go|w\s+stream)\b/i,
      state: "cheer",
      icon: "★",
      sfx: "sparkle",
      label: "Hype Cheer",
    },
    {
      mood: "love",
      pattern: /(?:<3|❤️|🧡|💛|💚|💙|💜|🤍|💖|💕|\b(?:love|cozy|wholesome|adorable|aww+)\b)/i,
      state: "hearts",
      icon: "♥",
      sfx: "chime",
      label: "Cozy Love",
    },
    {
      mood: "bye",
      pattern: /\b(?:gn|goodnight|good\s+night|bye|cya|nighty|see\s+ya)\b/i,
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

  function getLocalDateKey(tsMs) {
    const d = new Date(tsMs || Date.now());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseDateKeyToUtcDay(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!m) return null;
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  }

  function normalizeSupporterScores(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    const entries = Object.entries(raw)
      .filter(([k, v]) => typeof k === "string" && k.trim() && Number.isFinite(Number(v)) && Number(v) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 25);
    for (const [k, v] of entries) {
      out[k.trim().slice(0, 24)] = Math.round(Number(v));
    }
    return out;
  }

  function updateStreamStreakOnLoad() {
    const today = getLocalDateKey(Date.now());
    const prev = String(state.lastStreamDate || "");
    if (!prev) {
      state.lastStreamDate = today;
      state.streamStreakDays = Math.max(1, num(state.streamStreakDays, 1));
      saveState();
      return;
    }
    if (prev === today) return;
    const prevDay = parseDateKeyToUtcDay(prev);
    const todayDay = parseDateKeyToUtcDay(today);
    if (prevDay !== null && todayDay !== null) {
      const diff = todayDay - prevDay;
      if (diff === 1) {
        state.streamStreakDays = Math.max(1, num(state.streamStreakDays, 1)) + 1;
      } else if (diff > 1) {
        state.streamStreakDays = 1;
      }
    }
    state.lastStreamDate = today;
    saveState();
  }

  function recordHarvest(count) {
    state.totalHarvests = Math.max(0, num(state.totalHarvests, 0)) + Math.max(1, Math.round(count || 1));
  }

  function recordSupporterContribution(rawName, weight) {
    const clean = String(rawName || "").trim().slice(0, 24);
    if (!clean || /^(anonymous|viewer|patron)$/i.test(clean)) return;
    const pts = Math.max(1, Math.round(num(weight, 1)));
    const scores = normalizeSupporterScores(state.supporterScores);
    scores[clean] = (scores[clean] || 0) + pts;
    const capped = normalizeSupporterScores(scores);
    state.supporterScores = capped;
    const topEntry = Object.entries(capped)[0];
    if (topEntry) {
      state.topSupporter = topEntry[0];
      state.topSupporterScore = topEntry[1];
    }
    saveState();
  }

  function formatVillageStatsText() {
    const harvests = Math.max(0, num(state.totalHarvests, 0));
    const streak = Math.max(1, num(state.streamStreakDays, 1));
    const top = state.topSupporter ? state.topSupporter : "None yet";
    return `🌿 ${config.levelLabel} ${state.level} · ${harvests} Harvests · 🔥 ${streak}-Day Streak · 👑 Top Patron: ${top}`;
  }

  function showVillageStats() {
    showToast(formatVillageStatsText());
    spawnSparkles(mascotX, "🌿");
  }

  function renderHudAndBuilding(upgraded) {
    const xpNeeded = getXpPerLevel();
    const pct = Math.min(100, Math.round((state.xp / xpNeeded) * 100));
    els.hudLevel.textContent = `${config.levelLabel} ${state.level}`;
    els.hudXp.textContent = `${state.xp} / ${xpNeeded} ${config.xpLabel}`;
    els.xpFill.style.width = `${pct}%`;

    setSprite(els.buildingImg, els.buildingFallback, getBuildingUrl(state.tier), `${config.tierLabel} ${state.tier}`);
    if (upgraded && !config.lowGpuMode) {
      els.buildingSlot.classList.remove("upgrade-pop");
      void els.buildingSlot.offsetWidth;
      els.buildingSlot.classList.add("upgrade-pop");
    }
    syncUnlocks();
  }

  function applyMascotFacing(faceLeft) {
    mascotFacingLeft = Boolean(faceLeft);
    els.mascotWrap.classList.toggle("facing-left", mascotFacingLeft);
  }

  function setMascotState(nextState, durationMs) {
    clearTimeout(stateUnlockTimer);
    mascotState = nextState;
    els.mascotWrap.classList.remove(
      "state-idle", "state-walking", "state-harvest", "state-follow",
      "state-sub", "state-support", "state-raid", "state-levelup",
      "state-celebrating", "state-sleeping", "state-dance",
      "state-vspin", "state-hspin", "state-float", "state-zoomies", "state-teleport", "state-magic",
      "state-vortex", "state-giant", "state-hearts", "state-bubble", "state-blast", "state-balloon", "state-pressure", "state-firecracker", "state-fly-patrol", "state-fly-coven", "state-pet", "state-bonk", "state-hug", "state-peek", "state-wave", "state-cheer", "state-cry", "state-blush", "state-pout", "state-faint", "state-glitch",
      ...DANCE_STYLES
    );
    void els.mascotWrap.offsetWidth;
    els.mascotWrap.classList.add(`state-${nextState}`);
    els.mascotWrap.classList.toggle("facing-left", mascotFacingLeft);

    setCompanionsSleeping(nextState === "sleeping");

    const spriteMap = {
      idle: config.mascotIdle,
      walking: config.mascotWalk || config.mascotIdle,
      harvest: config.mascotHarvest || config.mascotHappy || config.mascotIdle,
      follow: config.mascotHappy || config.mascotIdle,
      sub: config.mascotHappy || config.mascotIdle,
      support: config.mascotSupport || config.mascotHappy || config.mascotIdle,
      raid: config.mascotRaid || config.mascotHappy || config.mascotIdle,
      levelup: config.mascotHappy || config.mascotIdle,
      celebrating: config.mascotHappy || config.mascotIdle,
      dance: config.mascotHappy || config.mascotIdle,
      vspin: config.mascotHappy || config.mascotIdle,
      hspin: config.mascotHappy || config.mascotIdle,
      float: config.mascotSupport || config.mascotHappy || config.mascotIdle,
      zoomies: config.mascotWalk || config.mascotHappy || config.mascotIdle,
      teleport: config.mascotSupport || config.mascotHappy || config.mascotIdle,
      magic: config.mascotSupport || config.mascotHappy || config.mascotIdle,
      vortex: config.mascotSupport || config.mascotHappy || config.mascotIdle,
      giant: config.mascotHappy || config.mascotIdle,
      hearts: config.mascotHappy || config.mascotIdle,
      bubble: config.mascotSupport || config.mascotIdle,
      blast: config.mascotHappy || config.mascotIdle,
      balloon: config.mascotHappy || config.mascotIdle,
      pressure: config.mascotHappy || config.mascotIdle,
      firecracker: config.mascotHappy || config.mascotIdle,
      "fly-patrol": config.mascotRaid || config.mascotHappy || config.mascotIdle,
      "fly-coven": config.mascotRaid || config.mascotHappy || config.mascotIdle,
      pet: config.mascotHappy || config.mascotIdle,
      bonk: config.mascotSleep || config.mascotIdle,
      hug: config.mascotHappy || config.mascotIdle,
      peek: config.mascotIdle,
      wave: config.mascotHappy || config.mascotIdle,
      cheer: config.mascotHappy || config.mascotIdle,
      cry: config.mascotSleep || config.mascotIdle,
      blush: config.mascotHappy || config.mascotIdle,
      pout: config.mascotIdle,
      faint: config.mascotSleep || config.mascotIdle,
      glitch: config.mascotHappy || config.mascotIdle,
      sleeping: config.mascotSleep || config.mascotIdle,
    };
    setSprite(els.mascotImg, els.mascotFallback, spriteMap[nextState] || config.mascotIdle);

    if (durationMs && durationMs > 0) {
      stateUnlockTimer = setTimeout(() => {
        if (mascotState === nextState) setMascotState("idle");
      }, durationMs);
    }
  }

  function getAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.06) * 1.4));
    }
    noiseBuffer = buf;
    return buf;
  }

  function getEffectiveVolume(layerPct) {
    if (config.muteAudio || config.masterVolume <= 0 || layerPct <= 0) return 0;
    return Math.max(0, Math.min(1, (config.masterVolume / 100) * (layerPct / 100)));
  }

  function getSoundPalette() {
    const theme = config.soundTheme || "cozy";
    if (theme === "retro") return { wave: "square", sub: "triangle", mult: 1.0, filterHz: 3200 };
    if (theme === "kawaii") return { wave: "sine", sub: "triangle", mult: 1.24, filterHz: 5200 };
    if (theme === "cyber") return { wave: "sawtooth", sub: "square", mult: 0.92, filterHz: 2600 };
    return { wave: "triangle", sub: "sine", mult: 1.0, filterHz: 3800 };
  }

  function playTone(ctx, opts) {
    const now = ctx.currentTime + (opts.delay || 0);
    const dur = Math.max(0.03, opts.dur || 0.16);
    const vol = Math.max(0.001, (opts.vol || 0.14));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterHz || 3800, now);

    osc.type = opts.wave || "triangle";
    const startFreq = Math.max(40, opts.freq || 440);
    osc.frequency.setValueAtTime(startFreq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + dur);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => {
      try { osc.disconnect(); filter.disconnect(); gain.disconnect(); } catch {}
    };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoiseBurst(ctx, opts) {
    const now = ctx.currentTime + (opts.delay || 0);
    const dur = Math.max(0.03, opts.dur || 0.14);
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || "bandpass";
    filter.frequency.setValueAtTime(opts.freq || 1200, now);
    filter.Q.setValueAtTime(opts.q || 1.2, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, opts.vol || 0.12), now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      try { src.disconnect(); filter.disconnect(); gain.disconnect(); } catch {}
    };
    src.start(now, Math.random() * 0.8, dur + 0.02);
  }

  function playSynthSfx(kind) {
    if (!config.enableBuiltInAudio) return;
    const interactiveKinds = new Set(["pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
    if (interactiveKinds.has(kind) && !config.enableInteractiveSfx) return;
    if (kind === "greet" && !config.enableAmbientChimes) return;

    const v = getEffectiveVolume(config.sfxVolume);
    if (v <= 0) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const p = getSoundPalette();
    const m = p.mult;
    const base = v * (config.soundTheme === "retro" ? 0.11 : 0.16);

    switch (kind) {
      case "upgrade":
      case "levelup":
        [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: p.wave, filterHz: p.filterHz, delay: i * 0.075, dur: 0.24, vol: base * 1.05 });
        });
        break;
      case "dance":
        [523.25, 659.25, 783.99, 659.25, 880].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: p.wave, filterHz: p.filterHz, delay: i * 0.09, dur: 0.16, vol: base * 0.9 });
        });
        break;
      case "pet":
        playTone(ctx, { freq: 587.33 * m, endFreq: 783.99 * m, wave: "sine", delay: 0, dur: 0.16, vol: base * 0.85 });
        playTone(ctx, { freq: 783.99 * m, endFreq: 987.77 * m, wave: "sine", delay: 0.11, dur: 0.2, vol: base * 0.8 });
        break;
      case "bonk":
        playTone(ctx, { freq: 380 * m, endFreq: 125 * m, wave: "triangle", filterHz: 1800, delay: 0, dur: 0.16, vol: base * 1.35 });
        playNoiseBurst(ctx, { freq: 650, q: 2.2, dur: 0.06, vol: base * 0.55 });
        break;
      case "hug":
        [523.25, 659.25, 783.99, 987.77].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: "sine", delay: i * 0.04, dur: 0.42, vol: base * 0.65 });
        });
        break;
      case "peek":
        playTone(ctx, { freq: 330 * m, endFreq: 660 * m, wave: p.sub, delay: 0, dur: 0.14, vol: base * 0.85 });
        playTone(ctx, { freq: 740 * m, wave: p.sub, delay: 0.13, dur: 0.1, vol: base * 0.7 });
        break;
      case "wave":
        playTone(ctx, { freq: 659.25 * m, wave: p.wave, delay: 0, dur: 0.12, vol: base * 0.85 });
        playTone(ctx, { freq: 880 * m, wave: p.wave, delay: 0.11, dur: 0.18, vol: base * 0.9 });
        break;
      case "cheer":
        [523.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: p.wave, delay: i * 0.065, dur: 0.2, vol: base * 0.95 });
        });
        break;
      case "cry":
        [587.33, 554.37, 523.25, 440].forEach((f, i) => {
          playTone(ctx, { freq: f * m, endFreq: f * m * 0.92, wave: "sine", delay: i * 0.13, dur: 0.18, vol: base * 0.75 });
        });
        break;
      case "blush":
        [783.99, 880, 1046.5, 1174.66].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: "sine", delay: i * 0.055, dur: 0.18, vol: base * 0.65 });
        });
        break;
      case "pout":
        playTone(ctx, { freq: 230 * m, endFreq: 175 * m, wave: "sawtooth", filterHz: 900, delay: 0, dur: 0.13, vol: base * 0.75 });
        playTone(ctx, { freq: 210 * m, endFreq: 150 * m, wave: "sawtooth", filterHz: 850, delay: 0.14, dur: 0.15, vol: base * 0.75 });
        break;
      case "faint":
        playTone(ctx, { freq: 760 * m, endFreq: 180 * m, wave: "sine", delay: 0, dur: 0.42, vol: base * 0.9 });
        playTone(ctx, { freq: 110, endFreq: 48, wave: "triangle", filterHz: 400, delay: 0.4, dur: 0.16, vol: base * 1.1 });
        break;
      case "glitch":
        playNoiseBurst(ctx, { freq: 2400, q: 1.5, delay: 0, dur: 0.12, vol: base * 0.95 });
        playNoiseBurst(ctx, { freq: 3600, q: 2.0, delay: 0.22, dur: 0.1, vol: base * 0.85 });
        [680, 290, 920, 340, 1180, 220].forEach((f, i) => {
          playTone(ctx, { freq: f, wave: "square", filterHz: 3200, delay: i * 0.06, dur: 0.055, vol: base * 0.7 });
        });
        break;
      case "magic":
      case "vortex":
      case "teleport":
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: "sine", delay: i * 0.05, dur: 0.22, vol: base * 0.75 });
        });
        playNoiseBurst(ctx, { freq: 1800, q: 1.4, delay: 0.04, dur: 0.22, vol: base * 0.4 });
        break;
      case "bubble":
        playTone(ctx, { freq: 290 * m, endFreq: 680 * m, wave: "sine", delay: 0, dur: 0.18, vol: base * 0.85 });
        playTone(ctx, { freq: 920 * m, endFreq: 1320 * m, wave: "sine", delay: 0.24, dur: 0.07, vol: base * 0.95 });
        break;
      case "blast":
      case "pressure":
        playTone(ctx, { freq: 165, endFreq: 44, wave: "triangle", filterHz: 600, delay: 0, dur: 0.28, vol: base * 1.35 });
        playNoiseBurst(ctx, { freq: 900, q: 0.9, delay: 0.02, dur: 0.24, vol: base * 0.85 });
        break;
      case "balloon":
        playTone(ctx, { freq: 360 * m, endFreq: 560 * m, wave: "triangle", delay: 0, dur: 0.14, vol: base * 0.7 });
        playNoiseBurst(ctx, { freq: 2200, q: 1.8, delay: 0.18, dur: 0.08, vol: base * 1.0 });
        break;
      case "fireworks":
      case "firecracker":
        [0, 0.16, 0.34].forEach((d, idx) => {
          playNoiseBurst(ctx, { freq: 1800 + idx * 500, q: 1.6, delay: d, dur: 0.11, vol: base * 0.85 });
          playTone(ctx, { freq: (880 + idx * 180) * m, wave: "sine", delay: d + 0.04, dur: 0.18, vol: base * 0.7 });
        });
        break;
      case "meteor":
      case "fly":
        playNoiseBurst(ctx, { freq: 1400, q: 1.1, delay: 0, dur: 0.32, vol: base * 0.55 });
        playTone(ctx, { freq: 1046.5 * m, endFreq: 659.25 * m, wave: "sine", delay: 0.05, dur: 0.28, vol: base * 0.75 });
        break;
      case "giant":
        playTone(ctx, { freq: 135 * m, endFreq: 340 * m, wave: p.wave, filterHz: 1400, delay: 0, dur: 0.34, vol: base * 1.15 });
        break;
      case "hearts":
        [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => {
          playTone(ctx, { freq: f * m, wave: "sine", delay: i * 0.07, dur: 0.24, vol: base * 0.75 });
        });
        break;
      case "greet":
        playTone(ctx, { freq: 783.99 * m, wave: "sine", delay: 0, dur: 0.12, vol: base * 0.45 });
        playTone(ctx, { freq: 987.77 * m, wave: "sine", delay: 0.09, dur: 0.14, vol: base * 0.4 });
        break;
      case "collect":
      default:
        playTone(ctx, { freq: 659.25 * m, wave: p.wave, filterHz: p.filterHz, delay: 0, dur: 0.1, vol: base * 0.8 });
        playTone(ctx, { freq: 880 * m, wave: p.wave, filterHz: p.filterHz, delay: 0.065, dur: 0.15, vol: base * 0.85 });
        break;
    }
  }

  function getTargetAmbientVolume() {
    if (config.muteAudio || config.masterVolume <= 0) return 0;
    let vol = getEffectiveVolume(config.ambientVolume);
    if (mascotState === "sleeping" && config.quietOnAfkSleep) vol *= 0.4;
    if (ambientDucked && config.duckAmbientDuringSfx) vol *= 0.3;
    return Math.max(0, Math.min(1, vol));
  }

  function fadeAmbientTo(targetVol, durationMs, onDone) {
    clearInterval(ambientFadeTimer);
    const safeTarget = Math.max(0, Math.min(1, targetVol));
    const startVol = Number.isFinite(ambientAudioEl.volume) ? ambientAudioEl.volume : 0;
    const steps = Math.max(1, Math.round((durationMs || 500) / 40));
    let step = 0;
    ambientFadeTimer = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      try {
        ambientAudioEl.volume = Math.max(0, Math.min(1, startVol + (safeTarget - startVol) * t));
      } catch {}
      if (t >= 1) {
        clearInterval(ambientFadeTimer);
        ambientFadeTimer = null;
        if (typeof onDone === "function") onDone();
      }
    }, 40);
  }

  function syncAmbientVolumeTarget() {
    if (!ambientAudioEl.paused) {
      fadeAmbientTo(getTargetAmbientVolume(), 480);
    }
  }

  function duckAmbientTemporarily(holdMs) {
    if (!config.duckAmbientDuringSfx || ambientAudioEl.paused) return;
    ambientDucked = true;
    fadeAmbientTo(getTargetAmbientVolume(), 180);
    clearTimeout(ambientDuckTimer);
    ambientDuckTimer = setTimeout(() => {
      ambientDucked = false;
      syncAmbientVolumeTarget();
    }, holdMs || 1800);
  }

  function stopAmbientAudio(immediate) {
    clearInterval(ambientTickTimer);
    clearTimeout(ambientDuckTimer);
    ambientTickTimer = null;
    ambientDucked = false;
    ambientNodes.forEach((n) => {
      try { if (typeof n.stop === "function") n.stop(); } catch {}
      try { n.disconnect(); } catch {}
    });
    ambientNodes = [];
    activeAmbientKind = "off";
    if (immediate || ambientAudioEl.paused) {
      clearInterval(ambientFadeTimer);
      try {
        ambientAudioEl.pause();
        ambientAudioEl.currentTime = 0;
      } catch {}
    } else {
      fadeAmbientTo(0, 360, () => {
        if (activeAmbientKind === "off") {
          try {
            ambientAudioEl.pause();
            ambientAudioEl.currentTime = 0;
          } catch {}
        }
      });
    }
  }

  function resolveAmbientKind() {
    const mode = config.ambientSoundMode || "off";
    if (mode === "off") return "off";
    if (mode !== "auto") return mode;
    if (config.weatherMode === "rain") return "rain";
    if (currentTod === "night" || currentTod === "twilight") return "night";
    if (currentTod === "sunset" || config.weatherMode === "snow") return "hearth";
    return "forest";
  }

  function getAmbientUrl(kind) {
    const def = typeof EMBEDDED_DEFAULT_SFX === "object" ? EMBEDDED_DEFAULT_SFX : {};
    if (kind === "hearth") return config.ambientHearthSfx || def.ambientHearthSfx || "";
    if (kind === "rain") return config.ambientRainSfx || def.ambientRainSfx || "";
    if (kind === "forest") return config.ambientForestSfx || def.ambientForestSfx || "";
    if (kind === "night") return config.ambientNightSfx || def.ambientNightSfx || "";
    return "";
  }

  function syncAmbientAudio() {
    const targetVol = getTargetAmbientVolume();
    const kind = targetVol > 0 ? resolveAmbientKind() : "off";
    const fileUrl = getAmbientUrl(kind);
    if (kind === activeAmbientKind && (kind === "off" || ambientNodes.length > 0 || !ambientAudioEl.paused)) {
      if (!ambientAudioEl.paused) fadeAmbientTo(targetVol, 420);
      return;
    }
    stopAmbientAudio(kind !== "off");
    if (kind === "off") return;

    if (fileUrl) {
      activeAmbientKind = kind;
      try {
        if (ambientAudioEl.src !== fileUrl) ambientAudioEl.src = fileUrl;
        ambientAudioEl.volume = 0;
        const playPromise = ambientAudioEl.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise.then(() => fadeAmbientTo(targetVol, 650)).catch(() => {});
        } else {
          fadeAmbientTo(targetVol, 650);
        }
      } catch {}
      return;
    }
    if (!config.enableBuiltInAudio) return;

    const ctx = getAudioCtx();
    if (!ctx) return;
    activeAmbientKind = kind;

    const master = ctx.createGain();
    master.gain.setValueAtTime(vol * 0.18, ctx.currentTime);
    master.connect(ctx.destination);
    ambientNodes.push(master);

    if (kind === "hearth" || kind === "rain" || kind === "forest" || kind === "night") {
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      if (kind === "rain") {
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(950, ctx.currentTime);
        filter.Q.setValueAtTime(0.65, ctx.currentTime);
      } else if (kind === "hearth") {
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(210, ctx.currentTime);
      } else if (kind === "night") {
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(260, ctx.currentTime);
      } else {
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(420, ctx.currentTime);
      }
      const bedGain = ctx.createGain();
      bedGain.gain.setValueAtTime(kind === "rain" ? 0.55 : kind === "hearth" ? 0.42 : 0.24, ctx.currentTime);
      src.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(master);
      src.start();
      ambientNodes.push(src, filter, bedGain);
    } else if (kind === "lofi") {
      [261.63, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        g.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.connect(g);
        g.connect(master);
        osc.start();
        ambientNodes.push(osc, g);
      });
    }

    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    ambientTickTimer = setInterval(() => {
      if (activeAmbientKind !== kind || ctx.state !== "running") return;
      const curVol = getEffectiveVolume(config.ambientVolume);
      if (curVol <= 0) return;
      if (kind === "hearth" && Math.random() < 0.7) {
        playNoiseBurst(ctx, { freq: 2400 + Math.random() * 1400, q: 3.5, dur: 0.035, vol: curVol * 0.08 });
      } else if (kind === "forest" && Math.random() < 0.42) {
        const note = pentatonic[Math.floor(Math.random() * pentatonic.length)];
        playTone(ctx, { freq: note, wave: "sine", dur: 0.55, vol: curVol * 0.055 });
      } else if (kind === "night" && Math.random() < 0.55) {
        [0, 0.075, 0.15].forEach((d) => {
          playTone(ctx, { freq: 4150, wave: "sine", filterHz: 5200, delay: d, dur: 0.04, vol: curVol * 0.025 });
        });
      } else if (kind === "lofi" && Math.random() < 0.45) {
        const note = pentatonic[Math.floor(Math.random() * pentatonic.length)] * 2;
        playTone(ctx, { freq: note, wave: "sine", dur: 0.35, vol: curVol * 0.04 });
      }
    }, 1800);
  }

  function unlockAudioOnGesture() {
    const ctx = getAudioCtx();
    if (ctx && config.ambientSoundMode && config.ambientSoundMode !== "off") {
      syncAmbientAudio();
    }
  }
  window.addEventListener("pointerdown", unlockAudioOnGesture, { passive: true });
  window.addEventListener("keydown", unlockAudioOnGesture, { passive: true });

  function resolveSlotAudio(slotKey) {
    const def = typeof EMBEDDED_DEFAULT_SFX === "object" ? EMBEDDED_DEFAULT_SFX : {};
    return config[slotKey] || def[slotKey] || "";
  }

  function resolveCustomSfxUrl(explicitUrl, kind) {
    const pick = (primary, fallback) => resolveSlotAudio(primary) || (fallback ? resolveSlotAudio(fallback) : "");
    const map = {
      collect: pick("collectSfx"),
      upgrade: pick("upgradeSfx"),
      levelup: pick("upgradeSfx"),
      cheer: pick("upgradeSfx"),
      bonk: pick("bonkSfx"),
      pet: pick("petSfx"),
      hug: pick("hugSfx"),
      hearts: pick("hugSfx", "petSfx"),
      bubble: pick("bubbleSfx"),
      balloon: pick("bubbleSfx"),
      fireworks: pick("fireworksSfx"),
      firecracker: pick("fireworksSfx"),
      blast: pick("fireworksSfx"),
      pressure: pick("fireworksSfx"),
      magic: pick("magicSfx"),
      vortex: pick("magicSfx"),
      teleport: pick("magicSfx"),
      meteor: pick("magicSfx"),
      fly: pick("magicSfx"),
      glitch: pick("glitchSfx"),
      faint: pick("faintSfx"),
      cry: pick("faintSfx"),
      pout: pick("bonkSfx", "faintSfx"),
      dance: pick("danceSfx"),
      wave: pick("petSfx", "collectSfx"),
      peek: pick("bubbleSfx", "collectSfx"),
      blush: pick("petSfx", "collectSfx"),
      giant: pick("danceSfx", "upgradeSfx"),
      greet: pick("petSfx", "collectSfx"),
      tsunami: pick("fireworksSfx"),
      breach: pick("bonkSfx", "bubbleSfx"),
      dive: pick("faintSfx"),
      swell: pick("magicSfx"),
      rain: pick("petSfx", "bubbleSfx"),
      predator: pick("faintSfx", "fireworksSfx"),
      whirlpool: pick("magicSfx"),
      geyser: pick("fireworksSfx", "bubbleSfx"),
      jellyfish: pick("upgradeSfx", "hugSfx"),
      sonar: pick("glitchSfx"),
      zap: pick("glitchSfx"),
      puff: pick("bubbleSfx"),
      ink: pick("magicSfx", "bubbleSfx"),
    };
    if (kind === "preview") return explicitUrl || "";
    return map[kind] || explicitUrl || "";
  }

  function toggleSlotPreview(slotKey) {
    const slotUrl = resolveSlotAudio(slotKey);
    if (!slotUrl) return;
    if (activePreviewSlot === slotKey && !previewAudioEl.paused) {
      previewAudioEl.pause();
      previewAudioEl.currentTime = 0;
      activePreviewSlot = "";
      return;
    }
    try {
      previewAudioEl.pause();
      previewAudioEl.src = slotUrl;
      previewAudioEl.volume = Math.max(0.15, getEffectiveVolume(config.sfxVolume || 80));
      previewAudioEl.currentTime = 0;
      activePreviewSlot = slotKey;
      previewAudioEl.onended = () => { activePreviewSlot = ""; };
      previewAudioEl.play().catch(() => {});
    } catch {}
  }

  function countActiveSfxPlayers() {
    let active = 0;
    for (let i = 0; i < sfxPool.length; i += 1) {
      const p = sfxPool[i];
      if (!p.paused && !p.ended && p.currentTime > 0) active += 1;
    }
    return active;
  }

  async function playSfx(url, kind, bypassCooldown) {
    if (config.muteAudio || config.masterVolume <= 0) return;
    const k = kind || "collect";
    const interactiveKinds = new Set(["pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
    const levelKinds = new Set(["upgrade", "levelup"]);
    const harvestKinds = new Set(["collect"]);
    const bigDuckKinds = new Set(["upgrade", "levelup", "fireworks", "dance", "blast", "meteor", "giant"]);
    if (!bypassCooldown) {
      if (interactiveKinds.has(k) && !config.enableInteractiveSfx) return;
      if (levelKinds.has(k) && !config.enableLevelUpSfx) return;
      if (harvestKinds.has(k) && !config.enableHarvestSfx) return;
      if (k === "greet" && (!config.enableAmbientChimes || (mascotState === "sleeping" && config.quietOnAfkSleep))) return;
      if (!interactiveKinds.has(k) && !levelKinds.has(k) && !harvestKinds.has(k) && k !== "greet" && !config.enableAlertSfx) return;
    }

    const now = Date.now();
    const isPriority = Boolean(bypassCooldown) || k === "upgrade" || k === "levelup";

    if (!isPriority) {
      if (k === "greet") {
        const chimeCd = Math.max(10, num(config.ambientChimeCooldownSec, 28)) * 1000;
        if (now - lastAmbientChimeAt < chimeCd) return;
        if (Math.random() > 0.4) return;
        lastAmbientChimeAt = now;
      } else {
        const globalCd = Math.max(300, num(config.sfxCooldownMs, 1500));
        const sameCd = Math.max(500, num(config.sameSfxCooldownMs, 3500));
        if (now - lastAnySfxAt < globalCd) return;
        if (now - (lastKindSfxAt[k] || 0) < sameCd) return;
        if (countActiveSfxPlayers() >= MAX_CONCURRENT_SFX) return;
        lastAnySfxAt = now;
        lastKindSfxAt[k] = now;
      }
    }

    try {
      if (window.SE_API?.getOverlayStatus) {
        const status = await SE_API.getOverlayStatus();
        if (status?.muted) return;
      }
      const chosenUrl = resolveCustomSfxUrl(url, k);
      if (chosenUrl) {
        let baseVol = getEffectiveVolume(k === "greet" ? Math.round(config.sfxVolume * 0.32) : config.sfxVolume);
        if (baseVol <= 0) return;
        const player = sfxPool[sfxPoolIdx++ % sfxPool.length];
        player.src = chosenUrl;
        const vary = config.naturalPitchVariation && !isPriority && k !== "dance";
        if (vary) {
          const rate = 0.95 + Math.random() * 0.1;
          player.playbackRate = rate;
          if ("preservesPitch" in player) player.preservesPitch = false;
          if ("mozPreservesPitch" in player) player.mozPreservesPitch = false;
          if ("webkitPreservesPitch" in player) player.webkitPreservesPitch = false;
          baseVol = Math.max(0.02, Math.min(1, baseVol * (0.93 + Math.random() * 0.1)));
        } else {
          player.playbackRate = 1.0;
        }
        player.volume = baseVol;
        player.currentTime = 0;
        await player.play();
        return;
      }
      playSynthSfx(k);
    } catch {
      // Ignore browser autoplay restrictions silently
    }
  }

  window.AquaAudio = {
    play(kind, bypass = true) {
      unlockAudioOnGesture();
      return playSfx("", kind, bypass);
    },
    unlock: unlockAudioOnGesture,
    toggleSlot: toggleSlotPreview,
  };

  function saveState() {
    if (!window.SE_API?.store?.set) return;
    SE_API.store.set(STORE_KEY, {
      xp: state.xp,
      level: state.level,
      tier: state.tier,
      goalCurrent: state.goalCurrent,
      goalTarget: state.goalTarget,
      companionNames: normalizeCompanionNames(state.companionNames),
      totalHarvests: Math.max(0, num(state.totalHarvests, 0)),
      topSupporter: String(state.topSupporter || "").slice(0, 24),
      topSupporterScore: Math.max(0, num(state.topSupporterScore, 0)),
      supporterScores: normalizeSupporterScores(state.supporterScores),
      streamStreakDays: Math.max(1, num(state.streamStreakDays, 1)),
      lastStreamDate: String(state.lastStreamDate || ""),
      layoutOverrides: normalizeLayoutOverrides(state.layoutOverrides),
    });
  }

