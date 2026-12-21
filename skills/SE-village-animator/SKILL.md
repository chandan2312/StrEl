---
name: streamelements-widget-animator
description: Theme-first HTML, CSS, JavaScript, embedded studio MP3 audio, Essentials-First fields.json UX, and full-cast animation engineering for StreamElements Custom Widgets plus Studio Simulator v2. Use whenever coding, animating, analyzing asset themes/physics, replacing off-theme or duplicate animations/dances/emotes, syncing default animation configs and chat commands, linting, reorganizing fields.json (Groups 1-6 + Adv A-E), embedding theme-matched MP3 sound packs, adding ambient life, Drag-to-Position Mode, villageWidth presets, above-sanctuary HUD, corner toasts, Vibe Presets, Golden Hunt, Hype-Combo, !namepet/!brb/!stats, Stream Goals, Channel Points, 11 theme-native chat emotes, 9 group dances, or building a simulator.
---
# StreamElements Widget Animator

Engineer responsive, GPU-safe HTML, CSS, JavaScript, and **complete broadcast-grade embedded studio MP3 audio** for interactive StreamElements Custom Widgets with an **Essentials-First `fields.json` UX**: Groups `1–6` cover everyday 60-second setup (`1. Quick Setup (Start Here)`, `2. Stream Goals & Alerts`, `3. Sprites (Pre-Wired in Share Link)`, `4. Colors, Text & Style`, `5. Audio Controls (Zero-Setup)`, `6. Test & Progress`), while `Adv A–E` tuck power-user tuning (`Adv A. Sizes & Progression`, `Adv B. Companions & Ambient Tuning`, `Adv C. Commands & Channel Points`, `Adv D. Audio Tuning & Overrides`, `Adv E. All Animation & Dance Previews`) cleanly out of beginners' way—preserving 100% of features without overwhelming casual streamers.

## Mandatory Theme-First Animation & Physics Rule (NEVER Just Swap Sprites)

Never treat a new widget pack as a simple sprite swap on top of a previous theme's animations. Before writing or compiling code for any pack, **study and analyze the theme, biome, and physical world of the assets** (e.g., Underwater/Aqua Reef, Space/Zero-G, Cozy Forest, Cyberpunk, Sky Kingdom) and execute this 5-step theme engineering audit:

1. **World & Physics Design:** Match movement, environment layers, and particle physics to the biome (e.g., for Underwater/Aqua: full-bleed `100vw` seamless multi-layer `<canvas>` liquid waves with zero flat-top seams, 2D buoyant swimming synced to live wave curves, breach jumps, deep dives, rising bubbles, and realistic water opacity).
2. **Animation, Spectacle & Dance Audit (Swap / Remove / Add / Replace):** Inspect every solo animation, spectacle FX, and all 9 Group Dances. **Remove** dead, duplicate, or lookalike effects, and **replace or add** bespoke theme-native animations and synchronized/cascading group dances (e.g., replace terrestrial fireworks, nut/potion skyfalls, or broomstick flights with biome-native spectacles and synchronized/sequential dances).
3. **Default Animation & Alert Config Sync (`fields.json` + `widget.js`):** Update every default alert dropdown (`followAnimation`, `subAnimation`, `giftBombAnimation`, `supportAnimation`, `raidAnimation`, `rewardAnimation`, `danceDefaultStyle`), button label, toast template, and `Adv E` preview button so 100% of defaults trigger theme-native animations with **zero** leftover labels from prior packs.
4. **Theme-Native Chat Emotes, Dance Aliases & Instant Send:**
   - Re-engineer all **11 chat emotes** (`!pet`, `!bonk`/`!splash`, `!hug`, `!peek`, `!wave`, `!cheer`, `!cry`, `!blush`, `!pout`, `!faint`, `!glitch`/`!zap`) so their CSS keyframes, particle FX, badges, and shoutout text belong to the theme—and spawn FX relative to the character's **live runtime position** (e.g., live swim depth) while pausing auto-idle physics during active emotes.
   - Wire all **theme-native chat command aliases** (new emote aliases, spectacle commands, and all 9 new `!dance <style>` aliases) with **zero command collisions** (e.g., never bind two different actions to `!wave`).
   - **Prevent silent Send failures:** Let Broadcaster/Mod roles bypass chat cooldowns for instant testing, allow `0s` minimum cooldowns in `widget.js`, and keep `processQueue()` snappy (`~650ms`) so consecutive emotes fire reliably.
5. **Simulator Chat Section & Audio Alignment:**
   - Update Studio Simulator v2's **Chat Emulator** with theme-native quick buttons for all 11 emotes, theme spectacles, and dances, default Sender Role to `mod` for instant testing, add **Enter-key** submission + live `✓ Sent` feedback, and replace all legacy mock usernames (`ModWitch`, `WillowFan`, `CovenPatron`, etc.) with theme-native names.
   - Regenerate all **15 MP3s** in `05_Sound_Effects/` and `EMBEDDED_DEFAULT_SFX` using theme-matched Foley (e.g., pure water/underwater Foley for Aqua—never reuse fireplace, forest, or fireworks audio on an aquatic pack).

## Architecture & Animation Principles

### 1. Visual Scale Hierarchy, Safe-Zone Framing & Stream Goal HUD

- **Hero Mascot (`.mascot-wrap`):** `148px` (`z-index: 5`) — unmistakable lead focal point.
- **Companions & Familiars (`.companion-wrap`):** `94px` (`bottom: 0` or biome-native depth lanes, `z-index: 3`) — prominently larger than background props.
- **Sanctuary Building (`.building-slot`):** `195px` (`opacity: 0.96`, `z-index: 2`, `--building-scale`), positionable via `data-sanctuary-pos="left|center|right|custom"` with automatic prop/patrol spacing.
- **Background Props (`.decor-item`):** `60px` (`bottom: 6px`, `opacity: 0.88`, `z-index: 1`, `--decor-scale`).
- **Collectibles & Sky-Drops (`.collectible`, `.fx-skydrop`):** `36px` (`z-index: 4`, `--collectible-scale`).
- **HUD & Goal Bar (`.hud-wrap`):** Houses `#hud-bar` + optional `#goal-bar`, positionable via `data-hud-pos="above-sanctuary|top-left|top-right|bottom-left|bottom-right|hidden"` with matching `.toast-banner` safe-zone alignment.

### 2. End-to-End Zero-Setup Broadcast Audio Engine

- Generate 15 theme-matched acoustic/Foley MP3s via `scripts/generate_sound_pack.py` (or a biome-specific Foley generator) into `05_Sound_Effects/`, then embed compact defaults (`~230–290 KB`) into `widget.js` via `scripts/embed_default_audio.py` (`EMBEDDED_DEFAULT_SFX`).
- **Strict Routing Priority:** `resolveCustomSfxUrl` checks `map[kind]` FIRST (`config[slotKey] || EMBEDDED_DEFAULT_SFX[slotKey]`) so custom Harvest/Upgrade uploads never override specific SFX slots.
- **Per-Category Toggles & Anti-Spam:** `enableAlertSfx`, `enableHarvestSfx`, `enableLevelUpSfx`, `enableInteractiveSfx`, `enableAmbientChimes`, `sfxCooldownMs` (`1500` ms), `sameSfxCooldownMs` (`3500` ms), `ambientChimeCooldownSec` (`28` s + 40% chance at 32% volume), max `2` concurrent voices, priority bypass for `upgrade`/`levelup`/previews, `naturalPitchVariation` (`0.95x–1.05x`), smooth ambient fading/auto-ducking (`duckAmbientDuringSfx`), AFK quiet mode (`quietOnAfkSleep`), and live Mod chat commands (`!muteaudio`, `!ambient`).

### 3. Direction-Locked Choreography (`--face-dir`), Ambient Life & Authentic SE Simulator

- Mirror only the inner `<img>` via `.facing-left img { transform: scaleX(-1); }`; keep all motion on the outer wrapper using `calc(var(--face-dir) * <value>)`.
- GPU-composited properties (`transform` and `opacity` only; zero `box-shadow` or `filter: blur()` inside `@keyframes`).
- Keep full-bleed environment backdrops (water, sky, weather) outside transformed `.village-root` containers so they span `100vw` edge-to-edge without clipping.
- Studio Simulator v2 (`assets/dev-preview.html`) stacks full-width OBS preview on top with auto-generated StreamElements Settings directly below, and dispatches all audio/button previews via `dispatchSE()`.

### 4. v3.6 Drag-to-Position Mode, Cozy Bounded Width, 5 Alignments, HUD & Corner Toasts

- **Interactive Drag-to-Position Mode (`enableDragMode`):** Pointer Events drag engine (scale-calibrated via `widgetScale / 100`, Town Hall `14px` floor-snap, keyboard arrow-key nudging, synced glows) for Town Hall (`#building-slot`), HUD/XP Bar (`#hud-wrap`), and Toast Anchor (`#toast-drag-anchor`). Persists `layoutOverrides` in `SE_API.store`, restores cleanly with Drag Mode OFF (zero `pointer-events` overhead), and resets via Group 6 `resetDraggedPositions` or `!resetlayout` mod command. Includes 1-click `✋ Drag Mode` toggle in Studio Simulator.
- **Cozy Bounded Width & Alignment Suite:** `.village-root` uses `width: min(100%, var(--stage-max-width, 960px))` (`cozy` 960px default, `balanced` 1180px, `wide` 1440px, `full` 100%, `custom` 520–1920px), paired with 5 `horizontalAlign` options (`left`, `center`, `right`, `left-third`, `right-third`) and `sidePadding` (`0–320px`, default `48px`).
- **Above-Sanctuary HUD & Themeable Corner Toasts:** `above-sanctuary` HUD default + 6 presets + X/Y sliders; 6 toast corners with HUD collision safety, 5 themes, dedicated `toastFont`, 5 GPU-safe animations, and 4 FX.

## Core Workflow

1. **Theme & Physics Study:** Analyze the pack's sprites, biome, and mood first; plan biome-native physics, deduplicated spectacles, 9 theme-native dances, 11 theme-native chat emotes, and theme-matched audio before coding.
2. Copy `assets/starter/` (or modular `src/` theme compiler) into `01_StreamElements_Code/` and set a unique alphanumeric `STORE_KEY`, palette, default `weatherMode`, `timeOfDay`, `propGlowColor1`/`propGlowColor2`, `ambientMoodIcons`, and biome-native animation/emote/dance defaults.
3. Generate theme-matched `05_Sound_Effects/` MP3s, embed compact defaults into `widget.js` via `scripts/embed_default_audio.py`, and include `05_Sound_Effects/` in the Buyer ZIP.
4. Keep `fields.json` organized in the **Essentials-First** structure (Groups `1–6` for everyday setup + `Adv A–E` for power users) and verify **zero** legacy/off-theme labels, duplicate buttons, or unmapped aliases remain.
5. Guard `subscriber-latest` and `sponsor-latest` with `if (event?.isCommunityGift === true) return;`. Persist Level, XP, Tier, and Stream Goal only via `SE_API.store.set(STORE_KEY, payload)` and preserve goal state inside `setLevelDirectly()`.
6. Run `node --check <widget_dir>/widget.js` and `PYTHONDONTWRITEBYTECODE=1 python3 -B scripts/lint_se_widget.py <widget_dir> --sprites-dir <sprites_dir>`.
7. Rebuild Studio Simulator v2 cleanly from `assets/dev-preview.html` with theme-native Chat Emulator quick buttons, Enter-key Send, and Mod default role, then back up all code, graphics, sound packs, PDFs, simulators, ZIPs, and helper scripts to Google Drive.
