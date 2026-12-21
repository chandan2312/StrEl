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

