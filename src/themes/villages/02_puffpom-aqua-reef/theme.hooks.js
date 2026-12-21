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
