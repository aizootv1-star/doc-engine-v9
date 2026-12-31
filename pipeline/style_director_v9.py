#!/usr/bin/env python3
"""Script-Aware Semantic Visual Director & Long-Form (15-20m) Auto-Planner ($0 API Cost).

Reads either a raw Hindi/Hinglish/English documentary script (`.txt`/`.md`) OR an existing
`episode.v9.json` and automatically maps every beat's meaning to the optimal pure-code 3D/Vector/2D
scene module, camera choreography, lighting preset, Foley cues, and Valet-safe Mid-Roll pauses.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import DARK_POLARITY_MODULES, atomic_write_json, load_channel_config, load_json

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+|\n+")
NUMBER_TOKEN_RE = re.compile(r"[$₹€]?\d+(?:[.,]\d+)?\s*(?:%|B|M|K|T|x|km|mi|billion|million|crore|lakh|trillion)?", re.I)

NARRATIVE_TAG_RE = re.compile(
    r"\[(?:"
    r"ACT:(?P<act>[1-5])"
    r"|BGM_DROP_MS:(?P<drop>\d+)"
    r"|(?P<sil>2\s*SEC(?:OND)?\s*SILENCE|SILENCE)"
    r"|(?P<kind>HOOK_IN_MEDIAS_RES|HOOK|HUMAN_ANCHOR|ANCHOR|CHEKHOV_PLANT|CHEKHOV_PAYOFF|SYSTEMIC_MYTH|MYTH|MICRO_PAYOFF|REHOOK_BUT|REHOOK|CALM_BEFORE_STORM|CALM|FALSE_RESOLUTION|FALSE_RES|CLIMAX|ECHO_OUTRO|ECHO)"
    r")\]",
    re.I,
)

ACT_MAP = {
    "1": "ACT1_HOOK",
    "2": "ACT2_STAKES",
    "3": "ACT3_LOOP",
    "4": "ACT4_CLIMAX",
    "5": "ACT5_ECHO",
}

BEAT_KIND_MAP = {
    "HOOK": "HOOK_IN_MEDIAS_RES",
    "HOOK_IN_MEDIAS_RES": "HOOK_IN_MEDIAS_RES",
    "ANCHOR": "HUMAN_ANCHOR",
    "HUMAN_ANCHOR": "HUMAN_ANCHOR",
    "CHEKHOV_PLANT": "CHEKHOV_PLANT",
    "MYTH": "SYSTEMIC_MYTH",
    "SYSTEMIC_MYTH": "SYSTEMIC_MYTH",
    "MICRO_PAYOFF": "MICRO_PAYOFF",
    "REHOOK": "REHOOK_BUT",
    "REHOOK_BUT": "REHOOK_BUT",
    "CALM": "CALM_BEFORE_STORM",
    "CALM_BEFORE_STORM": "CALM_BEFORE_STORM",
    "FALSE_RES": "FALSE_RESOLUTION",
    "FALSE_RESOLUTION": "FALSE_RESOLUTION",
    "CLIMAX": "CHEKHOV_PAYOFF",
    "CHEKHOV_PAYOFF": "CHEKHOV_PAYOFF",
    "ECHO": "ECHO_OUTRO",
    "ECHO_OUTRO": "ECHO_OUTRO",
}

ACT_DEFAULT_MAP = {
    "HOOK_IN_MEDIAS_RES": "ACT1_HOOK",
    "CHEKHOV_PLANT": "ACT1_HOOK",
    "HUMAN_ANCHOR": "ACT2_STAKES",
    "SYSTEMIC_MYTH": "ACT3_LOOP",
    "MICRO_PAYOFF": "ACT3_LOOP",
    "REHOOK_BUT": "ACT3_LOOP",
    "CALM_BEFORE_STORM": "ACT4_CLIMAX",
    "FALSE_RESOLUTION": "ACT4_CLIMAX",
    "CHEKHOV_PAYOFF": "ACT4_CLIMAX",
    "ECHO_OUTRO": "ACT5_ECHO",
}


def parse_narrative_markers(text: str) -> tuple[str, dict[str, Any]]:
    """Extract V9 5-act / Chekhov / BGM-dropout tags without touching `[CLAIM:...]` anchors."""
    meta: dict[str, Any] = {}

    def _collect(m: re.Match[str]) -> str:
        if m.group("act"):
            meta["narrativeAct"] = ACT_MAP[m.group("act")]
        elif m.group("drop"):
            raw_ms = int(m.group("drop"))
            meta["bgmDropMs"] = max(300, min(1200, raw_ms))
        elif m.group("sil"):
            # Convert `[2 Sec Silence]` safely into BGM room-tone dropout (`<= 1200ms`), never dead air
            meta["bgmDropMs"] = max(int(meta.get("bgmDropMs", 0)), 950)
        elif m.group("kind"):
            kind = BEAT_KIND_MAP[m.group("kind").upper()]
            meta["storyBeatType"] = kind
            meta.setdefault("narrativeAct", ACT_DEFAULT_MAP[kind])
        return ""

    cleaned = re.sub(r"\s{2,}", " ", NARRATIVE_TAG_RE.sub(_collect, text)).strip()
    return cleaned, meta

# Ordered semantic rules: (keywords_set, visualModule, curve, hostMode, hostPose, camMode, lightMode, transType, worldPreset, sfxCue)
SEMANTIC_RULES: list[tuple[tuple[str, ...], str, str, str, str, str, str, str, str | None, str]] = [
    (
        ("heart", "brain", "organ", "ribcage", "artery", "vein", "vagus", "blood", "pulse", "valve", "lung", "kidney", "cell", "anatomy", "body", "nerve", "heartbeat", "दिल", "हृदय", "दिमाग", "मस्तिष्क", "नस", "नसें", "धमनी", "खून", "रक्त", "धड़कन", "फेफड़ा", "किडनी", "शरीर", "कोशिका"),
        "AnatomyXRay3D",
        "EASE_OUT_QUART",
        "NONE",
        "neutral_explain",
        "crane_orbit",
        "rack_focus_dof",
        "light_leak_flash",
        "noir-maquette",
        "sub_pulse_tight",
    ),
    (
        ("strait", "hormuz", "sea", "port", "shipping", "tanker", "route", "corridor", "border", "ocean", "map", "geo", "samudra", "bandargah", "africa", "cape", "red sea", "समुद्र", "महासागर", "सागर", "बंदरगाह", "सीमा", "दुनिया", "नक्शा"),
        "GlobeChokepoint3D",
        "MAP_FLY",
        "WORLD_3D_EMBED",
        "point_exhibit",
        "tip_follow",
        "clean_daylight",
        "light_leak_flash",
        "sunset-ocean",
        "radar_ping",
    ),
    (
        ("room", "vault", "lock", "tala", "theft", "raid", "security", "laser", "camera", "corridor", "building", "warehouse", "stealth", "crime", "darwaza", "chori", "कमरा", "तिजोरी", "ताला", "चोरी", "दरवाजा"),
        "IsometricDiorama3D",
        "EASE_IN_OUT_EXPO",
        "CORNER_PIP",
        "neutral_explain",
        "crane_orbit",
        "polar_crimson_dark",
        "silhouette_wipe",
        "noir-maquette",
        "shutter_snap",
    ),
    (
        ("billion", "trillion", "crore", "lakh", "gdp", "valuation", "tower", "skyscraper", "market cap", "debt", "wealth", "economy", "arab", "kharab", "size", "scale", "करोड़", "लाख", "अरब", "खरब", "कर्ज", "अर्थव्यवस्था", "बाज़ार"),
        "CityScaleCubes3D",
        "STAMP_DECEL",
        "NONE",
        "neutral_explain",
        "crane_orbit",
        "clean_daylight",
        "polaroid_morph",
        "sunlit-concrete",
        "coin_clink",
    ),
    (
        ("chip", "silicon", "ai", "neural", "matrix", "token", "algorithm", "code", "processor", "network", "server", "data", "architecture", "system", "pipeline", "transistor", "चिप", "कंप्यूटर", "सर्वर", "डेटा", "सिस्टम", "नेटवर्क"),
        "CutawayMatrix3D",
        "EASE_OUT_QUART",
        "NONE",
        "neutral_explain",
        "crane_orbit",
        "gobo_blinds",
        "mosaic_glitch",
        "noir-maquette",
        "typewriter_tick",
    ),
    (
        ("phone", "mobile", "petrol", "car", "family", "kitchen", "customer", "human", "man", "boy", "everyday", "rozmarra", "aam aadmi", "doodle", "analogy", "prism", "फोन", "मोबाइल", "पेट्रोल", "गाड़ी", "परिवार", "इंसान"),
        "PaperDoodleStage",
        "SPRING_SLAM",
        "NONE",
        "neutral_explain",
        "dutch_slam",
        "clean_daylight",
        "book_page_turn",
        "gallery-daylight",
        "page_flip_fast",
    ),
    (
        ("receipt", "bill", "tax", "gst", "invoice", "fee", "price", "tariff", "charge", "ledger", "cost", "rupee", "dollar", "kharcha", "mahanga", "rate", "रसीद", "बिल", "टैक्स", "कीमत", "खर्चा", "महंगा", "रुपये"),
        "ThermalReceiptPrinter",
        "LINEAR_TICK",
        "CORNER_PIP",
        "neutral_explain",
        "vertical_scroll",
        "daylight_kraft",
        "halftone_dot",
        None,
        "splitflap_clack",
    ),
    (
        ("secret", "truth", "hidden", "expose", "twist", "trap", "lie", "conspiracy", "fraud", "scandal", "sachai", "asliyat", "dhoka", "paradox", "dark", "सच", "असली", "धोखा", "राज़", "झूठ", "छुपा"),
        "PolarityFlipXRay",
        "EASE_IN_OUT_EXPO",
        "NONE",
        "neutral_explain",
        "crane_orbit",
        "polar_crimson_dark",
        "mosaic_glitch",
        None,
        "glitch_burst",
    ),
    (
        ("spike", "crash", "collapse", "chart", "graph", "percent", "%", "double", "triple", "surge", "drop", "record", "audit", "ग्राफ", "प्रतिशत", "रिकॉर्ड"),
        "SplitEvidencePresenter",
        "TACTILE_SNAP",
        "SPLIT_EVIDENCE",
        "skeptical_hands",
        "vertical_scroll",
        "clean_daylight",
        "whip_blur",
        None,
        "marker_brush",
    ),
    (
        ("document", "file", "newspaper", "report", "memo", "order", "notice", "evidence", "saboot", "kagaz", "रिपोर्ट", "फाइल", "कागज़", "सबूत", "अखबार"),
        "TornStripUnroll",
        "SPRING_SLAM",
        "NONE",
        "neutral_explain",
        "dutch_slam",
        "daylight_kraft",
        "book_page_turn",
        None,
        "paper_tear",
    ),
    (
        ("transform", "transforms", "morph", "morphs", "convert", "trace", "traces", "decrypt", "shift", "shifts", "pivot", "barrel", "protection", "cipher", "badal"),
        "GsapMotionStage",
        "TACTILE_SNAP",
        "NONE",
        "neutral_explain",
        "static_drift",
        "clean_daylight",
        "halftone_dot",
        None,
        "marker_brush",
    ),
    (
        ("outro", "hook", "welcome", "imagine", "socho", "dhyan", "samjho", "conclusion", "verdict", "aaj"),
        "DetectiveDeskHost",
        "TACTILE_SNAP",
        "DESK_HERO",
        "lean_forward_intense",
        "corkboard_glide",
        "tungsten_cone",
        "silhouette_wipe",
        None,
        "stamp_slam",
    ),
]

DAYLIGHT_FALLBACKS = [
    ("ZOcclusionCounterHero", "STAMP_DECEL", "NONE", "neutral_explain", "yoyo_focus", "rack_focus_dof", "polaroid_morph", None, "whip_air_04s"),
    ("GlobeChokepoint3D", "MAP_FLY", "WORLD_3D_EMBED", "point_exhibit", "tip_follow", "clean_daylight", "light_leak_flash", "sunset-ocean", "radar_ping"),
    ("CityScaleCubes3D", "STAMP_DECEL", "NONE", "neutral_explain", "crane_orbit", "clean_daylight", "polaroid_morph", "sunlit-concrete", "coin_clink"),
    ("PaperDoodleStage", "SPRING_SLAM", "NONE", "neutral_explain", "dutch_slam", "clean_daylight", "book_page_turn", "gallery-daylight", "page_flip_fast"),
    ("ThermalReceiptPrinter", "LINEAR_TICK", "CORNER_PIP", "neutral_explain", "static_drift", "daylight_kraft", "halftone_dot", None, "splitflap_clack"),
    ("TornStripUnroll", "TACTILE_SNAP", "NONE", "neutral_explain", "dutch_slam", "daylight_kraft", "book_page_turn", None, "paper_tear"),
    ("DetectiveDeskHost", "TACTILE_SNAP", "DESK_HERO", "lean_forward_intense", "corkboard_glide", "tungsten_cone", "silhouette_wipe", None, "stamp_slam"),
    ("SplitEvidencePresenter", "EASE_OUT_QUART", "SPLIT_EVIDENCE", "skeptical_hands", "vertical_scroll", "clean_daylight", "whip_blur", None, "marker_brush"),
]


def _chunk_script_beats(raw_text: str, max_words_per_beat: int = 14) -> list[tuple[str, dict[str, Any]]]:
    """Split Hinglish/English/Hindi script into crisp beats on clause boundaries with zero tiny orphan tails."""
    blocks = [s.strip() for s in SENTENCE_SPLIT_RE.split(raw_text.strip()) if s.strip()]
    out: list[tuple[str, dict[str, Any]]] = []
    for block in blocks:
        clean_block, meta = parse_narrative_markers(block)
        if not clean_block:
            continue
        words = clean_block.split()
        if len(words) <= max_words_per_beat:
            out.append((clean_block, meta))
            continue
        # Prefer natural clause breaks (comma, semicolon, colon, em/en dash) before hard word wrapping
        raw_parts = re.split(r"(?:\s+[—–]\s+|(?<=[,;:—–])\s+)", clean_block)
        clause_parts = [
            p
            for c in raw_parts
            for p in [re.sub(r"^[—–\-,\s]+|[—–\-,\s]+$", "", c).strip()]
            if p and re.search(r"[A-Za-z0-9\u0900-\u097F]", p)
        ]
        if not clause_parts:
            continue
        local_chunks: list[str] = []
        cur = ""
        for part in clause_parts:
            p_words = part.split()
            if not cur:
                if len(p_words) <= max_words_per_beat:
                    cur = part
                else:
                    for wi in range(0, len(p_words), max_words_per_beat):
                        local_chunks.append(" ".join(p_words[wi : wi + max_words_per_beat]))
            elif len(cur.split()) + len(p_words) <= max_words_per_beat:
                cur = f"{cur} {part}"
            else:
                local_chunks.append(cur)
                if len(p_words) <= max_words_per_beat:
                    cur = part
                else:
                    cur = ""
                    for wi in range(0, len(p_words), max_words_per_beat):
                        local_chunks.append(" ".join(p_words[wi : wi + max_words_per_beat]))
        if cur:
            local_chunks.append(cur)
        # Drop any punctuation-only chunk & merge tiny orphan tails (< 4 words) to prevent choppy cuts
        local_chunks = [c for c in local_chunks if re.search(r"[A-Za-z0-9\u0900-\u097F]", c)]
        if len(local_chunks) >= 2 and len(local_chunks[-1].split()) < 4:
            local_chunks[-2] = f"{local_chunks[-2]} {local_chunks[-1]}"
            local_chunks.pop()
        for chunk_idx, chunk_txt in enumerate(local_chunks):
            out.append((chunk_txt, meta if chunk_idx == 0 else {}))
    return out or [("Placeholder documentary hook [CLAIM:C01].", {"narrativeAct": "ACT1_HOOK"})]


def _chunk_script_lines(raw_text: str, max_words_per_beat: int = 12) -> list[str]:
    """Backward-compatible wrapper returning clean beat strings."""
    return [line for line, _ in _chunk_script_beats(raw_text, max_words_per_beat=max_words_per_beat)]


def _extract_stat_and_headline(text: str, fallback_idx: int) -> tuple[str, str]:
    clean = re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", text).strip()
    # Extract clean numeric stat without slicing words like "400 baar" -> "400 b" or "3 microscopic" -> "3 m"!
    m_stat = re.search(
        r"(?:₹|\$|€)?\d[\d,.]*(?:%|\s*(?:x|X|km|mm|cm|m|ms|s|Hz|GHz|GB|MB|KB|cr|crore|lakh|billion|trillion|million|meter|baar|guna|sec)\b|\+)?",
        clean,
        re.I,
    )
    stat = m_stat.group(0).strip() if m_stat else ""
    words = [w.strip(".,!?:;\"'") for w in clean.split() if len(w.strip(".,!?:;\"'")) >= 2]
    # Trim trailing dangling Hinglish/English conjunctions so headlines never end mid-clause
    stop_tail = {
        "bina", "se", "ke", "ka", "ki", "ko", "aur", "par", "mein", "me", "jo", "to",
        "hai", "hain", "tha", "the", "thi", "bhi", "kya", "ek", "ye", "wo", "har", "per",
        "and", "or", "of", "in", "on", "for", "with", "from", "by", "at", "a", "an",
    }
    picked = words[:4]
    while len(picked) > 2 and picked[-1].lower() in stop_tail:
        picked.pop()
    headline = " ".join(picked) if picked else ""
    # Guard Devanagari: keep casing untouched so Devanagari never collides with CSS uppercase
    return stat[:22], headline[:34]


def _score_keywords(lower: str, keywords: tuple[str, ...]) -> int:
    score = 0
    for kw in keywords:
        if kw == "%":
            if "%" in lower:
                score += 1
        elif re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", lower):
            score += 1
    return score


def choose_visual_for_text(
    narration: str,
    beat_idx: int,
    prev_modules: list[str],
    dark_sec: float,
    total_sec: float,
    est_dur: float,
    channel_cfg: dict[str, Any] | None = None,
) -> tuple[str, str, str, str, str, str, str, str | None, str]:
    """Select the exact visualModule & styling from script semantics while preserving channel DNA, variety & polarity."""
    lower = narration.lower()
    allowed = set((channel_cfg or {}).get("allowedModules") or [])
    banned = set((channel_cfg or {}).get("bannedModules") or [])
    dark_cap = float((channel_cfg or {}).get("darkRatioCap", 0.32))
    best_score = 0
    chosen: tuple[str, str, str, str, str, str, str, str | None, str] | None = None

    def _permitted(mod_name: str) -> bool:
        if mod_name in banned:
            return False
        if allowed and mod_name not in allowed:
            return False
        return True

    for keywords, *spec in SEMANTIC_RULES:
        if not _permitted(spec[0]):
            continue
        sc = _score_keywords(lower, keywords)
        if sc > best_score:
            best_score = sc
            chosen = tuple(spec)  # type: ignore[assignment]

    eligible_fallbacks = [c for c in DAYLIGHT_FALLBACKS if _permitted(c[0])]
    if not eligible_fallbacks:
        fb_mod = str((channel_cfg or {}).get("defaultFallbackModule") or "StudioHero3D")
        eligible_fallbacks = [(fb_mod, "TACTILE_SNAP", "NONE", "neutral_explain", "static_drift", "clean_daylight", "whip_blur", None, "marker_brush")]

    if chosen is None or not _permitted(chosen[0]):
        chosen = eligible_fallbacks[beat_idx % len(eligible_fallbacks)]

    vmod = chosen[0]
    projected_total = max(1.0, total_sec + est_dur)
    projected_dark_ratio = (dark_sec + (est_dur if vmod in DARK_POLARITY_MODULES else 0.0)) / projected_total

    # Prevent dark polarity blowup above channel cap OR back-to-back monotony
    is_repeat = bool(prev_modules) and prev_modules[-1] == vmod
    too_dark = (vmod in DARK_POLARITY_MODULES) and projected_dark_ratio > dark_cap

    if is_repeat or too_dark:
        for offset in range(len(eligible_fallbacks)):
            cand = eligible_fallbacks[(beat_idx + offset) % len(eligible_fallbacks)]
            if (not prev_modules or cand[0] != prev_modules[-1]) and (cand[0] not in DARK_POLARITY_MODULES or dark_cap >= 0.45):
                chosen = cand
                break

    return chosen


def auto_direct_episode(episode: dict[str, Any], sub_pulse_budget: bool = True) -> dict[str, Any]:
    """Upgrade an existing V9 episode dict in-place with channel-locked 3D/Vector visuals, 5-Act pacing & Valet mid-roll gaps."""
    niche = str(episode.get("niche") or "")
    channel_cfg: dict[str, Any] = {}
    if niche:
        try:
            channel_cfg = load_channel_config(niche)
        except FileNotFoundError:
            channel_cfg = {}
    allowed_mods = set(channel_cfg.get("allowedModules") or [])
    banned_mods = set(channel_cfg.get("bannedModules") or [])
    dark_cap = float(channel_cfg.get("darkRatioCap", 0.32))
    beats = episode.get("beats", [])
    prev_modules: list[str] = []
    total_sec = 0.0
    dark_sec = 0.0
    last_midroll_sec = 0.0
    sub_pulses_used = 0
    est_total_sec = max(1.0, sum(min(5.4, max(2.8, float(b.get("durationSec", 4.0)))) for b in beats))
    max_sub_pulses = max(3, int(round(max(60.0, est_total_sec) / 60.0 * 2.5)))

    directed_beats: list[dict[str, Any]] = []
    for idx, raw_b in enumerate(beats):
        b = dict(raw_b)
        narration, parsed_meta = parse_narrative_markers(str(b.get("narration", "")).strip())
        if not narration:
            narration = str(b.get("narration", "")).strip()
        dur = min(5.4, max(2.8, float(b.get("durationSec", 4.0))))

        story_kind = b.get("storyBeatType") or parsed_meta.get("storyBeatType")
        if not story_kind and re.search(r"\b(?:lekin|magar|parantu|however|therefore|isliye)\b", narration, re.I):
            story_kind = "REHOOK_BUT"

        ratio = total_sec / est_total_sec
        if ratio < 0.15:
            inferred_act = "ACT1_HOOK"
        elif ratio < 0.28:
            inferred_act = "ACT2_STAKES"
        elif ratio < 0.74:
            inferred_act = "ACT3_LOOP"
        elif ratio < 0.90:
            inferred_act = "ACT4_CLIMAX"
        else:
            inferred_act = "ACT5_ECHO"
        narrative_act = b.get("narrativeAct") or parsed_meta.get("narrativeAct") or inferred_act

        bgm_drop_ms = int(b.get("bgmDropMs") or parsed_meta.get("bgmDropMs") or 0)

        vmod, curve, hmode, hpose, cam_mode, light_mode, trans_type, world_preset, sfx_cue = choose_visual_for_text(
            narration=narration,
            beat_idx=idx,
            prev_modules=prev_modules,
            dark_sec=dark_sec,
            total_sec=total_sec,
            est_dur=dur,
            channel_cfg=channel_cfg,
        )

        # Narrative arc choreography overrides while honoring anti-monotony, channel DNA & polarity cap
        if story_kind == "CALM_BEFORE_STORM":
            cam_mode = "static_drift"
            light_mode = "rack_focus_dof"
            curve = "EDITORIAL_EASE"
            bgm_drop_ms = max(bgm_drop_ms, 800)
        elif story_kind == "CHEKHOV_PAYOFF":
            proj_dark = (dark_sec + dur) / max(1.0, total_sec + dur)
            if vmod not in DARK_POLARITY_MODULES and proj_dark <= dark_cap:
                cand_dark = "PolarityFlipXRay" if (not prev_modules or prev_modules[-1] != "PolarityFlipXRay") else "GoboDarkDesk"
                if cand_dark not in banned_mods and (not allowed_mods or cand_dark in allowed_mods) and (not prev_modules or prev_modules[-1] != cand_dark):
                    vmod = cand_dark
                    light_mode = "polar_crimson_dark" if vmod == "PolarityFlipXRay" else "gobo_blinds"
                    curve = "EASE_IN_OUT_EXPO"
            bgm_drop_ms = max(bgm_drop_ms, 900)
            b["tensionPeak"] = True
            if sub_pulse_budget and sub_pulses_used < max_sub_pulses:
                sfx_cue = "sub_pulse_tight"
                sub_pulses_used += 1
        elif story_kind == "ECHO_OUTRO" and (not prev_modules or prev_modules[-1] != "DetectiveDeskHost"):
            if "DetectiveDeskHost" not in banned_mods and (not allowed_mods or "DetectiveDeskHost" in allowed_mods):
                vmod = "DetectiveDeskHost"
                hmode = "DESK_HERO"
                hpose = "lean_forward_intense"
                cam_mode = "corkboard_glide"
                light_mode = "tungsten_cone"

        is_host = hmode in {"DESK_HERO", "SPLIT_EVIDENCE"} or vmod == "DetectiveDeskHost"
        words = len(narration.split())
        if not is_host and words > 13:
            # Keep schema valid (<= 5.5s asymmetric cap) & let host appear for heavy lines
            hmode = "SPLIT_EVIDENCE" if vmod == "SplitEvidencePresenter" else hmode
        if vmod == "DetectiveDeskHost":
            dur = max(3.6, min(6.2, dur))

        if sub_pulse_budget and vmod in {"PolarityFlipXRay", "IsometricDiorama3D"} and sub_pulses_used < max_sub_pulses:
            if idx > 0 and idx % 5 == 0 and sfx_cue != "sub_pulse_tight":
                sfx_cue = "sub_pulse_tight"
                sub_pulses_used += 1

        stat_val, headline = _extract_stat_and_headline(narration, idx)
        vd = dict(b.get("visualData") or {})
        vd.setdefault("statValue", stat_val)
        vd.setdefault("caption", re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", narration).strip()[:96])
        if story_kind == "CHEKHOV_PLANT":
            vd.setdefault("accentHighlight", "KEY CLUE")
            vd.setdefault("highlighterText", headline)
        if world_preset:
            vd["worldPreset"] = world_preset
        if vmod == "GeoLayers3DFlight":
            vd["cloudPart"] = True

        # Place clean Valet-safe Mid-Roll chapter pauses (~135s apart after 95s intro protection)
        trigger_chapter = False
        if total_sec >= 95.0 and (total_sec - last_midroll_sec) >= 135.0:
            trigger_chapter = True
            last_midroll_sec = total_sec

        if story_kind == "CALM_BEFORE_STORM":
            bgm_stem = "bgm_calm.mp3"
        elif story_kind == "ECHO_OUTRO":
            bgm_stem = "bgm_ticking.mp3"
        elif vmod in {"PolarityFlipXRay", "GoboDarkDesk", "IsometricDiorama3D"} or story_kind == "CHEKHOV_PAYOFF":
            bgm_stem = "bgm_tension.mp3"
        else:
            bgm_stem = "bgm_ticking.mp3"

        update_payload: dict[str, Any] = {
            "id": b.get("id") or f"b{idx + 1:03d}",
            "durationSec": round(dur, 2),
            "narration": narration,
            "visualModule": vmod,
            "motionCurve": curve,
            "enterFrames": min(42, max(10, int(b.get("enterFrames", 14)))),
            "hostMode": hmode,
            "hostPose": hpose,
            "cameraMode": cam_mode,
            "lightingMode": light_mode,
            "transitionType": trans_type,
            "bgmStem": bgm_stem,
            "narrativeAct": narrative_act,
            "sfxCues": [
                {
                    "cue": sfx_cue,
                    "jCutLeadMs": -50,
                    "pan": 0.0 if idx % 3 == 0 else (-0.15 if idx % 3 == 1 else 0.15),
                    "gainDb": -8.5 if sfx_cue != "sub_pulse_tight" else -5.5,
                }
            ],
            "chapterReset": bool(b.get("chapterReset")) or trigger_chapter,
            "voPauseAfterMs": max(550, int(b.get("voPauseAfterMs", 220)))
            if (trigger_chapter or b.get("chapterReset") or story_kind == "ECHO_OUTRO")
            else int(b.get("voPauseAfterMs", 220)),
            "typography": {
                **(b.get("typography") or {}),
                "headline": (b.get("typography") or {}).get("headline") or headline,
                "lineHeight": max(1.24, float((b.get("typography") or {}).get("lineHeight", 1.24))),
                "letterSpacing": 0,
            },
            "visualData": vd,
        }
        if story_kind:
            update_payload["storyBeatType"] = story_kind
        if bgm_drop_ms > 0:
            update_payload["bgmDropMs"] = min(1200, max(300, bgm_drop_ms))

        b.update(update_payload)
        directed_beats.append(b)
        prev_modules.append(vmod)
        total_sec += dur
        if vmod in DARK_POLARITY_MODULES:
            dark_sec += dur

    ep_out = dict(episode)
    ep_out["beats"] = directed_beats
    plants = [i for i, bb in enumerate(directed_beats) if bb.get("storyBeatType") == "CHEKHOV_PLANT"]
    payoffs = [i for i, bb in enumerate(directed_beats) if bb.get("storyBeatType") == "CHEKHOV_PAYOFF"]
    unpaid = len(plants) > len(payoffs)
    out_of_order = any(yi < pi for pi, yi in zip(plants, payoffs))
    ep_out["chekhovAudit"] = {
        "plantCount": len(plants),
        "payoffCount": len(payoffs),
        "balanced": (len(plants) == len(payoffs)) and not out_of_order,
        "unpaidPlants": plants[len(payoffs):] if unpaid else [],
        "outOfOrder": out_of_order,
    }
    return ep_out


def build_from_raw_script(
    script_text: str,
    slug: str,
    niche: str,
    title: str | None = None,
    ledger: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Convert any raw Hinglish/English script into a schema-valid V9 episode + claim ledger ($0 quota)."""
    load_channel_config(niche)
    chunks = _chunk_script_beats(script_text, max_words_per_beat=14)
    claims = list((ledger or {}).get("claims") or [])
    if not claims:
        claims = [
            {
                "id": "C01",
                "text": chunks[0][0][:120],
                "type": "fact",
                "value": "NEEDS_RESEARCH",
                "framing": "fact",
                "sensitive": False,
                "confidence": "low",
                "needsResearch": True,
                "sources": [],
            }
        ]

    raw_beats: list[dict[str, Any]] = []
    for idx, (line, meta) in enumerate(chunks):
        cid = claims[idx % len(claims)]["id"]
        nar = line if "[CLAIM:" in line else f"{line} [CLAIM:{cid}]"
        words = len(re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", line).split())
        est_dur = round(min(5.2, max(3.0, words / 2.55)), 2)
        beat_obj: dict[str, Any] = {
            "id": f"b{idx + 1:03d}",
            "durationSec": est_dur,
            "narration": nar,
            "claimRefs": [cid],
        }
        beat_obj.update(meta)
        raw_beats.append(beat_obj)

    base_ep = {
        "schemaVersion": "v9.0",
        "slug": slug,
        "title": title or slug.replace("-", " ").title(),
        "niche": niche,
        "mode": "full" if sum(b["durationSec"] for b in raw_beats) >= 240 else "pilot",
        "fps": 30,
        "beats": raw_beats,
    }
    ep = auto_direct_episode(base_ep)
    out_ledger = ledger or {"episode": slug, "claims": claims}
    return ep, out_ledger


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Script-aware V9 Semantic Director ($0 credit).")
    parser.add_argument("--episode", type=Path, default=None, help="Existing episode.v9.json to auto-direct.")
    parser.add_argument("--script", type=Path, default=None, help="Raw Hinglish/English script .txt/.md to convert.")
    parser.add_argument("--slug", default="directed-episode")
    parser.add_argument("--niche", default="geopolitics")
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)

    if args.script:
        ledger_obj = load_json(args.ledger) if args.ledger and args.ledger.exists() else None
        ep, out_ledger = build_from_raw_script(
            args.script.read_text(encoding="utf-8"),
            slug=args.slug,
            niche=args.niche,
            ledger=ledger_obj,
        )
        atomic_write_json(args.out, ep)
        if args.ledger and not args.ledger.exists():
            atomic_write_json(args.ledger, out_ledger)
        print(f"Directed script -> {args.out} ({len(ep['beats'])} beats, ~{sum(b['durationSec'] for b in ep['beats']):.1f}s)")
        return 0

    if args.episode:
        ep = auto_direct_episode(load_json(args.episode))
        atomic_write_json(args.out, ep)
        print(f"Re-directed episode -> {args.out} ({len(ep['beats'])} beats)")
        return 0

    parser.error("Provide either --script or --episode")
    return 1


if __name__ == "__main__":
    sys.exit(main())
