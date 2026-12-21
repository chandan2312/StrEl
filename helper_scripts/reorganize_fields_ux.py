#!/usr/bin/env python3
"""
Reorganizes fields.json into a clean, beginner-friendly Essentials-First layout
(Groups 1-6 for everyday setup + Adv A-E for power users) while preserving
100% of existing field keys, values, options, min/max/step, and widget.js parity.
"""

import json
from collections import OrderedDict
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
FIELDS_PATH = ROOT / "autumn_herb_witch_village/01_StreamElements_Code/fields.json"


def make_header(label: str, group: str) -> dict:
    return {"type": "header", "label": label, "group": group}


def main() -> None:
    orig = json.loads(FIELDS_PATH.read_text(encoding="utf-8"))
    # Capture all non-header fields so we can assert 100% zero fields lost
    orig_non_headers = {k: v for k, v in orig.items() if v.get("type") != "header"}
    used = set()
    out = OrderedDict()

    def add(key: str, group: str | None = None, label_override: str | None = None) -> None:
        if key not in orig_non_headers:
            raise KeyError(f"Missing expected field key: {key}")
        if key in used:
            raise ValueError(f"Duplicate field key placement: {key}")
        item = dict(orig_non_headers[key])
        if group is not None:
            item["group"] = group
        if label_override is not None:
            item["label"] = label_override
        out[key] = item
        used.add(key)

    def add_group_hdr(hdr_key: str, label: str, group: str) -> None:
        out[hdr_key] = make_header(label, group)

    # Hidden metadata (no group)
    for hk in ("widgetName", "widgetAuthor"):
        if hk in orig_non_headers:
            add(hk, group=None)

    # ================= 1. QUICK SETUP (START HERE) =================
    g = "1. Quick Setup (Start Here)"
    add_group_hdr("hdrQuickStart", "Essential Setup — Go Live in 60 Seconds", g)
    for k in [
        "layoutMode",
        "widgetScale",
        "sanctuaryPosition",
        "hudPosition",
        "timeOfDay",
        "weatherMode",
        "ambientSoundMode",
        "masterVolume",
        "showHud",
        "lowGpuMode",
    ]:
        add(k, g)

    # ================= 2. STREAM GOALS & ALERTS =================
    g = "2. Stream Goals & Alerts"
    add_group_hdr("hdrGoalQuick", "Optional Stream Goal / Target Bar", g)
    for k in [
        "streamGoalType",
        "streamGoalLabel",
        "streamGoalTarget",
        "streamGoalCurrent",
        "streamGoalAutoStep",
        "streamGoalCelebration",
    ]:
        add(k, g)

    add_group_hdr("hdrCoreAlerts", "Stream Event Alerts (Follow, Sub, Support, Raid)", g)
    for k in [
        "enableFollow",
        "followAnimation",
        "enableSub",
        "subAnimation",
        "enableSupport",
        "supportAnimation",
        "enableRaid",
        "raidAnimation",
    ]:
        add(k, g)

    add_group_hdr("hdrQuickChat", "First-Chat Welcome & Chat Emotes", g)
    for k in [
        "enableFirstChatGreeting",
        "firstChatGreetingText",
        "enableChatInteractions",
        "enableShoutoutBubbles",
    ]:
        add(k, g)

    # ================= 3. SPRITES (PRE-WIRED IN SHARE LINK) =================
    g = "3. Sprites (Pre-Wired in Share Link)"
    for k in [
        "mascotIdle", "mascotWalk", "mascotHappy", "mascotSleep",
        "houseTier1", "houseTier2", "houseTier3", "houseTier4",
        "decor1", "decor2", "decor3", "decor4", "decor5", "decor6",
        "companion1", "companion2", "companion3", "companion4", "companion5", "companion6",
        "collectibleCommon", "collectibleRare", "collectibleLegendary",
        "mascotRaid", "mascotHarvest", "mascotSupport",
        "companion1Idle", "companion2Idle", "companion3Idle",
    ]:
        add(k, g)

    # ================= 4. COLORS, TEXT & STYLE =================
    g = "4. Colors, Text & Style"
    add_group_hdr("hdrStyleTheme", "Colors, Font & Character Tint", g)
    for k in [
        "fontFamily",
        "accentColor",
        "hudBgColor",
        "hudTextColor",
        "bubbleBorderColor",
        "mascotHue",
        "mascotSaturation",
        "mascotContrast",
        "enableToasts",
        "enableSparkles",
    ]:
        add(k, g)

    add_group_hdr("hdrStyleText", "HUD Labels & Alert Messages", g)
    for k in [
        "levelLabel",
        "xpLabel",
        "tierLabel",
        "upgradeBannerText",
        "followToastText",
        "subToastText",
        "supportToastText",
        "raidToastText",
        "danceToastText",
    ]:
        add(k, g)

    # ================= 5. AUDIO CONTROLS (ZERO-SETUP DEFAULTS) =================
    g = "5. Audio Controls (Zero-Setup)"
    add_group_hdr("hdrAudioSimple", "Volumes & Broadcast Mixing (All 15 Studio Sounds Built-In)", g)
    for k in [
        "muteAudio",
        "sfxVolume",
        "ambientVolume",
        "enableAlertSfx",
        "enableHarvestSfx",
        "enableLevelUpSfx",
        "enableInteractiveSfx",
        "enableAmbientChimes",
        "duckAmbientDuringSfx",
        "quietOnAfkSleep",
    ]:
        add(k, g)

    # ================= 6. TEST & PROGRESS =================
    g = "6. Test & Progress"
    add_group_hdr("hdrQuickTests", "Essential One-Click Previews", g)
    for k in [
        "testRain",
        "testUpgrade",
        "testGoalStep",
        "testGoalComplete",
        "testFirstChat",
        "testChannelPoint",
        "testDance",
        "testGlitch",
        "testSleep",
        "testTimeOfDay",
        "testAmbientGreet",
        "testSfxInteractive",
        "testSfxUpgrade",
        "testAmbientAudio",
    ]:
        add(k, g)

    add_group_hdr("hdrManualProgress", "Manual Level Migration & Reset", g)
    for k in ["manualLevel", "manualXp", "applyManualProgress", "resetProgress"]:
        add(k, g)

    # ================= ADV A. LAYOUT, SIZES & PROGRESSION =================
    g = "Adv A. Sizes & Progression"
    add_group_hdr("hdrAdvSizes", "Fine-Tune Position & Sprite Sizes", g)
    for k in [
        "horizontalAlign",
        "bottomOffset",
        "buildingOffsetX",
        "buildingScale",
        "decorScale",
        "collectibleScale",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvProg", "Difficulty, XP Curve & Unlock Levels", g)
    for k in [
        "difficulty",
        "xpPerCollectible",
        "xpPerLevel",
        "tier2Level",
        "tier3Level",
        "tier4Level",
        "spawnIntervalSec",
        "maxCollectibles",
        "walkSpeed",
        "afkSleepSec",
        "rareDropChance",
        "legendaryDropChance",
        "decorUnlockLevels",
        "companionUnlockLevels",
    ]:
        add(k, g)

    # ================= ADV B. COMPANIONS, AMBIENT & ALERTS =================
    g = "Adv B. Companions & Ambient Tuning"
    add_group_hdr("hdrAdvComp", "Companion Behavior, Speed & Gaits", g)
    for k in [
        "enableCompanionChorus",
        "enableCoopHarvest",
        "enableCompanionIdlePoses",
        "enableSyncedAfkSleep",
        "enableGroupDance",
        "enableSkyfallFx",
        "danceDefaultStyle",
        "danceDurationSec",
        "companionSpeedMultiplier",
        "companion1Gait",
        "companion2Gait",
        "companion3Gait",
        "companion4Gait",
        "companion5Gait",
        "companion6Gait",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvAmbient", "Ambient Life & Glow Details", g)
    for k in [
        "weatherDensity",
        "enableGroundShadows",
        "enableAmbientBubbles",
        "enableCompanionGreetings",
        "enableSanctuaryAmbience",
        "enablePropGlows",
        "propGlowColor1",
        "propGlowColor2",
        "enableSkyVisitors",
        "enableHeroIdleWander",
        "ambientMoodIcons",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvDrops", "Gift Bombs, Drop Counts & Minimum Thresholds", g)
    for k in [
        "giftBombAnimation",
        "giftBombMinCount",
        "rewardAnimation",
        "followDrops",
        "subDrops",
        "supportDrops",
        "raidDrops",
        "minCheerBits",
        "minTipAmount",
        "minRaidViewers",
        "firstChatXpReward",
        "firstChatCooldownSec",
        "interactionPermission",
        "interactionCooldownSec",
        "interactionXpReward",
    ]:
        add(k, g)

    # ================= ADV C. COMMANDS & CHANNEL POINTS =================
    g = "Adv C. Commands & Channel Points"
    add_group_hdr("hdrAdvRewards", "Twitch Channel Point Reward Titles", g)
    for k in ["rewardName", "danceRewardName", "rareRainRewardName", "feedWitchRewardName"]:
        add(k, g)

    add_group_hdr("hdrAdvPerms", "Command Permissions & Bot Filter", g)
    for k in ["commandPermission", "commandCooldownSec", "ignoredBots"]:
        add(k, g)

    add_group_hdr("hdrAdvModCmds", "Moderator & Village Commands", g)
    for k in [
        "infoCommand",
        "defineCommand",
        "resetCommand",
        "danceCommand",
        "goalSetCommand",
        "goalResetCommand",
        "muteAudioCommand",
        "ambientCommand",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvEmoteCmds", "Viewer Chat Emote Commands (Rename Only If Needed)", g)
    for k in [
        "petCommand", "bonkCommand", "hugCommand", "peekCommand",
        "waveCommand", "cheerCommand", "cryCommand", "blushCommand",
        "poutCommand", "faintCommand", "glitchCommand",
    ]:
        add(k, g)

    # ================= ADV D. AUDIO TUNING & OPTIONAL OVERRIDES =================
    g = "Adv D. Audio Tuning & Overrides"
    add_group_hdr("hdrAdvAudioSpam", "Anti-Spam Cooldowns & Natural Pitch Variation", g)
    for k in [
        "sfxCooldownMs",
        "sameSfxCooldownMs",
        "ambientChimeCooldownSec",
        "naturalPitchVariation",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvAudioSlots", "Optional: Replace Built-In Studio MP3s (Upload Only to Override)", g)
    for k in [
        "collectSfx", "upgradeSfx", "bonkSfx", "petSfx", "hugSfx",
        "bubbleSfx", "fireworksSfx", "magicSfx", "glitchSfx", "faintSfx",
        "danceSfx", "ambientHearthSfx", "ambientRainSfx", "ambientForestSfx", "ambientNightSfx",
    ]:
        add(k, g)

    # ================= ADV E. ALL ANIMATION & DANCE PREVIEWS =================
    g = "Adv E. All Animation & Dance Previews"
    add_group_hdr("hdrAdvDanceTests", "All 9 Individual Group Dances", g)
    for k in [
        "testDanceGroove", "testDanceWave", "testDanceShuffle", "testDanceConga",
        "testDanceSpin", "testDanceBoogie", "testDanceHopscotch", "testDanceWiggle",
        "testDanceLevitate",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvSoloTests", "Solo Spins, Magic, Skyfall, Burst & Flying FX", g)
    for k in [
        "testVSpin", "testHSpin", "testFloat", "testZoomies",
        "testTeleport", "testMagic", "testSkyfall", "testNutRain", "testPotionRain",
        "testFireworks", "testFirecracker", "testMeteor", "testVortex", "testGiant", "testHearts",
        "testBubble", "testBlast", "testBalloon", "testPressure",
        "testFlyPatrol", "testFlyCoven",
    ]:
        add(k, g)

    add_group_hdr("hdrAdvEmoteTests", "Viewer Chat Emote Previews", g)
    for k in [
        "testPet", "testBonk", "testHug", "testPeek", "testWave",
        "testCheer", "testCry", "testBlush", "testPout", "testFaint",
    ]:
        add(k, g)

    # Safety assertion: 100% of original non-header fields MUST be accounted for!
    leftovers = set(orig_non_headers.keys()) - used
    if leftovers:
        raise RuntimeError(f"UNPLACED FIELDS: {sorted(leftovers)}")

    FIELDS_PATH.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Reorganized fields.json cleanly: {len(used)}/{len(orig_non_headers)} controls preserved (0 dropped!) | {len(out)} total entries incl. headers")


if __name__ == "__main__":
    main()
