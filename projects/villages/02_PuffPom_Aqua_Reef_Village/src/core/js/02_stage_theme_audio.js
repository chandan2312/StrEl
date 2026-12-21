  function cacheDom() {
    els.stage = document.getElementById("se-stage");
    els.hudBar = document.getElementById("hud-bar");
    els.hudLevel = document.getElementById("hud-level");
    els.hudXp = document.getElementById("hud-xp");
    els.hudFrenzy = document.getElementById("hud-frenzy");
    els.hudCombo = document.getElementById("hud-combo");
    els.brbBanner = document.getElementById("brb-banner");
    els.xpFill = document.getElementById("xp-fill");
    els.hudWrap = document.getElementById("hud-wrap");
    els.goalBar = document.getElementById("goal-bar");
    els.goalIcon = document.getElementById("goal-icon");
    els.goalLabel = document.getElementById("goal-label");
    els.goalFill = document.getElementById("goal-fill");
    els.goalCount = document.getElementById("goal-count");
    els.ambientSkyLayer = document.getElementById("ambient-sky-layer");
    els.weatherLayer = document.getElementById("weather-layer");
    els.glowLayer = document.getElementById("glow-layer");
    els.decorLayer = document.getElementById("decor-layer");
    els.buildingSlot = document.getElementById("building-slot");
    els.buildingImg = document.getElementById("building-img");
    els.buildingFallback = document.getElementById("building-fallback");
    els.companionsLayer = document.getElementById("companions-layer");
    els.mascotWrap = document.getElementById("mascot-wrap");
    els.mascotImg = document.getElementById("mascot-img");
    els.mascotFallback = document.getElementById("mascot-fallback");
    els.collectiblesLayer = document.getElementById("collectibles-layer");
    els.fxLayer = document.getElementById("fx-layer");
    els.toastLayer = document.getElementById("toast-layer");
    els.dragModeBanner = document.getElementById("drag-mode-banner");
    els.toastDragAnchor = document.getElementById("toast-drag-anchor");
  }

  function getConfiguredStageMaxWidth() {
    if (config.layoutMode === "vertical") return 640;
    if (config.layoutMode === "compact") return 520;
    const mode = config.villageWidth || "full";
    if (mode === "full") return 0; // 100% full width
    if (mode === "balanced") return 1180;
    if (mode === "wide") return 1440;
    if (mode === "custom") return Math.max(520, Math.min(1920, num(config.customStageWidth, 1040)));
    return 960; // cozy default
  }

  function getStageWidth() {
    const pad = Math.max(0, num(config.sidePadding, 48)) * 2;
    const availW = Math.max(480, (window.innerWidth || 1280) - pad);
    const maxW = getConfiguredStageMaxWidth();
    const fallbackW = maxW > 0 ? Math.min(availW, maxW) : availW;
    const domW = (els.root && els.root.clientWidth > 0) ? els.root.clientWidth : fallbackW;
    const resolved = maxW > 0 ? Math.min(domW, maxW) : domW;
    return Math.max(480, resolved);
  }

  function getEffectiveSanctuaryPos() {
    const pos = config.sanctuaryPosition || "right";
    if (pos === "left" && (config.horizontalAlign === "right" || config.horizontalAlign === "right-third")) {
      return "right";
    }
    return pos;
  }

  function getDecorFractions() {
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return [0.06, 0.19, 0.32, 0.46, 0.60, 0.72];
    if (pos === "center") return [0.06, 0.17, 0.28, 0.69, 0.80, 0.90];
    return [0.24, 0.37, 0.50, 0.64, 0.78, 0.91];
  }

  function getSanctuaryCenterX() {
    const stageW = getStageWidth();
    const halfBldg = Math.round(92 * (config.buildingScale / 100));
    const dragged = state?.layoutOverrides?.building;
    if (dragged && Number.isFinite(dragged.x)) {
      return Math.round(dragged.x) + halfBldg;
    }
    const pos = getEffectiveSanctuaryPos();
    if (pos === "right") return Math.max(80, stageW - 8 - halfBldg);
    if (pos === "center") return Math.round(stageW * 0.5);
    if (pos === "custom") return config.buildingOffsetX + halfBldg;
    return 8 + halfBldg;
  }

  function getXpPerLevel() {
    const mult = DIFFICULTY_MULT[config.difficulty] || 1.0;
    return Math.max(10, Math.round(config.xpPerLevel * mult));
  }

  function applyTheme() {
    const root = document.documentElement.style;
    root.setProperty("--widget-scale", String(config.widgetScale / 100));
    root.setProperty("--bottom-offset", `${config.bottomOffset}px`);
    root.setProperty("--side-padding", `${config.sidePadding}px`);
    const stageMaxW = getConfiguredStageMaxWidth();
    root.setProperty("--stage-max-width", stageMaxW > 0 ? `${stageMaxW}px` : "100%");
    root.setProperty("--building-scale", String(config.buildingScale / 100));
    root.setProperty("--building-x", `${config.buildingOffsetX}px`);
    root.setProperty("--hud-offset-x", `${config.hudOffsetX}px`);
    root.setProperty("--hud-offset-y", `${config.hudOffsetY}px`);
    root.setProperty("--decor-scale", String(config.decorScale / 100));
    root.setProperty("--collectible-scale", String(config.collectibleScale / 100));
    root.setProperty("--mascot-hue", `${config.mascotHue}deg`);
    root.setProperty("--mascot-sat", `${config.mascotSaturation}%`);
    root.setProperty("--mascot-contrast", `${config.mascotContrast}%`);
    root.setProperty("--accent-color", config.accentColor);
    root.setProperty("--hud-bg", config.hudBgColor);
    root.setProperty("--hud-text", config.hudTextColor);
    root.setProperty("--bubble-border", config.bubbleBorderColor);
    root.setProperty("--widget-font", `"${config.fontFamily}", system-ui, sans-serif`);
    loadGoogleFont(config.fontFamily);
    const resolvedToastFont = config.toastFont && config.toastFont !== "inherit" ? config.toastFont : config.fontFamily;
    root.setProperty("--toast-font", `"${resolvedToastFont}", system-ui, sans-serif`);
    root.setProperty("--toast-bg", config.toastTheme === "custom" ? config.toastBgColor : config.hudBgColor);
    root.setProperty("--toast-text", config.toastTheme === "custom" ? config.toastTextColor : config.hudTextColor);
    root.setProperty("--toast-border", config.toastTheme === "custom" ? config.toastBorderColor : config.bubbleBorderColor);
    root.setProperty("--toast-accent", config.accentColor);
    if (config.toastFont && config.toastFont !== "inherit") {
      loadGoogleFont(config.toastFont);
    }
    if (els.stage) {
      els.stage.dataset.align = config.horizontalAlign;
      els.stage.dataset.layout = config.layoutMode;
      els.stage.dataset.hudPos = config.hudPosition || "above-sanctuary";
      els.stage.dataset.sanctuaryPos = getEffectiveSanctuaryPos();
      els.stage.dataset.toastPos = config.toastPosition || "auto";
      els.stage.dataset.toastTheme = config.toastTheme || "auto-match";
      els.stage.classList.toggle("low-fx", config.lowGpuMode);
      els.stage.classList.toggle("has-shadows", config.enableGroundShadows);
      els.stage.classList.toggle("drag-mode-active", Boolean(config.enableDragMode));
      if (els.dragModeBanner) els.dragModeBanner.style.display = config.enableDragMode ? "block" : "none";
      if (els.toastDragAnchor) els.toastDragAnchor.style.display = config.enableDragMode ? "block" : "none";
    }
    if (els.hudBar) els.hudBar.style.display = config.showHud ? "flex" : "none";
  }

  function setSprite(imgEl, fallbackEl, url, fallbackText) {
    if (url) {
      imgEl.src = url;
      imgEl.style.display = "block";
      fallbackEl.style.display = "none";
    } else {
      imgEl.removeAttribute("src");
      imgEl.style.display = "none";
      fallbackEl.style.display = "flex";
      if (fallbackText) fallbackEl.textContent = fallbackText;
    }
  }

  function getTierForLevel(level) {
    if (level >= config.tier4Level) return 4;
    if (level >= config.tier3Level) return 3;
    if (level >= config.tier2Level) return 2;
    return 1;
  }

  function getBuildingUrl(tier) {
    const map = [config.houseTier1, config.houseTier2, config.houseTier3, config.houseTier4];
    return map[Math.max(0, Math.min(3, tier - 1))] || "";
  }

  function setCompanionPose(comp, useIdlePose) {
    if (!comp.img) return;
    const allowIdle = config.enableCompanionIdlePoses && useIdlePose && comp.idleUrl;
    const targetSrc = allowIdle ? comp.idleUrl : comp.walkUrl;
    if (targetSrc && comp.activeSrc !== targetSrc) {
      comp.img.src = targetSrc;
      comp.activeSrc = targetSrc;
    }
  }

  function setCompanionsSleeping(isSleeping) {
    const shouldSleep = isSleeping && config.enableSyncedAfkSleep;
    companions.forEach((c) => {
      c.el.classList.toggle("comp-sleeping", shouldSleep);
      if (shouldSleep) {
        c.el.classList.remove("is-paused");
        setCompanionPose(c, true);
      } else {
        setCompanionPose(c, c.pauseTicks > 0);
      }
    });
    if (typeof syncAmbientVolumeTarget === "function") syncAmbientVolumeTarget();
  }

  function triggerCompanionReaction(comp, reactClass, durationMs, sparkSymbol) {
    clearTimeout(comp.reactTimer);
    comp.el.classList.remove(...COMP_REACT_CLASSES, "comp-sleeping", "is-paused");
    setCompanionPose(comp, false);
    comp.el.classList.toggle("facing-left", comp.dir < 0);
    void comp.el.offsetWidth;
    comp.el.classList.add(reactClass);
    comp.reactUntil = Date.now() + durationMs;
    if (sparkSymbol) spawnSparkles(comp.x - 14, sparkSymbol);
    comp.reactTimer = setTimeout(() => {
      comp.el.classList.remove(reactClass);
      comp.reactUntil = 0;
      if (mascotState === "sleeping" && config.enableSyncedAfkSleep) {
        comp.el.classList.add("comp-sleeping");
        setCompanionPose(comp, true);
      }
    }, durationMs);
  }

  function stopGroupDance() {
    clearTimeout(danceTimer);
    clearInterval(danceBeatTimer);
    if (els.stage) els.stage.classList.remove("is-dancing");
    if (els.mascotWrap) {
      els.mascotWrap.classList.remove(...DANCE_STYLES);
      els.mascotWrap.style.removeProperty("--wave-idx");
    }
    companions.forEach((c) => {
      c.el.classList.remove("comp-dance", ...DANCE_STYLES);
      c.el.style.removeProperty("--wave-idx");
      if (c.reactUntil > Date.now()) c.reactUntil = 0;
    });
  }

  function resolveDanceStyle(requestedStyle) {
    if (DANCE_STYLES.includes(requestedStyle)) return requestedStyle;
    if (requestedStyle === "dance-random") {
      return DANCE_STYLES[danceCycleIdx++ % DANCE_STYLES.length];
    }
    if (DANCE_STYLES.includes(config.danceDefaultStyle)) {
      return config.danceDefaultStyle;
    }
    return DANCE_STYLES[danceCycleIdx++ % DANCE_STYLES.length];
  }

  function triggerGroupDance(styleName, reason) {
    if (!config.enableGroupDance) return;
    lastActivityTime = Date.now();
    stopGroupDance();

    const style = resolveDanceStyle(styleName);
    const durationMs = Math.max(3000, Math.min(15000, config.danceDurationSec * 1000));
    const labelMap = {
      "dance-groove": "Upper Dive Together",
      "dance-wave": "Deep Dive Together",
      "dance-shuffle": "Counter-Dive (Up/Down)",
      "dance-spin": "Whirlpool Circle",
      "dance-boogie": "Puffer Puff-Bounce",
      "dance-conga": "Sync Wave Chain",
      "dance-hopscotch": "Manta Glide Formation",
      "dance-wiggle": "Jellyfish Pulse Lift",
      "dance-levitate": "Abyssal Bubble Float",
    };

    if (els.stage) els.stage.classList.add("is-dancing");
    showToast(reason || formatTemplate(config.danceToastText, { style: labelMap[style] || "Village Groove" }));

    // Sort Hero + all Companions left-to-right for synchronized Wave index
    const cast = [{ el: els.mascotWrap, x: mascotX, isHero: true }];
    companions.forEach((c) => cast.push({ el: c.el, x: c.x, comp: c, isHero: false }));
    cast.sort((a, b) => a.x - b.x);

    setMascotState("dance", durationMs);
    const heroWaveIdx = cast.findIndex((m) => m.isHero);
    els.mascotWrap.style.setProperty("--wave-idx", String(Math.max(0, heroWaveIdx)));
    els.mascotWrap.classList.add(style);

    const endAt = Date.now() + durationMs;
    cast.forEach((member, idx) => {
      if (member.isHero) return;
      const c = member.comp;
      clearTimeout(c.reactTimer);
      c.el.classList.remove(...COMP_REACT_CLASSES, "comp-sleeping", "is-paused");
      setCompanionPose(c, false);
      c.el.classList.toggle("facing-left", c.dir < 0);
      c.el.style.setProperty("--wave-idx", String(idx));
      void c.el.offsetWidth;
      c.el.classList.add("comp-dance", style);
      c.reactUntil = endAt;
    });

    const notes = ["♪", "♫", "✦", "★"];
    let beat = 0;
    const emitBeat = () => {
      const sym = notes[beat % notes.length];
      spawnSparkles(mascotX, sym);
      companions.forEach((c, i) => {
        if ((i + beat) % 2 === 0) spawnSparkles(c.x - 14, sym);
      });
      beat += 1;
    };
    emitBeat();
    danceBeatTimer = setInterval(emitBeat, 1600);
    playSfx(config.upgradeSfx, "dance");

    danceTimer = setTimeout(() => {
      stopGroupDance();
      if (mascotState === "dance") setMascotState("idle");
    }, durationMs);
  }

  function triggerCompanionChorus(reactionType, durationMs) {
    if (!config.enableCompanionChorus) return;
    const classMap = {
      follow: "comp-react-follow",
      sub: "comp-react-sub",
      support: "comp-react-support",
      raid: "comp-react-raid",
      levelup: "comp-react-levelup",
      vspin: "comp-react-vspin",
      hspin: "comp-react-hspin",
      float: "comp-react-float",
      zoomies: "comp-react-zoomies",
      teleport: "comp-react-teleport",
      magic: "comp-react-magic",
      giant: "comp-react-giant",
      hearts: "comp-react-hearts",
      bubble: "comp-react-bubble",
      blast: "comp-react-blast",
      balloon: "comp-react-balloon",
      pressure: "comp-react-pressure",
      firecracker: "comp-react-firecracker",
      fly: "comp-react-fly",
      glitch: "comp-react-glitch",
    };
    const symbolMap = {
      follow: "✦",
      sub: "★",
      support: "✧",
      raid: "✦",
      levelup: "★",
      vspin: "★",
      hspin: "✦",
      float: "☾",
      zoomies: "⚡",
      teleport: "✧",
      magic: "✺",
      giant: "★",
      hearts: "♥",
      bubble: "○",
      blast: "⚡",
      balloon: "✦",
      pressure: "♨",
      firecracker: "✸",
      fly: "✦",
      glitch: "⚡",
    };
    const reactClass = classMap[reactionType] || "comp-react-sub";
    const symbol = symbolMap[reactionType] || "✦";
    const hold = durationMs || 1150;
    companions.forEach((c, idx) => {
      const delay = idx * 80;
      setTimeout(() => {
        if (!c.el.isConnected) return;
        triggerCompanionReaction(c, reactClass, hold, idx % 2 === 0 ? symbol : "");
      }, delay);
    });
  }

