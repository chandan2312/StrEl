#!/usr/bin/env python3
"""v3.4 Task 4: Village Journal & Stream Streak Tracker (!stats)."""

import json
from pathlib import Path

PACK_CODE = Path("autumn_herb_witch_village/01_StreamElements_Code")


def insert_dict_after(d: dict, after_key: str, new_items: list[tuple[str, dict]]) -> dict:
    out = {}
    inserted = False
    for k, v in d.items():
        out[k] = v
        if k == after_key:
            for nk, nv in new_items:
                out[nk] = nv
            inserted = True
    if not inserted:
        raise ValueError(f"Key {after_key!r} not found in fields.json")
    return out


def upgrade_fields() -> None:
    p = PACK_CODE / "fields.json"
    fields = json.loads(p.read_text(encoding="utf-8"))

    if "statsCommand" not in fields:
        fields = insert_dict_after(
            fields,
            "infoCommand",
            [
                (
                    "statsCommand",
                    {
                        "type": "text",
                        "label": "Village Journal & Stream Streak Command",
                        "value": "!stats",
                        "group": "Adv C. Commands & Channel Points",
                    },
                )
            ],
        )

    if "testVillageStats" not in fields:
        fields = insert_dict_after(
            fields,
            "testKeywordReact",
            [
                (
                    "testVillageStats",
                    {
                        "type": "button",
                        "label": "Preview Village Journal & Stream Streak (!stats)",
                        "value": "Show Village Journal",
                        "group": "6. Test & Progress",
                    },
                )
            ],
        )

    p.write_text(json.dumps(fields, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[fields.json] Updated cleanly ({len(fields)} fields).")


def upgrade_js() -> None:
    p = PACK_CODE / "widget.js"
    js = p.read_text(encoding="utf-8")

    # 1. Extend DEFAULT_STATE
    old_default = '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""] };'
    new_default = (
        '  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, '
        'companionNames: ["", "", "", "", "", ""], totalHarvests: 0, topSupporter: "", '
        'topSupporterScore: 0, supporterScores: {}, streamStreakDays: 1, lastStreamDate: "" };'
    )
    if "totalHarvests: 0" not in js:
        assert old_default in js, "DEFAULT_STATE anchor missing"
        js = js.replace(old_default, new_default, 1)

    # 2. Add Village Journal & Streak helpers right before renderHudAndBuilding
    if "function updateStreamStreakOnLoad(" not in js:
        anchor = "  function renderHudAndBuilding(upgraded) {"
        assert anchor in js, "renderHudAndBuilding anchor missing"
        helpers = """  function getLocalDateKey(tsMs) {
    const d = new Date(tsMs || Date.now());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseDateKeyToUtcDay(key) {
    const m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(key || ""));
    if (!m) return null;
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  }

  function normalizeSupporterScores(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    const entries = Object.entries(raw)
      .filter(([k, v]) => typeof k === "string" && k.trim() && Number.isFinite(Number(v)) && Number(v) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 25);
    for (const [k, v] of entries) {
      out[k.trim().slice(0, 24)] = Math.round(Number(v));
    }
    return out;
  }

  function updateStreamStreakOnLoad() {
    const today = getLocalDateKey(Date.now());
    const prev = String(state.lastStreamDate || "");
    if (!prev) {
      state.lastStreamDate = today;
      state.streamStreakDays = Math.max(1, num(state.streamStreakDays, 1));
      saveState();
      return;
    }
    if (prev === today) return;
    const prevDay = parseDateKeyToUtcDay(prev);
    const todayDay = parseDateKeyToUtcDay(today);
    if (prevDay !== null && todayDay !== null) {
      const diff = todayDay - prevDay;
      if (diff === 1) {
        state.streamStreakDays = Math.max(1, num(state.streamStreakDays, 1)) + 1;
      } else if (diff > 1) {
        state.streamStreakDays = 1;
      }
    }
    state.lastStreamDate = today;
    saveState();
  }

  function recordHarvest(count) {
    state.totalHarvests = Math.max(0, num(state.totalHarvests, 0)) + Math.max(1, Math.round(count || 1));
  }

  function recordSupporterContribution(rawName, weight) {
    const clean = String(rawName || "").trim().slice(0, 24);
    if (!clean || /^(anonymous|viewer|patron)$/i.test(clean)) return;
    const pts = Math.max(1, Math.round(num(weight, 1)));
    const scores = normalizeSupporterScores(state.supporterScores);
    scores[clean] = (scores[clean] || 0) + pts;
    const capped = normalizeSupporterScores(scores);
    state.supporterScores = capped;
    const topEntry = Object.entries(capped)[0];
    if (topEntry) {
      state.topSupporter = topEntry[0];
      state.topSupporterScore = topEntry[1];
    }
    saveState();
  }

  function formatVillageStatsText() {
    const harvests = Math.max(0, num(state.totalHarvests, 0));
    const streak = Math.max(1, num(state.streamStreakDays, 1));
    const top = state.topSupporter ? state.topSupporter : "None yet";
    return `🌿 ${config.levelLabel} ${state.level} · ${harvests} Harvests · 🔥 ${streak}-Day Streak · 👑 Top Patron: ${top}`;
  }

  function showVillageStats() {
    showToast(formatVillageStatsText());
    spawnSparkles(mascotX, "🌿");
  }

"""
        js = js.replace(anchor, helpers + anchor, 1)

    # 3. Persist new fields in saveState, loadState, setLevelDirectly
    old_save = """      companionNames: normalizeCompanionNames(state.companionNames),
    });"""
    new_save = """      companionNames: normalizeCompanionNames(state.companionNames),
      totalHarvests: Math.max(0, num(state.totalHarvests, 0)),
      topSupporter: String(state.topSupporter || "").slice(0, 24),
      topSupporterScore: Math.max(0, num(state.topSupporterScore, 0)),
      supporterScores: normalizeSupporterScores(state.supporterScores),
      streamStreakDays: Math.max(1, num(state.streamStreakDays, 1)),
      lastStreamDate: String(state.lastStreamDate || ""),
    });"""
    if "totalHarvests: Math.max(0, num(state.totalHarvests" not in js:
        assert old_save in js, "saveState anchor missing"
        js = js.replace(old_save, new_save, 1)

    old_load = """          companionNames: normalizeCompanionNames(saved.companionNames),
        };"""
    new_load = """          companionNames: normalizeCompanionNames(saved.companionNames),
          totalHarvests: Math.max(0, num(saved.totalHarvests, 0)),
          topSupporter: String(saved.topSupporter || "").slice(0, 24),
          topSupporterScore: Math.max(0, num(saved.topSupporterScore, 0)),
          supporterScores: normalizeSupporterScores(saved.supporterScores),
          streamStreakDays: Math.max(1, num(saved.streamStreakDays, 1)),
          lastStreamDate: String(saved.lastStreamDate || ""),
        };"""
    if "totalHarvests: Math.max(0, num(saved.totalHarvests" not in js:
        assert old_load in js, "loadState anchor missing"
        js = js.replace(old_load, new_load, 1)

    # 4. Call updateStreamStreakOnLoad() right after await loadState();
    if "updateStreamStreakOnLoad();" not in js:
        anchor = "    await loadState();"
        assert anchor in js, "await loadState() anchor missing"
        js = js.replace(anchor, anchor + "\n    updateStreamStreakOnLoad();", 1)

    # 5. Increment totalHarvests in claimGoldenHunt, companion pickup, and mascot harvest
    if "recordHarvest(1);" not in js:
        a1 = "    awardXp(bonusXp, `🏆 +${bonusXp} ${config.xpLabel}`, huntX);"
        a2 = "          awardXp(picked.xp, `+${picked.xp} ${config.xpLabel}`, c.x + 10);"
        a3 = "      awardXp(target.xp, `+${target.xp} ${config.xpLabel}`, mascotX + 32);"
        assert a1 in js, "claimGoldenHunt awardXp anchor missing"
        assert a2 in js, "companion pickup awardXp anchor missing"
        assert a3 in js, "mascot harvest awardXp anchor missing"
        js = js.replace(a1, "    recordHarvest(1);\n" + a1, 1)
        js = js.replace(a2, "          recordHarvest(1);\n" + a2, 1)
        js = js.replace(a3, "      recordHarvest(1);\n" + a3, 1)

    # 6. Record supporter contributions on sub & bits/tip/superchat/kicks
    if "recordSupporterContribution(event?.name," not in js:
        sub_anchor = "      advanceStreamGoal(\"sub\", count);"
        assert sub_anchor in js, "sub anchor missing"
        js = js.replace(
            sub_anchor,
            sub_anchor + "\n      recordSupporterContribution(event?.name, count * 500);",
            1,
        )

        sup_anchor = "      if ((listener === \"tip-latest\" || listener === \"superchat-latest\") && amt < config.minTipAmount) return;"
        assert sup_anchor in js, "support anchor missing"
        js = js.replace(
            sup_anchor,
            sup_anchor
            + '\n      const supWeight = (listener === "tip-latest" || listener === "superchat-latest") ? Math.round(amt * 100) : Math.max(1, amt);'
            + "\n      recordSupporterContribution(event?.name, supWeight);",
            1,
        )

    # 7. Parse statsCommand in onWidgetLoad
    if "statsCommand:" not in js:
        anchor = '      infoCommand: str(f.infoCommand, "!levelinfo").toLowerCase(),'
        assert anchor in js, "infoCommand config anchor missing"
        js = js.replace(
            anchor,
            anchor + '\n      statsCommand: str(f.statsCommand, "!stats").toLowerCase(),',
            1,
        )

    # 8. Add testVillageStats button handler
    if 'event.field === "testVillageStats"' not in js:
        anchor = '      if (event.field === "testKeywordReact") {'
        assert anchor in js, "testKeywordReact button anchor missing"
        btn = """      if (event.field === "testVillageStats") {
        showVillageStats();
        return;
      }
"""
        js = js.replace(anchor, btn + anchor, 1)

    # 9. Add !stats command in message listener
    if "cmd === config.statsCommand" not in js:
        anchor = "      if (cmd === config.infoCommand && canUseCommand(event?.data)) {"
        assert anchor in js, "infoCommand listener anchor missing"
        stats_branch = """      if (config.statsCommand && cmd === config.statsCommand && canUseCommand(event?.data)) {
        const now = Date.now();
        if (now - lastCommandTime < config.commandCooldownSec * 1000) return;
        lastCommandTime = now;
        showVillageStats();
      } else """
        js = js.replace(anchor, stats_branch + anchor.lstrip(), 1)

    p.write_text(js, encoding="utf-8")
    print("[widget.js] Updated cleanly with Village Journal & Stream Streak Tracker.")


if __name__ == "__main__":
    upgrade_fields()
    upgrade_js()
