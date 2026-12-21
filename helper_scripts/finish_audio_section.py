#!/usr/bin/env python3
"""
End-to-end audio completion upgrade for Autumn Herb Witch Village & Starter Engine:
1. Fixes resolveCustomSfxUrl priority so custom collectSfx/upgradeSfx never
   accidentally override specific SFX slots (bonk, fireworks, glitch, dance, etc.).
2. Adds per-category sound toggles (enableAlertSfx, enableHarvestSfx, enableLevelUpSfx).
3. Adds smooth ambient fade-in/fade-out, automatic ambient ducking during big SFX,
   and quiet-mode softening during AFK sleep.
4. Adds live Moderator chat audio commands (!muteaudio, !ambient <mode>).
5. Adds dedicated single-voice previewAudioEl with toggle play/stop for settings previews.
6. Removes obsolete fallback-synth fields from Group 6. Audio for a clean buyer UX.
"""

import json
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
FIELDS_PATH = ROOT / "autumn_herb_witch_village/01_StreamElements_Code/fields.json"
WIDGET_JS_PATH = ROOT / "autumn_herb_witch_village/01_StreamElements_Code/widget.js"
BUILD_SIM_PATH = ROOT / "artifacts/file_generation/ttl=63d/intermediate/build_simulators.py"


def update_fields_json() -> None:
    data = json.loads(FIELDS_PATH.read_text(encoding="utf-8"))
    obsolete = {"enableBuiltInAudio", "soundTheme"}
    new_keys = {
        "enableAlertSfx",
        "enableHarvestSfx",
        "enableLevelUpSfx",
        "duckAmbientDuringSfx",
        "quietOnAfkSleep",
        "muteAudioCommand",
        "ambientCommand",
    }

    category_fields = {
        "enableAlertSfx": {
            "type": "checkbox",
            "label": "Event & Alert Sounds (Follows, Subs, Raids, Magic, Dances)",
            "value": True,
            "group": "6. Audio",
        },
        "enableHarvestSfx": {
            "type": "checkbox",
            "label": "Harvest & Collectible Pickup Sounds",
            "value": True,
            "group": "6. Audio",
        },
        "enableLevelUpSfx": {
            "type": "checkbox",
            "label": "Level-Up & Sanctuary Upgrade Fanfare",
            "value": True,
            "group": "6. Audio",
        },
    }

    ambient_polish_fields = {
        "duckAmbientDuringSfx": {
            "type": "checkbox",
            "label": "Auto-Duck Ambient Loop During Big Alerts & Fanfares",
            "value": True,
            "group": "6. Audio",
        },
        "quietOnAfkSleep": {
            "type": "checkbox",
            "label": "Quiet Mode During AFK Sleep (Softens Ambient & Mutes Chimes)",
            "value": True,
            "group": "6. Audio",
        },
        "muteAudioCommand": {
            "type": "text",
            "label": "Mod Mute / Unmute Command (e.g. !muteaudio)",
            "value": "!muteaudio",
            "group": "6. Audio",
        },
        "ambientCommand": {
            "type": "text",
            "label": "Mod Switch Ambient Command (e.g. !ambient rain)",
            "value": "!ambient",
            "group": "6. Audio",
        },
    }

    out = {}
    for k, v in data.items():
        if k in obsolete or k in new_keys:
            continue
        out[k] = v
        if k == "sfxVolume":
            for ck, cv in category_fields.items():
                out[ck] = cv
        elif k == "ambientVolume":
            for ak, av in ambient_polish_fields.items():
                out[ak] = av

    FIELDS_PATH.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] fields.json cleaned & updated ({len(out)} total fields)")


def update_widget_js() -> None:
    src = WIDGET_JS_PATH.read_text(encoding="utf-8")

    # 1. Add previewAudioEl, ambient fade & ducking state right after ambientAudioEl.loop = true;
    old_amb_decl = """  const ambientAudioEl = new Audio();
  ambientAudioEl.loop = true;"""
    new_amb_decl = """  const ambientAudioEl = new Audio();
  ambientAudioEl.loop = true;
  const previewAudioEl = new Audio();
  let activePreviewSlot = "";
  let ambientFadeTimer = null;
  let ambientDuckTimer = null;
  let ambientDucked = false;"""
    if "previewAudioEl" not in src:
        assert old_amb_decl in src, "Could not find ambientAudioEl declaration"
        src = src.replace(old_amb_decl, new_amb_decl, 1)

    # 2. Sync ambient volume when AFK sleep toggles inside setCompanionsSleeping
    old_sleep_end = """      } else {
        setCompanionPose(c, c.pauseTicks > 0);
      }
    });
  }"""
    new_sleep_end = """      } else {
        setCompanionPose(c, c.pauseTicks > 0);
      }
    });
    if (typeof syncAmbientVolumeTarget === "function") syncAmbientVolumeTarget();
  }"""
    if "syncAmbientVolumeTarget" not in src:
        assert old_sleep_end in src, "Could not find setCompanionsSleeping end"
        src = src.replace(old_sleep_end, new_sleep_end, 1)

    # 3. Replace stopAmbientAudio + syncAmbientAudio with smooth fade + ducking + AFK quiet mode
    old_stop_sync = """  function stopAmbientAudio() {
    clearInterval(ambientTickTimer);
    ambientTickTimer = null;
    try {
      ambientAudioEl.pause();
      ambientAudioEl.currentTime = 0;
    } catch {}
    ambientNodes.forEach((n) => {
      try { if (typeof n.stop === "function") n.stop(); } catch {}
      try { n.disconnect(); } catch {}
    });
    ambientNodes = [];
    activeAmbientKind = "off";
  }"""
    new_stop_sync = """  function getTargetAmbientVolume() {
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
  }"""
    if "getTargetAmbientVolume" not in src:
        assert old_stop_sync in src, "Could not find stopAmbientAudio"
        src = src.replace(old_stop_sync, new_stop_sync, 1)

    old_sync_body = """  function syncAmbientAudio() {
    const vol = getEffectiveVolume(config.ambientVolume);
    const kind = vol > 0 ? resolveAmbientKind() : "off";
    const fileUrl = getAmbientUrl(kind);
    if (kind === activeAmbientKind && (kind === "off" || ambientNodes.length > 0 || !ambientAudioEl.paused)) {
      if (!ambientAudioEl.paused) ambientAudioEl.volume = Math.max(0, Math.min(1, vol));
      return;
    }
    stopAmbientAudio();
    if (kind === "off") return;

    if (fileUrl) {
      activeAmbientKind = kind;
      try {
        if (ambientAudioEl.src !== fileUrl) ambientAudioEl.src = fileUrl;
        ambientAudioEl.volume = Math.max(0, Math.min(1, vol));
        ambientAudioEl.play().catch(() => {});
      } catch {}
      return;
    }"""
    new_sync_body = """  function syncAmbientAudio() {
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
    }"""
    if "fadeAmbientTo(targetVol, 650)" not in src:
        assert old_sync_body in src, "Could not find syncAmbientAudio body"
        src = src.replace(old_sync_body, new_sync_body, 1)

    # 4. Fix resolveCustomSfxUrl priority (map[kind] FIRST!) + per-category toggles + ambient ducking + preview toggle
    old_resolve = """    return explicitUrl || map[kind] || "";
  }"""
    new_resolve = """    if (kind === "preview") return explicitUrl || "";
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
  }"""
    if "toggleSlotPreview" not in src:
        assert old_resolve in src, "Could not find resolveCustomSfxUrl return"
        src = src.replace(old_resolve, new_resolve, 1)

    old_gate = """    const interactiveKinds = new Set(["pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
    if (interactiveKinds.has(k) && !config.enableInteractiveSfx) return;
    if (k === "greet" && !config.enableAmbientChimes) return;"""
    new_gate = """    const interactiveKinds = new Set(["pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
    const levelKinds = new Set(["upgrade", "levelup"]);
    const harvestKinds = new Set(["collect"]);
    const bigDuckKinds = new Set(["upgrade", "levelup", "fireworks", "dance", "blast", "meteor", "giant"]);
    if (!bypassCooldown) {
      if (interactiveKinds.has(k) && !config.enableInteractiveSfx) return;
      if (levelKinds.has(k) && !config.enableLevelUpSfx) return;
      if (harvestKinds.has(k) && !config.enableHarvestSfx) return;
      if (k === "greet" && (!config.enableAmbientChimes || (mascotState === "sleeping" && config.quietOnAfkSleep))) return;
      if (!interactiveKinds.has(k) && !levelKinds.has(k) && !harvestKinds.has(k) && k !== "greet" && !config.enableAlertSfx) return;
    }"""
    if "enableHarvestSfx" not in src:
        assert old_gate in src, "Could not find playSfx category gate"
        src = src.replace(old_gate, new_gate, 1)

    old_play_call = """        player.volume = baseVol;
        player.currentTime = 0;
        await player.play();
        return;"""
    new_play_call = """        player.volume = baseVol;
        player.currentTime = 0;
        if (bigDuckKinds.has(k)) duckAmbientTemporarily(k === "dance" ? 2600 : 1800);
        await player.play();
        return;"""
    if "duckAmbientTemporarily(" not in src:
        assert old_play_call in src, "Could not find player.play() in playSfx"
        src = src.replace(old_play_call, new_play_call, 1)

    # 5. Update previewSlotSfx handler to use toggleSlotPreview
    old_preview_btn = """      if (event.field === "previewSlotSfx" && event.slot) {
        const slotUrl = resolveSlotAudio(event.slot);
        if (slotUrl) playSfx(slotUrl, "upgrade", true);
      }"""
    new_preview_btn = """      if (event.field === "previewSlotSfx" && event.slot) {
        toggleSlotPreview(event.slot);
      }"""
    if old_preview_btn in src:
        src = src.replace(old_preview_btn, new_preview_btn, 1)

    # 6. Parse new config fields in onWidgetLoad
    old_cfg = """      enableInteractiveSfx: bool(f.enableInteractiveSfx, true),
      sfxVolume: num(f.sfxVolume, 70),
      enableAmbientChimes: bool(f.enableAmbientChimes, true),"""
    new_cfg = """      enableAlertSfx: bool(f.enableAlertSfx, true),
      enableHarvestSfx: bool(f.enableHarvestSfx, true),
      enableLevelUpSfx: bool(f.enableLevelUpSfx, true),
      enableInteractiveSfx: bool(f.enableInteractiveSfx, true),
      sfxVolume: num(f.sfxVolume, 80),
      enableAmbientChimes: bool(f.enableAmbientChimes, true),
      duckAmbientDuringSfx: bool(f.duckAmbientDuringSfx, true),
      quietOnAfkSleep: bool(f.quietOnAfkSleep, true),
      muteAudioCommand: str(f.muteAudioCommand, "!muteaudio").toLowerCase(),
      ambientCommand: str(f.ambientCommand, "!ambient").toLowerCase(),"""
    if "enableAlertSfx:" not in src:
        assert old_cfg in src, "Could not find enableInteractiveSfx in config"
        src = src.replace(old_cfg, new_cfg, 1)

    # 7. Add Mod chat commands (!muteaudio and !ambient) right before resetCommand
    old_reset = """      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {
        setLevelDirectly(1, 0);
        showToast("Sanctuary reset by moderator.");
      }"""
    new_reset = """      } else if (config.muteAudioCommand && cmd === config.muteAudioCommand && getUserRoles(event?.data).isMod) {
        const arg = parts[1] || "";
        if (arg === "on" || arg === "mute") config.muteAudio = true;
        else if (arg === "off" || arg === "unmute") config.muteAudio = false;
        else config.muteAudio = !config.muteAudio;
        syncAmbientAudio();
        showToast(config.muteAudio ? "Widget audio muted by moderator." : "Widget audio unmuted by moderator.");
      } else if (config.ambientCommand && cmd === config.ambientCommand && getUserRoles(event?.data).isMod) {
        const arg = parts[1] || "";
        const valid = { hearth: "hearth", fire: "hearth", fireplace: "hearth", rain: "rain", forest: "forest", wind: "forest", night: "night", crickets: "night", auto: "auto", off: "off", stop: "off" };
        const labels = { hearth: "Fireplace Crackle", rain: "Gentle Rain", forest: "Forest Chimes", night: "Night Crickets", auto: "Auto-Match Mood", off: "Off" };
        const chosen = valid[arg];
        if (chosen) {
          config.ambientSoundMode = chosen;
          syncAmbientAudio();
          showToast(`Ambient Soundscape: ${labels[chosen]}`);
        }
      } else if (cmd === config.resetCommand && getUserRoles(event?.data).isMod) {
        setLevelDirectly(1, 0);
        showToast("Sanctuary reset by moderator.");
      }"""
    if "muteAudioCommand && cmd ===" not in src:
        assert old_reset in src, "Could not find resetCommand handler"
        src = src.replace(old_reset, new_reset, 1)

    WIDGET_JS_PATH.write_text(src, encoding="utf-8")
    print("[OK] widget.js end-to-end audio engine upgraded")


def update_build_simulators() -> None:
    src = BUILD_SIM_PATH.read_text(encoding="utf-8")
    old_custom_play = """            if (fieldValues[key]) {
              try {
                const a = new Audio(fieldValues[key]);
                a.volume = 0.75;
                a.play().catch(() => {});
              } catch {}
            } else {"""
    new_custom_play = """            if (fieldValues[key]) {
              try {
                if (window._seCustomPreview && !window._seCustomPreview.paused) {
                  window._seCustomPreview.pause();
                  window._seCustomPreview.currentTime = 0;
                  if (window._seCustomPreviewKey === key) { window._seCustomPreviewKey = ""; return; }
                }
                const a = new Audio(fieldValues[key]);
                a.volume = 0.75;
                window._seCustomPreview = a;
                window._seCustomPreviewKey = key;
                a.onended = () => { window._seCustomPreviewKey = ""; };
                a.play().catch(() => {});
              } catch {}
            } else {"""
    if "_seCustomPreview" not in src and old_custom_play in src:
        src = src.replace(old_custom_play, new_custom_play, 1)
        BUILD_SIM_PATH.write_text(src, encoding="utf-8")
        print("[OK] build_simulators.py custom preview toggle updated")


def main() -> None:
    update_fields_json()
    update_widget_js()
    update_build_simulators()


if __name__ == "__main__":
    main()
