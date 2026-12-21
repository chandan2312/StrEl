// PuffPom Aqua Reef Village v5.0 — True Waterworld Physics, Wave-Float Coupling,
// Synchronized Dance Water FX & 14 Bespoke Underwater Spectacles
(function () {
  const AQUA_STATE = {
    initialized: false,
    physicsTimer: null,
    heroY: 26,
    heroTargetY: 46,
    heroVy: 0,
    heroLastX: null,
    heroActionUntil: 0,
    nextAutoMoveAt: Date.now() + 8500,
    companionDepths: new WeakMap(),
    bubbleIntensity: 0.85,
    enableSwimPhysics: true,
    surfaceY: 204,
    seabedY: 8,
    maxBubbles: 48,
    maxPlankton: 18,
    wavePhase: 0,
    swellUntil: 0,
    tsunamiUntil: 0,
    rainTimer: null,
    rainEndAt: 0,
    danceFxTimer: null,
  };

  function playWaterSfx(kind, bypass = true) {
    try {
      if (window.AquaAudio && typeof window.AquaAudio.play === "function") {
        window.AquaAudio.play(kind, bypass);
      }
    } catch {}
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function getStageWidth() {
    return Math.max(window.innerWidth || 1280, (getEl("se-stage")?.clientWidth) || 0);
  }

  function getHeroCenterX() {
    const wrap = getEl("mascot-wrap");
    if (!wrap) return 320;
    const r = wrap.getBoundingClientRect();
    if (r && r.width > 0) return r.left + r.width * 0.5;
    return parseFloat(wrap.style.left || 260) + 74;
  }

  function getAllCast() {
    return [getEl("mascot-wrap"), ...document.querySelectorAll(".companion-wrap")].filter(Boolean);
  }

  function setTempClass(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }


  // === Unified Seamless 3-Layer Liquid Ocean Wave Canvas (Zero seams, exact physics sync) ===
  let waveTime = 0;
  let currentWaveAmp = 6.5;
  let targetWaveAmp = 6.5;
  let tsunamiWaveX = -999; // -999 when inactive; 0..stageW when sweeping
  let canvasRaf = null;
  let lastFrameTs = 0;
  let waterBackdropOn = true;
  let surfaceWavesOn = true;
  let waterOpacityFactor = 0.34;

  // Shared mathematical front-crest height at X (positive = UP above baseline 212px)
  function evalFrontWave(x, t, amp) {
    // Compound realistic ocean wave (primary swell + secondary cross-swell + fine capillary ripple)
    const w1 = Math.sin(x * 0.0092 - t * 1.85) * amp;
    const w2 = Math.sin(x * 0.0175 - t * 2.75 + 1.3) * (amp * 0.42);
    const w3 = Math.sin(x * 0.0310 - t * 4.1 + 0.6) * (amp * 0.16);
    // Optional real solitary Tsunami crest travelling across the liquid surface!
    let tBump = 0;
    if (tsunamiWaveX > -320) {
      const dist = (x - tsunamiWaveX) / 145;
      tBump = Math.exp(-(dist * dist)) * 68;
    }
    return w1 + w2 + w3 + tBump;
  }

  function getWaterPalette() {
    const stage = getEl("se-stage");
    const tod = stage ? stage.getAttribute("data-tod") : "day";
    const isRain = stage && stage.classList.contains("aqua-rain-active");
    if (isRain) {
      return {
        backTop: "rgba(56, 148, 178, 0.28)", backBot: "rgba(10, 52, 86, 0.48)",
        midTop: "rgba(42, 142, 176, 0.32)", midBot: "rgba(8, 46, 78, 0.56)",
        frontTop: "rgba(82, 184, 212, 0.34)", frontBot: "rgba(7, 38, 68, 0.62)",
        rim: "rgba(215, 246, 255, 0.68)",
      };
    }
    if (tod === "night") {
      return {
        backTop: "rgba(28, 118, 162, 0.30)", backBot: "rgba(6, 28, 56, 0.56)",
        midTop: "rgba(24, 108, 152, 0.34)", midBot: "rgba(5, 24, 48, 0.64)",
        frontTop: "rgba(56, 174, 206, 0.36)", frontBot: "rgba(4, 20, 44, 0.68)",
        rim: "rgba(148, 244, 255, 0.72)",
      };
    }
    if (tod === "sunset") {
      return {
        backTop: "rgba(246, 184, 120, 0.24)", backBot: "rgba(18, 68, 108, 0.50)",
        midTop: "rgba(54, 168, 198, 0.32)", midBot: "rgba(12, 56, 94, 0.58)",
        frontTop: "rgba(116, 216, 232, 0.34)", frontBot: "rgba(10, 46, 82, 0.62)",
        rim: "rgba(255, 240, 214, 0.78)",
      };
    }
    return {
      backTop: "rgba(76, 208, 228, 0.26)", backBot: "rgba(12, 74, 116, 0.46)",
      midTop: "rgba(44, 178, 210, 0.30)", midBot: "rgba(10, 62, 102, 0.54)",
      frontTop: "rgba(112, 228, 242, 0.32)", frontBot: "rgba(8, 48, 84, 0.60)",
      rim: "rgba(236, 253, 255, 0.82)",
    };
  }

  function renderLiquidWaves(ts) {
    canvasRaf = requestAnimationFrame(renderLiquidWaves);
    const canvas = getEl("aqua-wave-canvas");
    if (!canvas) return;

    const stage = getEl("se-stage");
    const isLowFx = stage && stage.classList.contains("low-fx");
    const minInterval = isLowFx ? 50 : 16;
    if (ts - lastFrameTs < minInterval) return;
    const dt = Math.min(0.05, (ts - lastFrameTs) / 1000 || 0.016);
    lastFrameTs = ts;

    const w = Math.max(320, getStageWidth());
    const h = 290;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    if (!waterBackdropOn && !surfaceWavesOn) return;

    const now = Date.now();
    // Smoothly interpolate wave amplitude (calm 6.5px <-> sturdy swell 21px <-> tsunami 26px)
    if (now < AQUA_STATE.tsunamiUntil) targetWaveAmp = 24;
    else if (now < AQUA_STATE.swellUntil) targetWaveAmp = 19;
    else targetWaveAmp = 6.5;
    currentWaveAmp += (targetWaveAmp - currentWaveAmp) * 0.06;

    // Advance travelling tsunami solitary crest across the liquid surface
    if (tsunamiWaveX > -320) {
      tsunamiWaveX += dt * Math.max(420, w * 0.44);
      if (tsunamiWaveX > w + 340) tsunamiWaveX = -999;
    }

    const speedMult = (now < AQUA_STATE.swellUntil || now < AQUA_STATE.tsunamiUntil) ? 1.45 : 1.0;
    waveTime += dt * speedMult;

    const baseLineY = h - 208; // Matches 208px sleek sea level from bottom!
    const pal = getWaterPalette();
    const stepX = 12;

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, waterOpacityFactor * 2.15));

    // Helper to draw one continuous liquid ocean sheet from its wave curve ALL THE WAY down to h
    function drawSheet(phaseOffset, ampScale, speedScale, yShift, topCol, botCol, drawRim) {
      ctx.beginPath();
      for (let x = 0; x <= w + stepX; x += stepX) {
        const yOff = drawRim
          ? evalFrontWave(x, waveTime, currentWaveAmp)
          : (
              Math.sin(x * 0.0078 - waveTime * (1.35 * speedScale) + phaseOffset) * (currentWaveAmp * ampScale)
              + Math.sin(x * 0.0155 - waveTime * (2.15 * speedScale) + phaseOffset * 1.7) * (currentWaveAmp * ampScale * 0.4)
              + (tsunamiWaveX > -320 ? Math.exp(-(((x - (tsunamiWaveX - 35)) / 170) ** 2)) * 52 : 0)
            );
        const y = baseLineY + yShift - yOff;
        if (x === 0) ctx.moveTo(0, y);
        else ctx.lineTo(x, y);
      }
      if (waterBackdropOn) {
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, baseLineY - 40, 0, h);
        grad.addColorStop(0, topCol);
        grad.addColorStop(1, botCol);
        ctx.fillStyle = grad;
        ctx.fill();
      }
      if (drawRim && surfaceWavesOn) {
        // Crisp glassy white-aqua seafoam rim along the exact top crest
        ctx.beginPath();
        for (let x = 0; x <= w + stepX; x += stepX) {
          const y = baseLineY + yShift - evalFrontWave(x, waveTime, currentWaveAmp);
          if (x === 0) ctx.moveTo(0, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = pal.rim;
        ctx.lineWidth = currentWaveAmp > 14 ? 3.2 : 2.2;
        ctx.stroke();
      }
    }

    // Layer 1 (Back slow swell) -> Layer 2 (Mid translucent body) -> Layer 3 (Front sunlit crest + foam rim)
    drawSheet(2.1, 0.82, 0.72, -5, pal.backTop, pal.backBot, false);
    drawSheet(4.4, 0.94, 0.88, -1, pal.midTop, pal.midBot, false);
    drawSheet(0.0, 1.0, 1.0, 3, pal.frontTop, pal.frontBot, true);

    ctx.restore();
  }

  // Real mathematical travelling ocean wave height at horizontal screen X
  function waveOffsetAt(screenX) {
    return evalFrontWave(screenX, waveTime, currentWaveAmp);
  }

  function spawnAquaBubble(x, bottomY, opts = {}) {
    const layer = getEl("aqua-bubbles-layer");
    if (!layer) return;
    if (layer.childElementCount > AQUA_STATE.maxBubbles && !opts.force) return;

    const size = opts.size || (6 + Math.random() * 13);
    const dur = opts.dur || (2.8 + Math.random() * 2.4);
    const el = document.createElement("span");
    el.className = "aqua-bubble";
    el.style.left = `${Math.round(x)}px`;
    el.style.bottom = `${Math.round(bottomY)}px`;
    el.style.width = `${size.toFixed(1)}px`;
    el.style.height = `${size.toFixed(1)}px`;
    el.style.setProperty("--b-dur", `${dur.toFixed(2)}s`);
    layer.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, Math.ceil(dur * 1000) + 120);
  }

  function spawnBubbleBurst(x, bottomY, count = 10, spread = 46) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const ox = (Math.random() - 0.5) * spread;
        const oy = (Math.random() - 0.5) * 16;
        spawnAquaBubble(x + ox, Math.max(6, bottomY + oy), {
          size: 7 + Math.random() * 16,
          dur: 2.0 + Math.random() * 1.9,
          force: true,
        });
      }, i * 40);
    }
  }

  function spawnSurfaceSplash(x, scale = 1.0) {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;

    const ring = document.createElement("span");
    ring.className = "aqua-splash-ring";
    ring.style.width = `${Math.round(96 * scale)}px`;
    ring.style.height = `${Math.round(22 * scale)}px`;
    ring.style.left = `${Math.round(x)}px`;
    ring.style.bottom = `${AQUA_STATE.surfaceY - 6}px`;
    layer.appendChild(ring);
    setTimeout(() => { if (ring.parentNode) ring.remove(); }, 920);

    const dropCount = scale >= 0.9 ? 8 : 4;
    for (let i = 0; i < dropCount; i++) {
      const drop = document.createElement("span");
      drop.className = "aqua-splash-drop";
      const side = i < dropCount / 2 ? -1 : 1;
      const dx = side * (18 + Math.random() * 44) * scale;
      const dy = -(30 + Math.random() * 44) * scale;
      drop.style.left = `${Math.round(x)}px`;
      drop.style.bottom = `${AQUA_STATE.surfaceY - 4}px`;
      drop.style.setProperty("--dx", `${Math.round(dx)}px`);
      drop.style.setProperty("--dy", `${Math.round(dy)}px`);
      layer.appendChild(drop);
      setTimeout(() => { if (drop.parentNode) drop.remove(); }, 840);
    }
  }

  function seedPlankton() {
    const layer = getEl("aqua-plankton-layer");
    if (!layer || layer.childElementCount > 0) return;
    const stageW = getStageWidth();
    for (let i = 0; i < AQUA_STATE.maxPlankton; i++) {
      const dot = document.createElement("span");
      dot.className = "aqua-plankton";
      dot.style.left = `${Math.round(Math.random() * Math.max(320, stageW))}px`;
      dot.style.bottom = `${Math.round(18 + Math.random() * 175)}px`;
      dot.style.setProperty("--p-size", `${(3 + Math.random() * 4.2).toFixed(1)}px`);
      dot.style.setProperty("--p-dur", `${(5.5 + Math.random() * 4.5).toFixed(2)}s`);
      dot.style.animationDelay = `${(-Math.random() * 6).toFixed(2)}s`;
      layer.appendChild(dot);
    }
  }

  // === Core Underwater Moves ===
  function triggerAquaBreach(fromAuto = false) {
    const wrap = getEl("mascot-wrap");
    if (!wrap) return;
    const now = Date.now();
    if (now < AQUA_STATE.heroActionUntil) return;
    AQUA_STATE.heroActionUntil = now + 1620;
    const cx = getHeroCenterX();

    AQUA_STATE.heroY = 84;
    AQUA_STATE.heroTargetY = 54;
    wrap.style.bottom = `${AQUA_STATE.heroY}px`;
    setTempClass(wrap, "aqua-breaching", 1600);
    playWaterSfx("breach", !fromAuto);

    spawnBubbleBurst(cx, 66, 12, 42);
    setTimeout(() => spawnSurfaceSplash(cx, 1.05), 420);
    setTimeout(() => {
      spawnSurfaceSplash(cx, 1.15);
      spawnBubbleBurst(cx, AQUA_STATE.surfaceY - 32, 14, 56);
    }, 1060);
    if (!fromAuto) AQUA_STATE.nextAutoMoveAt = now + 12000;
  }

  function triggerAquaDive(fromAuto = false) {
    const wrap = getEl("mascot-wrap");
    if (!wrap) return;
    const now = Date.now();
    if (now < AQUA_STATE.heroActionUntil) return;
    AQUA_STATE.heroActionUntil = now + 1520;
    const cx = getHeroCenterX();

    AQUA_STATE.heroY = Math.max(AQUA_STATE.heroY, 76);
    AQUA_STATE.heroTargetY = 36;
    wrap.style.bottom = `${AQUA_STATE.heroY}px`;
    setTempClass(wrap, "aqua-diving", 1500);
    playWaterSfx("dive", !fromAuto);

    spawnBubbleBurst(cx, AQUA_STATE.heroY, 8, 28);
    setTimeout(() => spawnBubbleBurst(cx, 12, 16, 78), 760);
    if (!fromAuto) AQUA_STATE.nextAutoMoveAt = now + 12000;
  }

  function triggerAquaBubbleStorm() {
    const stageW = getStageWidth();
    for (let i = 0; i < 30; i++) {
      setTimeout(() => {
        spawnAquaBubble(36 + Math.random() * Math.max(320, stageW - 72), 6 + Math.random() * 34, {
          size: 8 + Math.random() * 19,
          dur: 2.3 + Math.random() * 2.1,
          force: true,
        });
      }, i * 50);
    }
    spawnSurfaceSplash(getHeroCenterX(), 0.9);
    playWaterSfx("bubble", true);
  }

  // === 6 High-Effort Waterworld Spectacles ===
  function triggerSturdySwell(durMs = 7500) {
    const stage = getEl("se-stage");
    if (!stage) return;
    AQUA_STATE.swellUntil = Date.now() + durMs;
    stage.classList.add("aqua-swelling");
    playWaterSfx("swell", true);
    const stageW = getStageWidth();
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        spawnSurfaceSplash(120 + Math.random() * Math.max(240, stageW - 240), 0.72);
      }, i * 1400);
    }
    setTimeout(() => {
      if (Date.now() >= AQUA_STATE.swellUntil) stage.classList.remove("aqua-swelling");
    }, durMs + 80);
  }

  function triggerTsunami() {
    const layer = getEl("aqua-tsunami-layer");
    if (layer) {
      const wall = document.createElement("div");
      wall.className = "aqua-tsunami-wall";
      layer.appendChild(wall);
      setTimeout(() => { if (wall.parentNode) wall.remove(); }, 3650);
    }
    AQUA_STATE.tsunamiUntil = Date.now() + 3600;
    tsunamiWaveX = -180;
    playWaterSfx("tsunami", true);
    triggerSturdySwell(4200);
    const stageW = getStageWidth();
    getAllCast().forEach((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      // Time each character's surf-tumble to the EXACT arrival of the rolling tsunami wall!
      const delay = Math.max(240, Math.min(2450, (cx / Math.max(420, stageW)) * 2250));
      setTimeout(() => {
        setTempClass(el, "aqua-tsunami-ride", 2650);
        spawnSurfaceSplash(cx, 1.2);
        spawnBubbleBurst(cx, 38, 12, 54);
      }, delay);
    });
  }

  function triggerOceanRain(durMs = 7500) {
    const layer = getEl("aqua-rain-layer");
    const stage = getEl("se-stage");
    if (!layer) return;
    if (stage) stage.classList.add("aqua-rain-active");
    playWaterSfx("rain", true);
    AQUA_STATE.rainEndAt = Date.now() + durMs;
    if (AQUA_STATE.rainTimer) clearInterval(AQUA_STATE.rainTimer);
    AQUA_STATE.rainTimer = setInterval(() => {
      if (Date.now() > AQUA_STATE.rainEndAt) {
        clearInterval(AQUA_STATE.rainTimer);
        AQUA_STATE.rainTimer = null;
        if (stage) stage.classList.remove("aqua-rain-active");
        return;
      }
      const stageW = getStageWidth();
      for (let i = 0; i < 7; i++) {
        const drop = document.createElement("span");
        drop.className = "aqua-raindrop";
        drop.style.left = `${Math.round(Math.random() * Math.max(320, stageW))}px`;
        drop.style.setProperty("--r-dur", `${(0.52 + Math.random() * 0.34).toFixed(2)}s`);
        layer.appendChild(drop);
        setTimeout(() => { if (drop.parentNode) drop.remove(); }, 940);
      }
      // Crisp concentric raindrop ripple right on the waterline
      const sLayer = getEl("aqua-splash-layer");
      if (sLayer && sLayer.childElementCount < 18) {
        const ring = document.createElement("span");
        ring.className = "aqua-splash-ring";
        ring.style.width = "44px";
        ring.style.height = "11px";
        ring.style.left = `${Math.round(24 + Math.random() * Math.max(280, stageW - 48))}px`;
        ring.style.bottom = `${AQUA_STATE.surfaceY - 3}px`;
        sLayer.appendChild(ring);
        setTimeout(() => { if (ring.parentNode) ring.remove(); }, 860);
      }
    }, 105);
  }

  function triggerPredatorChase() {
    playWaterSfx("predator", true);
    const layer = getEl("aqua-predator-layer");
    if (layer) {
      const fin = document.createElement("div");
      fin.className = "aqua-predator-fin";
      layer.appendChild(fin);
      setTimeout(() => { if (fin.parentNode) fin.remove(); }, 3950);
    }
    const stageW = getStageWidth();
    // Distance-synced panic scatter as the shark dorsal fin approaches each character's X!
    getAllCast().forEach((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const delay = Math.max(180, Math.min(2700, (cx / Math.max(420, stageW)) * 2550 - 220));
      setTimeout(() => {
        setTempClass(el, "aqua-predator-panic", 2250);
        spawnBubbleBurst(cx, 38, 10, 42);
      }, delay);
    });
    for (let i = 0; i < 7; i++) {
      setTimeout(() => spawnSurfaceSplash((i / 7) * Math.max(320, stageW) + 60, 0.72), 420 + i * 470);
    }
  }

  function triggerWhirlpool() {
    playWaterSfx("whirlpool", true);
    const layer = getEl("aqua-whirlpool-layer");
    if (layer) {
      const fx = document.createElement("div");
      fx.className = "aqua-whirlpool-fx";
      layer.appendChild(fx);
      setTimeout(() => { if (fx.parentNode) fx.remove(); }, 3750);
    }
    const stageW = getStageWidth();
    getAllCast().forEach((el, idx) => {
      setTimeout(() => setTempClass(el, "aqua-whirlpool-pull", 3250), idx * 100);
    });
    for (let i = 0; i < 24; i++) {
      setTimeout(() => {
        spawnAquaBubble(stageW * 0.5 + (Math.random() - 0.5) * 150, 10 + Math.random() * 54, {
          size: 7 + Math.random() * 14,
          dur: 2.1 + Math.random() * 1.4,
          force: true,
        });
      }, i * 90);
    }
    setTimeout(() => spawnSurfaceSplash(stageW * 0.5, 1.3), 2950);
  }

  function triggerHydrothermalGeyserChain() {
    const layer = getEl("aqua-splash-layer");
    const stageW = getStageWidth();
    playWaterSfx("geyser", true);
    const vents = 6;
    const cast = getAllCast();
    for (let i = 0; i < vents; i++) {
      const vx = 70 + (i / (vents - 1)) * Math.max(320, stageW - 140);
      setTimeout(() => {
        if (layer) {
          const vent = document.createElement("div");
          vent.className = "aqua-geyser-vent";
          vent.style.left = `${Math.round(vx)}px`;
          layer.appendChild(vent);
          setTimeout(() => { if (vent.parentNode) vent.remove(); }, 1400);
        }
        spawnBubbleBurst(vx, 8, 14, 40);
        spawnSurfaceSplash(vx, 0.85);
        // Rocket any character hovering near this erupting vent!
        cast.forEach((el) => {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          if (Math.abs(cx - vx) < 135) {
            setTempClass(el, "aqua-breaching", 1550);
          }
        });
      }, i * 260);
    }
  }

  // === Bespoke Waterworld Emote Replacements ===
  function triggerJellyfishBloom() {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;
    const stageW = getStageWidth();
    playWaterSfx("jellyfish", true);
    for (let i = 0; i < 9; i++) {
      setTimeout(() => {
        const j = document.createElement("div");
        j.className = "aqua-jelly-fx";
        j.style.left = `${Math.round(50 + Math.random() * Math.max(300, stageW - 100))}px`;
        j.style.bottom = "4px";
        const dur = 2.4 + Math.random() * 1.3;
        j.style.setProperty("--j-dur", `${dur.toFixed(2)}s`);
        layer.appendChild(j);
        setTimeout(() => { if (j.parentNode) j.remove(); }, Math.ceil(dur * 1000) + 120);
      }, i * 190);
    }
    triggerAquaBubbleStorm();
  }

  function triggerPlanktonComets() {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;
    const stageW = getStageWidth();
    playWaterSfx("collect", true);
    for (let i = 0; i < 12; i++) {
      setTimeout(() => {
        const c = document.createElement("span");
        c.className = "aqua-comet-fx";
        c.style.left = `${Math.round(Math.random() * Math.max(300, stageW - 220))}px`;
        c.style.bottom = `${Math.round(60 + Math.random() * 130)}px`;
        const dur = 1.05 + Math.random() * 0.65;
        c.style.setProperty("--c-dur", `${dur.toFixed(2)}s`);
        layer.appendChild(c);
        setTimeout(() => { if (c.parentNode) c.remove(); }, Math.ceil(dur * 1000) + 120);
      }, i * 140);
    }
  }

  function triggerSonarPulse() {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;
    const cx = getHeroCenterX();
    const cy = AQUA_STATE.heroY + 68;
    playWaterSfx("sonar", true);
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        const ring = document.createElement("span");
        ring.className = "aqua-sonar-ring";
        ring.style.left = `${Math.round(cx)}px`;
        ring.style.bottom = `${Math.round(cy)}px`;
        layer.appendChild(ring);
        setTimeout(() => { if (ring.parentNode) ring.remove(); }, 1220);
      }, i * 240);
    }
    spawnBubbleBurst(cx, cy, 12, 54);
  }

  function triggerInkCloudPoof() {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;
    const cx = getHeroCenterX();
    const cy = AQUA_STATE.heroY + 64;
    const cloud = document.createElement("div");
    cloud.className = "aqua-ink-cloud";
    playWaterSfx("ink", true);
    cloud.style.left = `${Math.round(cx)}px`;
    cloud.style.bottom = `${Math.round(cy)}px`;
    layer.appendChild(cloud);
    setTimeout(() => { if (cloud.parentNode) cloud.remove(); }, 1200);
    spawnBubbleBurst(cx, cy, 14, 52);
  }

  function triggerElectricEelZap() {
    const layer = getEl("aqua-splash-layer");
    if (!layer) return;
    const cx = getHeroCenterX();
    const cy = AQUA_STATE.heroY + 68;
    const arc = document.createElement("div");
    arc.className = "aqua-eel-zap";
    playWaterSfx("zap", true);
    arc.style.left = `${Math.round(cx)}px`;
    arc.style.bottom = `${Math.round(cy)}px`;
    layer.appendChild(arc);
    setTimeout(() => { if (arc.parentNode) arc.remove(); }, 1580);
    triggerSonarPulse();
  }

  function triggerPufferSuperInflate() {
    const wrap = getEl("mascot-wrap");
    if (!wrap) return;
    const cx = getHeroCenterX();
    setTempClass(wrap, "aqua-puffer-inflate", 1700);
    playWaterSfx("puff", true);
    setTimeout(() => spawnBubbleBurst(cx, AQUA_STATE.heroY + 56, 18, 92), 1180);
  }

  // Synchronized live water splashes & bubbles for each of the 9 Waterworld dances!
  function runDanceWaterFx(danceField) {
    if (AQUA_STATE.danceFxTimer) clearInterval(AQUA_STATE.danceFxTimer);
    let beats = 0;
    const fireBeat = () => {
      beats += 1;
      if (beats > 4) {
        clearInterval(AQUA_STATE.danceFxTimer);
        AQUA_STATE.danceFxTimer = null;
        return;
      }
      const cast = getAllCast();
      if (danceField === "testDanceGroove") {
        // Upper Dive Together -> simultaneous surface splash rings above every character!
        cast.forEach((el) => {
          const r = el.getBoundingClientRect();
          spawnSurfaceSplash(r.left + r.width * 0.5, 0.85);
        });
      } else if (danceField === "testDanceWave") {
        // Deep Dive Together -> simultaneous seabed bubble rings under every character!
        cast.forEach((el) => {
          const r = el.getBoundingClientRect();
          spawnBubbleBurst(r.left + r.width * 0.5, 10, 6, 40);
        });
      } else if (danceField === "testDanceConga") {
        // Sync Wave Chain -> staggered one-after-another splashes left-to-right!
        cast.forEach((el, idx) => {
          setTimeout(() => {
            const r = el.getBoundingClientRect();
            spawnSurfaceSplash(r.left + r.width * 0.5, 0.78);
            spawnBubbleBurst(r.left + r.width * 0.5, 22, 5, 30);
          }, idx * 160);
        });
      } else if (danceField === "testDanceShuffle") {
        // Counter-Dive -> alternating surface splash & seabed bubbles
        cast.forEach((el, idx) => {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          if (idx % 2 === 0) spawnSurfaceSplash(cx, 0.72);
          else spawnBubbleBurst(cx, 12, 6, 32);
        });
      } else {
        triggerAquaBubbleStorm();
      }
    };
    setTimeout(fireBeat, 460);
    AQUA_STATE.danceFxTimer = setInterval(fireBeat, 1480);
  }

  // Distinct depth lanes inside the 212px water column
  const LANE_DEPTHS = [
    [16, 52],   // Companion 1: Booted Blue Fish
    [6, 24],    // Companion 2: Rabbit Slug
    [54, 110],  // Companion 3: Sea Angel Clione
    [26, 74],   // Familiar 1: Giant Sparkle Puffer
    [30, 88],   // Familiar 2: Silly Shark Pup
    [60, 116],  // Familiar 3: Coral Dumbo Octopus
  ];

  function stepUnderwaterPhysics() {
    if (!AQUA_STATE.enableSwimPhysics) return;
    const now = Date.now();
    AQUA_STATE.wavePhase += (now < AQUA_STATE.swellUntil || now < AQUA_STATE.tsunamiUntil) ? 0.34 : 0.14;
    const wrap = getEl("mascot-wrap");
    const stageW = getStageWidth();

    // 1. Hero PuffPom 2D buoyant swim + REAL WAVE-FLOAT COUPLING
    if (wrap && now >= AQUA_STATE.heroActionUntil) {
      const isSleeping = wrap.classList.contains("state-sleeping");
      const targetMin = isSleeping ? 24 : 14;
      const targetMax = isSleeping ? 46 : 86;

      if (Math.abs(AQUA_STATE.heroTargetY - AQUA_STATE.heroY) < 4 || Math.random() < 0.015) {
        AQUA_STATE.heroTargetY = targetMin + Math.random() * (targetMax - targetMin);
      }
      const dy = AQUA_STATE.heroTargetY - AQUA_STATE.heroY;
      AQUA_STATE.heroVy = AQUA_STATE.heroVy * 0.86 + dy * 0.025;
      AQUA_STATE.heroY = Math.max(AQUA_STATE.seabedY, Math.min(108, AQUA_STATE.heroY + AQUA_STATE.heroVy));

      const cx = getHeroCenterX();
      const waveOff = waveOffsetAt(cx, now);
      wrap.style.bottom = `${Math.max(4, AQUA_STATE.heroY + waveOff).toFixed(1)}px`;

      const curLeft = parseFloat(wrap.style.left || wrap.offsetLeft || 260);
      const facingLeft = wrap.classList.contains("facing-left");
      const dx = AQUA_STATE.heroLastX === null ? 0 : curLeft - AQUA_STATE.heroLastX;
      AQUA_STATE.heroLastX = curLeft;

      if (Math.abs(dx) > 0.8 && Math.random() < 0.28) {
        const tailOffset = facingLeft ? 112 : 36;
        spawnAquaBubble(curLeft + tailOffset, AQUA_STATE.heroY + 50, {
          size: 4.5 + Math.random() * 6.5,
          dur: 2.1 + Math.random() * 1.3,
        });
      }
      if (isSleeping && Math.random() < 0.09) {
        spawnAquaBubble(cx, AQUA_STATE.heroY + 86, { size: 7 + Math.random() * 5, dur: 3.1 });
      }
      const isEmoting = /state-(pet|bonk|hug|peek|wave|cheer|cry|blush|pout|faint|glitch)/.test(wrap.className);
      if (!isSleeping && !isEmoting && now > AQUA_STATE.nextAutoMoveAt && Math.random() < 0.04) {
        if (Math.random() < 0.58) triggerAquaBreach(true);
        else triggerAquaDive(true);
        AQUA_STATE.nextAutoMoveAt = now + 14000 + Math.random() * 9000;
      }
    }

    // 2. Companions & Familiars swimming smoothly + riding real passing wave crests!
    document.querySelectorAll(".companion-wrap").forEach((c, idx) => {
      if (
        c.classList.contains("aqua-breaching") ||
        c.classList.contains("aqua-diving") ||
        c.classList.contains("aqua-tsunami-ride") ||
        c.classList.contains("aqua-predator-panic") ||
        c.classList.contains("aqua-whirlpool-pull")
      ) {
        return;
      }
      let state = AQUA_STATE.companionDepths.get(c);
      if (!state) {
        const [lo, hi] = LANE_DEPTHS[idx % LANE_DEPTHS.length];
        state = { lo, hi, phase: Math.random() * Math.PI * 2, freq: 0.032 + Math.random() * 0.022 };
        AQUA_STATE.companionDepths.set(c, state);
      }
      state.phase += state.freq;
      const mid = (state.lo + state.hi) * 0.5;
      const amp = (state.hi - state.lo) * 0.42;
      const r = c.getBoundingClientRect();
      const cx = r.width > 0 ? r.left + r.width * 0.5 : (parseFloat(c.style.left || 140) + 46);
      const y = mid + Math.sin(state.phase) * amp + waveOffsetAt(cx, now) * 0.85;
      c.style.bottom = `${Math.max(4, y).toFixed(1)}px`;

      if (Math.random() < 0.025) {
        spawnAquaBubble(cx, y + 36, { size: 4 + Math.random() * 6, dur: 2.5 + Math.random() * 1.3 });
      }
    });

    // 3. Ambient seabed coral bubbles
    if (Math.random() < 0.2 * AQUA_STATE.bubbleIntensity) {
      spawnAquaBubble(50 + Math.random() * Math.max(320, stageW - 100), 6, {
        size: 5 + Math.random() * 11,
        dur: 3.2 + Math.random() * 2.4,
      });
    }
  }

  function applyAquaConfig(fields) {
    if (!fields) return;
    const stage = getEl("se-stage");
    if (stage) {
      waterBackdropOn = fields.aquaWaterBackdrop !== false;
      surfaceWavesOn = fields.aquaSurfaceWaves !== false;
      stage.setAttribute("data-aqua-backdrop", waterBackdropOn ? "on" : "off");
      stage.setAttribute("data-aqua-waves", fields.aquaSurfaceWaves !== false ? "on" : "off");
    }
    if (typeof fields.aquaWaterOpacity === "number" || typeof fields.aquaWaterOpacity === "string") {
      const val = parseFloat(fields.aquaWaterOpacity);
      if (!Number.isNaN(val)) {
        waterOpacityFactor = Math.max(0, Math.min(1, val / 100));
        document.documentElement.style.setProperty("--aqua-water-opacity", String(waterOpacityFactor));
      }
    }
    if (typeof fields.aquaBubbleDensity === "number" || typeof fields.aquaBubbleDensity === "string") {
      const val = parseFloat(fields.aquaBubbleDensity);
      if (!Number.isNaN(val)) AQUA_STATE.bubbleIntensity = Math.max(0, Math.min(2.5, val / 100));
    }
    if (typeof fields.aquaSwimPhysics === "boolean") AQUA_STATE.enableSwimPhysics = fields.aquaSwimPhysics;
  }

  function startAquaEngine() {
    if (AQUA_STATE.initialized) return;
    AQUA_STATE.initialized = true;
    seedPlankton();
    const stageW = getStageWidth();
    for (let i = 0; i < 12; i++) {
      spawnAquaBubble(60 + Math.random() * Math.max(320, stageW - 120), 10 + Math.random() * 110, {
        size: 6 + Math.random() * 11,
        dur: 2.8 + Math.random() * 2.0,
      });
    }
    if (!canvasRaf) canvasRaf = requestAnimationFrame(renderLiquidWaves);
    AQUA_STATE.physicsTimer = setInterval(stepUnderwaterPhysics, 75);
  }

  window.addEventListener("onWidgetLoad", function (ev) {
    applyAquaConfig(ev?.detail?.fieldData || {});
    startAquaEngine();
  });

  window.addEventListener("onEventReceived", function (ev) {
    const listener = ev?.detail?.listener;
    const event = ev?.detail?.event || {};
    if (listener === "widget-button") {
      const f = event.field;
      if (f === "testAquaBreach") triggerAquaBreach(false);
      else if (f === "testAquaDive") triggerAquaDive(false);
      else if (f === "testAquaBubbles") triggerAquaBubbleStorm();
      else if (f === "testAquaSwell") triggerSturdySwell();
      else if (f === "testAquaTsunami") triggerTsunami();
      else if (f === "testAquaRain") triggerOceanRain();
      else if (f === "testAquaPredator") triggerPredatorChase();
      else if (f === "testAquaWhirlpool") triggerWhirlpool();
      else if (f === "testAquaGeyser" || f === "testFirecracker") triggerHydrothermalGeyserChain();
      else if (f === "testFireworks") triggerJellyfishBloom();
      else if (f === "testMeteor") triggerPlanktonComets();
      else if (f === "testBlast") triggerSonarPulse();
      else if (f === "testTeleport") triggerInkCloudPoof();
      else if (f === "testGlitch") triggerElectricEelZap();
      else if (f === "testBalloon") triggerPufferSuperInflate();
      else if (f === "testPressure") { triggerHydrothermalGeyserChain(); triggerAquaBreach(false); }
      else if (typeof f === "string" && f.startsWith("testDance")) runDanceWaterFx(f);
    }
    if (listener === "message") {
      const text = String(event?.data?.text || "").trim().toLowerCase();
      if (text === "!breach" || text === "!jump") triggerAquaBreach(false);
      else if (text === "!dive") triggerAquaDive(false);
      else if (text === "!bubbles" || text === "!bubble") triggerAquaBubbleStorm();
      else if (text === "!swell") triggerSturdySwell();
      else if (text === "!tsunami") triggerTsunami();
      else if (text === "!rain") triggerOceanRain();
      else if (text === "!predator" || text === "!shark") triggerPredatorChase();
      else if (text === "!whirlpool" || text === "!whirl") triggerWhirlpool();
      else if (text === "!geyser") triggerHydrothermalGeyserChain();
      else if (text === "!jelly" || text === "!jellyfish") triggerJellyfishBloom();
      else if (text === "!sonar") triggerSonarPulse();
            else if (text === "!puff") triggerPufferSuperInflate();
      else if (text === "!ink") triggerInkCloudPoof();
      else if (text === "!plankton") triggerPlanktonComets();
    }
    if (listener === "subscriber-latest" || listener === "tip-latest" || listener === "cheer-latest") {
      triggerAquaBreach(false);
      triggerJellyfishBloom();
    } else if (listener === "raid-latest") {
      triggerTsunami();
    } else if (listener === "follower-latest") {
      spawnBubbleBurst(getHeroCenterX(), AQUA_STATE.heroY + 38, 14, 52);
    }
  });

  window.AquaPhysics = {
    spawnBubbleBurst,
    spawnSurfaceSplash,
    triggerBreach: () => triggerAquaBreach(false),
    triggerDive: () => triggerAquaDive(false),
    triggerBubbleStorm: triggerAquaBubbleStorm,
    triggerSturdySwell,
    triggerTsunami,
    triggerOceanRain,
    triggerPredatorChase,
    triggerWhirlpool,
    triggerHydrothermalGeyserChain,
    triggerJellyfishBloom,
    triggerPlanktonComets,
    triggerSonarPulse,
    triggerInkCloudPoof,
    triggerElectricEelZap,
    triggerPufferSuperInflate,
    applyConfig: applyAquaConfig,
    start: startAquaEngine,
  };

  window.ThemeHooks = {
    themeId: "puffpom-aqua-reef",
    displayName: "PuffPom Aqua Reef Village (v5.0 Waterworld)",
    onInit(ctx) {
      applyAquaConfig(ctx?.config || {});
      startAquaEngine();
    },
    onAlert(eventType) {
      if (eventType === "raid") triggerTsunami();
      else if (eventType === "sub" || eventType === "tip" || eventType === "cheer") triggerAquaBreach(false);
      else if (eventType === "follow") spawnBubbleBurst(getHeroCenterX(), AQUA_STATE.heroY + 38, 12, 48);
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startAquaEngine);
  } else {
    setTimeout(startAquaEngine, 120);
  }
})();

(() => {
  const STORE_KEY = "puffPomAquaReefV1";
  const ThemeBus = {
    emit(hookName, ...args) {
      try {
        if (window.ThemeHooks && typeof window.ThemeHooks[hookName] === "function") {
          return window.ThemeHooks[hookName](...args);
        }
      } catch (err) { /* theme hook isolated */ }
      return undefined;
    }
  };
  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""], totalHarvests: 0, topSupporter: "", topSupporterScore: 0, supporterScores: {}, streamStreakDays: 1, lastStreamDate: "", layoutOverrides: { building: null, hud: null, toast: null } };
  const DIFFICULTY_MULT = { easy: 0.7, normal: 1.0, hard: 1.5 };
  const BUSY_STATES = new Set(["celebrating", "follow", "sub", "support", "raid", "levelup", "harvest", "dance", "vspin", "hspin", "float", "zoomies", "teleport", "magic", "vortex", "giant", "hearts", "bubble", "blast", "balloon", "pressure", "firecracker", "fly-patrol", "fly-coven", "pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
  const DANCE_STYLES = ["dance-groove", "dance-wave", "dance-shuffle", "dance-spin", "dance-boogie", "dance-conga", "dance-hopscotch", "dance-wiggle", "dance-levitate"];
  const COMP_REACT_CLASSES = [
    "comp-harvest",
    "comp-greet",
    "comp-hug",
    "comp-cheer",
    "comp-react-follow",
    "comp-react-sub",
    "comp-react-support",
    "comp-react-raid",
    "comp-react-levelup",
    "comp-react-vspin",
    "comp-react-hspin",
    "comp-react-float",
    "comp-react-zoomies",
    "comp-react-teleport",
    "comp-react-magic",
    "comp-react-giant",
    "comp-react-hearts",
    "comp-react-bubble",
    "comp-react-blast",
    "comp-react-balloon",
    "comp-react-pressure",
    "comp-react-firecracker",
    "comp-react-fly",
    "comp-react-glitch",
    "comp-dance",
    ...DANCE_STYLES,
  ];

  let config = {};
  let state = { ...DEFAULT_STATE };
  let companionNameCursor = 0;
  let compNameTestIdx = 0;
  let milestoneTestIdx = 0;
  let hypeComboTimestamps = [];
  let hypeComboTimer = null;
  let hypeComboCooldownUntil = 0;
  let brbModeActive = false;
  let brbSavedTod = null;
  let activeGoldenHunt = null;
  let goldenHuntInterval = null;
  let vibePresetCycleIdx = 0;
  let lastKeywordReactionTime = 0;
  let keywordTestIdx = 0;
  let toastStyleTestIdx = 0;
  let resizeRelayoutTimer = null;
  let mascotX = 280;
  let mascotFacingLeft = false;
  let mascotState = "idle";
  let stateUnlockTimer = null;
  let collectibles = [];
  let companions = [];
  let renderedDecorCount = 0;
  let eventQueue = [];
  let isProcessingQueue = false;
  let lastCommandTime = 0;
  let lastFirstChatAt = 0;
  let cpTestCycleIdx = 0;
  let goalRolloverTimer = null;
  const greetedChatters = new Set();
  let lastInteractionTime = 0;
  let lastActivityTime = Date.now();
  let spawnTimer = null;
  let rainTimers = [];
  let teleportTimer = null;
  let danceTimer = null;
  let danceBeatTimer = null;
  let danceCycleIdx = 0;
  let loopTimer = null;
  let ambientTimer = null;
  let weatherTimer = null;
  let lastCpTriggerAt = 0;
  let cpWeatherOverrideTimer = null;
  let cpWeatherOverrideMode = "";
  let cpTodOverrideMode = "";
  let cpWeatherCycleIdx = 0;
  let cpPrankCycleIdx = 0;
  let cpDyeTimer = null;
  let cpDyeCycleIdx = 0;
  let frenzyUntil = 0;
  let frenzyTimer = null;
  let lastSeenRewardId = "";
  let lastSeenRewardTitle = "";
  let lastAmbientBubbleTime = 0;
  let todTimer = null;
  let skyVisitorTimer = null;
  let currentTod = "day";
  let heroIdleTargetX = null;
  let heroIdlePauseTicks = 30;
  const TOD_ORDER = ["day", "sunset", "twilight", "night"];
  const sfxPlayer = new Audio();
  const MAX_CONCURRENT_SFX = 2;
  // === EMBEDDED_DEFAULT_SFX_START ===
  // === EMBEDDED_DEFAULT_SFX_START ===
  const EMBEDDED_DEFAULT_SFX = {
    collectSfx: "data:audio/mpeg;base64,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mX/P//DpqXO+//NkxNQV0431cgvUwHSdbv93tqa4c57DUbTgO/6w0VWCCSjJNhpWDUESrDRCwTKvjSbBMQlH2k0QsExCo+eER08iuMIwRFWGo1/9vJbHP//W+0QyLAkXMrXCMEW3FJ6vjlb7yUVp5vrY6hSm56EiCIWHBcVAYXAEKBkDxy//////9biIgBgiCAYIiBHb/lQy//NkxP8jo5HUAjQW2LV//5ZIiWrWfEiJxR6qdrRBik0TpkxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxPMhQ5WMKklN6VVVVVVVNmpMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxH4AgAQAAMgAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    upgradeSfx: "data:audio/mpeg;base64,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qqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    bonkSfx: "data:audio/mpeg;base64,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ZshJaTg0rAKhnFRTDa1YLE0rzf6RJuaj//tpAk2S1e56EQa1ZVM4arY00qnk//NkxNcbs74IBEBFyq7rf9QBEBURZ///+gDB0YHjl9Q6KqHQ636+qKz5RIYHg84kBn/9Ch4IhwGDow/29DFIjBW/RU+qL9FRUT7GKIjDkdv/qqOximVEO31VDs4qJCIwKGiCoNEBMhH2MVFX9PcphEYDBggYR0dLZcylksvVEXRUVEVF//92MUSGjBikO3/q//NkxOsmw8W1RkpLHIqp/QpimERIIhQSCxATIGFqVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxNMYU3T0CijL4VVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    petSfx: "data:audio/mpeg;base64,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MDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    hugSfx: "data:audio/mpeg;base64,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qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    bubbleSfx: "data:audio/mpeg;base64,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VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    fireworksSfx: "data:audio/mpeg;base64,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qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    magicSfx: "data:audio/mpeg;base64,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mcJNcJoQSaEZk+I4jAw7CaEacQTX0GgqiQw4Umhk1KfDqghQUYMTUmWGthk1//NkxP8ic9ncLkjLPexDsNYZaw1DB7xlTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxPgf7AlwLEBH6FVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    glitchSfx: "data:audio/mpeg;base64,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MDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//NkxHwAAANIAAAAAKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    faintSfx: "data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU5LjI3LjEwMAAAAAAAAAAAAAAA//NkxAAZWM6QBVh4AA7jb/tbUzQloB0H0hy74GArxEMzxOuTzc5tAT2buG1+mawzhrjkNYXYDnCRibkLOtRs8f3ve/9Nf0pAePAQdh/+GMTg+D4f8oD4Pg+D9QIAgGH/KAg6XD//5Q5DH//8T//8H3/9qiAhBNk1zwO9kZbk3NaAkGsXMUJKtDsJfwSlyJM5//NkxB0iedrQy5h4AGZzDCEPVyIOFEHuxObSsIY5rKvR5/M8WlWD0fOorPdWuOEPjOGIm8UfyscFjjMbkyWieBX7pjbhDp/u0ymt4sHWMU1jGNYkrav+vq1p7Uj8BCCuiRPgQw8WYCDxrHf772N4UHHVvkv/3/+ac5NAiSDJNzDcqIj2I3MGLHWF1EUJxQYr//NkxBYhUrLpd88YAyw8uUtLZj8EsZRQkPSQxbXfHMhbhQJgNgQbhwlI83FnvkUPa5iCGhCoSG1Us3JDSAwmSyxyHVBgb7GM+RwySf5q53JZzP5/lOX+/kEBJnKNATsKbIP6yl9bDVte77/Yo62lUiKKzDW/z/zRgcl/7tUIICVL9uV3pbK68Xf9ZAkmAwgT//NkxBMgCZLY5sJMbUGUk5cRClYRWWPgphaLCE3KPTo4hNyiq0mo6dSJsVrsmuCFOkXd6Ub0xf/WYgW3290q99/c+JzMnJhVXfPLzU9yLaZ8mA1/9/9FZ+8dOqeU5LX7rv+3+/YmRmh00qtH/dJ/Pc0Xdr3cXk//pq6qgCnPU5GFdqqr98ALo626XfboTgrr//NkxBUe6erUJnmE3LxuFCAOypOHWIAz1ERSQKaeQQAL5TFJmHlFlHPb3icvFAWmjGg0d205dx6TdGE2SOxFvj+sAfiqqZ3as48iJ1rQmLkiIUMTSrD8KUsiglOQyXqODrlRYkopKhuypqEeZY9eKLce7EUKCcu8NjuwQla2AjAsOsq91MVIKEm6Js4TOSQJ//NkxBwfQvLcxnmGnH0tBNkmXAyXrm43PgpVm65dmDkoTM75BbQiGeMDcFk0hF/bszmVnnMrTIjl5T2L7I36ze30Waiy37fpzq+Rcz/VfJTar/wx4VcMOBJz2Lbe9Stzx7WBAwgKgawYkNoW3eiQAkTtzf4dzQ3CKpA9WepJLTEpJKDyaFppKTlzX2N3b1Hl//NkxCIbijLhjnmGWIo0VaZmTFF/oveh1soYtmVc2BaLmnuznm7IX//nKXzSK+W2khFZt96DYVKx2WbQ86QHGqWTa1bgrUNh1eRIcskeOJuIJ6mqJ1HQvvYqwACcuMbZxU+asDhn6XqOSnxfHhakRkz1QlB8uFB+XCm2V0XKExGYe0O0lIFok/4kiD8TD9Dd//NkxDYciWLVRsMMVDnU92/d7tkn5t5L/Uh5MOi7ycqECihVbnDzfVvaWi7hK5yrDTckFFkaAndqPGqzztpBLyfdSu93sRqKTtWBQbctz373cRTAgZV5lmq4KGTrJ7y6E+BIpoStxNQlupXROOggOjOo2qkwUyrKFJZFfeGWrtDNHjkyZQ/LXJPn2drSeZGt//NkxEYcSlLZTnsGVAWH2yWe+yO1qp+b5KFa5Z5buo1WRhpYMqumlrRg6dYZP2pWI87HVYVdodeqwAAgW7m1lMSNGSAUqzCSVkfikNtQLKY/060OoWQytBA+V7FPyYSfaq4CddWYSEObIKlrindzMYnBsZBshTmECKGHB7VscGGMOiUMPKaXU1uSdGHwIZGJ//NkxFcdUVLWBnpGXIRQle0+17pW6qFBrJdYsF2IPRcjsSoswXUk5bsQ2mqCARGB05dhdHqr3xPAKTXRZhlnUTEgVm0SOJGdPcjY76nV3MOUZO0pUQlUFY4m84nNxi4hslKWUgoMBdBQNDGLdPkioseIWkhV8KsfDI8VG2CjplALY0yCAKGVyRBIccq3PkWi//NkxGQc2VbWrnmGXND1ZlSynAtgAbUiAusPubWhAmAy5flFG5HhBLhnR4Na2jRJ4WYu2rTkexgQORWgIxT14olqj7Qn0w7HIopGJ0JF9XOlLTlp1DeevnNnMt7lLRDbek9K0TRPvnSzMcs6SoW5ujTsf9X6rToqXVZN13ku+uXVP+3d/TJVC3ojxPl9TcbV//NkxHMck/LWDnjE3YCQhpyeDKt5JABRZ240Bvj/UiBNAkMIARKy0df3fKba95uVTsLzwmysT5aP+UNomQM4KOetRQ5EfuSvLzhee2R6jV6WC50YwAnoytBYyHGtLPWh97XHmCcOGnDjTACKSWlVATbp9/SZSLEyBKcBRb1EV1sUxEUtuXeKm2QWY8WdhXKi//NkxIMc+aLR7nmGfDeGMEND+I4fZczrGE80jB9mWj1zMmmFBpUtIVViJTF2sYOMENB3brEyJFXLDtmUMzHxfeoUImvezLmsQiHU2EgyUOe4seCBuSVTYOKwkatU9Pi6uo8i47uQr7VAMplGtryNgYAoITkv2uUrGFPcZnBhfSy5sik9GeAOpCjvO4MEiBBb//NkxJIcKebRbnmGqG5DrLUkkMG5BYzmDIUdyzIcFz44wCASEpoYbDYFjhmVckPhaSN2ri6yKXEk0OxRJYSYIFBZK3HzZ4RrDH1TnXe8SqUy/q603NFVvYlCydfSCREFTcvz4BdwfzMsabV2Vtu1QnIJZEUAU0A8hF88DUVKDaWtVS03SCUPSm3flGmfGWXH//NkxKQcOOrSFnpGxKhrWr6owpI0u3+O2a9VkLl8ThEPoLi6D6gO4FpwQOgmCq3CwSCo16S1KGKU8eEsH40xy7GjUJLFHq99T2e68KmSYhuagc3VgKbu7ksGWyvcjsxt00pDYQvg5kbONEIiB40nC4hRYxWmCdaoFu5EwFwksooePPCgUbEHoxhA5C5Nvea+//NkxLYeeXbJdnsMNL4ebs/237uaVttWtruaoPHDBQDrUVQcknOFBpw3HlS8QZ5h02XaPaVYRcTQkdtEi6Lay6kJz1OKbVpU5wmH3EpkjEaFgAgDJybcYl4iGs+9D87SzMwj0nGPNQBtvWnao21EiciJsMyRxfkQm7nxZCy9EdjiDGFHsKYOpI7WkVrtwu6q//NkxL8fuYq8psJMiEruiPmZaw0QiFuKhs01Ky4VAMXWtiwvKpcbIz1iyTYHCzYucIlEPIHfME1ruffqb8eZXNCixGzsruEAAkipybtSNPgKZzw6jM8sBvil+IMF8T88xkIwT05KCKR0ySXhRyr1bFKDUIDiCDCG55ynWz6EI52xdd4KCGgRBg8fBgSHzqCD//NkxMMeMaLGFsGGsJ4RCSDzYRFzbRtmDoac5/ONoOoW3ev2ORNzylRIhzN7qWpatrzjoFFihO86ui3LiOWQApTjGkkt4alcqv2KRGAKPY6sPFHCB5JqSCm9rqdJUmAYsUp2OHVfz1Zzz5CiRp2dwktAMg8A3DwDLBVYssqJbDyGrAL50yMNIBlCnipAGlkk//NkxM0doVbKNnmGrKhw408CB4OFvaRKoe6QLJWKqIy2BlPmXBI98rO+1C6m1WIib/clt231MrBPnnwKhAunNFKGAxhghdiQ0/rPSw6CA+jkooTbvDVBpFbiI4MrYRwiQ4VL01YLGEscKUgz97HrwhLChVLR4uIxjwKks0CTxMNFqgL4DAsXPmhEaJHryxEF//NkxNkdiSK0BnsMME6JQyoPKw5u99Q9Vf+RHxwqGiMC2NqVBty39g0ZBg7k+8ORZ2AKCQNJQBixZuo5i3wKuAIGgGQgYNF7OUri0467tjKikiZlgiQbqOHusXN9pRb1BWYSqSEbdyD8TI3O0uPjU6lyNpPJIlNVMsaQyGiz3JUcgbERNhB2qcJqY80YPnhZ//NkxOUeEWrePtGGksAUJU46ZFN8Q2qrs5bSVrGlAOWP2ZKdCUppS9YOMA8snVLEin1ZUmEmeoEENgYLMmyOnWOraM+/NSpLAoxAgeIvene7KunmlsEUX03yeidN7JHB0MgI0CB0gCcogxaWgxLlVXEg1j+XzE/JxdsrbXLDBmkBIpyb13Cqx5rVe96vJWzN//NkxO8gwc6cFtJG6M5NXbQ5TnIyW9mazoRr00yNk+2l/bXTMVK93QilL+0qp7cyiWJxcX138of/5ToxEBqm5Lbd/qDgAxTYlSQF4fnMOCuFcbMLp6crXUS9Lq16D/hWi/BGZA0JvLkVAzqq+gg5fvgNBB22tS+hW92Wkun0XtQxnXblN6ZxMfxqKAmPP7EA//NkxO8ma7KIDtGFLVKU6zLiy9v/rRzanzM+Vwr9DRIV0GyANCKq0S0ac3tQaUIYQCsqgp1WMQ8raxsCApliCZ8eHGp5kdCYgBJhhWx1KsOWmS0M5jFo1OTkpRChfNFCySBytl3P2bQ1J8eDta5ZvfXMb7zscom9J5Y1YrbDREJpSdy0aMQ6pw1Z0TSb8h6I//NkxNgcKfbOPsMGOuUKu2zS01rSokdYKsETnxfRjSeZshUFtpyjvTxy7HIzAfZ08uMMtyaezx5VoIZBg8BCU0xlNuhzTlgy5WM6JjEAZiMPvI7FBEgUSHBIHhAIEkybJzLFuNdM8vFXkWkIEGYeRcJ0kzyyeRipr6FyU675z+mZ5+fLwYMJhZgug2aVCCmN//NkxOogcT6UDt5MjCJsN49YkoAaVJKZvRel8s1FNRgf4m3FOivda8g1iiACnJiss865nacTI2zLdTMYo7reMOZshJGQi3RpxKqGPEScn8cY5YcWy6Yn101GX0D9NbJQcHQGxMgWCkDulDczbRIuiOqDhtclVNnmYVlwnOXuEGKftIWj4uNSeDpl640alZJK//NkxOshWd6QDtmG7BwYAjhTClyGIKmC5R6MNX1CppQYPPpeuo9tcMQQiA2xyN3/9FUpAKknJLbvsqEUDqNLLjjIDto53Oq0zmcT+cHKPURMBkkmxQ0goEHvtTi3Ng0wpirH/M8zpH0+cgNfZU49akECMTxGiZM5A3h0Ag0EQZiw9UPNIxNcdeuCKB4eHmzq//NkxOgiSUqFRtZSHI3A9I9g42wGhQNIWdspb5GFzdaEeBUC5MFWpcoYZZ2XqhuSiIlRhtmo5EFfo8mKJQQQBoIGDa4QyuDNchh1xNzWzQzUyknMmEE3WZQK78+4VmmlcppM3llQhMHAqxuYB7LrldtNlWs5leyxUJkIIgU0SGB0eGbCpQSkVoWmcj3kweeB//NkxOEfiYq5nsGGlqgmDj2sRSUAwOpcWaXFlRqk3Z2m6u+Rep0usn+mCU5J1E8W4lOWdxlc0DFyoJLIlUHAwyBRozkaAh6bw5myAppFSbwkG9rJmDYawUGGABhw0PEDUl6xCKvtD7ZgPAcdJhGQPCRsuFzO4KmUBV/oqpT24Qyc0EY8OMwcFR0Qm2UjlW50//NkxOUfsPqMDsbMVLohTs1MESVzKiWbZU6IxWRNdWyu8l66d3sb2mRXkRvcv13W6aSLUq66Dv+7HbMvzfXfTlEBEvYFAZemVK2cyuyvuHEiWdpuOal8zBH4KCobDIICpAth19HScFKzgKNQAsuvd3qssDhoIgyD71UIhU2ka6GjUpOQBmtR5JcukfidIPh0//NkxOkl+06ADtpFDBaA5qskDTc+x7aFdxavd9lY9xRggr7r0UzjtC3gsr/+fLD3woPQT9QIElg6+Z0ISUIkQFyA77MWw/QAlJRWJJQmhWtZaXwwuZ5gawbhGGdCIYxmPGgQiDICuRpbPIpLHChOnAfaXSRyG/rwDDtUhenNhg9UBqdpk6/TShHJ353q33V9//NkxNQiuRaABspNBdch50WBxcMqAG7KBwDMWLEhYNKYARf8ekNgASHDB0sKHvJCgV4APNCD6RTNwwLawFhbe+opKS3jxwGUOJuVvQ/SxDDgBk8b+IeHUe1sbzyaHAeBADQ5a4y49Qt6IUJYwO4q1aiTDl+1b8P0ZhBX3OK7eLViehNHpn9Oi4lgxIyxZ3Ti//NkxMwfERKEFs7SVENPqi9AanRAJEnRQ0EBdAyBBei4KiVzQ/rUi6DUeSpc1HU51x+gyT6muoPpCeS4XEOpFJjE+zVsbkxSWu2OB1YVMQ4qZFgdHAd3EaIsA1xxDwBImXEpxtca5IkA0FRAk4ohWqOOPUkYgvDEw9e8ctq5mNHzL1WUz+/J1SnqjK3BMvhD//NkxNIewZ6QHtJG0I3xWv9p1g20z6TPZEkfiO4cfp3kv+31Y1S8cs401+/p39/zaNmOWed92XAAU45ZbdxI1hiWy8OD7ERYhfcrNaurtSCUCQAxPLFxosmfdn0Pv2KMAkJpD9SN5PqoOaSt1e66PNvQhTSXRr+85LrcuCEMHFSJigSt0/QRlrD0R514e/fb//NkxNogQUaIFtJM4dS1///9X/PsGUVtX11Xnzj1q9ugAC+d/d/YHz0Fm7RQjNpFS3Zc6KqmAFOMek1ckOmgT+SE3yoOkXAAOmXg5MAMPafL1F4Yli+pK/EPFZgkmWh0EiW0Eh46y7CCZIynCcrZYyGyg6G3v1OFVjS0QVWOGnw0fsYJThygxSmxIEPOB8JL//NkxNwdKZq9vmIG9wI9502oVFLscu0/IguACKXEKIujMLuFhyQjebu1MLI7lojpAbpyu5LG7KAs4cJnwkPmbL5uUWblen1WJveQcwMm4t58GBgAYcHgAR0A4RCkwcRNqTCqyxkbPNFPYF9brE9Ku61e/duugWwMUOeaLGPahKiRMnu5tQyVfv4alJudVB5f//NkxOohaTKAFs7SUNTmjxqRutTx1H620i+b195f9jub/yMvO3ed+tX+L/t1DVkBgRLKx9uyFeDX3ZWGQNCwGOiAOL0vAKKkRYbXNHB0xu2Ge9Nm40AG3TRS8yMDRSbg8NjOHF/1n2b0RzMES2kPH1OMQIawvLar4N1jX/1pDqeRtuywE9GuRKFGpWVFzVIM//NkxOcg2PKADt6YoVGmFkAPDgRMGT5VgQA4hi3PIux6zqHED+2+13c4nRxewwoQAAlyXfiwXgTToYynS6tiJgv6kUahbl0m0IZy+sJCojGAtsklJbgwYQGTRkBUvGUmMzSIWrwuU1WknuqCn5oh7YBaBSjimU6epn7se/xPwIePpqm0rrzJtfZv+/9+e8uu//NkxOYhGZZwDNsLDKx0oPMb/75rL9/x/6ux/zb/9WsWUVPSA5dTxIglkFlNad0dBMpf9iJQFEANcisimLNaBXzwJBPO3kXhb/uAlC7MyPiIPSkHGCcyLCESTsxRvuxoJVYHpGsgglByy/d7aR9CyDxbUn1L3U/U43i9vb7nHwK8UchUBiwGW9rLnQ6YEEOG//NkxOQcuSKN/n4GpUICd54ggNoSD5IcZqjOjEdgjWF3l84nUxhV3JLOmNA0ShfJ+rrrTstdl7mRPG1IPAaHR0HwdArmhAXRCEbFROoqTIWEIpaalzjE92aP74NA1LIZWB0jkayq3EaWGeZ8m/5ZWRknlCJmP4C8rNpSYu8Vmz6cRqp5ldV1Xz2KkKDVkzZQ//NkxPQieZJoBNMNCEEXIUyr09i1/tNVTEFNRTMuMTAwVVVVVVVVIAnty2wCKzqCwxF2yxp+LL+xmACPcOh2MeWhUlAqepi0eE+FYWFrhxkR80ty+dS2zNeUtzBXd6Zg60M4ThiuZ0EHUaw2zP7i8mpRzPyRKhmXHvTBRj6GMC8MFHXx9AyruSTF2QLMuR1b//NkxO0dGp54FsJGlP7LNdPsvoVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVUVpLLfMhygcagBvpV7iFUXrVJ6PQW+XCNc8Ly56hweIi3xYTuIGstxsHrEC/HdY6EMxV3R2dwLrQq/lTnSeZUi/yIzne9PNzKHzz/4TCwdC6SwdC4hcdaSFzovSSGr3LKkjI1s//NkxOwb4eJ9VssGfNJ6r+7/3+sJ0dhFGA4qFjsaY+vA1kWLC0LWXMAQBMsbElepKG1YGkK2NGfRS91V3rrfxYNY8XYOvWhYF4pKxPQgTAw4ThIEkqHZbNx7JK+YjMsV9bJ1Z3/zHcyr2OQVosecmuU/PhnmAbcacJgKfUGjYFCBkqZU4CR4ZBthtlEKrWtb//NkxOcawe54FsMGXI/vHAUPBlgSEwobNleGjtO3mvVW5h5K9aZ30VIYG0Fw4ZJLTOiGBS6yt7WyEACgJEACCYGIwIudMVPlljrNhXcpNWJJduqlgeGUQpStSNHSYLkmT1LhYwrHy9TPanFGGxCiGQuBtsqyH23zIB0sshRz8krc1ScGU8v2mvG3nJWsfmsA//NkxP8l6XZcBN4YHC+gUIg+4y67fx9ooNPObLvSedvWrcy9MIdNOrCXd/eavqpANYNjAlVwXeZwshCYX9ibV3fqQ27DXmQOey9eTKm/ibR6N96lYdnxzbD8RcJJ8IShfiVCu6000wdNH343VTahzqj05VFAQwax2yLlZGnxA+TVc0Hmm/VWkPHpFuqU/WtT//NkxOoiEXZYBNPS6XNzP8/9/bS/5/Ik/ayvK3X9OvUjEjXYCKWzIlAStXJMhg7kOuXZggBBRuZCXgFkAYKidp3U+IyosxRtnHeJnjB3BW3EnybtGWCq4j5HGgChiQCiE9iUmTnraCy28pOGLxJzkqMGS5tFvO6sXLVzGPOS47Rlr/7LU+rdeYKlhA84D5aS//NkxOQc2ZJkrNMG7R58XEgGLEEFU9oXGnWwhUhZ6lR5JW/ePso2KkggQ9ZC2iLTK0ai+SIDuF9Hdh5YkVXc60QUmvVg7WU6H0cJjTNUTm6w/C3gYC4a8qB2WhILYxbYdOijMGktCGktZc5UuhYTjGDg/KjKWZqtLhI7b8PnbIbCTmykETpsGkKOJD06eNCp//NkxPMiiZJUAtYYPLFSFQGFeovrct94y0RDAudFKxcdlSGGBBnU6ChwWDFbJISESXVOKiCEkg0omOp9gZwsRHBWB2EEQyEu4XrdWnSsEQ0UF22m+sMlfdH5/5E9T6gNVJwWj5ouksSHmT49RnkuwE5P6WE5gOUZjjCZY/P9VpVa8MWNZRb/upHvyp/Avc7n//NkxOsfQXpYBMsNCPcpt24PAB6CiC4MIOrUoLoyZUwQFVMe9kckClxpBTKFRoo1v2f/TYAWAi7MxUOVy4uYDBKXQwWyLpEpUhsgGpwAB4sLEaSqJ8ozRULokKaTy1BZTmVY9LmhrjIDXMnRWgY07Xg1H16S8nb6eZw6K7tXedmZztVTnqmOPI2Eg6Crh4Kh//NkxPElKcJMAt4YPCBoKxEHQkEg7zx2Glu1nU/93//yqnsAOvBILH3ikcOyhrKjzGai6Ycpyyyda3SCHorEuMBpIdBqFYJD8TaF58eSsRXqqN6glKv3EFSu9/WrNOdfB2WA8lCMcdDyV1JvhrqtvT4cf2e/8OF/C5zL/2PM8sjqHy6j51uHCknmLj5ooSO7//NkxN8cGZI8AsvMdLOAyerfUWzutx9pY0hr05MOPIReGrlA8WKGkqGIe6AbjOPJXE5kKM5FEXICmYDCYAewIw3oBXqLEpGNEqMEm3kuJSZjiNljzdCVstTUutKC8l2MsbMP1/L4qSZKk3PbBecrUcrFtDE3mS6hb5uVji2Jzf/330u/tkz7v/XPXW62/78N//NkxPEgcl4MAsMGtPHc/n1HDRfzDP/q3/taxtpqTEFNRaqqGt7IEBaShQEhV0Crixl6osfKqqjB9ZNlVZD4NUmGSzIKMh/KD0nc9nSh3LyHdHdt6EBLfVBNnLToVKcyHR9e6oyvaTR+z/RFtp500UrEdr5maVmRzZTfdDtp1R2fdeq0ViorGNObc01RmDWL//NkxPIf4PIAAsPSEQDMPY5eumoYfwN4dopLyVlgyMJoqFsb1lTIU+gFEEjgZI4FSsyhWkSC3OqoShHriqI4Q2KflaZjI1tPyGogGzUXbMQJBTpwUG2OG100OuoNNkIGRigxouPmGHo3WM9yrHvuamCLPeGyhjzNXK9WlTrKW2KZ2kNr1+f0jYxsiAq+DgR8//NkxO8ck64EDHpEHFbIMOCxbneaQt+PNQoruSO/+ahVTEFNRTMuMTAwVVVVVVVVlluzSScBmKmk7mKuKoquNmkucZVF8LuVJc64WS6yyrG65wtnrnOCesuBesuNO6yy59LLL6aWXHU9Ze8r1h51PWnt9971u8aedxp76eNPWKVNPOJNNPXq408lGLNPBqmk//NkxP8j20HYAnmGvYaL4WeLJcVMQU1EArl1VrsZBQFYGFHQoEfDvhW9RJGwER1ekzRtqoCJi6sGNYMXoZygL98KAmUKAlR+jt/1I1jMtI7twChkx+1PY1I1kNS6AkfrKjWLthgI9kbDNfUyarwCFLKvSnr9CgKxVWM1zh8ZtdjVV6qnVVYzNGY9RM2Y9RJc//NkxOMZoAHpdgjG3QWlF5R8L8VMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxPwf8+mctBiHaVVVVVU3SrVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxH8AoAQAANgAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    danceSfx: "data:audio/mpeg;base64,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MDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NkxHwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
    ambientHearthSfx: "data:audio/mpeg;base64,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",
    ambientRainSfx: "data:audio/mpeg;base64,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",
    ambientForestSfx: "data:audio/mpeg;base64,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",
    ambientNightSfx: "data:audio/mpeg;base64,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",
  };
  // === EMBEDDED_DEFAULT_SFX_END ===
  // === EMBEDDED_DEFAULT_SFX_END ===



  const sfxPool = Array.from({ length: 4 }, () => new Audio());
  let sfxPoolIdx = 0;
  let lastAnySfxAt = 0;
  let lastAmbientChimeAt = 0;
  const lastKindSfxAt = {};
  const ambientAudioEl = new Audio();
  ambientAudioEl.loop = true;
  const previewAudioEl = new Audio();
  let activePreviewSlot = "";
  let ambientFadeTimer = null;
  let ambientDuckTimer = null;
  let ambientDucked = false;
  let audioCtx = null;
  let noiseBuffer = null;
  let ambientNodes = [];
  let ambientTickTimer = null;
  let activeAmbientKind = "off";
  let audioTestCycleIdx = 0;
  let ambientCycleIdx = 0;
  const els = {};

  function num(val, fallback) {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function bool(val, fallback) {
    if (typeof val === "boolean") return val;
    if (val === "true") return true;
    if (val === "false") return false;
    return fallback;
  }

  function str(val, fallback) {
    return typeof val === "string" && val.trim() ? val.trim() : fallback;
  }

  function parseUnlockLevels(raw, fallback) {
    const parts = String(raw || "")
      .split(",")
      .map((s) => Math.max(1, Math.round(num(s.trim(), NaN))))
      .filter((n) => Number.isFinite(n));
    return parts.length === fallback.length ? parts : fallback;
  }

  function formatTemplate(template, vars) {
    return String(template || "").replace(/\{(\w+)\}/g, (_, key) =>
      key in vars ? String(vars[key]) : ""
    );
  }

  function loadGoogleFont(fontName) {
    if (!fontName) return;
    const id = "se-custom-gfont";
    let link = document.getElementById(id);
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@500;700;800&display=swap`;
  }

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
    leaves: "Drifting Bubbles",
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

    // Slot 7: Bottle Message (Twitch custom-reward-id OR map OR title)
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
            reward: titleRaw || config.cpMessageRewardName || "Bottle Message",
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

    // Slot 10: Tuck PuffPom In (Cozy Nap)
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

    // Slot 4: Feed PuffPom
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

  function classifyToastCategory(text) {
    const t = String(text || "").toLowerCase();
    if (/golden harvest|caught|hunt/.test(t)) return "hunt";
    if (/day streak|harvests/.test(t)) return "stats";
    if (/brb|welcome back/.test(t)) return "brb";
    if (/unlocked|hype party|level|sanctuary/.test(t)) return "milestone";
    if (/raid|coven/.test(t)) return "raid";
    if (/sub|patron|gifted|bits|tip/.test(t)) return "sub";
    if (/follow|welcome/.test(t)) return "follow";
    return "default";
  }

  function showToast(text, forcedCat) {
    if (!text || !config.enableToasts) return;
    const anim = config.toastAnimation || "slide-pop";
    const fx = config.toastEffect || "shimmer";
    const fxClass = fx === "shimmer" ? "toast-fx-shimmer" : fx === "aura-pulse" ? "toast-fx-aura" : "";
    const node = document.createElement("div");
    const hasCustomToastPos = Boolean(state?.layoutOverrides?.toast);
    node.className = `toast-banner toast-anim-${anim}${fxClass ? " " + fxClass : ""}${hasCustomToastPos ? " has-custom-pos" : ""}`;
    node.dataset.toastCat = forcedCat || classifyToastCategory(text);
    node.textContent = text;
    if (!config.lowGpuMode && fx === "sparkle-burst") {
      ["✦", "✧", "★"].forEach((glyph, idx) => {
        const sp = document.createElement("span");
        sp.className = `toast-sparkle-dot sp-${idx + 1}`;
        sp.textContent = glyph;
        node.appendChild(sp);
      });
    }
    spawnTransientNode(els.toastLayer, node, 3600);
  }

  function setLevelDirectly(newLevel, newXp) {
    const safeLevel = Math.max(1, Math.min(500, Math.round(newLevel)));
    const xpNeeded = getXpPerLevel();
    state = {
      ...state,
      level: safeLevel,
      xp: Math.max(0, Math.min(xpNeeded - 1, Math.round(newXp || 0))),
      tier: getTierForLevel(safeLevel),
      goalCurrent: Math.max(0, num(state.goalCurrent, 0)),
      goalTarget: Math.max(1, num(state.goalTarget, config.streamGoalTarget || 25)),
      companionNames: normalizeCompanionNames(state.companionNames),
      layoutOverrides: normalizeLayoutOverrides(state.layoutOverrides),
    };
    renderHudAndBuilding(true);
    saveState();
  }

  function awardXp(amount, label, popupX) {
    lastActivityTime = Date.now();
    const xpNeeded = getXpPerLevel();
    const frenzyActive = Date.now() < frenzyUntil;
    const finalAmount = Math.max(1, Math.round(amount * (frenzyActive ? 2 : 1)));
    const prevLevel = state.level;
    state.xp += finalAmount;
    let leveledUp = false;
    let upgraded = false;
    while (state.xp >= xpNeeded) {
      state.xp -= xpNeeded;
      state.level += 1;
      leveledUp = true;
      const nextTier = getTierForLevel(state.level);
      if (nextTier > state.tier) {
        state.tier = nextTier;
        upgraded = true;
        showToast(formatTemplate(config.upgradeBannerText, { level: state.level, tier: state.tier }));
        playSfx(config.upgradeSfx, "upgrade");
      }
    }
    const px = Number.isFinite(popupX) ? popupX : mascotX + 32;
    const displayLabel = frenzyActive
      ? `+${finalAmount} ${config.xpLabel} (2x!)`
      : (label || `+${finalAmount} ${config.xpLabel}`);
    showXpPopup(px, displayLabel);
    renderHudAndBuilding(upgraded);
    advanceStreamGoal("xp", finalAmount);
    if (leveledUp) {
      setMascotState("levelup", 1180);
      spawnSparkles(mascotX, "★");
      triggerCompanionChorus("levelup", 1080);
    }
    if (leveledUp) {
      checkMilestoneUnlocks(prevLevel, state.level);
    }
    saveState();
  }

  function pickCollectibleTier(forceTier) {
    if (forceTier) return forceTier;
    const roll = Math.random() * 100;
    if (roll < config.legendaryDropChance) return "legendary";
    if (roll < config.legendaryDropChance + config.rareDropChance) return "rare";
    return "common";
  }

  function spawnCollectible(forceTier) {
    if (collectibles.length >= config.maxCollectibles) return;
    const rarity = pickCollectibleTier(forceTier);
    const spriteUrl =
      rarity === "legendary"
        ? config.collectibleLegendary || config.collectibleRare || config.collectibleCommon
        : rarity === "rare"
          ? config.collectibleRare || config.collectibleCommon
          : config.collectibleCommon;
    const xpMult = rarity === "legendary" ? 3 : rarity === "rare" ? 2 : 1;

    const stageW = getStageWidth();
    const maxW = Math.max(280, stageW - 76);
    const minX = stageW >= 800 ? Math.min(270, maxW - 120) : Math.min(185, maxW - 90);
    const x = minX + Math.random() * (maxW - minX);
    const el = document.createElement("div");
    el.className = `collectible tier-${rarity}`;
    el.style.left = `${Math.round(x)}px`;

    if (spriteUrl) {
      const img = document.createElement("img");
      img.src = spriteUrl;
      img.alt = "";
      el.appendChild(img);
    } else {
      const dot = document.createElement("div");
      dot.className = "collectible-dot";
      el.appendChild(dot);
    }

    els.collectiblesLayer.appendChild(el);
    collectibles.push({ x, xp: config.xpPerCollectible * xpMult, el });
  }

  function scheduleDrops(count, tier) {
    const drops = Math.min(config.maxCollectibles, Math.max(0, Math.round(count)));
    for (let i = 0; i < drops; i += 1) {
      const dropTier = tier || (i === 0 ? "legendary" : "rare");
      const tid = setTimeout(() => spawnCollectible(dropTier), i * 180);
      rainTimers.push(tid);
    }
  }

  function triggerRain(count, reason, tier, poseState, durationMs) {
    lastActivityTime = Date.now();
    const activePose = poseState || "sub";
    const holdMs = durationMs || (activePose === "raid" ? 1680 : activePose === "support" ? 1380 : activePose === "follow" ? 980 : 1200);
    if (reason) showToast(reason);
    setMascotState(activePose, holdMs);
    spawnSparkles(mascotX, activePose === "raid" ? "✦" : activePose === "support" ? "✧" : "★");
    triggerCompanionChorus(activePose, Math.max(920, holdMs - 140));
    playSfx(config.collectSfx, "collect");
    scheduleDrops(count, tier);
  }

  function spawnMagicBurst(centerX) {
    if (config.lowGpuMode || !config.enableSparkles) return;
    const runes = ["✦", "✧", "✺", "☾", "★", "✵", "✦", "✧", "★"];
    runes.forEach((sym, i) => {
      const tid = setTimeout(() => {
        const el = document.createElement("div");
        el.className = "fx-magic-rune";
        const spread = (i - 4) * 32;
        el.style.left = `${Math.round(Math.max(40, centerX + 54 + spread))}px`;
        el.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 90)}px`);
        el.textContent = sym;
        spawnTransientNode(els.fxLayer, el, 1500);
      }, i * 75);
      rainTimers.push(tid);
    });
  }

  function spawnTeleportFlash(x) {
    if (config.lowGpuMode) return;
    const flash = document.createElement("div");
    flash.className = "fx-teleport-flash";
    flash.style.left = `${Math.round(x + 44)}px`;
    spawnTransientNode(els.fxLayer, flash, 650);
    spawnSparkles(x, "✧");
  }

  function triggerTeleport(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    clearTimeout(teleportTimer);
    if (reason) showToast(reason);
    const oldX = mascotX;
    spawnTeleportFlash(oldX);
    setMascotState("teleport", 1080);
    triggerCompanionChorus("teleport", 980);
    playSfx(config.collectSfx, "teleport");

    teleportTimer = setTimeout(() => {
      const stageW = getStageWidth();
      const minX = stageW >= 800 ? 240 : 140;
      const maxX = Math.max(minX + 120, stageW - 160);
      let nextX = minX + Math.random() * (maxX - minX);
      if (Math.abs(nextX - oldX) < 160) {
        nextX = oldX > (minX + maxX) / 2 ? minX + 30 : maxX - 30;
      }
      applyMascotFacing(nextX < oldX);
      mascotX = Math.round(nextX);
      els.mascotWrap.style.left = `${mascotX}px`;
      spawnTeleportFlash(mascotX);
    }, 440);

    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function spawnSkyfallItem(kind) {
    if (config.lowGpuMode || !config.enableSkyfallFx) return;
    const stageW = getStageWidth();
    const x = 120 + Math.random() * Math.max(200, stageW - 220);
    const el = document.createElement("div");
    el.className = `fx-skydrop kind-${kind}`;
    el.style.left = `${Math.round(x)}px`;
    el.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 90)}px`);
    el.style.setProperty("--rot", `${Math.random() > 0.5 ? 340 : -340}deg`);
    el.style.setProperty("--fall-dur", `${(1.05 + Math.random() * 0.45).toFixed(2)}s`);

    const spriteUrl =
      kind === "nut"
        ? config.collectibleLegendary || config.collectibleCommon
        : config.collectibleRare || config.collectibleCommon;

    if (spriteUrl) {
      const img = document.createElement("img");
      img.src = spriteUrl;
      img.alt = "";
      el.appendChild(img);
    } else {
      const fb = document.createElement("div");
      fb.className = "fx-skydrop-fallback";
      el.appendChild(fb);
    }
    spawnTransientNode(els.fxLayer, el, 1800);
  }

  function triggerSkyfallShower(kind, dropCount, reason) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("magic", 1680);
    spawnMagicBurst(mascotX);
    triggerCompanionChorus("magic", 1500);
    playSfx(config.upgradeSfx, "magic");

    const visualCount = Math.max(6, Math.min(14, (dropCount || 5) + 4));
    for (let i = 0; i < visualCount; i += 1) {
      const itemKind = kind === "mixed" ? (i % 2 === 0 ? "nut" : "potion") : kind;
      const tid = setTimeout(() => spawnSkyfallItem(itemKind), i * 115);
      rainTimers.push(tid);
    }
    const tier = kind === "nut" ? "legendary" : kind === "potion" ? "rare" : null;
    scheduleDrops(Math.max(3, dropCount || 5), tier);
  }

  function triggerFireworks(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("levelup", 1450);
    triggerCompanionChorus("levelup", 1350);
    playSfx(config.upgradeSfx, "fireworks");

    if (!config.lowGpuMode && config.enableSparkles) {
      const stageW = getStageWidth();
      const origins = [
        { x: Math.round(stageW * 0.28), y: 245 },
        { x: Math.round(stageW * 0.56), y: 280 },
        { x: Math.round(stageW * 0.78), y: 235 },
      ];
      const palette = ["#ffd166", "#ff8fa3", "#a8e6cf", "#f6ca6e", "#c7b8ff"];
      const glyphs = ["✦", "★", "✧", "✺"];
      origins.forEach((orig, vIdx) => {
        const tid = setTimeout(() => {
          for (let i = 0; i < 10; i += 1) {
            const angle = (Math.PI * 2 * i) / 10;
            const radius = 58 + (i % 2) * 26;
            const sp = document.createElement("div");
            sp.className = "fx-firework-spark";
            sp.style.left = `${orig.x}px`;
            sp.style.bottom = `${orig.y}px`;
            sp.style.setProperty("--fx", `${Math.round(Math.cos(angle) * radius)}px`);
            sp.style.setProperty("--fy", `${Math.round(Math.sin(angle) * radius)}px`);
            sp.style.setProperty("--fw-color", palette[(i + vIdx) % palette.length]);
            sp.textContent = glyphs[i % glyphs.length];
            spawnTransientNode(els.fxLayer, sp, 1250);
          }
        }, vIdx * 360);
        rainTimers.push(tid);
      });
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerMeteorShower(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("float", 1880);
    triggerCompanionChorus("float", 1700);
    playSfx(config.upgradeSfx, "meteor");

    if (!config.lowGpuMode && config.enableSparkles) {
      const stageW = getStageWidth();
      for (let i = 0; i < 7; i += 1) {
        const tid = setTimeout(() => {
          const m = document.createElement("div");
          m.className = "fx-meteor";
          m.style.left = `${Math.round(stageW * (0.08 + (i % 4) * 0.22))}px`;
          m.style.bottom = `${230 + (i % 3) * 32}px`;
          spawnTransientNode(els.fxLayer, m, 1350);
        }, i * 190);
        rainTimers.push(tid);
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerVortex(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("vortex", 1780);
    triggerCompanionChorus("magic", 1550);
    playSfx(config.collectSfx, "vortex");

    if (!config.lowGpuMode && config.enableSparkles) {
      for (let i = 0; i < 10; i += 1) {
        const tid = setTimeout(() => {
          const leaf = document.createElement("div");
          leaf.className = "fx-vortex-leaf";
          leaf.style.left = `${Math.round(mascotX + 52)}px`;
          const side = i % 2 === 0 ? 1 : -1;
          leaf.style.setProperty("--vx1", `${side * (55 + (i % 3) * 24)}px`);
          leaf.style.setProperty("--vx2", `${-side * (65 + (i % 3) * 28)}px`);
          if (config.collectibleCommon && i % 2 === 0) {
            const img = document.createElement("img");
            img.src = config.collectibleCommon;
            img.alt = "";
            leaf.appendChild(img);
          } else {
            leaf.textContent = i % 3 === 0 ? "✦" : "✧";
          }
          spawnTransientNode(els.fxLayer, leaf, 1650);
        }, i * 110);
        rainTimers.push(tid);
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerGiantGrow(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("giant", 2380);
    spawnSparkles(mascotX, "★");
    triggerCompanionChorus("giant", 2100);
    playSfx(config.upgradeSfx, "giant");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerHeartFountain(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("hearts", 1580);
    triggerCompanionChorus("hearts", 1480);
    playSfx(config.collectSfx, "hearts");

    if (!config.lowGpuMode && config.enableSparkles) {
      const colors = ["#ff7aa2", "#ffb3c6", "#f6ca6e", "#ff9e7d"];
      const sources = [mascotX + 56, ...companions.map((c) => c.x + 28)];
      for (let i = 0; i < 12; i += 1) {
        const tid = setTimeout(() => {
          const sx = sources[i % sources.length];
          const h = document.createElement("div");
          h.className = "fx-heart";
          h.style.left = `${Math.round(sx + (Math.random() - 0.5) * 30)}px`;
          h.style.setProperty("--hx", `${Math.round((Math.random() - 0.5) * 64)}px`);
          h.style.setProperty("--heart-color", colors[i % colors.length]);
          h.textContent = i % 3 === 0 ? "♡" : "♥";
          spawnTransientNode(els.fxLayer, h, 1800);
        }, i * 105);
        rainTimers.push(tid);
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function spawnRingFx(cls, x, bottomPx, color) {
    if (config.lowGpuMode) return;
    const ring = document.createElement("div");
    ring.className = cls;
    ring.style.left = `${Math.round(x)}px`;
    if (bottomPx !== undefined) ring.style.bottom = `${bottomPx}px`;
    if (color) ring.style.setProperty("--ring-color", color);
    spawnTransientNode(els.fxLayer, ring, 900);
  }

  function triggerBubblePop(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("bubble", 2180);
    triggerCompanionChorus("bubble", 2000);
    playSfx(config.collectSfx, "bubble");

    if (!config.lowGpuMode) {
      const heroBubble = document.createElement("div");
      heroBubble.className = "fx-char-bubble";
      heroBubble.style.left = `${Math.round(mascotX - 1)}px`;
      spawnTransientNode(els.fxLayer, heroBubble, 2000);

      companions.forEach((c, idx) => {
        const tid = setTimeout(() => {
          if (!c.el.isConnected) return;
          const b = document.createElement("div");
          b.className = "fx-char-bubble mini";
          b.style.left = `${Math.round(c.x - 4)}px`;
          spawnTransientNode(els.fxLayer, b, 1950);
        }, idx * 80);
        rainTimers.push(tid);
      });

      const popTid = setTimeout(() => {
        spawnRingFx("fx-pop-ring", mascotX + 16, 72, "#b8ecff");
        spawnSparkles(mascotX, "○");
        companions.forEach((c) => spawnSparkles(c.x - 10, "∘"));
      }, 1520);
      rainTimers.push(popTid);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerBlast(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("blast", 1280);
    triggerCompanionChorus("blast", 1180);
    playSfx(config.upgradeSfx, "blast");

    if (!config.lowGpuMode) {
      const t1 = setTimeout(() => {
        spawnRingFx("fx-blast-ring", mascotX + 12, 26, "#ffd166");
        spawnSparkles(mascotX, "⚡");
      }, 210);
      const t2 = setTimeout(() => {
        spawnRingFx("fx-blast-ring", mascotX + 12, 26, "#ff8c5a");
        for (let i = 0; i < 8; i += 1) {
          const angle = (Math.PI * 2 * i) / 8;
          const sp = document.createElement("div");
          sp.className = "fx-firework-spark";
          sp.style.left = `${Math.round(mascotX + 62)}px`;
          sp.style.bottom = "68px";
          sp.style.setProperty("--fx", `${Math.round(Math.cos(angle) * 92)}px`);
          sp.style.setProperty("--fy", `${Math.round(Math.sin(angle) * 74)}px`);
          sp.style.setProperty("--fw-color", i % 2 === 0 ? "#ffd166" : "#ff8c5a");
          sp.textContent = i % 2 === 0 ? "✦" : "★";
          spawnTransientNode(els.fxLayer, sp, 1150);
        }
      }, 330);
      rainTimers.push(t1, t2);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerBalloonBurst(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("balloon", 1980);
    triggerCompanionChorus("balloon", 1820);
    playSfx(config.upgradeSfx, "balloon");

    if (!config.lowGpuMode) {
      const burstTid = setTimeout(() => {
        spawnRingFx("fx-pop-ring", mascotX + 16, 42, "#ff8fa3");
        spawnRingFx("fx-blast-ring", mascotX + 12, 34, "#ffd166");
        const colors = ["#ff7aa2", "#ffd166", "#a8e6cf", "#c7b8ff", "#ff9e7d"];
        for (let i = 0; i < 10; i += 1) {
          const angle = (Math.PI * 2 * i) / 10;
          const sp = document.createElement("div");
          sp.className = "fx-firework-spark";
          sp.style.left = `${Math.round(mascotX + 64)}px`;
          sp.style.bottom = "82px";
          sp.style.setProperty("--fx", `${Math.round(Math.cos(angle) * 86)}px`);
          sp.style.setProperty("--fy", `${Math.round(Math.sin(angle) * 82)}px`);
          sp.style.setProperty("--fw-color", colors[i % colors.length]);
          sp.textContent = i % 2 === 0 ? "✦" : "★";
          spawnTransientNode(els.fxLayer, sp, 1150);
        }
      }, 1360);
      rainTimers.push(burstTid);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerPressureBurst(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("pressure", 1980);
    triggerCompanionChorus("pressure", 1820);
    playSfx(config.upgradeSfx, "pressure");

    if (!config.lowGpuMode) {
      // Venting steam puffs during pressure buildup
      for (let i = 0; i < 6; i += 1) {
        const tid = setTimeout(() => {
          const p = document.createElement("div");
          p.className = "fx-steam-puff";
          const side = i % 2 === 0 ? 1 : -1;
          p.style.left = `${Math.round(mascotX + 58 + side * 24)}px`;
          p.style.setProperty("--sx", `${side * (46 + (i % 3) * 16)}px`);
          p.style.setProperty("--sy", `${-32 - (i % 3) * 18}px`);
          p.style.setProperty("--puff-color", i % 2 === 0 ? "#ffffff" : "#ffd6a5");
          p.textContent = i % 2 === 0 ? "☁" : "♨";
          spawnTransientNode(els.fxLayer, p, 1000);
        }, 220 + i * 145);
        rainTimers.push(tid);
      }
      // Explosive pressure launch ring + sparks
      const launchTid = setTimeout(() => {
        spawnRingFx("fx-blast-ring", mascotX + 12, 18, "#ffe08a");
        spawnRingFx("fx-pop-ring", mascotX + 16, 26, "#ffffff");
        spawnSparkles(mascotX, "★");
      }, 1120);
      rainTimers.push(launchTid);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerFirecracker(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("firecracker", 1780);
    triggerCompanionChorus("firecracker", 1680);
    playSfx(config.upgradeSfx, "firecracker");

    if (!config.lowGpuMode) {
      const stageW = getStageWidth();
      const colors = ["#ff595e", "#ffca3a", "#ff924c", "#ffd166", "#ff6b6b"];
      const glyphs = ["✸", "✹", "✦", "★"];
      for (let i = 0; i < 10; i += 1) {
        const tid = setTimeout(() => {
          const px = Math.round(stageW * (0.14 + (i / 9) * 0.72));
          const py = 26 + (i % 3) * 34;
          const pop = document.createElement("div");
          pop.className = "fx-cracker-pop";
          pop.style.left = `${px}px`;
          pop.style.bottom = `${py}px`;
          pop.style.setProperty("--fc-color", colors[i % colors.length]);
          spawnTransientNode(els.fxLayer, pop, 600);

          for (let s = 0; s < 4; s += 1) {
            const ang = (Math.PI * 2 * s) / 4 + (i % 2) * 0.4;
            const sp = document.createElement("div");
            sp.className = "fx-cracker-spark";
            sp.style.left = `${px + 14}px`;
            sp.style.bottom = `${py + 14}px`;
            sp.style.setProperty("--cx", `${Math.round(Math.cos(ang) * 44)}px`);
            sp.style.setProperty("--cy", `${Math.round(Math.sin(ang) * 40 - 16)}px`);
            sp.style.setProperty("--fc-color", colors[(i + s) % colors.length]);
            sp.textContent = glyphs[(i + s) % glyphs.length];
            spawnTransientNode(els.fxLayer, sp, 780);
          }
        }, i * 140);
        rainTimers.push(tid);
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function spawnFlightTrail(x, bottomPx, dirSign) {
    if (config.lowGpuMode || !config.enableSparkles) return;
    const tr = document.createElement("div");
    tr.className = "fx-flight-trail";
    tr.style.left = `${Math.round(x)}px`;
    tr.style.bottom = `${Math.round(bottomPx)}px`;
    tr.style.setProperty("--tx", `${-dirSign * 34}px`);
    if (config.collectibleCommon && Math.random() < 0.55) {
      const img = document.createElement("img");
      img.src = config.collectibleCommon;
      img.alt = "";
      tr.appendChild(img);
    } else {
      tr.textContent = Math.random() < 0.5 ? "✦" : "✧";
    }
    spawnTransientNode(els.fxLayer, tr, 1150);
  }

  function triggerSkyPatrol(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("fly-patrol", 2780);
    triggerCompanionChorus("follow", 1300);
    playSfx(config.upgradeSfx, "fly");

    if (!config.lowGpuMode) {
      const dir = mascotFacingLeft ? -1 : 1;
      const waypoints = [
        [mascotX + dir * 45, 95],
        [mascotX + dir * 135, 155],
        [mascotX + dir * 165, 190],
        [mascotX + dir * 60, 210],
        [mascotX - dir * 55, 185],
        [mascotX - dir * 105, 130],
        [mascotX - dir * 35, 70],
      ];
      waypoints.forEach(([wx, wy], i) => {
        const tid = setTimeout(() => {
          spawnFlightTrail(Math.max(40, Math.min(getStageWidth() - 60, wx + 48)), wy, dir);
        }, 220 + i * 310);
        rainTimers.push(tid);
      });
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerCovenFlight(reason, dropCount, forceTier) {
    lastActivityTime = Date.now();
    if (reason) showToast(reason);
    setMascotState("fly-coven", 2920);
    triggerCompanionChorus("fly", 2780);
    playSfx(config.upgradeSfx, "fly");

    if (!config.lowGpuMode) {
      const dir = mascotFacingLeft ? -1 : 1;
      for (let i = 0; i < 8; i += 1) {
        const tid = setTimeout(() => {
          spawnFlightTrail(mascotX + 52 + (i % 3 - 1) * 44, 115 + (i % 4) * 26, dir);
          companions.forEach((c, cIdx) => {
            if ((i + cIdx) % 2 === 0) {
              spawnFlightTrail(c.x + 28, 92 + (cIdx % 3) * 24, c.dir);
            }
          });
        }, 260 + i * 280);
        rainTimers.push(tid);
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function showShoutoutBubble(text, x, bottomPx, durationMs) {
    if (!text || !config.enableShoutoutBubbles || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-shoutout-bubble";
    const stageW = getStageWidth();
    const safeX = Math.max(95, Math.min(stageW - 95, Math.round(x ?? mascotX + 74)));
    node.style.left = `${safeX}px`;
    node.style.bottom = `${Math.round(bottomPx ?? 162)}px`;
    node.textContent = text;
    spawnTransientNode(els.fxLayer, node, Math.max(1800, num(durationMs, 2750)));
  }

  function getHeroLiveBottom() {
    const raw = els.mascotWrap ? parseFloat(els.mascotWrap.style.bottom) : NaN;
    return Number.isFinite(raw) ? raw : 52;
  }

  function triggerAquaEmoteBubbles(x, y, count, spread) {
    if (window.AquaPhysics && typeof window.AquaPhysics.spawnBubbleBurst === "function") {
      window.AquaPhysics.spawnBubbleBurst(x, y, count || 10, spread || 42);
    }
  }

  function triggerPetInteraction(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("pet", 1620);
    showShoutoutBubble(`🫧 Thanks for the fin-pats, ${who}!`, mascotX + 74, hy + 132);
    triggerAquaEmoteBubbles(mascotX + 74, hy + 72, 12, 46);
    if (!config.lowGpuMode) {
      const hand = document.createElement("div");
      hand.className = "fx-pat-hand";
      hand.style.left = `${Math.round(mascotX + 74)}px`;
      hand.style.bottom = `${Math.round(hy + 104)}px`;
      hand.textContent = "🫧";
      spawnTransientNode(els.fxLayer, hand, 1500);
      const colors = ["#5ce1e6", "#ff9ebb", "#aef6ff"];
      for (let i = 0; i < 6; i += 1) {
        const tid = setTimeout(() => {
          const h = document.createElement("div");
          h.className = "fx-heart";
          h.style.left = `${Math.round(mascotX + 46 + i * 11)}px`;
          h.style.bottom = `${Math.round(hy + 78)}px`;
          h.style.setProperty("--hx", `${Math.round((i % 2 === 0 ? 1 : -1) * (16 + i * 5))}px`);
          h.style.setProperty("--heart-color", colors[i % colors.length]);
          h.textContent = i % 2 === 0 ? "♥" : "🫧";
          spawnTransientNode(els.fxLayer, h, 1750);
        }, i * 110);
        rainTimers.push(tid);
      }
    }
    companions.forEach((c) => {
      if (Math.abs(c.x - mascotX) < 220) triggerCompanionReaction(c, "comp-greet", 760, "🫧");
    });
    playSfx(config.collectSfx, "pet");
    if (config.interactionXpReward > 0) {
      awardXp(config.interactionXpReward, `+${config.interactionXpReward} ${config.xpLabel}`, mascotX + 36);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerBonkInteraction(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("bonk", 1520);
    showShoutoutBubble(`💦 Splash boop! (${who})`, mascotX + 74, hy + 128);
    triggerAquaEmoteBubbles(mascotX + 74, hy + 66, 16, 56);
    if (window.AquaPhysics && typeof window.AquaPhysics.spawnSurfaceSplash === "function") {
      window.AquaPhysics.spawnSurfaceSplash(mascotX + 74, 1.1);
    }
    if (!config.lowGpuMode) {
      const dropColors = ["#5ce1e6", "#aef6ff", "#ffffff"];
      for (let i = 0; i < 4; i += 1) {
        const tid = setTimeout(() => {
          const st = document.createElement("div");
          st.className = "fx-dizzy-star";
          st.style.left = `${Math.round(mascotX + 60 + (i - 1.5) * 14)}px`;
          st.style.bottom = `${Math.round(hy + 92)}px`;
          st.style.setProperty("--dsx1", `${(i % 2 === 0 ? 1 : -1) * (32 + i * 7)}px`);
          st.style.setProperty("--dsx2", `${(i % 2 === 0 ? -1 : 1) * (28 + i * 7)}px`);
          st.style.setProperty("--star-color", dropColors[i % dropColors.length]);
          st.textContent = i % 2 === 0 ? "💦" : "🫧";
          spawnTransientNode(els.fxLayer, st, 1400);
        }, 90 + i * 95);
        rainTimers.push(tid);
      }
      spawnRingFx("fx-pop-ring", mascotX + 20, Math.round(hy + 44), "#5ce1e6");
    }
    companions.forEach((c) => triggerCompanionReaction(c, "comp-greet", 760, "💦"));
    playSfx(config.collectSfx, "bonk");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerHugInteraction(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("hug", 2400);
    showShoutoutBubble(`🫧 Reef huddle from ${who}!`, mascotX + 74, hy + 134);
    triggerAquaEmoteBubbles(mascotX + 74, hy + 56, 18, 72);

    const stageW = getStageWidth();
    const offsets = [-46, 52, -88, 94, -126, 132];
    const now = Date.now();
    companions.forEach((c, idx) => {
      const target = Math.max(120, Math.min(stageW - 96, mascotX + (offsets[idx] || 60)));
      c.huddleTargetX = target;
      c.huddleUntil = now + 2450;
      c.pauseTicks = 0;
      c.el.classList.remove("is-paused", "comp-sleeping");
      setCompanionPose(c, false);
    });

    if (!config.lowGpuMode) {
      const colors = ["#5ce1e6", "#ff9ebb", "#aef6ff", "#ffd166"];
      for (let i = 0; i < 10; i += 1) {
        const tid = setTimeout(() => {
          const h = document.createElement("div");
          h.className = "fx-heart";
          h.style.left = `${Math.round(mascotX + 36 + (Math.random() - 0.5) * 96)}px`;
          h.style.bottom = `${Math.round(hy + 62)}px`;
          h.style.setProperty("--hx", `${Math.round((Math.random() - 0.5) * 60)}px`);
          h.style.setProperty("--heart-color", colors[i % colors.length]);
          h.textContent = i % 2 === 0 ? "🫧" : "♥";
          spawnTransientNode(els.fxLayer, h, 1800);
        }, 200 + i * 130);
        rainTimers.push(tid);
      }
    }
    playSfx(config.upgradeSfx, "hug");
    if (config.interactionXpReward > 0) {
      awardXp(config.interactionXpReward, `+${config.interactionXpReward} ${config.xpLabel}`, mascotX + 36);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerPeekInteraction(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("peek", 2480);
    showShoutoutBubble(`👀 Reef peekaboo, ${who}!`, mascotX + 74, Math.max(96, hy + 96));
    triggerAquaEmoteBubbles(mascotX + 74, 22, 10, 38);
    const popTid = setTimeout(() => {
      spawnSparkles(mascotX, "🫧");
      triggerAquaEmoteBubbles(mascotX + 74, hy + 46, 14, 48);
    }, 1850);
    rainTimers.push(popTid);
    playSfx(config.collectSfx, "peek");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function spawnEmoteBadge(x, bottomPx, emoji) {
    if (config.lowGpuMode || !els.fxLayer) return;
    const el = document.createElement("div");
    el.className = "fx-emote-badge";
    el.style.left = `${Math.round(x)}px`;
    el.style.bottom = `${Math.round(bottomPx)}px`;
    el.textContent = emoji;
    spawnTransientNode(els.fxLayer, el, 1600);
  }

  function triggerWaveEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("wave", 1620);
    showShoutoutBubble(`🌊 Fin wave, ${who}!`, mascotX + 74, hy + 132);
    spawnEmoteBadge(mascotX + 112, hy + 96, "🌊");
    triggerAquaEmoteBubbles(mascotX + 74, hy + 64, 12, 46);
    spawnRingFx("fx-pop-ring", mascotX + 26, Math.round(hy + 48), "#5ce1e6");
    companions.forEach((c) => triggerCompanionReaction(c, "comp-greet", 760, "🫧"));
    playSfx(config.collectSfx, "wave");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerCheerEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("cheer", 1720);
    showShoutoutBubble(`🐚 Reef hype, ${who}!`, mascotX + 74, hy + 134);
    spawnEmoteBadge(mascotX + 114, hy + 102, "🐚");
    triggerAquaEmoteBubbles(mascotX + 74, hy + 68, 20, 64);
    companions.forEach((c) => triggerCompanionReaction(c, "comp-cheer", 1620, "🫧"));
    if (!config.lowGpuMode) {
      const colors = ["#5ce1e6", "#aef6ff", "#ffd166", "#ff9ebb", "#7ef7e6"];
      for (let i = 0; i < 10; i += 1) {
        const angle = (Math.PI * 2 * i) / 10;
        const sp = document.createElement("div");
        sp.className = "fx-firework-spark";
        sp.style.left = `${Math.round(mascotX + 74)}px`;
        sp.style.bottom = `${Math.round(hy + 74)}px`;
        sp.style.setProperty("--fx", `${Math.round(Math.cos(angle) * 76)}px`);
        sp.style.setProperty("--fy", `${Math.round(Math.sin(angle) * 64 - 28)}px`);
        sp.style.setProperty("--fw-color", colors[i % colors.length]);
        sp.textContent = i % 3 === 0 ? "🫧" : (i % 3 === 1 ? "✦" : "🐚");
        spawnTransientNode(els.fxLayer, sp, 1250);
      }
    }
    playSfx(config.upgradeSfx, "cheer");
    if (config.interactionXpReward > 0) {
      awardXp(config.interactionXpReward, `+${config.interactionXpReward} ${config.xpLabel}`, mascotX + 36);
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerCryEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("cry", 1980);
    showShoutoutBubble(`🫧 Aww, ${who}...`, mascotX + 74, hy + 126);
    triggerAquaEmoteBubbles(mascotX + 74, hy + 74, 14, 40);
    if (!config.lowGpuMode) {
      for (let i = 0; i < 8; i += 1) {
        const tid = setTimeout(() => {
          const td = document.createElement("div");
          td.className = "fx-heart";
          const side = i % 2 === 0 ? 1 : -1;
          td.style.left = `${Math.round(mascotX + 74 + side * 18)}px`;
          td.style.bottom = `${Math.round(hy + 74)}px`;
          td.style.setProperty("--hx", `${side * (20 + (i % 3) * 10)}px`);
          td.style.setProperty("--heart-color", "#aef6ff");
          td.textContent = i % 2 === 0 ? "🫧" : "💧";
          spawnTransientNode(els.fxLayer, td, 1450);
        }, i * 160);
        rainTimers.push(tid);
      }
    }
    playSfx(config.collectSfx, "cry");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerBlushEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("blush", 1780);
    showShoutoutBubble(`🪸 Oh stop it, ${who}!`, mascotX + 74, hy + 130);
    spawnEmoteBadge(mascotX + 110, hy + 94, "🪸");
    triggerAquaEmoteBubbles(mascotX + 74, hy + 68, 10, 36);
    if (!config.lowGpuMode) {
      const colors = ["#ff9ebb", "#ffb3c6", "#5ce1e6"];
      for (let i = 0; i < 6; i += 1) {
        const tid = setTimeout(() => {
          const h = document.createElement("div");
          h.className = "fx-heart";
          h.style.left = `${Math.round(mascotX + 44 + i * 12)}px`;
          h.style.bottom = `${Math.round(hy + 76)}px`;
          h.style.setProperty("--hx", `${Math.round((i % 2 === 0 ? 1 : -1) * 18)}px`);
          h.style.setProperty("--heart-color", colors[i % colors.length]);
          h.textContent = i % 2 === 0 ? "💕" : "🫧";
          spawnTransientNode(els.fxLayer, h, 1750);
        }, i * 130);
        rainTimers.push(tid);
      }
    }
    playSfx(config.collectSfx, "blush");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerPoutEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("pout", 1680);
    showShoutoutBubble(`🐡 Hmph! ${who}!`, mascotX + 74, hy + 132);
    spawnEmoteBadge(mascotX + 108, hy + 100, "🐡");
    triggerAquaEmoteBubbles(mascotX + 74, hy + 72, 16, 48);
    if (!config.lowGpuMode) {
      for (let i = 0; i < 5; i += 1) {
        const tid = setTimeout(() => {
          const p = document.createElement("div");
          p.className = "fx-steam-puff";
          const side = i % 2 === 0 ? 1 : -1;
          p.style.left = `${Math.round(mascotX + 64 + side * 24)}px`;
          p.style.bottom = `${Math.round(hy + 76)}px`;
          p.style.setProperty("--sx", `${side * 38}px`);
          p.style.setProperty("--sy", "-52px");
          p.style.setProperty("--puff-color", "#aef6ff");
          p.textContent = i % 2 === 0 ? "🫧" : "💢";
          spawnTransientNode(els.fxLayer, p, 1050);
        }, 140 + i * 200);
        rainTimers.push(tid);
      }
    }
    playSfx(config.collectSfx, "pout");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerFaintEmote(user, dropCount, forceTier) {
    lastActivityTime = Date.now();
    const who = user || "Viewer";
    const hy = getHeroLiveBottom();
    setMascotState("faint", 2480);
    showShoutoutBubble(`🫧 ${who} knocked me belly-up!`, mascotX + 74, hy + 136);
    triggerAquaEmoteBubbles(mascotX + 74, hy + 68, 18, 50);
    if (!config.lowGpuMode) {
      const tid = setTimeout(() => {
        spawnEmoteBadge(mascotX + 66, hy + 114, "💫");
        for (let i = 0; i < 4; i += 1) {
          const st = document.createElement("div");
          st.className = "fx-dizzy-star";
          st.style.left = `${Math.round(mascotX + 50 + i * 16)}px`;
          st.style.bottom = `${Math.round(hy + 102)}px`;
          st.style.setProperty("--dsx1", `${(i % 2 === 0 ? 1 : -1) * 28}px`);
          st.style.setProperty("--dsx2", `${(i % 2 === 0 ? -1 : 1) * 26}px`);
          st.style.setProperty("--star-color", i % 2 === 0 ? "#5ce1e6" : "#ffd166");
          st.textContent = i % 2 === 0 ? "🫧" : "✦";
          spawnTransientNode(els.fxLayer, st, 1450);
        }
      }, 650);
      rainTimers.push(tid);
    }
    playSfx(config.collectSfx, "faint");
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerGlitch(reason, dropCount, forceTier, userName) {
    lastActivityTime = Date.now();
    const hy = getHeroLiveBottom();
    if (userName) {
      showShoutoutBubble(`⚡ ${userName} zapped the reef!`, mascotX + 74, hy + 134);
      if (config.interactionXpReward > 0) {
        awardXp(config.interactionXpReward, `+${config.interactionXpReward} ${config.xpLabel}`, mascotX + 24);
      }
    } else if (reason) {
      showToast(reason);
    }
    setMascotState("glitch", 1680);
    triggerCompanionChorus("glitch", 1580);
    if (window.AquaPhysics && typeof window.AquaPhysics.triggerElectricEelZap === "function") {
      window.AquaPhysics.triggerElectricEelZap();
    } else {
      playSfx(config.upgradeSfx, "glitch");
    }

    if (!config.lowGpuMode) {
      const activeSrc = els.mascotImg && els.mascotImg.getAttribute("src");
      if (activeSrc) {
        ["cyan", "magenta"].forEach((tint) => {
          const ghost = document.createElement("div");
          ghost.className = `fx-glitch-ghost ${tint}${mascotFacingLeft ? " facing-left" : ""}`;
          ghost.style.left = `${Math.round(mascotX)}px`;
          ghost.style.bottom = `${Math.round(hy)}px`;
          const gImg = document.createElement("img");
          gImg.src = activeSrc;
          gImg.alt = "";
          ghost.appendChild(gImg);
          spawnTransientNode(els.fxLayer, ghost, 1550);
        });
      }
    }
    if (dropCount > 0) scheduleDrops(dropCount, forceTier);
  }

  function triggerEventAction(animKey, dropCount, reason, forceTier) {
    const choice = str(animKey, "sub");
    if (choice.startsWith("dance-") && config.enableGroupDance) {
      triggerGroupDance(choice, reason);
      scheduleDrops(dropCount, forceTier);
      return;
    }
    if (choice === "teleport") {
      triggerTeleport(reason, dropCount, forceTier);
      return;
    }
    if (choice === "magic") {
      lastActivityTime = Date.now();
      if (reason) showToast(reason);
      setMascotState("magic", 1680);
      spawnMagicBurst(mascotX);
      triggerCompanionChorus("magic", 1500);
      playSfx(config.upgradeSfx, "magic");
      scheduleDrops(dropCount, forceTier);
      return;
    }
    if (choice === "nut-rain") {
      triggerSkyfallShower("nut", dropCount, reason || "Golden Nuts & Acorns falling from the sky!");
      return;
    }
    if (choice === "potion-rain") {
      triggerSkyfallShower("potion", dropCount, reason || "Magical Potions falling from the sky!");
      return;
    }
    if (choice === "fireworks") {
      triggerFireworks(reason || "Starburst Fireworks Celebration!", dropCount, forceTier);
      return;
    }
    if (choice === "meteor") {
      triggerMeteorShower(reason || "Shooting Star Shower!", dropCount, forceTier);
      return;
    }
    if (choice === "vortex") {
      triggerVortex(reason || "Magic Whirlwind Vortex!", dropCount, forceTier);
      return;
    }
    if (choice === "giant") {
      triggerGiantGrow(reason || "Mega-Chibi Grow!", dropCount, forceTier);
      return;
    }
    if (choice === "hearts") {
      triggerHeartFountain(reason || "Cozy Heart Fountain!", dropCount, forceTier);
      return;
    }
    if (choice === "bubble") {
      triggerBubblePop(reason || "Bubble Trap & Pop!", dropCount, forceTier);
      return;
    }
    if (choice === "blast") {
      triggerBlast(reason || "Shockwave Blast!", dropCount, forceTier);
      return;
    }
    if (choice === "balloon") {
      triggerBalloonBurst(reason || "Balloon Inflate & Burst!", dropCount, forceTier);
      return;
    }
    if (choice === "pressure") {
      triggerPressureBurst(reason || "Pressure Build & Burst!", dropCount, forceTier);
      return;
    }
    if (choice === "glitch") {
      triggerGlitch(reason || "Digital Glitch Warp!", dropCount, forceTier);
      return;
    }
    if (choice === "firecracker") {
      triggerFirecracker(reason || "Firecracker Chain Celebration!", dropCount, forceTier);
      return;
    }
    if (choice === "fly-patrol") {
      triggerSkyPatrol(reason || "Manta Ray Reef Patrol!", dropCount, forceTier);
      return;
    }
    if (choice === "fly-coven") {
      triggerCovenFlight(reason || "Full-Cast Reef Parade!", dropCount, forceTier);
      return;
    }
    if (choice === "pet") {
      triggerPetInteraction(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "bonk") {
      triggerBonkInteraction(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "hug") {
      triggerHugInteraction(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "peek") {
      triggerPeekInteraction(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "wave") {
      triggerWaveEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "cheer") {
      triggerCheerEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "cry") {
      triggerCryEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "blush") {
      triggerBlushEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "pout") {
      triggerPoutEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "faint") {
      triggerFaintEmote(reason || "Friend", dropCount, forceTier);
      return;
    }
    if (choice === "none") {
      lastActivityTime = Date.now();
      if (reason) showToast(reason);
      scheduleDrops(dropCount, forceTier);
      return;
    }
    const pose = ["follow", "sub", "support", "raid", "levelup", "vspin", "hspin", "float", "zoomies"].includes(choice) ? choice : "sub";
    const durMap = { vspin: 1180, hspin: 1280, float: 1880, zoomies: 1380 };
    const dur = durMap[pose];
    triggerRain(dropCount, reason, forceTier, pose, dur);
  }

  function spawnMoodBubble(x, bottomPx, iconText) {
    if (config.lowGpuMode || !config.enableAmbientBubbles || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-mood-bubble";
    node.style.left = `${Math.round(x)}px`;
    node.style.bottom = `${Math.round(bottomPx)}px`;
    node.textContent = iconText || "♥";
    spawnTransientNode(els.fxLayer, node, 2250);
  }

  function spawnSleepZzz(x, bottomPx) {
    if (config.lowGpuMode || !config.enableAmbientBubbles || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-sleep-zzz";
    node.style.left = `${Math.round(x)}px`;
    node.style.bottom = `${Math.round(bottomPx)}px`;
    node.textContent = Math.random() < 0.5 ? "Z" : "z";
    spawnTransientNode(els.fxLayer, node, 2550);
  }

  function spawnAmbientWisp(x, bottomPx, symbol) {
    if (config.lowGpuMode || !config.enableSanctuaryAmbience || !els.fxLayer) return;
    const node = document.createElement("div");
    node.className = "fx-ambient-wisp";
    node.style.left = `${Math.round(x)}px`;
    node.style.bottom = `${Math.round(bottomPx)}px`;
    node.style.setProperty("--wx", `${Math.round((Math.random() - 0.5) * 30)}px`);
    node.textContent = symbol || "☁";
    spawnTransientNode(els.fxLayer, node, 3400);
  }

  function spawnWeatherParticle() {
    const activeWeather = cpWeatherOverrideMode || config.weatherMode;
    if (config.lowGpuMode || !els.weatherLayer || activeWeather === "off") return;
    const maxNodes = config.weatherDensity === 1 ? 6 : config.weatherDensity === 3 ? 14 : 10;
    if (els.weatherLayer.childElementCount >= maxNodes) return;

    const stageW = getStageWidth();
    const mode = activeWeather;
    const el = document.createElement("div");
    const x = Math.round(16 + Math.random() * Math.max(200, stageW - 32));
    el.style.left = `${x}px`;

    if (mode === "leaves") {
      const palette = ["#d97742", "#e29d52", "#c85a32", "#b87a3d", "#8ea05a"];
      el.className = "wx-particle wx-leaf";
      el.style.top = "0px";
      el.style.setProperty("--wx-color", palette[Math.floor(Math.random() * palette.length)]);
      el.style.setProperty("--wx-sway", `${Math.round((Math.random() - 0.35) * 90)}px`);
      el.style.setProperty("--wx-dur", `${(6.2 + Math.random() * 2.8).toFixed(2)}s`);
      spawnTransientNode(els.weatherLayer, el, 9400);
    } else if (mode === "petals") {
      const palette = ["#ffb8c6", "#ffd6e0", "#fff0f3", "#f7a8b8"];
      el.className = "wx-particle wx-petal";
      el.style.top = "0px";
      el.style.setProperty("--wx-color", palette[Math.floor(Math.random() * palette.length)]);
      el.style.setProperty("--wx-sway", `${Math.round((Math.random() - 0.3) * 84)}px`);
      el.style.setProperty("--wx-dur", `${(6.0 + Math.random() * 2.5).toFixed(2)}s`);
      spawnTransientNode(els.weatherLayer, el, 8900);
    } else if (mode === "snow") {
      el.className = "wx-particle wx-snow";
      el.style.top = "0px";
      el.style.setProperty("--wx-sway", `${Math.round((Math.random() - 0.5) * 56)}px`);
      el.style.setProperty("--wx-dur", `${(7.0 + Math.random() * 3.0).toFixed(2)}s`);
      spawnTransientNode(els.weatherLayer, el, 10400);
    } else if (mode === "rain") {
      el.className = "wx-particle wx-rain";
      el.style.top = "0px";
      el.style.setProperty("--wx-dur", `${(1.1 + Math.random() * 0.55).toFixed(2)}s`);
      spawnTransientNode(els.weatherLayer, el, 1900);
    } else if (mode === "fireflies") {
      el.className = "wx-particle wx-firefly";
      el.style.bottom = `${24 + Math.round(Math.random() * 140)}px`;
      el.style.setProperty("--wx-sway", `${Math.round((Math.random() - 0.5) * 66)}px`);
      el.style.setProperty("--wx-dur", `${(5.2 + Math.random() * 2.6).toFixed(2)}s`);
      spawnTransientNode(els.weatherLayer, el, 8200);
    } else if (mode === "sparkles") {
      const palette = ["#f8d47c", "#fff5d6", "#e9b45c", "#c7b8ff"];
      el.className = "wx-particle wx-sparkle";
      el.style.bottom = `${32 + Math.round(Math.random() * 160)}px`;
      el.style.setProperty("--wx-color", palette[Math.floor(Math.random() * palette.length)]);
      el.style.setProperty("--wx-dur", `${(4.0 + Math.random() * 2.0).toFixed(2)}s`);
      el.textContent = Math.random() < 0.5 ? "✦" : "✧";
      spawnTransientNode(els.weatherLayer, el, 6400);
    }
  }

  function stepAmbientWorld() {
    if (config.lowGpuMode) return;
    if (mascotState === "sleeping") {
      spawnSleepZzz(mascotX + 82, 118);
      if (config.enableSyncedAfkSleep) {
        companions.forEach((c, idx) => {
          if (idx % 2 === (Math.floor(Date.now() / 2200) % 2)) {
            spawnSleepZzz(c.x + 52, 78);
          }
        });
      }
      return;
    }

    if (config.enableSanctuaryAmbience) {
      if (state.tier >= 2 && Math.random() < 0.65) {
        const bX = getSanctuaryCenterX();
        const bY = Math.round(162 * (config.buildingScale / 100));
        spawnAmbientWisp(bX, bY, state.tier >= 4 && Math.random() < 0.45 ? "✦" : "☁");
      }
      if (renderedDecorCount >= 4 && Math.random() < 0.55) {
        const stageW = getStageWidth();
        const fracs = getDecorFractions();
        const cauldronX = Math.round(stageW * fracs[3]) + 26;
        spawnAmbientWisp(cauldronX, 58, Math.random() < 0.5 ? "✦" : "☁");
      }
    }
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "").replace("#", "").trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(255, 206, 118, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getRealTimeTod() {
    const h = new Date().getHours();
    if (h >= 6 && h < 17) return "day";
    if (h >= 17 && h < 19) return "sunset";
    if (h >= 19 && h < 21) return "twilight";
    return "night";
  }

  function applyTimeOfDay(mode) {
    currentTod = TOD_ORDER.includes(mode) ? mode : "day";
    if (els.stage) els.stage.dataset.tod = currentTod;
    renderAmbientSkyStars();
  }

  function renderAmbientSkyStars() {
    if (!els.ambientSkyLayer) return;
    els.ambientSkyLayer.replaceChildren();
    if (config.lowGpuMode || (currentTod !== "twilight" && currentTod !== "night")) return;
    const stageW = getStageWidth();
    const count = currentTod === "night" ? 12 : 6;
    for (let i = 0; i < count; i += 1) {
      const star = document.createElement("div");
      star.className = "sky-star";
      star.style.left = `${Math.round(32 + ((i + 0.5) / count) * (stageW - 64))}px`;
      star.style.top = `${18 + ((i * 37) % 115)}px`;
      star.style.animationDelay = `${((i * 0.63) % 3.2).toFixed(2)}s`;
      star.style.setProperty("--st-dur", `${(2.8 + (i % 4) * 0.65).toFixed(2)}s`);
      star.textContent = i % 3 === 0 ? "✦" : "·";
      els.ambientSkyLayer.appendChild(star);
    }
  }

  function renderPropGlows() {
    if (!els.glowLayer) return;
    els.glowLayer.replaceChildren();
    if (config.lowGpuMode || !config.enablePropGlows) return;
    const stageW = getStageWidth();
    const addGlow = (x, bottomPx, size, inner, mid, dur) => {
      const g = document.createElement("div");
      g.className = "ambient-glow";
      g.style.left = `${Math.round(x)}px`;
      g.style.bottom = `${Math.round(bottomPx)}px`;
      g.style.width = `${size}px`;
      g.style.height = `${size}px`;
      g.style.setProperty("--glow-inner", inner);
      g.style.setProperty("--glow-mid", mid);
      g.style.setProperty("--glow-dur", dur);
      els.glowLayer.appendChild(g);
    };
    // Warm Aqua Coral Castle window glow
    const fracs = getDecorFractions();
    const bX = getSanctuaryCenterX();
    addGlow(bX, 24, 150, "rgba(255, 206, 118, 0.36)", "rgba(232, 144, 62, 0.14)", "4.6s");
    // Prop 2 (Lantern / Lamp) customizable glow halo
    if (renderedDecorCount >= 2) {
      addGlow(stageW * fracs[1] + 24, 18, 88, hexToRgba(config.propGlowColor1, 0.44), hexToRgba(config.propGlowColor1, 0.16), "3.4s");
    }
    // Prop 4 (Cauldron / Accent) customizable glow halo
    if (renderedDecorCount >= 4) {
      addGlow(stageW * fracs[3] + 26, 12, 92, hexToRgba(config.propGlowColor2, 0.38), hexToRgba(config.propGlowColor2, 0.14), "3.9s");
    }
  }

  function spawnSkyVisitor() {
    if (config.lowGpuMode || !config.enableSkyVisitors || !els.fxLayer) return;
    const stageW = getStageWidth();
    const fromLeft = Math.random() < 0.5;
    const el = document.createElement("div");
    el.className = "sky-visitor";
    el.style.left = fromLeft ? "18px" : `${stageW - 36}px`;
    el.style.top = `${36 + Math.round(Math.random() * 78)}px`;
    const dist = Math.round(stageW * 0.72);
    el.style.setProperty("--sv-dx", `${fromLeft ? dist : -dist}px`);
    el.style.setProperty("--sv-dur", `${(9.5 + Math.random() * 3.5).toFixed(1)}s`);
    const isNight = currentTod === "night" || currentTod === "twilight";
    el.style.setProperty("--sv-color", isNight ? "#fff0b3" : "#f2be5c");
    el.textContent = isNight ? "✧" : Math.random() < 0.5 ? "🦋" : "✦";
    spawnTransientNode(els.fxLayer, el, 13800);
  }

  function startAmbientLoops() {
    clearInterval(ambientTimer);
    clearInterval(weatherTimer);
    clearInterval(todTimer);
    clearInterval(skyVisitorTimer);
    if (els.weatherLayer) els.weatherLayer.replaceChildren();

    if (config.timeOfDay === "auto") {
      applyTimeOfDay("day");
      let todIdx = 0;
      todTimer = setInterval(() => {
        todIdx = (todIdx + 1) % TOD_ORDER.length;
        applyTimeOfDay(TOD_ORDER[todIdx]);
      }, 45000);
    } else if (config.timeOfDay === "realtime") {
      applyTimeOfDay(getRealTimeTod());
      todTimer = setInterval(() => applyTimeOfDay(getRealTimeTod()), 60000);
    } else {
      applyTimeOfDay(config.timeOfDay);
    }

    renderPropGlows();
    ambientTimer = setInterval(stepAmbientWorld, 2200);

    if (!config.lowGpuMode && config.enableSkyVisitors) {
      setTimeout(spawnSkyVisitor, 4500);
      skyVisitorTimer = setInterval(spawnSkyVisitor, 21000);
    }

    if (!config.lowGpuMode && config.weatherMode !== "off") {
      const baseMs = config.weatherMode === "rain" ? 260 : 1250;
      const intervalMs = config.weatherDensity === 1 ? Math.round(baseMs * 1.6) : config.weatherDensity === 3 ? Math.round(baseMs * 0.65) : baseMs;
      spawnWeatherParticle();
      setTimeout(spawnWeatherParticle, 320);
      weatherTimer = setInterval(spawnWeatherParticle, intervalMs);
    }
  }

  function triggerAmbientGreetingDemo() {
    lastActivityTime = Date.now();
    const icons = config.ambientMoodIcons;
    const pick = () => icons[Math.floor(Math.random() * icons.length)] || "♥";
    if (companions.length >= 2) {
      const a = companions[0];
      const b = companions[1];
      a.pauseTicks = 24;
      b.pauseTicks = 24;
      a.dir = a.x <= b.x ? 1 : -1;
      b.dir = -a.dir;
      triggerCompanionReaction(a, "comp-greet", 760, "");
      playSfx("", "greet");
      triggerCompanionReaction(b, "comp-greet", 760, "");
      spawnMoodBubble((a.x + b.x) / 2 + 42, 102, "♥");
      spawnMoodBubble(mascotX + 74, 152, pick());
      showToast("Cozy village greeting!");
    } else {
      spawnMoodBubble(mascotX + 74, 152, pick());
      showToast("Cozy village mood bubble!");
    }
  }

  function stepCompanions() {
    if (mascotState === "sleeping" && config.enableSyncedAfkSleep) return;
    const now = Date.now();
    const stageW = getStageWidth();
    const sPos = getEffectiveSanctuaryPos();
    const maxW = sPos === "right" ? Math.max(280, stageW - 255) : Math.max(280, stageW - 86);
    const minX = sPos === "right" || sPos === "center" ? 42 : (stageW >= 800 ? 255 : 175);

    companions.forEach((c) => {
      if (c.huddleUntil > now && c.huddleTargetX !== null) {
        const diffH = c.huddleTargetX - c.x;
        if (Math.abs(diffH) > 8) {
          c.dir = diffH < 0 ? -1 : 1;
          c.x += c.dir * Math.min(Math.abs(diffH), Math.max(5, c.speed * 2.4));
          c.el.classList.toggle("facing-left", c.dir < 0);
          c.el.style.left = `${Math.round(c.x)}px`;
        } else {
          c.dir = c.x <= mascotX ? 1 : -1;
          c.el.classList.toggle("facing-left", c.dir < 0);
          if (!c.el.classList.contains("comp-hug")) c.el.classList.add("comp-hug");
        }
        return;
      } else if (c.huddleTargetX !== null) {
        c.huddleTargetX = null;
        c.el.classList.remove("comp-hug");
      }
      if (c.reactUntil > now) return;

      if (config.enableCoopHarvest && collectibles.length > 0 && c.pauseTicks === 0) {
        const hitIdx = collectibles.findIndex((item) => Math.abs(item.x - c.x) <= 24);
        if (hitIdx !== -1) {
          const [picked] = collectibles.splice(hitIdx, 1);
          picked.el.remove();
          triggerCompanionReaction(c, "comp-harvest", 540, "✦");
          recordHarvest(1);
          awardXp(picked.xp, `+${picked.xp} ${config.xpLabel}`, c.x + 10);
          playSfx(config.collectSfx, "collect");
          return;
        }
      }

      if (c.pauseTicks > 0) {
        c.pauseTicks -= 1;
        if (c.pauseTicks === 0) {
          c.el.classList.remove("is-paused");
          setCompanionPose(c, false);
        }
        return;
      }

      if (config.enableCompanionGreetings && c.pauseTicks === 0 && now > c.greetCooldownUntil) {
        const friend = companions.find(
          (other) =>
            other !== c &&
            other.pauseTicks === 0 &&
            other.reactUntil <= now &&
            now > other.greetCooldownUntil &&
            Math.abs(other.x - c.x) <= 44
        );
        if (friend) {
          c.pauseTicks = 24;
          friend.pauseTicks = 24;
          c.greetCooldownUntil = now + 15000;
          friend.greetCooldownUntil = now + 15000;
          c.dir = c.x <= friend.x ? 1 : -1;
          friend.dir = -c.dir;
          triggerCompanionReaction(c, "comp-greet", 760, "");
          triggerCompanionReaction(friend, "comp-greet", 760, "");
          const greetSym = Math.random() < 0.6 ? "♥" : "♪";
          spawnMoodBubble((c.x + friend.x) / 2 + 42, 98, greetSym);
          return;
        }
        if (mascotState === "idle" && Math.abs(c.x - mascotX) <= 58 && now - lastAmbientBubbleTime > 7500) {
          c.pauseTicks = 22;
          c.greetCooldownUntil = now + 16000;
          lastAmbientBubbleTime = now;
          c.dir = c.x <= mascotX ? 1 : -1;
          triggerCompanionReaction(c, "comp-greet", 760, "");
          spawnMoodBubble(c.x + 46, 98, "♥");
          return;
        }
      }

      if (Math.random() < 0.011) {
        c.pauseTicks = 28 + Math.floor(Math.random() * 28);
        c.el.classList.add("is-paused");
        setCompanionPose(c, true);
        if (config.enableAmbientBubbles && now - lastAmbientBubbleTime > 7500 && Math.random() < 0.45) {
          lastAmbientBubbleTime = now;
          const icons = config.ambientMoodIcons;
          const icon = icons[Math.floor(Math.random() * icons.length)] || "✨";
          spawnMoodBubble(c.x + 46, 98, icon);
        }
        return;
      }

      c.x += c.dir * c.speed;
      if (c.x >= maxW) {
        c.x = maxW;
        c.dir = -1;
      } else if (c.x <= minX) {
        c.x = minX;
        c.dir = 1;
      }
      c.el.classList.toggle("facing-left", c.dir < 0);
      c.el.style.left = `${Math.round(c.x)}px`;
    });
  }

  function stepGameLoop() {
    stepCompanions();
    if (BUSY_STATES.has(mascotState)) return;

    if (collectibles.length === 0) {
      if (config.afkSleepSec > 0 && Date.now() - lastActivityTime > config.afkSleepSec * 1000) {
        if (mascotState !== "sleeping") setMascotState("sleeping");
        return;
      }
      if (config.enableHeroIdleWander && mascotState !== "sleeping") {
        if (heroIdlePauseTicks > 0) {
          heroIdlePauseTicks -= 1;
          if (mascotState === "walking") setMascotState("idle");
          return;
        }
        const stageW = getStageWidth();
        const minX = stageW >= 800 ? 225 : 145;
        const maxX = Math.max(minX + 100, stageW - 155);
        if (heroIdleTargetX === null) {
          heroIdleTargetX = Math.round(minX + Math.random() * (maxX - minX));
        }
        const diffIdle = heroIdleTargetX - mascotX;
        if (Math.abs(diffIdle) <= 10) {
          heroIdleTargetX = null;
          heroIdlePauseTicks = 42 + Math.floor(Math.random() * 48);
          if (mascotState !== "idle") setMascotState("idle");
          if (config.enableAmbientBubbles && Date.now() - lastAmbientBubbleTime > 8500 && Math.random() < 0.45) {
            lastAmbientBubbleTime = Date.now();
            const icons = config.ambientMoodIcons;
            spawnMoodBubble(mascotX + 74, 150, icons[Math.floor(Math.random() * icons.length)] || "✨");
          }
          return;
        }
        applyMascotFacing(diffIdle < 0);
        if (mascotState !== "walking") setMascotState("walking");
        const gentleStep = Math.min(Math.abs(diffIdle), Math.max(2, config.walkSpeed * 0.45));
        mascotX += Math.sign(diffIdle) * gentleStep;
        els.mascotWrap.style.left = `${Math.round(mascotX)}px`;
      }
      return;
    }
    heroIdleTargetX = null;

    const target = collectibles[0];
    const diff = target.x - mascotX;
    if (Math.abs(diff) <= 18) {
      target.el.remove();
      collectibles.shift();
      setMascotState("harvest", 540);
      spawnSparkles(mascotX, "✦");
      recordHarvest(1);
      awardXp(target.xp, `+${target.xp} ${config.xpLabel}`, mascotX + 32);
      playSfx(config.collectSfx, "collect");
      return;
    }

    applyMascotFacing(diff < 0);
    if (mascotState !== "walking") setMascotState("walking");
    const step = Math.min(Math.abs(diff), config.walkSpeed);
    mascotX += Math.sign(diff) * step;
    els.mascotWrap.style.left = `${Math.round(mascotX)}px`;
  }

  function enqueueAlert(actionFn) {
    eventQueue.push(actionFn);
    if (!isProcessingQueue) processQueue();
  }

  function processQueue() {
    if (eventQueue.length === 0) {
      isProcessingQueue = false;
      return;
    }
    isProcessingQueue = true;
    const next = eventQueue.shift();
    try {
      next();
    } finally {
      setTimeout(processQueue, 650);
    }
  }

  function getUserRoles(data) {
    const badges = Array.isArray(data?.badges) ? data.badges : [];
    const types = new Set(badges.map((b) => String(b?.type || "").toLowerCase()));
    const tags = data?.tags || {};
    const isBroadcaster = types.has("broadcaster") || types.has("owner") || String(tags.badges || "").includes("broadcaster");
    const isMod = isBroadcaster || types.has("moderator") || tags.mod === "1";
    const isSubOrVip = isMod || types.has("subscriber") || types.has("vip") || types.has("member") || tags.subscriber === "1";
    return { isBroadcaster, isMod, isSubOrVip };
  }

  function canUseInteraction(data) {
    const roles = getUserRoles(data);
    if (config.interactionPermission === "mods") return roles.isMod;
    if (config.interactionPermission === "subs") return roles.isSubOrVip;
    return true;
  }

  function canUseCommand(data) {
    const roles = getUserRoles(data);
    if (config.commandPermission === "mods") return roles.isMod;
    if (config.commandPermission === "subs") return roles.isSubOrVip;
    return true;
  }

  function isIgnoredBot(data) {
    const name = String(data?.nick || data?.displayName || "").trim().toLowerCase();
    return Boolean(name) && config.ignoredBots.includes(name);
  }

  window.addEventListener("resize", () => {
    clearTimeout(resizeRelayoutTimer);
    resizeRelayoutTimer = setTimeout(() => {
      if (els.decorLayer) renderDecor(false);
    }, 140);
  });

  window.addEventListener("onWidgetLoad", async (obj) => {
    cacheDom();
    const f = obj?.detail?.fieldData || {};
    config = {
      layoutMode: str(f.layoutMode, "horizontal"),
      vibePreset: str(f.vibePreset, "custom"),
      enableKeywordReactions: bool(f.enableKeywordReactions, true),
      keywordReactionCooldownSec: Math.max(5, Math.min(120, num(f.keywordReactionCooldownSec, 20))),
      widgetScale: num(f.widgetScale, 100),
      bottomOffset: num(f.bottomOffset, 0),
      villageWidth: str(f.villageWidth, "full"),
      customStageWidth: Math.max(520, Math.min(1920, num(f.customStageWidth, 1040))),
      sidePadding: Math.max(0, Math.min(320, num(f.sidePadding, 48))),
      enableDragMode: bool(f.enableDragMode, false),
      horizontalAlign: str(f.horizontalAlign, "center"),
      sanctuaryPosition: str(f.sanctuaryPosition, "right"),
      hudPosition: str(f.hudPosition, "above-sanctuary"),
      hudOffsetX: Math.max(-300, Math.min(600, num(f.hudOffsetX, 0))),
      hudOffsetY: Math.max(-180, Math.min(180, num(f.hudOffsetY, 0))),
      buildingScale: num(f.buildingScale, 100),
      buildingOffsetX: num(f.buildingOffsetX, 20),
      decorScale: num(f.decorScale, 100),
      collectibleScale: num(f.collectibleScale, 100),
      lowGpuMode: bool(f.lowGpuMode, false),
      mascotHue: num(f.mascotHue, 0),
      mascotSaturation: num(f.mascotSaturation, 100),
      mascotContrast: num(f.mascotContrast, 100),
      fontFamily: str(f.fontFamily, "Fredoka"),
      toastPosition: str(f.toastPosition, "auto"),
      toastTheme: str(f.toastTheme, "auto-match"),
      toastFont: str(f.toastFont, "inherit"),
      toastBgColor: str(f.toastBgColor, "#261f1c"),
      toastTextColor: str(f.toastTextColor, "#fff7ed"),
      toastBorderColor: str(f.toastBorderColor, "#d97742"),
      toastAnimation: str(f.toastAnimation, "slide-pop"),
      toastEffect: str(f.toastEffect, "shimmer"),
      accentColor: str(f.accentColor, "#d97742"),
      hudBgColor: str(f.hudBgColor, "#261f1c"),
      hudTextColor: str(f.hudTextColor, "#fbf4e9"),
      bubbleBorderColor: str(f.bubbleBorderColor, "#e29d52"),
      showHud: bool(f.showHud, true),
      levelLabel: str(f.levelLabel, "Lv."),
      xpLabel: str(f.xpLabel, "XP"),
      tierLabel: str(f.tierLabel, "Tier"),
      upgradeBannerText: str(f.upgradeBannerText, "Sanctuary upgraded to Tier {tier}!"),
      followToastText: str(f.followToastText, "Welcome to the reef, {user}!"),
      subToastText: str(f.subToastText, "New pearl sub from {user}!"),
      supportToastText: str(f.supportToastText, "Magical support from {user}!"),
      raidToastText: str(f.raidToastText, "Manta Raid from {user}!"),
      danceToastText: str(f.danceToastText, "Group Dance Party: {style}!"),
      enableToasts: bool(f.enableToasts, true),
      enableSparkles: bool(f.enableSparkles, true),
      mascotIdle: str(f.mascotIdle, ""),
      mascotWalk: str(f.mascotWalk, ""),
      mascotHappy: str(f.mascotHappy, ""),
      mascotSleep: str(f.mascotSleep, ""),
      mascotRaid: str(f.mascotRaid, ""),
      mascotHarvest: str(f.mascotHarvest, ""),
      mascotSupport: str(f.mascotSupport, ""),
      houseTier1: str(f.houseTier1, ""),
      houseTier2: str(f.houseTier2, ""),
      houseTier3: str(f.houseTier3, ""),
      houseTier4: str(f.houseTier4, ""),
      decor1: str(f.decor1, ""),
      decor2: str(f.decor2, ""),
      decor3: str(f.decor3, ""),
      decor4: str(f.decor4, ""),
      decor5: str(f.decor5, ""),
      decor6: str(f.decor6, ""),
      companion1: str(f.companion1, ""),
      companion2: str(f.companion2, ""),
      companion3: str(f.companion3, ""),
      companion4: str(f.companion4, ""),
      companion5: str(f.companion5, ""),
      companion6: str(f.companion6, ""),
      companion1Idle: str(f.companion1Idle, ""),
      companion2Idle: str(f.companion2Idle, ""),
      companion3Idle: str(f.companion3Idle, ""),
      collectibleCommon: str(f.collectibleCommon, ""),
      collectibleRare: str(f.collectibleRare, ""),
      collectibleLegendary: str(f.collectibleLegendary, ""),
      difficulty: str(f.difficulty, "normal").toLowerCase(),
      xpPerCollectible: num(f.xpPerCollectible, 10),
      xpPerLevel: Math.max(10, num(f.xpPerLevel, 100)),
      tier2Level: num(f.tier2Level, 5),
      tier3Level: num(f.tier3Level, 10),
      tier4Level: num(f.tier4Level, 15),
      spawnIntervalSec: Math.max(3, num(f.spawnIntervalSec, 12)),
      maxCollectibles: Math.max(1, Math.min(15, num(f.maxCollectibles, 8))),
      walkSpeed: Math.max(2, num(f.walkSpeed, 8)),
      afkSleepSec: Math.max(0, num(f.afkSleepSec, 45)),
      rareDropChance: Math.max(0, Math.min(100, num(f.rareDropChance, 22))),
      legendaryDropChance: Math.max(0, Math.min(100, num(f.legendaryDropChance, 8))),
      decorUnlockLevels: parseUnlockLevels(f.decorUnlockLevels, [2, 4, 5, 7, 8, 12]),
      companionUnlockLevels: parseUnlockLevels(f.companionUnlockLevels, [3, 6, 9, 11, 14, 17]),
      enableCompanionChorus: bool(f.enableCompanionChorus, true),
      enableCoopHarvest: bool(f.enableCoopHarvest, true),
      enableCompanionIdlePoses: bool(f.enableCompanionIdlePoses, true),
      enableSyncedAfkSleep: bool(f.enableSyncedAfkSleep, true),
      enableGroupDance: bool(f.enableGroupDance, true),
      enableSkyfallFx: bool(f.enableSkyfallFx, true),
      weatherMode: str(f.weatherMode, "leaves"),
      weatherDensity: Math.max(1, Math.min(3, Math.round(num(f.weatherDensity, 2)))),
      enableGroundShadows: bool(f.enableGroundShadows, true),
      enableAmbientBubbles: bool(f.enableAmbientBubbles, true),
      enableCompanionGreetings: bool(f.enableCompanionGreetings, true),
      enableSanctuaryAmbience: bool(f.enableSanctuaryAmbience, true),
      timeOfDay: str(f.timeOfDay, "day"),
      enablePropGlows: bool(f.enablePropGlows, true),
      propGlowColor1: str(f.propGlowColor1, "#ffc65c"),
      propGlowColor2: str(f.propGlowColor2, "#aee07e"),
      enableSkyVisitors: bool(f.enableSkyVisitors, true),
      enableHeroIdleWander: bool(f.enableHeroIdleWander, true),
      ambientMoodIcons: str(f.ambientMoodIcons, "🍵,✨,🍄,♥,♪,🌿")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      danceDefaultStyle: str(f.danceDefaultStyle, "cycle"),
      danceDurationSec: Math.max(3, Math.min(15, num(f.danceDurationSec, 6))),
      companionSpeedMultiplier: Math.max(50, Math.min(200, num(f.companionSpeedMultiplier, 100))),
      companion1Gait: str(f.companion1Gait, "motion-stroll"),
      companion2Gait: str(f.companion2Gait, "motion-stroll"),
      companion3Gait: str(f.companion3Gait, "motion-stroll"),
      companion4Gait: str(f.companion4Gait, "motion-scamper"),
      companion5Gait: str(f.companion5Gait, "motion-flutter"),
      companion6Gait: str(f.companion6Gait, "motion-bunny"),
      enableFollow: bool(f.enableFollow, true),
      enableSub: bool(f.enableSub, true),
      enableSupport: bool(f.enableSupport, true),
      enableRaid: bool(f.enableRaid, true),
      followAnimation: str(f.followAnimation, "follow"),
      subAnimation: str(f.subAnimation, "sub"),
      giftBombAnimation: str(f.giftBombAnimation, "dance-groove"),
      giftBombMinCount: Math.max(2, num(f.giftBombMinCount, 3)),
      supportAnimation: str(f.supportAnimation, "support"),
      raidAnimation: str(f.raidAnimation, "raid"),
      rewardAnimation: str(f.rewardAnimation, "support"),
      followDrops: Math.max(0, Math.min(15, num(f.followDrops, 3))),
      subDrops: Math.max(0, Math.min(15, num(f.subDrops, 4))),
      supportDrops: Math.max(0, Math.min(15, num(f.supportDrops, 5))),
      raidDrops: Math.max(0, Math.min(15, num(f.raidDrops, 7))),
      minCheerBits: Math.max(1, num(f.minCheerBits, 50)),
      minTipAmount: Math.max(1, num(f.minTipAmount, 2)),
      minRaidViewers: Math.max(1, num(f.minRaidViewers, 3)),
      infoCommand: str(f.infoCommand, "!levelinfo").toLowerCase(),
      statsCommand: str(f.statsCommand, "!stats").toLowerCase(),
      defineCommand: str(f.defineCommand, "!leveldefine").toLowerCase(),
      resetCommand: str(f.resetCommand, "!levelreset").toLowerCase(),
      danceCommand: str(f.danceCommand, "!dance").toLowerCase(),
      enableChatInteractions: bool(f.enableChatInteractions, true),
      enableShoutoutBubbles: bool(f.enableShoutoutBubbles, true),
      interactionPermission: str(f.interactionPermission, "everyone"),
      interactionCooldownSec: Math.max(0, num(f.interactionCooldownSec, 3)),
      interactionXpReward: Math.max(0, Math.min(50, num(f.interactionXpReward, 2))),
      petCommand: str(f.petCommand, "!pet").toLowerCase(),
      bonkCommand: str(f.bonkCommand, "!bonk").toLowerCase(),
      hugCommand: str(f.hugCommand, "!hug").toLowerCase(),
      peekCommand: str(f.peekCommand, "!peek").toLowerCase(),
      waveCommand: str(f.waveCommand, "!wave").toLowerCase(),
      cheerCommand: str(f.cheerCommand, "!cheer").toLowerCase(),
      cryCommand: str(f.cryCommand, "!cry").toLowerCase(),
      blushCommand: str(f.blushCommand, "!blush").toLowerCase(),
      poutCommand: str(f.poutCommand, "!pout").toLowerCase(),
      faintCommand: str(f.faintCommand, "!faint").toLowerCase(),
      glitchCommand: str(f.glitchCommand, "!glitch").toLowerCase(),
      commandPermission: str(f.commandPermission, "everyone"),
      commandCooldownSec: Math.max(0, num(f.commandCooldownSec, 4)),
      ignoredBots: str(f.ignoredBots, "nightbot,streamelements,fossabot,wizebot")
        .toLowerCase()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      enableChannelPoints: bool(f.enableChannelPoints, true),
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
      feedWitchRewardName: str(f.feedWitchRewardName, "Feed PuffPom").toLowerCase(),
      cpFeedXp: Math.max(0, num(f.cpFeedXp, 15)),
      cpFeedToast: str(f.cpFeedToast, "🍂 {user} treated the village!"),
      weatherRewardName: str(f.weatherRewardName, "Village Weather Spell").toLowerCase(),
      cpWeatherSpellMode: str(f.cpWeatherSpellMode, "cycle"),
      cpWeatherDurationSec: Math.max(10, num(f.cpWeatherDurationSec, 45)),
      cpWeatherXp: Math.max(0, num(f.cpWeatherXp, 12)),
      cpWeatherToast: str(f.cpWeatherToast, "🌦️ {user} cast {reward} ({effect})!"),
      prankRewardName: str(f.prankRewardName, "Splash PuffPom").toLowerCase(),
      cpPrankAnimation: str(f.cpPrankAnimation, "random"),
      cpPrankXp: Math.max(0, num(f.cpPrankXp, 10)),
      cpPrankToast: str(f.cpPrankToast, "😈 {user} triggered {reward}!"),
      cpMessageRewardName: str(f.cpMessageRewardName, "Bottle Message").toLowerCase(),
      cpMessageRewardId: str(f.cpMessageRewardId, "").trim().toLowerCase(),
      cpMessageXp: Math.max(0, num(f.cpMessageXp, 15)),
      cpMessageToast: str(f.cpMessageToast, "🔮 {user}: {message}"),
      cpCatchAllEnabled: bool(f.cpCatchAllEnabled, false),
      cpCatchAllXp: Math.max(0, num(f.cpCatchAllXp, 10)),
      cpCatchAllToast: str(f.cpCatchAllToast, "✨ {user} redeemed {reward}!"),
      dyeRewardName: str(f.dyeRewardName, "Color Potion").toLowerCase(),
      cpDyeDurationSec: Math.max(15, num(f.cpDyeDurationSec, 90)),
      cpDyeXp: Math.max(0, num(f.cpDyeXp, 12)),
      cpDyeToast: str(f.cpDyeToast, "🎨 {user} brewed a {color} Dye Potion!"),
      frenzyRewardName: str(f.frenzyRewardName, "2x Harvest Frenzy").toLowerCase(),
      cpFrenzyDurationSec: Math.max(15, num(f.cpFrenzyDurationSec, 60)),
      cpFrenzyToast: str(f.cpFrenzyToast, "⚡ {user} activated 2x XP HARVEST FRENZY ({duration}s)!"),
      tuckInRewardName: str(f.tuckInRewardName, "Tuck PuffPom In").toLowerCase(),
      cpTuckInXp: Math.max(0, num(f.cpTuckInXp, 8)),
      cpTuckInToast: str(f.cpTuckInToast, "🌙 {user} tucked the village in for a cozy nap..."),
      skyFlockRewardName: str(f.skyFlockRewardName, "Summon Sky Flock").toLowerCase(),
      cpSkyFlockXp: Math.max(0, num(f.cpSkyFlockXp, 10)),
      cpSkyFlockToast: str(f.cpSkyFlockToast, "🦋 {user} summoned a magical flock across the sky!"),
      cpRewardIdMap: parseRewardIdMap(f.cpRewardIdMap),
      lastRewardIdCommand: str(f.lastRewardIdCommand, "!lastrewardid").toLowerCase(),
      cpDebugShowRewardId: bool(f.cpDebugShowRewardId, false),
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
      enableCompanionNames: bool(f.enableCompanionNames, true),
      autoAdoptOnSupport: bool(f.autoAdoptOnSupport, true),
      companionNameFormat: str(f.companionNameFormat, "♥ {name}"),
      companionAdoptToast: str(f.companionAdoptToast, "🐾 {user} adopted Familiar #{slot}!"),
      namePetCommand: str(f.namePetCommand, "!namepet").toLowerCase(),
      enableUnlockCelebrations: bool(f.enableUnlockCelebrations, true),
      decorDisplayNames: parseNameList(f.decorDisplayNames, [
        "Crystal Coral Grotto",
        "Anchor Bottle Lantern",
        "Copper Brew Cauldron",
        "Lantern Garden Post",
        "Alchemist Workbench",
        "Reef Postbox Signpost",
      ]),
      companionDisplayNames: parseNameList(f.companionDisplayNames, [
        "Giant Sparkle Puffer",
        "Silly Shark Pup",
        "Coral Dumbo Octopus",
        "Cinnamon Hedgehog",
        "Lantern Moth Spirit",
        "Barnacle Treasure Chest",
      ]),
      propUnlockToast: str(f.propUnlockToast, "🏡 New Village Prop Unlocked: {name}!"),
      companionUnlockToast: str(f.companionUnlockToast, "🦊 New Familiar Joined: {name}!"),
      enableHypeCombo: bool(f.enableHypeCombo, true),
      hypeComboThreshold: Math.max(2, Math.min(20, num(f.hypeComboThreshold, 5))),
      hypeComboWindowSec: Math.max(15, Math.min(300, num(f.hypeComboWindowSec, 60))),
      hypeComboBonusXp: Math.max(0, num(f.hypeComboBonusXp, 25)),
      hypeComboToast: str(f.hypeComboToast, "🔥 HYPE COMBO x{count}! Village Party!"),
      brbCommand: str(f.brbCommand, "!brb").toLowerCase(),
      backCommand: str(f.backCommand, "!back").toLowerCase(),
      brbBannerText: str(f.brbBannerText, "🌙 Cozy BRB — Be Right Back!"),
      brbLightingMode: str(f.brbLightingMode, "twilight"),
      enableGoldenHunt: bool(f.enableGoldenHunt, true),
      goldenHuntIntervalMin: Math.max(0, Math.min(60, num(f.goldenHuntIntervalMin, 10))),
      goldenHuntDurationSec: Math.max(10, Math.min(60, num(f.goldenHuntDurationSec, 20))),
      goldenHuntXp: Math.max(5, Math.min(200, num(f.goldenHuntXp, 30))),
      catchCommand: str(f.catchCommand, "!catch").toLowerCase(),
      huntStartCommand: str(f.huntStartCommand, "!hunt").toLowerCase(),
      goalSetCommand: str(f.goalSetCommand, "!goalset").toLowerCase(),
      goalResetCommand: str(f.goalResetCommand, "!goalreset").toLowerCase(),
      masterVolume: num(f.masterVolume, 60),
      muteAudio: bool(f.muteAudio, false),
      enableBuiltInAudio: true,
      soundTheme: "cozy",
      enableAlertSfx: bool(f.enableAlertSfx, true),
      enableHarvestSfx: bool(f.enableHarvestSfx, true),
      enableLevelUpSfx: bool(f.enableLevelUpSfx, true),
      enableInteractiveSfx: bool(f.enableInteractiveSfx, true),
      sfxVolume: num(f.sfxVolume, 80),
      enableAmbientChimes: bool(f.enableAmbientChimes, true),
      duckAmbientDuringSfx: bool(f.duckAmbientDuringSfx, true),
      quietOnAfkSleep: bool(f.quietOnAfkSleep, true),
      muteAudioCommand: str(f.muteAudioCommand, "!muteaudio").toLowerCase(),
      ambientCommand: str(f.ambientCommand, "!ambient").toLowerCase(),
      sfxCooldownMs: Math.max(300, num(f.sfxCooldownMs, 1500)),
      sameSfxCooldownMs: Math.max(500, num(f.sameSfxCooldownMs, 3500)),
      ambientChimeCooldownSec: Math.max(10, num(f.ambientChimeCooldownSec, 28)),
      naturalPitchVariation: bool(f.naturalPitchVariation, true),
      ambientSoundMode: str(f.ambientSoundMode, "off"),
      ambientVolume: num(f.ambientVolume, 25),
      collectSfx: str(f.collectSfx, ""),
      upgradeSfx: str(f.upgradeSfx, ""),
      bonkSfx: str(f.bonkSfx, ""),
      petSfx: str(f.petSfx, ""),
      hugSfx: str(f.hugSfx, ""),
      bubbleSfx: str(f.bubbleSfx, ""),
      fireworksSfx: str(f.fireworksSfx, ""),
      magicSfx: str(f.magicSfx, ""),
      glitchSfx: str(f.glitchSfx, ""),
      faintSfx: str(f.faintSfx, ""),
      danceSfx: str(f.danceSfx, ""),
      ambientHearthSfx: str(f.ambientHearthSfx, ""),
      ambientRainSfx: str(f.ambientRainSfx, ""),
      ambientForestSfx: str(f.ambientForestSfx, ""),
      ambientNightSfx: str(f.ambientNightSfx, ""),
      manualLevel: Math.max(1, num(f.manualLevel, 1)),
      manualXp: Math.max(0, num(f.manualXp, 0)),
    };

    applyTheme();
    if (config.vibePreset && config.vibePreset !== "custom") applyVibePreset(config.vibePreset, false);
    syncAmbientAudio();
    await loadState();
    bindDragHandlers();
    applyLayoutOverrides();
    updateStreamStreakOnLoad();
    const initPos = getEffectiveSanctuaryPos();
    const initStageW = getStageWidth();
    mascotX = initPos === "right"
      ? Math.max(120, initStageW - 340)
      : initPos === "center"
        ? Math.max(120, Math.round(initStageW * 0.5) - 180)
        : 280;
    renderedDecorCount = -1;
    setMascotState("idle");
    if (els.mascotWrap) {
      els.mascotWrap.style.left = `${mascotX}px`;
      els.mascotWrap.classList.toggle("facing-left", initPos === "right");
    }
    renderHudAndBuilding(false);

    clearInterval(spawnTimer);
    clearInterval(loopTimer);
    spawnTimer = setInterval(() => spawnCollectible(), config.spawnIntervalSec * 1000);
    loopTimer = setInterval(stepGameLoop, 60);
    startAmbientLoops();
    clearInterval(goldenHuntInterval);
    if (config.enableGoldenHunt && config.goldenHuntIntervalMin > 0) {
      goldenHuntInterval = setInterval(() => spawnGoldenHunt(false), config.goldenHuntIntervalMin * 60 * 1000);
    }
    ThemeBus.emit("onInit", { config, state, els, showToast, awardXp });
    spawnCollectible("common");
  });

  window.addEventListener("onEventReceived", (obj) => {
    const listener = obj?.detail?.listener;
    const event = obj?.detail?.event || {};

    if (listener === "widget-button") {
      if (event.field === "resetDraggedPositions") resetDraggedLayout(true);
      if (event.field === "testRain") enqueueAlert(() => triggerRain(5, "Test Harvest Rain!", "rare", "support", 1380));
      if (event.field === "testDance") enqueueAlert(() => triggerGroupDance(event.style || "", event.reason || ""));
      if (event.field === "testVSpin") enqueueAlert(() => triggerEventAction("vspin", 3, "Vertical Flip Spin!", "rare"));
      if (event.field === "testHSpin") enqueueAlert(() => triggerEventAction("hspin", 3, "Horizontal Pirouette Spin!", "rare"));
      if (event.field === "testFloat") enqueueAlert(() => triggerEventAction("float", 3, "Anti-Gravity Balloon Float!", "rare"));
      if (event.field === "testZoomies") enqueueAlert(() => triggerEventAction("zoomies", 4, "Village Hyper Zoomies!", "rare"));
      if (event.field === "testTeleport") enqueueAlert(() => triggerTeleport("Magical Teleport Blink!", 3, "rare"));
      if (event.field === "testMagic") enqueueAlert(() => triggerEventAction("magic", 4, "Arcane Magic Spellcast!", "legendary"));
      if (event.field === "testSkyfall") enqueueAlert(() => triggerSkyfallShower("mixed", 6, "Nuts & Potions falling from the sky!"));
      if (event.field === "testNutRain") enqueueAlert(() => triggerSkyfallShower("nut", 6, "Golden Nuts & Acorns falling from the sky!"));
      if (event.field === "testPotionRain") enqueueAlert(() => triggerSkyfallShower("potion", 6, "Magical Potions falling from the sky!"));
      if (event.field === "testFireworks") enqueueAlert(() => triggerFireworks("Starburst Fireworks Celebration!", 4, "legendary"));
      if (event.field === "testMeteor") enqueueAlert(() => triggerMeteorShower("Shooting Star Shower!", 4, "rare"));
      if (event.field === "testVortex") enqueueAlert(() => triggerVortex("Magic Whirlwind Vortex!", 4, "rare"));
      if (event.field === "testGiant") enqueueAlert(() => triggerGiantGrow("Mega-Chibi Grow!", 3, "rare"));
      if (event.field === "testHearts") enqueueAlert(() => triggerHeartFountain("Cozy Heart Fountain!", 3, "rare"));
      if (event.field === "testBubble") enqueueAlert(() => triggerBubblePop("Bubble Trap & Pop!", 3, "rare"));
      if (event.field === "testBlast") enqueueAlert(() => triggerBlast("Shockwave Blast!", 4, "legendary"));
      if (event.field === "testBalloon") enqueueAlert(() => triggerBalloonBurst("Balloon Inflate & Burst!", 4, "rare"));
      if (event.field === "testPressure") enqueueAlert(() => triggerPressureBurst("Pressure Build & Burst!", 4, "legendary"));
      if (event.field === "testGlitch") enqueueAlert(() => triggerGlitch("Digital Glitch Warp!", 4, "rare"));
      if (event.field === "testFirecracker") enqueueAlert(() => triggerFirecracker("Firecracker Chain Celebration!", 5, "legendary"));
      if (event.field === "testFlyPatrol") enqueueAlert(() => triggerSkyPatrol("Manta Ray Reef Patrol!", 4, "rare"));
      if (event.field === "testPet") enqueueAlert(() => triggerPetInteraction("WillowFan", 1, "common"));
      if (event.field === "testBonk") enqueueAlert(() => triggerBonkInteraction("ModWitch", 0, null));
      if (event.field === "testHug") enqueueAlert(() => triggerHugInteraction("CovenFriend", 2, "rare"));
      if (event.field === "testPeek") enqueueAlert(() => triggerPeekInteraction("CozyViewer", 0, null));
      if (event.field === "testWave") enqueueAlert(() => triggerWaveEmote("WillowFan", 0, null));
      if (event.field === "testCheer") enqueueAlert(() => triggerCheerEmote("HypeWitch", 2, "rare"));
      if (event.field === "testCry") enqueueAlert(() => triggerCryEmote("CozyViewer", 0, null));
      if (event.field === "testBlush") enqueueAlert(() => triggerBlushEmote("SweetChatter", 0, null));
      if (event.field === "testPout") enqueueAlert(() => triggerPoutEmote("CheekyMod", 0, null));
      if (event.field === "testFaint") enqueueAlert(() => triggerFaintEmote("ChaosFan", 0, null));
      if (event.field === "testFlyCoven") enqueueAlert(() => triggerCovenFlight("Full-Cast Reef Parade!", 5, "legendary"));
      const danceBtnMap = {
        testDanceGroove: "dance-groove",
        testDanceWave: "dance-wave",
        testDanceShuffle: "dance-shuffle",
        testDanceSpin: "dance-spin",
        testDanceBoogie: "dance-boogie",
        testDanceConga: "dance-conga",
        testDanceHopscotch: "dance-hopscotch",
        testDanceWiggle: "dance-wiggle",
        testDanceLevitate: "dance-levitate",
      };
      if (danceBtnMap[event.field]) {
        enqueueAlert(() => triggerGroupDance(danceBtnMap[event.field], ""));
      }
      if (event.field === "testUpgrade") awardXp(getXpPerLevel(), `${config.levelLabel} +1`);
      if (event.field === "testAmbientGreet") enqueueAlert(() => triggerAmbientGreetingDemo());
      if (event.field === "testSfxInteractive") {
        const samples = [
          ["bonk", "Woodblock Bonk (!bonk)"],
          ["pet", "Warm Chime & Purr (!pet)"],
          ["hug", "Cozy Harp Chord (!hug)"],
          ["bubble", "Water Bubble Pop"],
          ["fireworks", "Fireworks Boom & Crackle"],
          ["magic", "Magic Sparkle & Whoosh"],
          ["glitch", "Digital Glitch Warp (!glitch)"],
          ["faint", "Faint Slide & Thud (!faint)"],
          ["dance", "Marimba Dance Groove"],
          ["collect", "Harvest Kalimba Chime"],
        ];
        const [pick, label] = samples[audioTestCycleIdx++ % samples.length];
        playSfx("", pick, true);
        showToast(`Custom SFX Preview: ${label}`);
      }
      if (event.field === "testSfxUpgrade") {
        playSfx(config.upgradeSfx, "upgrade", true);
        showToast("Custom SFX Preview: Level-Up Harp Fanfare!");
      }
      if (event.field === "previewSlotSfx" && event.slot) {
        toggleSlotPreview(event.slot);
      }
      if (event.field === "testAmbientAudio") {
        const modes = ["hearth", "rain", "forest", "night", "off"];
        const labels = { hearth: "Gentle Ocean Waves", rain: "Harbor Rain on Sea", forest: "Underwater Reef Chimes", night: "Starry Night Crickets", off: "Off (Silent)" };
        config.ambientSoundMode = modes[ambientCycleIdx++ % modes.length];
        syncAmbientAudio();
        showToast(`Ambient Loop: ${labels[config.ambientSoundMode]}`);
      }
      if (event.field === "testTimeOfDay") {
        const nextIdx = (TOD_ORDER.indexOf(currentTod) + 1) % TOD_ORDER.length;
        applyTimeOfDay(TOD_ORDER[nextIdx]);
        const labels = { day: "Daylight", sunset: "Golden Sunset", twilight: "Cozy Twilight", night: "Starry Night" };
        showToast(`Lighting: ${labels[currentTod]}`);
      }
      if (event.field === "testGoalStep") {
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
      if (event.field === "testFirstChat") {
        const sampleNames = ["MapleViewer", "SageSprout", "CozyOwl", "AcornFan"];
        const name = sampleNames[cpTestCycleIdx++ % sampleNames.length];
        greetedChatters.delete(name.toLowerCase());
        lastFirstChatAt = 0;
        maybeGreetFirstChatter({ displayName: name, nick: name.toLowerCase() });
      }
      if (event.field === "testChannelPoint") {
        const samples = [
          { title: config.rewardName || "Harvest Rain", msg: "" },
          { title: config.danceRewardName || "Village Dance Party", msg: "" },
          { title: config.rareRainRewardName || "Spawn Rare Rain", msg: "" },
          { title: config.feedWitchRewardName || "Feed PuffPom", msg: "" },
          { title: config.weatherRewardName || "Village Weather Spell", msg: "" },
          { title: config.prankRewardName || "Splash PuffPom", msg: "" },
          { title: config.cpMessageRewardName || "Bottle Message", msg: "Warm ocean bubbles to the whole reef!" },
          { title: config.dyeRewardName || "Color Potion", msg: "purple" },
          { title: config.frenzyRewardName || "2x Harvest Frenzy", msg: "" },
          { title: config.tuckInRewardName || "Tuck PuffPom In", msg: "" },
          { title: config.skyFlockRewardName || "Summon Sky Flock", msg: "" },
        ];
        const pick = samples[cpTestCycleIdx++ % samples.length];
        handleChannelPointRedemption(pick.title, "PreviewViewer", pick.msg, "", true);
      }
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
      }
      if (event.field === "testMilestoneUnlock") {
        const isComp = milestoneTestIdx % 2 === 1;
        const idx = Math.floor(milestoneTestIdx / 2) % 6;
        milestoneTestIdx += 1;
        const list = isComp ? config.companionDisplayNames : config.decorDisplayNames;
        const name = (list && list[idx]) || (isComp ? `Familiar #${idx + 1}` : `Prop #${idx + 1}`);
        celebrateMilestoneUnlock(isComp ? "companion" : "prop", idx, name);
      }
      if (event.field === "testHypeCombo") {
        recordHypeEvent(true);
        if (hypeComboTimestamps.length > 0) {
          showToast(`🔥 Hype Combo: ${hypeComboTimestamps.length} / ${config.hypeComboThreshold}`);
        }
      }
      if (event.field === "testBrbMode") {
        setBrbMode(!brbModeActive, "", true);
      }
      if (event.field === "testGoldenHunt") {
        if (activeGoldenHunt) {
          claimGoldenHunt("PreviewChatter");
        } else {
          spawnGoldenHunt(true);
        }
      }
      if (event.field === "testToastStyle") {
        const combos = [
          { theme: "cozy-parchment", anim: "slide-pop", fx: "shimmer", msg: "🌿 Cozy Parchment · Slide Pop + Shimmer", cat: "follow" },
          { theme: "dark-apothecary", anim: "magic-scale", fx: "sparkle-burst", msg: "🌊 Deep Trench · Magic Scale + Sparkles", cat: "sub" },
          { theme: "botanical-gold", anim: "bounce-drop", fx: "aura-pulse", msg: "🏆 Botanical Gold · Bounce Drop + Aura", cat: "hunt" },
          { theme: "minimal-pill", anim: "ribbon-unroll", fx: "shimmer", msg: "🔮 Minimal Pill · Ribbon Unroll + Shimmer", cat: "raid" },
          { theme: "auto-match", anim: "float-rise", fx: "sparkle-burst", msg: "🌙 Auto-Match Vibe · Float Rise + Sparkles", cat: "milestone" },
        ];
        const pick = combos[toastStyleTestIdx % combos.length];
        toastStyleTestIdx += 1;
        config.toastTheme = pick.theme;
        config.toastAnimation = pick.anim;
        config.toastEffect = pick.fx;
        applyTheme();
        showToast(pick.msg, pick.cat);
        return;
      }
      if (event.field === "testVillageStats") {
        showVillageStats();
        return;
      }
      if (event.field === "testKeywordReact") {
        const samples = ["gg lets go!", "so cozy <3", "gn everyone!"];
        const sample = samples[keywordTestIdx % samples.length];
        keywordTestIdx += 1;
        handlePassiveKeywordReaction(sample, "Viewer", true);
        return;
      }
      if (event.field === "testVibePreset") {
        const keys = Object.keys(VIBE_PRESETS);
        const nextKey = keys[vibePresetCycleIdx++ % keys.length];
        applyVibePreset(nextKey, true);
      }
      if (event.field === "testSleep") {
        stopGroupDance();
        clearTimeout(teleportTimer);
        rainTimers.forEach((tid) => clearTimeout(tid));
        rainTimers = [];
        collectibles.forEach((c) => c.el.remove());
        collectibles = [];
        lastActivityTime = 0;
        setMascotState("sleeping");
        spawnSleepZzz(mascotX + 82, 118);
        showToast("The whole village is taking a cozy AFK nap...");
      }
      if (event.field === "applyManualProgress") {
        setLevelDirectly(config.manualLevel, config.manualXp);
        showToast(`${config.levelLabel} ${state.level} applied.`);
      }
      if (event.field === "resetProgress") {
        setLevelDirectly(1, 0);
        showToast("Sanctuary progress reset.");
      }
      return;
    }

    if (listener === "follower-latest" && config.enableFollow) {
      advanceStreamGoal("follow", 1);
      recordHypeEvent(false);
      enqueueAlert(() => {
        showShoutoutBubble(`✦ Welcome, ${event?.name || "friend"}!`, mascotX + 74, 166);
        triggerEventAction(
          config.followAnimation,
          config.followDrops,
          formatTemplate(config.followToastText, { user: event?.name || "friend" }),
          "rare"
        );
      });
      return;
    }

    if ((listener === "subscriber-latest" || listener === "sponsor-latest") && config.enableSub) {
      if (event?.isCommunityGift === true) return;
      const count = event?.bulkGifted ? Math.min(10, Math.max(1, num(event?.amount, 1))) : 1;
      advanceStreamGoal("sub", count);
      recordSupporterContribution(event?.name, count * 500);
      recordHypeEvent(false);
      if (config.enableCompanionNames && config.autoAdoptOnSupport && event?.name) {
        assignCompanionName(event.name, -1, false);
      }
      if (event?.bulkGifted && count >= config.giftBombMinCount) {
        enqueueAlert(() =>
          triggerEventAction(
            config.giftBombAnimation,
            config.subDrops + count,
            `${event?.name || "Patron"} gifted ${count} subs!`,
            null
          )
        );
      } else {
        enqueueAlert(() =>
          triggerEventAction(
            config.subAnimation,
            config.subDrops,
            formatTemplate(config.subToastText, { user: event?.name || "viewer" }),
            null
          )
        );
      }
      return;
    }

    if ((listener === "cheer-latest" || listener === "tip-latest" || listener === "superchat-latest" || listener === "kicks-latest") && config.enableSupport) {
      const amt = num(event?.amount, 0);
      if (listener === "cheer-latest") advanceStreamGoal("bits", amt);
      if (listener === "tip-latest" || listener === "superchat-latest") advanceStreamGoal("tip", amt);
      if (listener === "cheer-latest" && amt < config.minCheerBits) return;
      if ((listener === "tip-latest" || listener === "superchat-latest") && amt < config.minTipAmount) return;
      const supWeight = (listener === "tip-latest" || listener === "superchat-latest") ? Math.round(amt * 100) : Math.max(1, amt);
      recordSupporterContribution(event?.name, supWeight);
      recordHypeEvent(false);
      if (config.enableCompanionNames && config.autoAdoptOnSupport && event?.name) {
        assignCompanionName(event.name, -1, false);
      }
      enqueueAlert(() =>
        triggerEventAction(
          config.supportAnimation,
          config.supportDrops,
          formatTemplate(config.supportToastText, { user: event?.name || "viewer" }),
          "rare"
        )
      );
      return;
    }

    if (listener === "raid-latest" && config.enableRaid) {
      const viewers = num(event?.amount, 0);
      if (viewers < config.minRaidViewers) return;
      recordHypeEvent(false);
      enqueueAlert(() =>
        triggerEventAction(
          config.raidAnimation,
          config.raidDrops,
          formatTemplate(config.raidToastText, { user: event?.name || "raiders", amount: viewers }),
          "legendary"
        )
      );
      return;
    }

    if (listener === "redemption-latest") {
      const rewardTitle = String(
        event?.item || event?.redemption || event?.title || event?.reward?.title || ""
      ).trim();
      const rewardId = String(event?.itemId || event?.rewardId || event?.reward?.id || "").trim();
      const userInput = String(event?.message || event?.userInput || "").trim();
      const viewer = event?.name || event?.username || "Viewer";
      handleChannelPointRedemption(rewardTitle, viewer, userInput, rewardId, false);
      return;
    }

    if (listener === "message") {
      if (isIgnoredBot(event?.data)) return;
      const rawText = String(event?.data?.text || "").trim();
      const customRewardId = String(event?.data?.tags?.["custom-reward-id"] || "").trim();
      if (customRewardId) {
        const viewer = event?.data?.displayName || event?.data?.nick || "Viewer";
        if (handleChannelPointRedemption("", viewer, rawText, customRewardId, false)) {
          return;
        }
      }
      const lower = rawText.toLowerCase();
      const parts = lower.split(/\s+/);
      const cmd = parts[0] || "";

      if (config.statsCommand && cmd === config.statsCommand && canUseCommand(event?.data)) {
        const now = Date.now();
        if (!getUserRoles(event?.data).isMod && now - lastCommandTime < config.commandCooldownSec * 1000) return;
        lastCommandTime = now;
        showVillageStats();
      } else if (cmd === config.infoCommand && canUseCommand(event?.data)) {
        const now = Date.now();
        if (!getUserRoles(event?.data).isMod && now - lastCommandTime < config.commandCooldownSec * 1000) return;
        lastCommandTime = now;
        showToast(`${config.levelLabel} ${state.level} (${config.tierLabel} ${state.tier}) - ${state.xp}/${getXpPerLevel()} ${config.xpLabel}`);
      } else if (cmd === config.lastRewardIdCommand && getUserRoles(event?.data).isMod) {
        if (lastSeenRewardId) {
          showToast(`🔑 Last Reward ID: ${lastSeenRewardId}`);
        } else {
          showToast("🔑 No Twitch Reward ID seen yet. Redeem a text-input reward first!");
        }
      } else if (cmd === config.defineCommand && getUserRoles(event?.data).isMod) {
        const targetLevel = num(parts[1], 0);
        if (targetLevel >= 1) {
          setLevelDirectly(targetLevel, 0);
          showToast(`${config.levelLabel} set to ${state.level}.`);
        }
      } else if (cmd === config.danceCommand && canUseCommand(event?.data)) {
        const now = Date.now();
        if (!getUserRoles(event?.data).isMod && now - lastCommandTime < config.commandCooldownSec * 1000) return;
        lastCommandTime = now;
        const arg = parts[1] || "";
        const danceAliases = { upper: "dance-groove", groove: "dance-groove", deep: "dance-wave", wave: "dance-wave", counter: "dance-shuffle", shuffle: "dance-shuffle", chain: "dance-conga", conga: "dance-conga", whirlpool: "dance-spin", spin: "dance-spin", puffer: "dance-boogie", boogie: "dance-boogie", manta: "dance-hopscotch", hopscotch: "dance-hopscotch", jelly: "dance-wiggle", wiggle: "dance-wiggle", abyss: "dance-levitate", levitate: "dance-levitate", waltz: "dance-levitate" };
        const picked = danceAliases[arg] || "";
        enqueueAlert(() => triggerGroupDance(picked, `${event?.data?.displayName || event?.data?.nick || "Chat"} started a Group Dance!`));
      } else if (
        config.enableChatInteractions &&
        [
          config.petCommand, "!pat",
          config.bonkCommand, "!splash",
          config.hugCommand,
          config.peekCommand,
          config.waveCommand, "!hi",
          config.cheerCommand, "!hype",
          config.cryCommand, "!sob",
          config.blushCommand, "!shy",
          config.poutCommand, "!angry",
          config.faintCommand, "!ko",
          config.glitchCommand, "!bug", "!zap",
        ].includes(cmd) &&
        canUseInteraction(event?.data)
      ) {
        const now = Date.now();
        if (!getUserRoles(event?.data).isMod && now - lastInteractionTime < config.interactionCooldownSec * 1000) return;
        lastInteractionTime = now;
        const sender = event?.data?.displayName || event?.data?.nick || "Chat";
        if (cmd === config.petCommand || cmd === "!pat") {
          enqueueAlert(() => triggerPetInteraction(sender, 0, null));
        } else if (cmd === config.bonkCommand || cmd === "!splash") {
          enqueueAlert(() => triggerBonkInteraction(sender, 0, null));
        } else if (cmd === config.hugCommand) {
          enqueueAlert(() => triggerHugInteraction(sender, 0, null));
        } else if (cmd === config.peekCommand) {
          enqueueAlert(() => triggerPeekInteraction(sender, 0, null));
        } else if (cmd === config.waveCommand || cmd === "!hi") {
          enqueueAlert(() => triggerWaveEmote(sender, 0, null));
        } else if (cmd === config.cheerCommand || cmd === "!hype") {
          enqueueAlert(() => triggerCheerEmote(sender, 0, null));
        } else if (cmd === config.cryCommand || cmd === "!sob") {
          enqueueAlert(() => triggerCryEmote(sender, 0, null));
        } else if (cmd === config.blushCommand || cmd === "!shy") {
          enqueueAlert(() => triggerBlushEmote(sender, 0, null));
        } else if (cmd === config.poutCommand || cmd === "!angry") {
          enqueueAlert(() => triggerPoutEmote(sender, 0, null));
        } else if (cmd === config.faintCommand || cmd === "!ko") {
          enqueueAlert(() => triggerFaintEmote(sender, 0, null));
        } else if (cmd === config.glitchCommand || cmd === "!bug" || cmd === "!zap") {
          enqueueAlert(() => triggerGlitch("", 0, null, sender));
        }
      } else if (config.muteAudioCommand && cmd === config.muteAudioCommand && getUserRoles(event?.data).isMod) {
        const arg = parts[1] || "";
        if (arg === "on" || arg === "mute") config.muteAudio = true;
        else if (arg === "off" || arg === "unmute") config.muteAudio = false;
        else config.muteAudio = !config.muteAudio;
        syncAmbientAudio();
        showToast(config.muteAudio ? "Widget audio muted by moderator." : "Widget audio unmuted by moderator.");
      } else if (config.ambientCommand && cmd === config.ambientCommand && getUserRoles(event?.data).isMod) {
        const arg = parts[1] || "";
        const valid = { ocean: "hearth", waves: "hearth", hearth: "hearth", rain: "rain", reef: "forest", current: "forest", forest: "forest", tidepool: "night", night: "night", auto: "auto", off: "off", stop: "off" };
        const labels = { hearth: "Ocean Waves", rain: "Harbor Rain", forest: "Reef Chimes", night: "Night Tidepool", auto: "Auto-Match Mood", off: "Off" };
        const chosen = valid[arg];
        if (chosen) {
          config.ambientSoundMode = chosen;
          syncAmbientAudio();
          showToast(`Ambient Soundscape: ${labels[chosen]}`);
        }
      } else if (config.goalSetCommand && cmd === config.goalSetCommand && getUserRoles(event?.data).isMod) {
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
      } else if (config.namePetCommand && cmd === config.namePetCommand && getUserRoles(event?.data).isMod) {
        const rawArgs = rawText.slice(cmd.length).trim();
        const rawTokens = rawArgs ? rawArgs.split(/\s+/) : [];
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
        }
      } else if (config.brbCommand && cmd === config.brbCommand && getUserRoles(event?.data).isMod) {
        const customBrb = rawText.slice(cmd.length).trim().slice(0, 60);
        setBrbMode(true, customBrb, true);
      } else if (config.backCommand && cmd === config.backCommand && getUserRoles(event?.data).isMod) {
        setBrbMode(false, "", true);
      } else if (activeGoldenHunt && (cmd === config.catchCommand || cmd === "!forage")) {
        const sender = event?.data?.displayName || event?.data?.nick || "Viewer";
        claimGoldenHunt(sender);
      } else if (config.huntStartCommand && cmd === config.huntStartCommand && getUserRoles(event?.data).isMod) {
        spawnGoldenHunt(true);
      } else if (cmd === "!resetlayout" && getUserRoles(event?.data).isMod) {
        resetDraggedLayout(true);
      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {
        setLevelDirectly(1, 0);
        showToast("Sanctuary reset by moderator.");
      } else if (!rawText.startsWith("!")) {
        handlePassiveKeywordReaction(rawText, event?.data?.displayName || event?.data?.nick || "Chat", false);
      }
    }
  });
})();
