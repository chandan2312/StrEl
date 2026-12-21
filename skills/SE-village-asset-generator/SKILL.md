---
name: streamelements-widget-builder
description: End-to-end commercial pipeline for AI-powered interactive StreamElements Custom Widgets (stream villages, reactive pets, chat mini-games) for Twitch, YouTube, Kick-compatible runtimes, OBS Studio, Streamlabs, TikTok LIVE Studio, and Meld Studio. Includes 4-to-8 sheet sprite blueprinting (26-62 sprites), Etsy Super-Chibi presets, transparent PNG slicing, locked 4-file v3.6 starter engine (Drag-to-Position Mode with SE_API.store persistence + !resetlayout, cozy villageWidth presets 960/1180/1440/full/custom + sidePadding + 5 alignments, right-snapping Town Hall, above-sanctuary HUD + X/Y offsets, themeable corner toasts, Vibe Presets, Golden Hunt, Hype-Combo, !namepet/!brb/!stats, 6 props, 6 companions, 3 collectibles, Essentials-First fields.json, zero-setup 15-MP3 audio, bulkGifted guards, AFK sleep, low-GPU mode), linting, Studio Simulator v2, setup PDFs, and buyer ZIPs. Use whenever creating, coding, auditing, testing, or packaging an interactive stream widget.
---
# StreamElements Widget Builder

Build complete, commercial-grade interactive stream widgets that satisfy real streamer requirements across **Twitch, YouTube, and Kick-compatible StreamElements runtimes**, and run smoothly in **OBS Studio, Streamlabs Desktop, TikTok LIVE Studio, and Meld Studio** as transparent Browser Sources.

## When to Use

- Building an interactive stream widget from scratch (Stream Village, reactive pet, resource collector, chat mini-game).
- Planning animation-aligned, theme-native asset manifests and slicing AI sprite sheets for overlays.
- Auditing, fixing, or upgrading StreamElements `widget.html`, `widget.css`, `widget.js`, and `fields.json` files.
- Packaging a finished widget into a clean Etsy/Gumroad buyer ZIP with a 3-page visual setup PDF, studio audio pack, and bonus PNGs.

## Core Platform & Streamer Requirements (Built Into Every Widget)

Every widget built with this skill must ship with these commercial streamer standards:

- **Multi-platform event coverage:** Native Twitch (`follower-latest`, `subscriber-latest`, `cheer-latest`, `tip-latest`, `raid-latest`, `redemption-latest`, `message`), YouTube (`sponsor-latest`, `superchat-latest`, `tip-latest`, `message`), and Kick-compatible (`kicks-latest`) handling with `bulkGifted` / `isCommunityGift` double-count protection, 4 Twitch Channel Points reward triggers (`Harvest Rain`, `Village Dance Party`, `Spawn Rare Rain`, `Feed the Witch`), First-Chat Auto-Welcome check-in bubbles, and independent per-event enable toggles.
- **Rich theme-native village progression:** 4 progressive main building tiers (with Safe-Zone placement: `Left`, `Center`, `Right`, or `Custom X`), **6 unlockable theme-native props/decorations** (Lv. 2, 4, 5, 7, 8, 12), **6 unlockable wandering companions/familiars** (Lv. 3, 6, 9, 11, 14, 17) with distinct patrol gaits, **3 tiered collectibles** (Common, Rare, and Alert-Rain Legendary), optional Hero action poses (`24` Raid, `25` Harvest, `26` Support), and optional Companion cozy idle poses (`27–29`), plus swappable expansion props, critters, relics, and action poses for full 8-sheet commercial packs.
- **Ambient Life v2.5, Stream Goal Bar & Full-Cast Choreography:** Day/Sunset/Twilight/Night/Auto/Real-Time Clock lighting, 6 weather modes, warm dynamic prop glows, ground contact shadows, sky visitors, autonomous Hero strolling, 47 event animations, 9 synchronized group dances, 11 viewer chat emotes (`!pet`..`!glitch`), and an optional toggleable **Stream Goal Bar** (`Follow`, `Sub`, `Bits`, `Tip`, `XP`, or `Off` default) with auto-celebration, rollover, and `!goalset`/`!goalreset` mod commands.
- **Zero-setup embedded studio audio (`05_Sound_Effects/`):** 15 studio acoustic/Foley MP3s (11 interactive/alert SFX + 4 seamless ambient loops) pre-embedded in `widget.js` with optional per-slot `sound-input` overrides, per-category toggles, anti-spam cooldowns, subtle pitch variation, smooth ambient fade/ducking, AFK quiet mode, and `!muteaudio` / `!ambient` mod commands.
- **Essentials-First `fields.json` UX:** Organize settings into **Groups 1–6** (`1. Quick Setup (Start Here)`, `2. Stream Goals & Alerts`, `3. Sprites`, `4. Colors, Text & Style`, `5. Audio Controls`, `6. Test & Progress`) for a calm 60-second beginner setup, while tucking power-user controls into collapsed **`Adv A`–`Adv E`** groups. Ship with calm defaults (Ambient Soundscape `Off`, Stream Goal `Off`).
- **Real-time mascot recoloring, difficulty & localization:** Built-in **Hue, Saturation, and Contrast** CSS filter sliders, **Difficulty** preset (`Easy / Normal / Hard`), customizable chat/mod commands (`!levelinfo`, `!leveldefine`, `!levelreset`, `!goalset`, `!goalreset`, `!muteaudio`, `!ambient`), role permissions, cooldowns, bot filter, `16:9 Horizontal` + `9:16 Vertical` + `Compact Corner` layouts, HUD Safe-Zone positioning, GPU-only `transform`/`opacity` animations, Low-GPU mode, and full-object `SE_API.store` persistence (preserving Stream Goal state on level changes).

## End-to-End Commercial Workflow

### Step 1: Design an Animation-Aligned 4-to-8 Sheet Sprite Manifest & Generate Transparent Sheets

Never reuse generic props across different village themes, and never pad sheets with filler that feels forced. Before generating art, design an organic, **theme-native manifest** tailored to the exact world AND engineered specifically for the widget's CSS animations, lighting, and physics.

**Mandatory Animation-Ready Asset Generation Rules (Enforce in Every Prompt):**
- **Pure transparent PNG background:** Wide empty transparent margins between every sprite with zero text, borders, or watermarks.
- **Uniform right-facing orientation:** Every living character, companion, familiar, and hero action pose (`01–04`, `15–20`, `24–29`) must face **right** (3/4 right profile) so CSS `--face-dir` and `scaleX(-1)` direction-locked animations flip cleanly.
- **Flat grounded baseline (zero bottom gap):** Feet and building/prop bases must sit cleanly on a flat horizontal floor line so `has-shadows` contact shadows (`::before`) and squash-and-stretch animations (`walkTrot`, `compBunnyHop`, `harvestPop`, `upgradePop`) never look like they are floating.
- **Zero baked-in shadows, light halos, or edge wisps:** Never bake drop shadows, lantern light beams, cauldron glow rings, or detached smoke/sparkles into sprites. Contact shadows, lantern/cauldron radial glows (`propGlowColor1`, `propGlowColor2`), Zzz bubbles, magic runes, and weather particles are rendered dynamically in CSS/JS.
- **Safe-area headroom for spins & glitch FX:** Leave ~10–12% transparent space around the **top, left, and right** of each sprite (keeping the **bottom** grounded) so `vspin`, `hspin`, `broomSwoop`, `giant`, and `glitch` chromatic ghosts never clip.
- **Filter-safe color palette (Time-of-Day + Hue sliders):** Avoid pure `#000000` black or `#FFFFFF` white fills so CSS `sunset`/`twilight`/`night` lighting filters do not crush darks or blow out highlights. Give the Hero's main outfit/hat a clean mid-saturation accent color so Hue/Saturation/Contrast sliders produce pleasing recolors without muddy skin tones.
- **Art style preset:** Match the user's uploaded character/style reference if provided; otherwise default to the **Etsy Super-Chibi Preset** (bold 5px dark charcoal outlines, crisp 2-tone flat cel-shading, squishy no-neck potato-bean chibi bodies, wide-set glossy bead eyes + pink cheeks, chunky toy-like rounded buildings).

**Role-to-CSS Render Box Alignment:**
- **Hero (`01–04`, `24–26`, renders at `148×148px`):** Bold, clean silhouette; design `24. Raid Pose` horizontally tilted/airborne-ready for `broomSwoop` and `fly-patrol`.
- **Sanctuary Tiers (`05–08`, `max-height: 195px`):** Straight-on 2D front view with a flat horizontal ground line so `Left`/`Center`/`Right` safe-zone snapping and `upgradePop` sit flush.
- **Living Props (`09–14`, `max-height: 60px`):** Use thicker line weights and simpler shapes than the Hero so props stay crisp when scaled subordinate to characters; leave clean silhouettes around Prop 2 (Lantern/Lamp) and Prop 4 (Cauldron/Accent) for dynamic CSS glow halos.
- **Companions & Familiars (`15–20`, `27–29`, renders at `94×94px`):** Match each design to its assigned CSS patrol gait—`motion-stroll` (calm bipedal), `motion-scamper` (compact four-legged dasher), `motion-flutter` (winged/hovering critter), `motion-bunny` (upright hopper).
- **Collectibles & Skyfall (`21–23`, renders at `36×36px`):** Chunky, high-contrast icons with thick outlines and minimal tiny internal detail so they read clearly during `skyDropFall`, `vortexSwirl`, and `nut-rain`/`potion-rain`.

**Core 4 Sheets (26 Sprites - Standard Kit):**
- **Sheet A (2x2 Main Mascot - 4 sprites):** Idle, walking, celebrating, and AFK sleeping poses facing right with flat horizontal ground alignment.
- **Sheet B (2x2 Main Building Tiers - 4 sprites):** 4 progressive theme-native architecture tiers in straight-on 2D front view with flat bottom ground lines.
- **Sheet C (3x3 Core World Pack - 9 sprites):** Row 1: 3 primary wandering companions facing right; Row 2: 3 primary theme-native decorations; Row 3: 3 Common/Rare/Legendary collectible icons.
- **Sheet D (3x3 Core Expansion Pack - 9 sprites):** Row 1: 3 interactive theme-native props (e.g., cauldron, workbench, broom stand); Row 2: 3 theme familiars facing right (matched to scamper/flutter/bunny gaits); Row 3: 3 bonus stream emotes for `04_Bonus_Gift/`.

**Full-Village 4 Expansion Sheets (36 More Sprites -> 62 Sprites Total, Recommended for Deluxe Commercial Kits):**
- **Sheet E (3x3 Outdoor Grounds & Landscaping - 9 sprites):** Organic world structures (planter beds, garden wells, archways, signposts, stepping-stone paths, fences, water barrels, seating nooks) in straight-on front view with flat bottom lines.
- **Sheet F (3x3 World Critters & Spirits - 9 sprites):** Theme-native woodland/world critters and tiny spirits all facing right for higher-level village life or buyer swaps.
- **Sheet G (3x3 Harvestables, Crafted Items & Relics - 9 sprites):** Expanded Common, Rare, and Epic collectibles, tools, and alert-rain drops native to the theme.
- **Sheet H (3x3 Activity Poses & Extra Bonus Emotes - 9 sprites):** Row 1: 3 hero action poses facing right (e.g., foraging, crafting/support, airborne/flying Raid pose); Row 2: 3 companion cozy/idle activity poses; Row 3: 3 extra bonus emotes for `04_Bonus_Gift/` (6 emotes total).

### Step 2: Clean Alpha Dust, Role-Size, Slice, and Visually Audit Sprites

Run `scripts/slice_sprites.py` on every generated sheet to strip faint 1-5% opacity dust pixels, snap every grounded bottom edge flush to the floor baseline (`0px` bottom gap), and enforce OBS-safe weights (target `< 200 KB`, hard cap `< 500 KB` per sprite). Use verified role-based heights and `--min-area 600` (prevents tiny floating sparkles or berries from splitting into false extra sprites):

- **Main Mascot & Buildings (Sheets A, B):** `--target-height 512 --min-area 600 --format webp` (typical weight: 50-85 KB)
- **Props, Companions, Familiars & Action Poses (Sheets C, D, E, F, H):** `--target-height 384 --min-area 600 --format webp` (typical weight: 25-78 KB)
- **Collectible Icons (Sheet G):** `--target-height 256 --min-area 600 --format webp` (typical weight: 16-25 KB)

```bash
python3 scripts/slice_sprites.py sheet_a.png output_sprites/ --alpha-threshold 25 --target-height 512 --min-area 600 --format webp
