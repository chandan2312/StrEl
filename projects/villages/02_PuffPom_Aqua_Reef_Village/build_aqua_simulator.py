#!/usr/bin/env python3
"""Build PuffPom Aqua Reef Studio Simulator v2 with all 71 pure-aquatic sprites embedded."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FACTORY_SCRIPTS = ROOT.parent / "StreamElements_Widget_Factory_v4.0_Complete" / "helper_scripts"
sys.path.insert(0, str(FACTORY_SCRIPTS))

from build_simulators import build_simulator_html, encode_file_data_uri

CORE_SPRITE_BINDINGS = [
    ("mascotIdle", "01_Hero_PuffPom_Idle.webp"),
    ("mascotWalk", "02_Hero_PuffPom_Walk.webp"),
    ("mascotHappy", "03_Hero_PuffPom_Celebrate.webp"),
    ("mascotSleep", "04_Hero_PuffPom_Sleep.webp"),
    ("houseTier1", "05_Sanctuary_Tier1_AquaCastle_Lv1.webp"),
    ("houseTier2", "06_Sanctuary_Tier2_AquaCastle_Lv2.webp"),
    ("houseTier3", "07_Sanctuary_Tier3_AquaCastle_Lv3.webp"),
    ("houseTier4", "08_Sanctuary_Tier4_AquaCastle_Lv4.webp"),
    ("decor1", "09_Prop1_CrystalCoralGrotto.webp"),
    ("decor2", "10_Prop2_AnchorBottleLantern.webp"),
    ("decor3", "11_Prop3_DriftwoodShellLounge.webp"),
    ("decor4", "12_Prop4_BubblingClamCauldron.webp"),
    ("decor5", "13_Prop5_BarnacleTreasureChest.webp"),
    ("decor6", "14_Prop6_ReefPostboxSignpost.webp"),
    ("companion1", "15_Companion1_BootedBlueFish.webp"),
    ("companion2", "16_Companion2_RabbitSlug.webp"),
    ("companion3", "17_Companion3_SeaAngelClione.webp"),
    ("companion4", "18_Familiar1_GiantSparklePuffer.webp"),
    ("companion5", "19_Familiar2_SillySharkPup.webp"),
    ("companion6", "20_Familiar3_CoralDumboOctopus.webp"),
    ("collectibleCommon", "21_Collectible_Common_NautilusPearl.webp"),
    ("collectibleRare", "22_Collectible_Rare_StarfishBottle.webp"),
    ("collectibleLegendary", "23_Collectible_Legendary_CrystalStarRelic.webp"),
    ("mascotRaid", "24_Hero_PuffPom_Raid_MantaRide.webp"),
    ("mascotHarvest", "25_Hero_PuffPom_Harvest_PearlBasket.webp"),
    ("mascotSupport", "26_Hero_PuffPom_Support_BubbleWand.webp"),
    ("companion1Idle", "27_Companion1_BootedFish_BobaSip.webp"),
    ("companion2Idle", "28_Companion2_RabbitSlug_KelpMunch.webp"),
    ("companion3Idle", "29_Companion3_SeaAngel_PearlHug.webp"),
]


def load_expansion_folder(folder: Path, prefix_label: str) -> list:
    items = []
    if not folder.is_dir():
        return items
    for p in sorted(folder.glob("*.webp")):
        label = p.stem.replace("_", " ")
        items.append({"label": f"{prefix_label}: {label}", "url": encode_file_data_uri(str(p))})
    return items


def main():
    code_dir = ROOT / "01_StreamElements_Code"
    sprites_dir = ROOT / "02_Sprites"

    widget_html = (code_dir / "widget.html").read_text(encoding="utf-8")
    widget_css = (code_dir / "widget.css").read_text(encoding="utf-8")
    widget_js = (code_dir / "widget.js").read_text(encoding="utf-8")
    fields_data = json.loads((code_dir / "fields.json").read_text(encoding="utf-8"))

    sprite_map = {}
    for field_key, fname in CORE_SPRITE_BINDINGS:
        fp = sprites_dir / fname
        if not fp.exists():
            raise FileNotFoundError(f"Missing core sprite: {fp}")
        sprite_map[field_key] = encode_file_data_uri(str(fp))

    expansions = {
        "mascotIdle": load_expansion_folder(sprites_dir / "Hero_Variants", "Variant"),
        "decor1": load_expansion_folder(sprites_dir / "Expansion_Grounds", "Grounds"),
        "companion4": load_expansion_folder(sprites_dir / "Expansion_Critters", "Critter"),
        "companion5": load_expansion_folder(sprites_dir / "Familiar_Cozy_Poses", "Cozy"),
        "collectibleRare": load_expansion_folder(sprites_dir / "Expansion_Collectibles", "Relic"),
    }

    html = build_simulator_html(
        title="PuffPom Aqua Reef Village (v3.6)",
        widget_html=widget_html,
        widget_css=widget_css,
        widget_js=widget_js,
        fields_data=fields_data,
        sprite_map=sprite_map,
        expansions=expansions,
        default_level=17,
    )


    # Inject quick-access Underwater Physics test buttons right into Simulator top bar
    aqua_toolbar_html = """
      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;padding:6px 10px;background:rgba(11,34,56,0.95);border-bottom:1px solid rgba(92,225,230,0.4);font-size:11.5px;">
        <span style="color:#5ce1e6;font-weight:700;">🌊 WATERWORLD v5.0:</span>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerBreach()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🐬 Breach</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerDive()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🤿 Dive</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerSturdySwell()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🌊 Swell</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerTsunami()" style="background:#10708e;color:#fff;border:1px solid #aef6ff;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:700;">🌊 TSUNAMI</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerOceanRain()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🌧️ Rain</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerPredatorChase()" style="background:#1b3e5c;color:#ffd166;border:1px solid #ffd166;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:700;">🦈 Predator</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerWhirlpool()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🌀 Whirlpool</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerHydrothermalGeyserChain()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🌋 Geysers</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerJellyfishBloom()" style="background:#263b6e;color:#b8f4ff;border:1px solid #8b5cf6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🎐 Jellyfish</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerSonarPulse()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">📡 Sonar</button>
        <button type="button" onclick="const f=document.getElementById('obs-iframe');f&&f.contentWindow&&f.contentWindow.AquaPhysics&&f.contentWindow.AquaPhysics.triggerPufferSuperInflate()" style="background:#0e5f7c;color:#f0fbff;border:1px solid #5ce1e6;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:600;">🐡 Puff</button>
      </div>
    """
    if '<div class="se-main">' in html:
        html = html.replace('<div class="se-main">', '<div class="se-main">' + aqua_toolbar_html, 1)

    html = html.replace("dispatchToWidget(", "dispatchSE(")

    # Upgrade Simulator Chat Emulator to Waterworld v5.3 (pure aqua emotes, spectacles, instant mod default, Enter key, live status)
    old_quick = """        <div class="grid-2">
          <button class="se-btn secondary chat-quick" data-cmd="!pet">!pet</button>
          <button class="se-btn secondary chat-quick" data-cmd="!bonk">!bonk</button>
          <button class="se-btn secondary chat-quick" data-cmd="!hug">!hug</button>
          <button class="se-btn secondary chat-quick" data-cmd="!peek">!peek</button>
          <button class="se-btn secondary chat-quick" data-cmd="!wave">!wave</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cheer">!cheer</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cry">!cry</button>
          <button class="se-btn secondary chat-quick" data-cmd="!blush">!blush</button>
          <button class="se-btn secondary chat-quick" data-cmd="!pout">!pout</button>
          <button class="se-btn secondary chat-quick" data-cmd="!faint">!faint</button>
          <button class="se-btn secondary chat-quick" data-cmd="!glitch">!glitch</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance">!dance</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance wave">!dance wave</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelinfo">!levelinfo</button>
          <button class="se-btn secondary chat-quick" data-cmd="!leveldefine 17">!leveldefine 17</button>
          <button class="se-btn secondary chat-quick" data-cmd="!leveldefine 5">!leveldefine 5</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelreset">!levelreset</button>
        </div>"""
    new_quick = """        <div id="chat-send-status" style="font-size:11px;color:#5ce1e6;min-height:15px;margin:-4px 0 8px;">Ready — press Enter or click Send (Mod role bypasses cooldowns).</div>
        <div style="font-size:10.5px;color:#8cc8d8;font-weight:700;margin:4px 0 5px;">🫧 AQUA EMOTES</div>
        <div class="grid-2">
          <button class="se-btn secondary chat-quick" data-cmd="!pet">🫧 !pet (Fin-Pat)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!splash">💦 !splash (Boop)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!hug">🤗 !hug (Huddle)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!peek">👀 !peek (Seabed)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!wave">🌊 !wave (Fin Wave)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cheer">🐚 !cheer (Reef Hype)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!cry">💧 !cry (Bubbles)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!blush">🪸 !blush (Coral)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!pout">🐡 !pout (Puff)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!faint">🫧 !faint (Belly-Up)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!zap">⚡ !zap (Eel Zap)</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance">💃 !dance</button>
        </div>
        <div style="font-size:10.5px;color:#8cc8d8;font-weight:700;margin:10px 0 5px;">🌊 WATERWORLD SPECTACLES & DANCES</div>
        <div class="grid-2">
          <button class="se-btn secondary chat-quick" data-cmd="!breach">🐬 !breach</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dive">🤿 !dive</button>
          <button class="se-btn secondary chat-quick" data-cmd="!swell">🌊 !swell</button>
          <button class="se-btn secondary chat-quick" data-cmd="!tsunami">🌊 !tsunami</button>
          <button class="se-btn secondary chat-quick" data-cmd="!rain">🌧️ !rain</button>
          <button class="se-btn secondary chat-quick" data-cmd="!predator">🦈 !predator</button>
          <button class="se-btn secondary chat-quick" data-cmd="!whirlpool">🌀 !whirlpool</button>
          <button class="se-btn secondary chat-quick" data-cmd="!geyser">🌋 !geyser</button>
          <button class="se-btn secondary chat-quick" data-cmd="!jellyfish">🎐 !jellyfish</button>
          <button class="se-btn secondary chat-quick" data-cmd="!sonar">📡 !sonar</button>
          <button class="se-btn secondary chat-quick" data-cmd="!puff">🐡 !puff</button>
          <button class="se-btn secondary chat-quick" data-cmd="!ink">🐙 !ink</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance upper">⬆️ !dance upper</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance deep">⬇️ !dance deep</button>
          <button class="se-btn secondary chat-quick" data-cmd="!dance chain">〰️ !dance chain</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelinfo">ℹ️ !levelinfo</button>
          <button class="se-btn secondary chat-quick" data-cmd="!leveldefine 17">⭐ !leveldefine 17</button>
          <button class="se-btn secondary chat-quick" data-cmd="!levelreset">🔄 !levelreset</button>
        </div>"""
    if old_quick in html:
        html = html.replace(old_quick, new_quick, 1)

    html = html.replace("ModWitch", "ReefMod").replace("CozyViewer", "ReefViewer")
    html = html.replace("WillowFan", "CoralFan").replace("MossMage", "TideKeeper").replace("CovenPatron", "ReefPatron").replace("AmberSpark", "PearlSpark").replace("OakPatron", "KelpPatron").replace("StarlightCoven", "DeepSeaCrew").replace("TeaDrinker", "BubbleDiver").replace("GrooveWitch", "ReefDancer")

    old_send_js = """  document.getElementById("chat-send").addEventListener("click", () => {
    sendChat(document.getElementById("chat-input").value);
  });"""
    new_send_js = """  const chatRoleEl = document.getElementById("chat-role");
  if (chatRoleEl) chatRoleEl.value = "mod";
  function triggerChatSend() {
    const inp = document.getElementById("chat-input");
    const msg = (inp ? inp.value : "").trim();
    if (!msg) return;
    sendChat(msg);
    const st = document.getElementById("chat-send-status");
    if (st) st.textContent = "✓ Sent: " + msg + " (" + (chatRoleEl ? chatRoleEl.value : "mod") + ")";
  }
  document.getElementById("chat-send").addEventListener("click", triggerChatSend);
  const chatInputEl = document.getElementById("chat-input");
  if (chatInputEl) {
    chatInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); triggerChatSend(); }
    });
  }"""
    if old_send_js in html:
        html = html.replace(old_send_js, new_send_js, 1)
    html = html.replace('sendChat(btn.dataset.cmd);', 'sendChat(btn.dataset.cmd); const st = document.getElementById("chat-send-status"); if (st) st.textContent = "✓ Sent: " + btn.dataset.cmd;')
    out_path = ROOT.parent / "artifacts/file_generation/ttl=63d/output/PuffPom_Aqua_Reef_Studio_Simulator_v2.html"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    local_copy = ROOT / "PuffPom_Aqua_Reef_Studio_Simulator_v2.html"
    local_copy.write_text(html, encoding="utf-8")
    mb = out_path.stat().st_size / (1024 * 1024)
    print(f"[OK] Built Studio Simulator v2: {out_path.name} ({mb:.2f} MB)")
    print(f"     Wired {len(sprite_map)} core sprites + {sum(len(v) for v in expansions.values())} expansion swap sprites.")


if __name__ == "__main__":
    main()
