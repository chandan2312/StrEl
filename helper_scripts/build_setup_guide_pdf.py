#!/usr/bin/env python3
"""
Builds the 3-page commercial Buyer Setup Guide PDF for Autumn Herb Witch Village:
- Page 1: Welcome, Package Contents, 1-Click Install + Manual Setup, OBS/Streamlabs/TikTok Browser Source Guide
- Page 2: Customizing Your Village (Safe-Zone Layout, Ambient Life v2.5, Stream Goal Bar, Channel Points, Zero-Setup Audio)
- Page 3: Printable 1-Page Viewer & Moderator Chat Command Cheat Sheet + Quick Troubleshooting
"""

from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path("/working_dir/c_f1b3cc4894ee371b")
PDF_PATH = ROOT / "autumn_herb_witch_village/03_Setup_Guide/Autumn_Herb_Witch_Village_Setup_Guide.pdf"

# Brand Palette: Autumn Herb Witch Village
PARCHMENT = colors.HexColor("#FBF5EB")
ESPRESSO = colors.HexColor("#2B1F1A")
WARM_BROWN = colors.HexColor("#5C4338")
TERRACOTTA = colors.HexColor("#C86432")
SAGE = colors.HexColor("#5D7A4C")
GOLD = colors.HexColor("#D99B38")
CARD_BG = colors.HexColor("#F3E8D8")
BORDER = colors.HexColor("#DFCBB2")
WHITE = colors.white


def draw_page_chrome(canvas, doc):
    canvas.saveState()
    w, h = letter
    # Warm parchment page background
    canvas.setFillColor(PARCHMENT)
    canvas.rect(0, 0, w, h, fill=1, stroke=0)
    # Top terracotta accent bar
    canvas.setFillColor(TERRACOTTA)
    canvas.rect(0, h - 10, w, 10, fill=1, stroke=0)
    # Subtle footer
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.75)
    canvas.line(0.6 * inch, 0.55 * inch, w - 0.6 * inch, 0.55 * inch)
    canvas.setFont("Helvetica", 8.5)
    canvas.setFillColor(WARM_BROWN)
    canvas.drawString(0.6 * inch, 0.36 * inch, "Autumn Herb Witch Village — StreamElements Custom Widget Setup Guide (v3.5)")
    canvas.drawRightString(w - 0.6 * inch, 0.36 * inch, f"Page {doc.page} of 3")
    canvas.restoreState()


def build_pdf():
    PDF_PATH.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(PDF_PATH),
        pagesize=letter,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.45 * inch,
        bottomMargin=0.55 * inch,
        title="Autumn Herb Witch Village — Setup Guide",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "TitleCustom", parent=styles["Title"], fontName="Helvetica-Bold",
        fontSize=19, leading=22, textColor=ESPRESSO, alignment=0, spaceAfter=3,
    )
    subtitle_style = ParagraphStyle(
        "SubtitleCustom", parent=styles["Normal"], fontName="Helvetica",
        fontSize=9.8, leading=12.5, textColor=WARM_BROWN, spaceAfter=8,
    )
    h2_style = ParagraphStyle(
        "H2Custom", parent=styles["Heading2"], fontName="Helvetica-Bold",
        fontSize=11.5, leading=14, textColor=TERRACOTTA, spaceBefore=7, spaceAfter=3.5,
    )
    body_style = ParagraphStyle(
        "BodyCustom", parent=styles["Normal"], fontName="Helvetica",
        fontSize=8.7, leading=11.6, textColor=ESPRESSO, spaceAfter=3.5,
    )
    bullet_style = ParagraphStyle(
        "BulletCustom", parent=body_style, leftIndent=13, firstLineIndent=-9, spaceAfter=2.2,
    )
    cell_bold = ParagraphStyle(
        "CellBold", parent=body_style, fontName="Helvetica-Bold", fontSize=8.1, leading=10.2, spaceAfter=0,
    )
    cell_norm = ParagraphStyle(
        "CellNorm", parent=body_style, fontSize=8.0, leading=10.2, spaceAfter=0,
    )
    call_style = ParagraphStyle(
        "Callout", parent=body_style, fontSize=8.5, leading=11.5, textColor=ESPRESSO, spaceAfter=0,
    )

    def callout(html_text, border_color=TERRACOTTA):
        t = Table([[Paragraph(html_text, call_style)]], colWidths=[7.3 * inch])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), CARD_BG),
            ("BOX", (0, 0), (-1, -1), 1.0, border_color),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ("TOPPADDING", (0, 0), (-1, -1), 3.2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.2),
        ]))
        return t

    def styled_table(rows, col_widths):
        t = Table(rows, colWidths=col_widths, repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), ESPRESSO),
            ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 8.8),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, CARD_BG]),
            ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
            ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 3.2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.2),
        ]))
        return t

    story = []

    # ===================== PAGE 1: QUICK-START =====================
    story.append(Paragraph("Autumn Herb Witch Village", title_style))
    story.append(Paragraph(
        "Interactive StreamElements Custom Widget for Twitch, YouTube & Kick • OBS, Streamlabs, TikTok LIVE & Meld Studio",
        subtitle_style,
    ))
    story.append(callout(
        "<b>Zero-Setup Studio Audio Included:</b> All 15 custom acoustic & Foley MP3 sounds (kalimba chimes, harp fanfare, "
        "woodblock bonk, bubble pop, fireworks, glitch warp, and 4 seamless ambient loops) are <b>pre-embedded inside widget.js</b>. "
        "Your widget sounds great immediately—no manual audio uploads required unless you want to swap in your own MP3s!",
        SAGE,
    ))
    story.append(Spacer(1, 8))

    story.append(Paragraph("1. What's Inside Your Download ZIP (88 Files)", h2_style))
    story.append(styled_table(
        [
            ["Folder", "Contents & Purpose"],
            [Paragraph("01_StreamElements_Code/", cell_bold), Paragraph("widget.html, widget.css, widget.js (with 15 built-in MP3s), and fields.json (266 customizable no-code settings).", cell_norm)],
            [Paragraph("02_Sprites/", cell_bold), Paragraph("62 transparent WebP sprites (< 200 KB each): Hero Witch, 4 Sanctuary Tiers, 6 Props, 6 Companions/Familiars, 3 Collectibles + Expansion Sprites.", cell_norm)],
            [Paragraph("03_Setup_Guide/", cell_bold), Paragraph("This 3-page visual setup guide & printable Moderator Command Cheat Sheet.", cell_norm)],
            [Paragraph("04_Bonus_Gift/", cell_bold), Paragraph("6 high-resolution 512x512 transparent PNG bonus emotes for Twitch, YouTube, Discord, or BTTV.", cell_norm)],
            [Paragraph("05_Sound_Effects/", cell_bold), Paragraph("Standalone studio MP3 copies of all 15 sound effects & seamless ambient loops (backup / customization).", cell_norm)],
        ],
        [2.05 * inch, 5.25 * inch],
    ))

    story.append(Paragraph("2. Fast Install in StreamElements (2 Options)", h2_style))
    story.append(callout(
        "<b>Option A — 1-Click StreamElements Overlay Link (Recommended):</b> If your seller provided a StreamElements "
        "Duplicate Overlay link, simply click it while signed into StreamElements. Every sprite, setting, and audio file arrives "
        "pre-wired in one click—skip straight to Step 3 below!",
        TERRACOTTA,
    ))
    story.append(Spacer(1, 3))
    story.append(Paragraph("<b>Option B — Manual 4-File Install (Takes ~2 Minutes):</b>", body_style))
    story.append(Paragraph("• In StreamElements, open <b>Streaming Tools → Overlays → New Overlay</b> (1920x1080 or 1080x1920).", bullet_style))
    story.append(Paragraph("• Click <b>+ Add Widget → Static / Custom → Custom Widget → Open Editor</b>.", bullet_style))
    story.append(Paragraph("• Copy and paste <b>widget.html → HTML</b>, <b>widget.css → CSS</b>, <b>widget.js → JS</b>, and <b>fields.json → Fields</b>, then click <b>Done</b>.", bullet_style))
    story.append(Paragraph("• Open <b>Group 3. Sprites</b> and upload your chosen sprites from <b>02_Sprites/</b> (all 15 custom sounds already work automatically!).", bullet_style))

    story.append(Paragraph("3. Add to OBS Studio, Streamlabs, or TikTok LIVE Studio", h2_style))
    story.append(styled_table(
        [
            ["Software", "Recommended Browser Source Settings"],
            [Paragraph("OBS Studio / Streamlabs", cell_bold), Paragraph("Add <b>Browser Source</b> → Paste StreamElements Overlay URL → Width: <b>1920</b>, Height: <b>1080</b> (or 1080x1920 for vertical) → FPS: <b>60</b> → Check <b>Control audio via OBS</b>. Leave 'Shutdown source when not visible' unchecked to keep village progress active.", cell_norm)],
            [Paragraph("TikTok LIVE / Meld Studio", cell_bold), Paragraph("Add <b>Link / Browser Source</b> at <b>1080x1920</b> → In StreamElements <b>Group 1. Layout</b>, switch <b>Layout Mode</b> to <b>Vertical 9:16</b>.", cell_norm)],
        ],
        [1.85 * inch, 5.45 * inch],
    ))

    # ===================== PAGE 2: CUSTOMIZATION =====================
    story.append(PageBreak())
    story.append(Paragraph("Customizing Your Village (No Coding Needed)", title_style))
    story.append(Paragraph("Every setting is organized into clean groups inside StreamElements' left-hand Settings panel.", subtitle_style))

    story.append(Paragraph("1. Safe-Zone Placement & Layout (Group 1)", h2_style))
    story.append(Paragraph("• <b>Sanctuary Safe-Zone Position:</b> Instantly place your cottage on the <b>Left</b>, <b>Center Stage</b>, or <b>Right Side</b> (or pick Custom X Offset) so it never covers your webcam or game minimap.", bullet_style))
    story.append(Paragraph("• <b>HUD & Goal Bar Position:</b> Move the Level/XP & Stream Goal pills to <b>Top-Left</b>, <b>Top-Right</b>, <b>Bottom-Left</b>, <b>Bottom-Right</b>, or <b>Hidden</b>.", bullet_style))
    story.append(Paragraph("• <b>1-Click Vibe Presets & Corner Toast Suite (Group 1 / 4):</b> Coordinate palette, weather & lighting with 5 presets, and customize corner <b>Toast Notifications</b> (position, 5 themes incl. Auto-Match, 5 GPU animations, Shimmer/Sparkle/Aura effects & custom font/colors).", bullet_style))
    story.append(Paragraph("• <b>Low-GPU Mode:</b> Turn on for ultra-light CPU/GPU usage on single-PC streaming setups.", bullet_style))

    story.append(Paragraph("2. Ambient Life v2.5 & Lighting (Group 4C)", h2_style))
    story.append(Paragraph("• <b>Time of Day Lighting:</b> Choose Daylight, Golden Sunset, Cozy Twilight, Starry Night, Auto-Cycle, or <b>Real-Time Local Clock</b> (automatically matches your real-world morning/evening/night!).", bullet_style))
    story.append(Paragraph("• <b>Custom Prop Glow Colors:</b> Pick custom hex colors for your glowing Pumpkin Lantern and bubbling Copper Cauldron.", bullet_style))
    story.append(Paragraph("• <b>Living Details:</b> Toggle 6 weather modes (Autumn Leaves, Rain, Snow, Fireflies, Petals, Clear), autonomous Hero strolling, peaceful sky visitors, ground contact shadows, and synced village AFK sleep.", bullet_style))

    story.append(Paragraph("3. Stream Goal Bar, Supporter Pets, Milestone Fanfare & Hype-Combo (Group 2)", h2_style))
    story.append(Paragraph("• Switch <b>Stream Goal Tracker Type</b> from <i>Off</i> to <b>Follow</b>, <b>Sub</b>, <b>Bits</b>, <b>Tip</b>, <b>Village XP</b>, or <b>Channel Point Redeems</b>, pick any of 47 celebrations, and set optional <i>Auto-Increase on 100%</i> rollover.", bullet_style))
    story.append(Paragraph("• <b>Supporter Familiars, Milestones, Hype-Combo, Golden Hunt & Keywords:</b> Subs/Bits/Tips tag familiars (<i>♥ @Viewer</i>), level-ups announce Prop/Familiar unlocks, 5 rapid events fire a <b>Hype Party</b> (+25 XP), timed <b>Golden Harvests</b> award +30 XP to the first <b>!catch</b>, and chat words (<i>gg / &lt;3 / gn</i>) trigger cooldown-gated reactions.", bullet_style))

    story.append(Paragraph("4. Twitch Channel Points Ultimate & First-Chat Welcome (Group 2 / Adv C)", h2_style))
    story.append(styled_table(
        [
            ["Channel Point Reward Title", "Village Effect (All 11 Titles, XP, Toasts & IDs Editable)"],
            [Paragraph("Harvest / Spawn Rare Rain", cell_bold), Paragraph("Triggers your chosen animation and rains collectibles (+XP).", cell_norm)],
            [Paragraph("Village Dance / Feed Witch", cell_bold), Paragraph("Full-cast Group Dance (9 styles) or cozy heart treat + shoutout.", cell_norm)],
            [Paragraph("Weather Spell / Prank Witch", cell_bold), Paragraph("Temporary weather/sky shift or comedy prank (Bonk, Glitch, Giant, Faint).", cell_norm)],
            [Paragraph("Witch's Spell Message", cell_bold), Paragraph("Displays viewer's text in a magic bubble (native Twitch custom-reward-id).", cell_norm)],
            [Paragraph("Color Potion / 2x Frenzy", cell_bold), Paragraph("Temporary Witch dye (or viewer color word!) or 2x XP & faster spawns.", cell_norm)],
            [Paragraph("Tuck Witch In / Sky Flock", cell_bold), Paragraph("Cozy village nap with Zzz bubbles or a magical flock across the sky.", cell_norm)],
        ],
        [2.35 * inch, 4.95 * inch],
    ))
    story.append(Spacer(1, 3))
    story.append(Paragraph("• <b>Easy ID Finder & Catch-All:</b> Type <b>!lastrewardid</b> (Mods) to display your Twitch reward UUID, bind any slot via <i>Multi-Reward ID Map</i>, or enable <i>Catch-All Mode</i> to react to ANY redeem.", bullet_style))

    story.append(Paragraph("5. Broadcast Audio & Anti-Spam Controls (Group 5 / Adv D)", h2_style))
    story.append(Paragraph("• <b>Per-Category Toggles:</b> Independently enable or mute Event Alerts, Harvest Pickups, Level-Up Fanfare, Chat Emotes, and Ambient Chimes.", bullet_style))
    story.append(Paragraph("• <b>Anti-Spam & Non-Repetitive:</b> Global cooldown (1500 ms), same-sound cooldown (3500 ms), max 2 concurrent voices, and subtle natural pitch variation keep chat floods pleasant.", bullet_style))
    story.append(Paragraph("• <b>Broadcast Polish:</b> Auto-Duck gently lowers your ambient loop during big alerts/fanfares, and AFK Quiet Mode softens ambient audio while your village naps.", bullet_style))

    # ===================== PAGE 3: COMMAND CHEAT SHEET =====================
    story.append(PageBreak())
    story.append(Paragraph("Viewer & Moderator Command Cheat Sheet", title_style))
    story.append(Paragraph("Keep this page handy for your stream mods or paste the viewer commands into your Twitch/YouTube panels.", subtitle_style))

    story.append(Paragraph("Viewer Chat Commands (Interactive Emotes & Village Info)", h2_style))
    story.append(styled_table(
        [
            ["Command (Aliases)", "Village Reaction"],
            [Paragraph("!catch / !forage", cell_bold), Paragraph("Claims an active Golden Harvest mini-game target for +30 bonus XP & shoutout.", cell_norm)],
            [Paragraph("!stats", cell_bold), Paragraph("Shows Village Journal: Level, total Harvests, Stream Streak days, and Top Patron.", cell_norm)],
            [Paragraph("!pet  (or !pat)", cell_bold), Paragraph("Cozy pat animation, floating hearts, warm chime, and personal shoutout bubble.", cell_norm)],
            [Paragraph("!bonk", cell_bold), Paragraph("Playful cartoon bonk bounce, dizzy stars, and hollow woodblock pop.", cell_norm)],
            [Paragraph("!hug", cell_bold), Paragraph("Full-cast cozy group huddle around the Hero Witch with warm harp chord.", cell_norm)],
            [Paragraph("!peek", cell_bold), Paragraph("Shy peek-a-boo duck and pop-up with water-bubble pop sound.", cell_norm)],
            [Paragraph("!wave  (or !hi)", cell_bold), Paragraph("Friendly greeting wave with sparkling welcome bubble.", cell_norm)],
            [Paragraph("!cheer  (or !hype)", cell_bold), Paragraph("Excited celebration hop with stars and hype shoutout.", cell_norm)],
            [Paragraph("!cry  (or !sob)", cell_bold), Paragraph("Dramatic cartoon teardrops and sympathetic pout.", cell_norm)],
            [Paragraph("!blush  (or !shy)", cell_bold), Paragraph("Cute flustered wiggle with floating blush hearts.", cell_norm)],
            [Paragraph("!pout  (or !angry)", cell_bold), Paragraph("Grumpy stomp with comic anger puff.", cell_norm)],
            [Paragraph("!faint  (or !ko)", cell_bold), Paragraph("Comedic KO flop with dizzy swirl and slide-whistle thud.", cell_norm)],
            [Paragraph("!glitch  (or !bug)", cell_bold), Paragraph("RGB chromatic ghost split, scanline tears, and cyber tape-stutter warp.", cell_norm)],
            [Paragraph("!dance [style]", cell_bold), Paragraph("Starts a synchronized Group Dance! Optional styles: groove, wave, shuffle, spin, boogie, conga, hopscotch, wiggle, levitate.", cell_norm)],
            [Paragraph("!levelinfo", cell_bold), Paragraph("Displays the village's current Level, Sanctuary Tier, and XP progress.", cell_norm)],
        ],
        [1.8 * inch, 5.5 * inch],
    ))

    story.append(Paragraph("Moderator & Broadcaster Live Control Commands", h2_style))
    story.append(styled_table(
        [
            ["Mod Command", "What It Does Live On Stream"],
            [Paragraph("!muteaudio [on|off]", cell_bold), Paragraph("Instantly mutes or unmutes all widget SFX & ambient audio without opening StreamElements.", cell_norm)],
            [Paragraph("!ambient <mode>", cell_bold), Paragraph("Switches ambient background loop live: hearth, rain, forest, night, auto, or off.", cell_norm)],
            [Paragraph("!goalset <cur> [target]", cell_bold), Paragraph("Updates Stream Goal progress (e.g. !goalset 14 25) and shows the goal bar.", cell_norm)],
            [Paragraph("!goalreset", cell_bold), Paragraph("Resets the Stream Goal counter back to 0.", cell_norm)],
            [Paragraph("!namepet [1-6] <name>", cell_bold), Paragraph("Names a familiar (or clears with !namepet 1 clear / clearall). Auto-persisted.", cell_norm)],
            [Paragraph("!brb [msg]  /  !back", cell_bold), Paragraph("Toggles Cozy BRB Mode (lantern twilight, custom banner, sleepy cast) and cleanly restores lighting.", cell_norm)],
            [Paragraph("!hunt", cell_bold), Paragraph("Spawns a Golden Harvest Hunt mini-game target immediately for chat to !catch.", cell_norm)],
            [Paragraph("!leveldefine / !levelreset", cell_bold), Paragraph("Jumps to any level (!leveldefine 15) or resets saved Level & XP to Level 1.", cell_norm)],
        ],
        [1.95 * inch, 5.35 * inch],
    ))

    story.append(Spacer(1, 8))
    story.append(callout(
        "<b>Quick Troubleshooting:</b> (1) <b>No sound in OBS?</b> Right-click your Browser Source → Properties → enable "
        "<i>Control audio via OBS</i>, then check your OBS Audio Mixer. (2) <b>Channel Points not firing?</b> Confirm the exact "
        "reward title in Twitch matches Group 5 spelling (case-insensitive). (3) <b>Progress reset?</b> Keep the same StreamElements "
        "overlay URL so SE_API.store retains your saved Level, XP, and Stream Goal.",
        GOLD,
    ))

    doc.build(story, onFirstPage=draw_page_chrome, onLaterPages=draw_page_chrome)
    print(f"[OK] Built 3-page Setup Guide PDF: {PDF_PATH} ({PDF_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    build_pdf()
