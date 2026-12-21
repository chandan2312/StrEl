#!/usr/bin/env python3
"""
Upgrades Autumn Herb Witch Village & Studio Simulator to:
1. Embed all 15 custom studio MP3s directly inside widget.js as zero-setup defaults
   (while keeping full fields.json sound-input override support).
2. Add anti-spam & low-repetition audio controls (global cooldown, per-sound repeat
   cooldown, ambient chime cooldown + probability gate, max 2 concurrent voices,
   and subtle natural pitch/volume variation).
3. Update build_simulators.py so sound-input slots preview embedded defaults cleanly
   without duplicating Base64 MP3 data in the simulator HTML.
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
FIELDS_PATH = ROOT / "autumn_herb_witch_village/01_StreamElements_Code/fields.json"
WIDGET_JS_PATH = ROOT / "autumn_herb_witch_village/01_StreamElements_Code/widget.js"
BUILD_SIM_PATH = ROOT / "artifacts/file_generation/ttl=63d/intermediate/build_simulators.py"
SFX_DIR = ROOT / "autumn_herb_witch_village/05_Sound_Effects"
EMBED_SCRIPT = ROOT / "artifacts/file_generation/ttl=63d/intermediate/embed_default_audio.py"


def update_fields_json() -> None:
    data = json.loads(FIELDS_PATH.read_text(encoding="utf-8"))
    new_data = {}

    sfx_slot_labels = {
        "collectSfx": "01. Harvest Kalimba Chime (Built-In — Upload to Replace)",
        "upgradeSfx": "02. Level-Up Harp Fanfare (Built-In — Upload to Replace)",
        "bonkSfx": "03. Bonk Woodblock Pop (!bonk) (Built-In — Upload to Replace)",
        "petSfx": "04. Pet Warm Chime (!pet) (Built-In — Upload to Replace)",
        "hugSfx": "05. Hug Cozy Harp Chord (!hug) (Built-In — Upload to Replace)",
        "bubbleSfx": "06. Bubble Bloop & Pop (Built-In — Upload to Replace)",
        "fireworksSfx": "07. Fireworks & Blast Boom (Built-In — Upload to Replace)",
        "magicSfx": "08. Magic Sparkle Whoosh (Built-In — Upload to Replace)",
        "glitchSfx": "09. Digital Glitch Warp (!glitch) (Built-In — Upload to Replace)",
        "faintSfx": "10. Faint Slide & Thud (!faint) (Built-In — Upload to Replace)",
        "danceSfx": "11. Group Dance Marimba Intro (Built-In — Upload to Replace)",
        "ambientHearthSfx": "12. Ambient: Fireplace Crackle (Built-In — Upload to Replace)",
        "ambientRainSfx": "13. Ambient: Gentle Rain Loop (Built-In — Upload to Replace)",
        "ambientForestSfx": "14. Ambient: Forest Chimes (Built-In — Upload to Replace)",
        "ambientNightSfx": "15. Ambient: Night Crickets (Built-In — Upload to Replace)",
    }

    anti_spam_fields = {
        "sfxCooldownMs": {
            "type": "slider",
            "label": "Anti-Spam: Min Gap Between Sounds (ms)",
            "value": 1500,
            "min": 300,
            "max": 8000,
            "step": 100,
            "group": "6. Audio",
        },
        "sameSfxCooldownMs": {
            "type": "slider",
            "label": "Anti-Spam: Same-Sound Repeat Cooldown (ms)",
            "value": 3500,
            "min": 500,
            "max": 15000,
            "step": 250,
            "group": "6. Audio",
        },
        "ambientChimeCooldownSec": {
            "type": "slider",
            "label": "Ambient Greeting Chime Cooldown (sec)",
            "value": 28,
            "min": 10,
            "max": 120,
            "step": 2,
            "group": "6. Audio",
        },
        "naturalPitchVariation": {
            "type": "checkbox",
            "label": "Subtle Pitch Variation (Less Repetitive)",
            "value": True,
            "group": "6. Audio",
        },
    }

    for k, v in data.items():
        if k in anti_spam_fields:
            continue
        if k == "ambientVolume":
            v = dict(v)
            v["value"] = 25
        elif k == "hdrAudioFiles":
            v = dict(v)
            v["label"] = "Built-In Custom Studio Sounds (Pre-Embedded — Upload Only to Override)"
        elif k in sfx_slot_labels:
            v = dict(v)
            v["label"] = sfx_slot_labels[k]
        new_data[k] = v
        if k == "enableAmbientChimes":
            for ak, av in anti_spam_fields.items():
                new_data[ak] = av

    FIELDS_PATH.write_text(json.dumps(new_data, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] fields.json updated ({len(new_data)} total fields)")


def update_widget_js() -> None:
    src = WIDGET_JS_PATH.read_text(encoding="utf-8")

    # 1. Anti-spam state variables near sfxPool
    old_pool = """  const sfxPool = Array.from({ length: 6 }, () => new Audio());
  let sfxPoolIdx = 0;"""
    new_pool = """  const MAX_CONCURRENT_SFX = 2;
  const sfxPool = Array.from({ length: 4 }, () => new Audio());
  let sfxPoolIdx = 0;
  let lastAnySfxAt = 0;
  let lastAmbientChimeAt = 0;
  const lastKindSfxAt = {};"""
    if "MAX_CONCURRENT_SFX" not in src:
        assert old_pool in src, "Could not find sfxPool block"
        src = src.replace(old_pool, new_pool, 1)

    # 2. Update getAmbientUrl to fall back to EMBEDDED_DEFAULT_SFX
    old_amb_url = """  function getAmbientUrl(kind) {
    if (kind === "hearth") return config.ambientHearthSfx || "";
    if (kind === "rain") return config.ambientRainSfx || "";
    if (kind === "forest") return config.ambientForestSfx || "";
    if (kind === "night") return config.ambientNightSfx || "";
    return "";
  }"""
    new_amb_url = """  function getAmbientUrl(kind) {
    const def = typeof EMBEDDED_DEFAULT_SFX === "object" ? EMBEDDED_DEFAULT_SFX : {};
    if (kind === "hearth") return config.ambientHearthSfx || def.ambientHearthSfx || "";
    if (kind === "rain") return config.ambientRainSfx || def.ambientRainSfx || "";
    if (kind === "forest") return config.ambientForestSfx || def.ambientForestSfx || "";
    if (kind === "night") return config.ambientNightSfx || def.ambientNightSfx || "";
    return "";
  }"""
    if "def.ambientHearthSfx" not in src:
        assert old_amb_url in src, "Could not find getAmbientUrl"
        src = src.replace(old_amb_url, new_amb_url, 1)

    # 3. Update resolveCustomSfxUrl and playSfx with embedded defaults + anti-spam + pitch variation
    old_resolve_and_play = """  function resolveCustomSfxUrl(explicitUrl, kind) {
    const map = {
      collect: config.collectSfx,
      upgrade: config.upgradeSfx,
      levelup: config.upgradeSfx,
      cheer: config.upgradeSfx,
      bonk: config.bonkSfx,
      pet: config.petSfx,
      hug: config.hugSfx,
      hearts: config.hugSfx || config.petSfx,
      bubble: config.bubbleSfx,
      balloon: config.bubbleSfx,
      fireworks: config.fireworksSfx,
      firecracker: config.fireworksSfx,
      blast: config.fireworksSfx,
      pressure: config.fireworksSfx,
      magic: config.magicSfx,
      vortex: config.magicSfx,
      teleport: config.magicSfx,
      meteor: config.magicSfx,
      fly: config.magicSfx,
      glitch: config.glitchSfx,
      faint: config.faintSfx,
      cry: config.faintSfx,
      pout: config.bonkSfx || config.faintSfx,
      dance: config.danceSfx,
      wave: config.petSfx || config.collectSfx,
      peek: config.bubbleSfx || config.collectSfx,
      blush: config.petSfx || config.collectSfx,
      giant: config.danceSfx || config.upgradeSfx,
      greet: config.petSfx || config.collectSfx,
    };
    return map[kind] || explicitUrl || "";
  }

  async function playSfx(url, kind) {
    if (config.muteAudio || config.masterVolume <= 0) return;
    const k = kind || "collect";
    const interactiveKinds = new Set(["pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
    if (interactiveKinds.has(k) && !config.enableInteractiveSfx) return;
    if (k === "greet" && !config.enableAmbientChimes) return;

    try {
      if (window.SE_API?.getOverlayStatus) {
        const status = await SE_API.getOverlayStatus();
        if (status?.muted) return;
      }
      const chosenUrl = resolveCustomSfxUrl(url, k);
      if (chosenUrl) {
        const vol = getEffectiveVolume(k === "greet" ? Math.round(config.sfxVolume * 0.45) : config.sfxVolume);
        if (vol <= 0) return;
        const player = sfxPool[sfxPoolIdx++ % sfxPool.length];
        player.src = chosenUrl;
        player.volume = vol;
        player.currentTime = 0;
        await player.play();
        return;
      }
      playSynthSfx(k);
    } catch {
      // Ignore browser autoplay restrictions silently
    }
  }"""

    new_resolve_and_play = """  function resolveSlotAudio(slotKey) {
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
    };
    return explicitUrl || map[kind] || "";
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
    if (interactiveKinds.has(k) && !config.enableInteractiveSfx) return;
    if (k === "greet" && !config.enableAmbientChimes) return;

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
  }"""

    if "countActiveSfxPlayers" not in src:
        assert old_resolve_and_play in src, "Could not find resolveCustomSfxUrl/playSfx block"
        src = src.replace(old_resolve_and_play, new_resolve_and_play, 1)

    # 4. Config parsing in onWidgetLoad
    old_cfg = """      enableAmbientChimes: bool(f.enableAmbientChimes, true),
      ambientSoundMode: str(f.ambientSoundMode, "off"),"""
    new_cfg = """      enableAmbientChimes: bool(f.enableAmbientChimes, true),
      sfxCooldownMs: Math.max(300, num(f.sfxCooldownMs, 1500)),
      sameSfxCooldownMs: Math.max(500, num(f.sameSfxCooldownMs, 3500)),
      ambientChimeCooldownSec: Math.max(10, num(f.ambientChimeCooldownSec, 28)),
      naturalPitchVariation: bool(f.naturalPitchVariation, true),
      ambientSoundMode: str(f.ambientSoundMode, "off"),"""
    if "sfxCooldownMs:" not in src:
        assert old_cfg in src, "Could not find enableAmbientChimes in config"
        src = src.replace(old_cfg, new_cfg, 1)

    # 5. Preview buttons bypass cooldown + add previewSlotSfx handler for Simulator ▶ Play
    old_tests = """        playSfx("", pick);
        showToast(`Custom SFX Preview: ${label}`);
      }
      if (event.field === "testSfxUpgrade") {
        playSfx(config.upgradeSfx, "upgrade");
        showToast("Custom SFX Preview: Level-Up Harp Fanfare!");
      }"""
    new_tests = """        playSfx("", pick, true);
        showToast(`Custom SFX Preview: ${label}`);
      }
      if (event.field === "testSfxUpgrade") {
        playSfx(config.upgradeSfx, "upgrade", true);
        showToast("Custom SFX Preview: Level-Up Harp Fanfare!");
      }
      if (event.field === "previewSlotSfx" && event.slot) {
        const slotUrl = resolveSlotAudio(event.slot);
        if (slotUrl) playSfx(slotUrl, "upgrade", true);
      }"""
    if "previewSlotSfx" not in src:
        assert old_tests in src, "Could not find testSfxInteractive/testSfxUpgrade block"
        src = src.replace(old_tests, new_tests, 1)

    WIDGET_JS_PATH.write_text(src, encoding="utf-8")
    print("[OK] widget.js anti-spam & embedded-default audio logic updated")


def update_build_simulators() -> None:
    src = BUILD_SIM_PATH.read_text(encoding="utf-8")

    old_ui = """        } else if (spec.type === "sound-input") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const row = document.createElement("div");
          row.className = "se-img-row";

          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "se-mini-btn";
          playBtn.textContent = val ? "▶ Play" : "No Audio";
          playBtn.disabled = !val;
          playBtn.addEventListener("click", () => {
            if (!fieldValues[key]) return;
            try {
              const a = new Audio(fieldValues[key]);
              a.volume = 0.75;
              a.play().catch(() => {});
            } catch {}
          });

          const fileInp = document.createElement("input");
          fileInp.type = "file";
          fileInp.accept = "audio/*";
          fileInp.style.display = "none";
          fileInp.addEventListener("change", () => {
            const f = fileInp.files?.[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              fieldValues[key] = reader.result;
              playBtn.textContent = "▶ Play";
              playBtn.disabled = false;
              scheduleMount();
            };
            reader.readAsDataURL(f);
          });

          const pickBtn = document.createElement("button");
          pickBtn.type = "button";
          pickBtn.className = "se-mini-btn";
          pickBtn.textContent = "Upload";
          pickBtn.addEventListener("click", () => fileInp.click());

          const clrBtn = document.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "se-mini-btn";
          clrBtn.textContent = "Clear";
          clrBtn.addEventListener("click", () => {
            fieldValues[key] = "";
            playBtn.textContent = "No Audio";
            playBtn.disabled = true;
            scheduleMount();
          });

          row.append(playBtn, pickBtn, clrBtn, fileInp);
          wrap.append(lbl, row);"""

    new_ui = """        } else if (spec.type === "sound-input") {
          const lbl = document.createElement("div");
          lbl.className = "se-field-label";
          lbl.textContent = labelText;
          const row = document.createElement("div");
          row.className = "se-img-row";

          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "se-mini-btn";
          playBtn.textContent = val ? "▶ Custom" : "▶ Default";
          playBtn.addEventListener("click", () => {
            if (fieldValues[key]) {
              try {
                const a = new Audio(fieldValues[key]);
                a.volume = 0.75;
                a.play().catch(() => {});
              } catch {}
            } else {
              dispatchToWidget("widget-button", { field: "previewSlotSfx", slot: key });
            }
          });

          const fileInp = document.createElement("input");
          fileInp.type = "file";
          fileInp.accept = "audio/*";
          fileInp.style.display = "none";
          fileInp.addEventListener("change", () => {
            const f = fileInp.files?.[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              fieldValues[key] = reader.result;
              playBtn.textContent = "▶ Custom";
              scheduleMount();
            };
            reader.readAsDataURL(f);
          });

          const pickBtn = document.createElement("button");
          pickBtn.type = "button";
          pickBtn.className = "se-mini-btn";
          pickBtn.textContent = "Upload";
          pickBtn.addEventListener("click", () => fileInp.click());

          const clrBtn = document.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "se-mini-btn";
          clrBtn.textContent = "Reset Default";
          clrBtn.addEventListener("click", () => {
            fieldValues[key] = "";
            playBtn.textContent = "▶ Default";
            scheduleMount();
          });

          row.append(playBtn, pickBtn, clrBtn, fileInp);
          wrap.append(lbl, row);"""

    if "previewSlotSfx" not in src:
        assert old_ui in src, "Could not find sound-input UI block in build_simulators.py"
        src = src.replace(old_ui, new_ui, 1)

    old_audio_wire = """    proj_audio = "autumn_herb_witch_village/05_Sound_Effects"
    audio_slots = {
        "collectSfx": "01_Harvest_Kalimba_Chime.mp3",
        "upgradeSfx": "02_LevelUp_Harp_Fanfare.mp3",
        "bonkSfx": "03_Bonk_Woodblock_Pop.mp3",
        "petSfx": "04_Pet_Warm_Chime.mp3",
        "hugSfx": "05_Hug_Cozy_Chord.mp3",
        "bubbleSfx": "06_Bubble_Pop.mp3",
        "fireworksSfx": "07_Fireworks_Burst.mp3",
        "magicSfx": "08_Magic_Sparkle_Whoosh.mp3",
        "glitchSfx": "09_Glitch_Warp.mp3",
        "faintSfx": "10_Faint_Slide_Thud.mp3",
        "danceSfx": "11_Dance_Marimba_Intro.mp3",
        "ambientHearthSfx": "12_Ambient_Fireplace_Loop.mp3",
        "ambientRainSfx": "13_Ambient_Gentle_Rain_Loop.mp3",
        "ambientForestSfx": "14_Ambient_Forest_Chimes_Loop.mp3",
        "ambientNightSfx": "15_Ambient_Night_Crickets_Loop.mp3",
    }
    for ak, af in audio_slots.items():
        ap = os.path.join(proj_audio, af)
        if os.path.isfile(ap):
            sprite_map[ak] = encode_file_data_uri(ap)"""

    new_audio_wire = """    # All 15 studio MP3s are now embedded directly inside widget.js as zero-setup defaults;
    # leave fields.json sound-input slots empty so Simulator matches real StreamElements out of the box."""

    if old_audio_wire in src:
        src = src.replace(old_audio_wire, new_audio_wire, 1)

    BUILD_SIM_PATH.write_text(src, encoding="utf-8")
    print("[OK] build_simulators.py updated (zero duplicate MP3s, ▶ Default / Upload / Reset Default)")


def main() -> None:
    update_fields_json()
    update_widget_js()
    update_build_simulators()
    subprocess.run(
        [sys.executable, str(EMBED_SCRIPT), "--sfx-dir", str(SFX_DIR), "--widget-js", str(WIDGET_JS_PATH)],
        check=True,
    )


if __name__ == "__main__":
    main()
