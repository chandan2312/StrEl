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
