  function normalizeLayoutOverrides(raw) {
    const cleanPoint = (p) => {
      if (!p || typeof p !== "object") return null;
      const x = Number(p.x);
      const y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x: Math.round(x), y: Math.round(y) };
    };
    if (!raw || typeof raw !== "object") return { building: null, hud: null, toast: null };
    return {
      building: cleanPoint(raw.building),
      hud: cleanPoint(raw.hud),
      toast: cleanPoint(raw.toast),
    };
  }

  function applyLayoutOverrides() {
    const ov = normalizeLayoutOverrides(state.layoutOverrides);
    state.layoutOverrides = ov;
    const rootStyle = document.documentElement.style;

    if (els.buildingSlot) {
      els.buildingSlot.dataset.dragLabel = ov.building
        ? `🏛 Town Hall (${ov.building.x}, ${ov.building.y})`
        : "🏛 Town Hall (Drag)";
      if (ov.building) {
        els.buildingSlot.style.left = `${ov.building.x}px`;
        els.buildingSlot.style.right = "auto";
        els.buildingSlot.style.bottom = `${ov.building.y}px`;
        els.buildingSlot.style.transformOrigin = "bottom left";
      } else {
        els.buildingSlot.style.left = "";
        els.buildingSlot.style.right = "";
        els.buildingSlot.style.bottom = "";
        els.buildingSlot.style.transformOrigin = "";
      }
    }

    if (els.hudWrap) {
      els.hudWrap.dataset.dragLabel = ov.hud
        ? `📊 XP Bar (${ov.hud.x}, ${ov.hud.y})`
        : "📊 Level & XP Bar (Drag)";
      if (ov.hud) {
        els.hudWrap.style.left = `${ov.hud.x}px`;
        els.hudWrap.style.top = `${ov.hud.y}px`;
        els.hudWrap.style.right = "auto";
        els.hudWrap.style.bottom = "auto";
        els.hudWrap.style.marginInline = "0";
      } else {
        els.hudWrap.style.left = "";
        els.hudWrap.style.top = "";
        els.hudWrap.style.right = "";
        els.hudWrap.style.bottom = "";
        els.hudWrap.style.marginInline = "";
      }
    }

    if (ov.toast) {
      rootStyle.setProperty("--toast-custom-x", `${ov.toast.x}px`);
      rootStyle.setProperty("--toast-custom-y", `${ov.toast.y}px`);
      if (els.toastDragAnchor) {
        els.toastDragAnchor.style.left = `${ov.toast.x}px`;
        els.toastDragAnchor.style.top = `${ov.toast.y}px`;
        els.toastDragAnchor.style.right = "auto";
        els.toastDragAnchor.style.bottom = "auto";
        els.toastDragAnchor.dataset.dragLabel = `🔔 Toast (${ov.toast.x}, ${ov.toast.y})`;
      }
    } else {
      rootStyle.removeProperty("--toast-custom-x");
      rootStyle.removeProperty("--toast-custom-y");
      if (els.toastDragAnchor) {
        els.toastDragAnchor.style.left = "16px";
        els.toastDragAnchor.style.top = "16px";
        els.toastDragAnchor.style.right = "auto";
        els.toastDragAnchor.style.bottom = "auto";
        els.toastDragAnchor.dataset.dragLabel = "🔔 Toast Corner (Drag)";
      }
    }
  }

  function resetDraggedLayout(announce) {
    state.layoutOverrides = { building: null, hud: null, toast: null };
    applyLayoutOverrides();
    renderPropGlows();
    saveState();
    if (announce) showToast("Dragged layout reset to default!", "milestone");
  }

  let dragHandlersBound = false;
  function bindDragHandlers() {
    if (dragHandlersBound) return;
    dragHandlersBound = true;

    const makeDraggable = (el, key, mode) => {
      if (!el || typeof el.addEventListener !== "function") return;
      let dragging = false;
      let startClientX = 0;
      let startClientY = 0;
      let originX = 0;
      let originY = 0;

      const getElPos = () => {
        const stageW = getStageWidth();
        const stageH = (els.root && els.root.clientHeight > 0) ? els.root.clientHeight : 360;
        const ov = state.layoutOverrides && state.layoutOverrides[key];
        if (ov && Number.isFinite(ov.x) && Number.isFinite(ov.y)) return { x: ov.x, y: ov.y };
        if (el.getBoundingClientRect && els.root && els.root.getBoundingClientRect) {
          const r = el.getBoundingClientRect();
          const p = els.root.getBoundingClientRect();
          const scale = Math.max(0.25, (config.widgetScale || 100) / 100);
          const leftPx = Math.round((r.left - p.left) / scale);
          if (mode === "bottom") {
            const bottomPx = Math.max(0, Math.round((p.bottom - r.bottom) / scale));
            return { x: leftPx, y: bottomPx };
          }
          const topPx = Math.round((r.top - p.top) / scale);
          return { x: leftPx, y: topPx };
        }
        return mode === "bottom" ? { x: 8, y: 0 } : { x: 16, y: 16 };
      };

      const commitPos = (nx, ny) => {
        const stageW = getStageWidth();
        const stageH = (els.root && els.root.clientHeight > 0) ? els.root.clientHeight : 360;
        const elW = Math.min(stageW - 20, el.offsetWidth || (key === "building" ? 184 : 220));
        const elH = Math.min(stageH - 20, el.offsetHeight || (key === "building" ? 195 : 44));
        const clampedX = Math.max(0, Math.min(Math.max(0, stageW - elW), Math.round(nx)));
        let clampedY = Math.max(0, Math.min(Math.max(0, stageH - elH), Math.round(ny)));
        if (mode === "bottom" && clampedY <= 14) clampedY = 0; // Snap Town Hall cleanly to floor
        state.layoutOverrides = normalizeLayoutOverrides(state.layoutOverrides);
        state.layoutOverrides[key] = { x: clampedX, y: clampedY };
        applyLayoutOverrides();
        if (key === "building") renderPropGlows();
      };

      el.addEventListener("pointerdown", (e) => {
        if (!config.enableDragMode) return;
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        startClientX = e.clientX;
        startClientY = e.clientY;
        const pos = getElPos();
        originX = pos.x;
        originY = pos.y;
        el.classList.add("is-dragging");
        if (typeof el.setPointerCapture === "function" && e.pointerId !== undefined) {
          try { el.setPointerCapture(e.pointerId); } catch {}
        }
      });

      el.addEventListener("pointermove", (e) => {
        if (!dragging || !config.enableDragMode) return;
        e.preventDefault();
        const scale = Math.max(0.25, (config.widgetScale || 100) / 100);
        const dx = (e.clientX - startClientX) / scale;
        const dy = (e.clientY - startClientY) / scale;
        const nextX = originX + dx;
        const nextY = mode === "bottom" ? originY - dy : originY + dy;
        commitPos(nextX, nextY);
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        el.classList.remove("is-dragging");
        if (typeof el.releasePointerCapture === "function" && e && e.pointerId !== undefined) {
          try { el.releasePointerCapture(e.pointerId); } catch {}
        }
        saveState();
      };

      el.addEventListener("pointerup", endDrag);
      el.addEventListener("pointercancel", endDrag);

      // Keyboard arrow-key nudging when focused in Drag Mode
      el.addEventListener("keydown", (e) => {
        if (!config.enableDragMode) return;
        const step = e.shiftKey ? 10 : 2;
        const pos = getElPos();
        if (e.key === "ArrowLeft") { e.preventDefault(); commitPos(pos.x - step, pos.y); saveState(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); commitPos(pos.x + step, pos.y); saveState(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); commitPos(pos.x, mode === "bottom" ? pos.y + step : pos.y - step); saveState(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); commitPos(pos.x, mode === "bottom" ? pos.y - step : pos.y + step); saveState(); }
      });
    };

    makeDraggable(els.buildingSlot, "building", "bottom");
    makeDraggable(els.hudWrap, "hud", "top");
    makeDraggable(els.toastDragAnchor, "toast", "top");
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
          companionNames: normalizeCompanionNames(saved.companionNames),
          totalHarvests: Math.max(0, num(saved.totalHarvests, 0)),
          topSupporter: String(saved.topSupporter || "").slice(0, 24),
          topSupporterScore: Math.max(0, num(saved.topSupporterScore, 0)),
          supporterScores: normalizeSupporterScores(saved.supporterScores),
          streamStreakDays: Math.max(1, num(saved.streamStreakDays, 1)),
          lastStreamDate: String(saved.lastStreamDate || ""),
          layoutOverrides: normalizeLayoutOverrides(saved.layoutOverrides),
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
    const icons = { follow: "♥", sub: "★", bits: "✦", tip: "✧", xp: "❀", channelpoints: "✦" };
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

  const CP_WEATHER_CYCLE = ["leaves", "fireflies", "snow", "rain", "petals", "stars"];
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

  const CP_DYE_PRESETS = [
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
    const words = String(userMessage || "").toLowerCase().split(/\s+/);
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

  function handleChannelPointRedemption(rawRewardTitle, viewerName, userMessage, rewardId, bypassCooldown) {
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
    const cleanMsg = String(userMessage || "").replace(/\s+/g, " ").trim().slice(0, 80);
    const idLower = idTrim.toLowerCase();
    const mappedSlot = idLower && config.cpRewardIdMap ? (config.cpRewardIdMap[idLower] || "") : "";

    const matchesTitle = (configured) => Boolean(configured && titleLower && titleLower.includes(configured));
    const matchesSlot = (slotNames, configuredTitle) =>
      slotNames.includes(mappedSlot) || matchesTitle(configuredTitle);

    const recordSuccess = () => {
      lastCpTriggerAt = now;
      advanceStreamGoal("channelpoints", 1);
      if (!bypassCooldown) recordHypeEvent(false);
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
  }

  function spawnTransientNode(parent, el, fallbackMs) {
    parent.appendChild(el);
    let removed = false;
    const cleanup = () => {
      if (!removed) {
        removed = true;
        el.remove();
      }
    };
    el.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, fallbackMs);
  }

  function showXpPopup(x, text) {
    const node = document.createElement("div");
    node.className = "fx-popup";
    node.style.left = `${Math.round(x)}px`;
    node.textContent = text;
    spawnTransientNode(els.fxLayer, node, 1500);
  }

  function spawnSparkles(x, symbol) {
    if (config.lowGpuMode || !config.enableSparkles) return;
    const offsets = [-24, 0, 26];
    offsets.forEach((dx) => {
      const sp = document.createElement("div");
      sp.className = "fx-spark";
      sp.style.left = `${Math.round(x + 48)}px`;
      sp.style.setProperty("--dx", `${dx}px`);
      sp.textContent = symbol || "✦";
      spawnTransientNode(els.fxLayer, sp, 1100);
    });
  }

