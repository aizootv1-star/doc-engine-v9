#!/usr/bin/env python3
"""Open 4-Axis Style Decision Engine (`pipeline/style_decision_engine.py`).

Solves "1,087 style catalog mein kab kahan kaunsa style use karein?" with ZERO channel locks:
  Axis 1: Channel DNA (`12` channels) — strictly a SOFT tie-breaker (+1.0 pt max), NEVER a ban!
  Axis 2: Narrative Act (`ACT1_HOOK` .. `ACT5_ECHO`) & Beat Intent (+3.5 pt)
  Axis 3: Semantic Domain + Full `1,087`-Entry Catalog Match (+5.0/token + mood/domain priors + Devanagari roots)
  Axis 4: Anti-Slop Diversity, Executable-vs-Modifier Split & Manifest Trap Filtering

ALL 9 catalog pools (`remotion-v9`, `explainer-video`, `cpp-3d`, `3d-animator-look`,
`video-shotcraft`, `deepesh-style`, `img2threejs-pbr`, `hyperframes`, `skillry-motion`) participate
for EVERY channel and EVERY act (`1,087` total styles). Auxiliary modifier pools (`3d-animator-look`,
`img2threejs-pbr`) attach as `animatorLook` / `pbrMaterialHints` while `renderEngine` always picks
an executable scene engine.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from typing import Any

from v9_common import CONFIG_DIR, load_json

MATRIX_PATH = CONFIG_DIR / "STYLE_DECISION_MATRIX.json"
CATALOG_PATH = CONFIG_DIR / "style_catalog_index.json"
MANIFEST_PATH = CONFIG_DIR / "style_picker_manifest.json"

EXECUTABLE_SCENE_ENGINES = frozenset({
    "remotion-v9",
    "explainer-video",
    "cpp-3d",
    "video-shotcraft",
    "deepesh-style",
    "hyperframes",
    "skillry-motion",
})

MODIFIER_ENGINES = frozenset({
    "3d-animator-look",
    "img2threejs-pbr",
})

LIVE_CATALOG_ENGINES = EXECUTABLE_SCENE_ENGINES | MODIFIER_ENGINES

DEVANAGARI_CONCEPT_MAP: dict[str, str] = {
    "दिल": "heart", "हृदय": "heart", "धड़कन": "heart", "धमनी": "artery", "नस": "nerve",
    "नसें": "nerve", "खून": "blood", "रक्त": "blood", "दिमाग": "brain", "मस्तिष्क": "brain",
    "फेफड़ा": "lung", "किडनी": "kidney", "शरीर": "body", "कोशिका": "cell", "बीमारी": "disease",
    "कैंसर": "cancer", "दवा": "medicine", "इलाज": "treatment", "डॉक्टर": "medical",
    "समुद्र": "ocean", "महासागर": "ocean", "सागर": "sea", "बंदरगाह": "port", "जहाज": "shipping",
    "केबल": "cable", "नक्शा": "map", "सीमा": "border", "पृथ्वी": "earth", "दुनिया": "globe",
    "रुपया": "rupee", "रुपये": "rupee", "पैसा": "money", "पैसे": "money", "डॉलर": "dollar",
    "करोड़": "crore", "लाख": "lakh", "अरब": "billion", "बैंक": "bank", "टैक्स": "tax",
    "बिल": "bill", "रसीद": "receipt", "अर्थव्यवस्था": "economy", "कर्ज": "debt", "बाज़ार": "market",
    "चिप": "chip", "कंप्यूटर": "computer", "सर्वर": "server", "डेटा": "data", "सिस्टम": "system",
    "नेटवर्क": "network", "कोड": "code", "सॉफ्टवेयर": "software", "इंटरनेट": "network",
    "फोन": "phone", "मोबाइल": "mobile", "स्क्रीन": "screen", "कैमरा": "camera",
    "हवाई": "airplane", "विमान": "airplane", "रॉकेट": "rocket",
    "अंतरिक्ष": "space", "ग्रह": "planet", "मंगल": "mars", "चंद्रमा": "moon", "उपग्रह": "satellite",
    "शहर": "city", "इमारत": "building", "पुल": "bridge", "ट्रेन": "train", "इंजन": "engine",
    "राज़": "secret", "सच": "secret", "धोखा": "fraud", "अपराध": "crime", "सबूत": "evidence",
    "तिजोरी": "vault", "चोरी": "theft", "कानून": "court", "इतिहास": "history", "युद्ध": "war",
    "शहद": "honey", "खाना": "food", "चीनी": "sugar", "नमक": "salt", "नींद": "sleep",
    "सपना": "dream", "याद": "memory", "कांच": "glass", "शीशा": "glass", "बिजली": "electric",
}


STOP_TOKENS = frozenset({
    # English + Hinglish stopwords
    "the", "and", "for", "are", "but", "not", "you", "all", "can", "was", "one", "our", "out",
    "has", "his", "her", "its", "who", "how", "why", "now", "new", "old", "way", "too", "use",
    "may", "let", "get", "set", "run", "put", "see", "got", "own", "had", "did", "off", "per",
    "from", "with", "that", "this", "then", "than", "into", "over", "also", "more", "some",
    "hai", "nahi", "kya", "aur", "par", "bhi", "abhi", "yeh", "woh", "tera", "teri", "tere",
    "mera", "meri", "mere", "kar", "karo", "karte", "karti", "hota", "hoti", "hain", "raha",
    "rahi", "rahe", "sirf", "phir", "zyada", "sabse", "asli", "yahi", "wahi", "agli", "dekhega",
    "dekh", "bhejta", "aata", "aayegi", "isi", "kuch", "bada", "se", "ke", "ka", "ki", "ko",
    "me", "ne", "pe", "tu", "jo", "wo", "ye", "ho", "to", "hi", "ek", "of", "at", "in", "on",
    "is", "an", "by", "or", "as", "no", "it", "be", "we", "up", "so", "do", "go",
    # Catalog README boilerplate tokens that cause false collisions
    "demo", "runs", "fps", "sec", "seconds", "second", "visual", "direction", "supplied",
    "bed", "six", "four", "two", "three", "five", "fictional", "covers", "cover",
    "test", "feet", "press", "giant", "frame", "ask", "look", "buys", "same", "less",
    "fixed", "example", "shows", "original", "tall", "empty", "between", "becomes",
    "makes", "made", "explained", "thumbnail", "puts", "condensed", "yellow", "art",
    "color", "colour", "shot", "shots", "buy", "smaller", "separate", "cinematic",
    "baat", "baar", "karke", "kiya", "itna", "tarah", "duniya", "sabko",
    "laga", "bilkul", "saath", "pehle", "pehla", "andar", "upar", "neeche", "paas",
    "baithe", "jaise", "jaisa", "jaane", "wala", "wali", "mein", "nahin", "kuchh",
})


def _tokens(text: str) -> set[str]:
    out: set[str] = set()
    for tok in re.findall(r"[a-z0-9\u0900-\u097F]{2,}", text.lower()):
        # Drop pure numeric tokens (e.g. '70', '24', '30', '2026') so demo stats never collide with script numbers!
        if tok.isdigit() or tok in STOP_TOKENS:
            continue
        out.add(tok)
        if tok in DEVANAGARI_CONCEPT_MAP:
            out.add(DEVANAGARI_CONCEPT_MAP[tok])
    return out


def _load_manifest_flags() -> dict[str, dict[str, Any]]:
    if not MANIFEST_PATH.is_file():
        return {}
    try:
        data = load_json(MANIFEST_PATH)
        return {f"{e.get('engine')}/{e.get('id')}": e for e in (data.get("entries") or [])}
    except Exception:
        return {}


def get_channel_primary_transition(channel: str, matrix: dict[str, Any] | None = None) -> str:
    """Single source of truth for cohesive per-channel transition from STYLE_DECISION_MATRIX.json."""
    mx = matrix or load_json(MATRIX_PATH)
    aff = (mx.get("channelAffinity") or {}).get(channel) or (mx.get("channelAffinity") or {}).get("main") or {}
    return str(aff.get("primaryTransition") or "whip_blur")


def get_channel_lut_and_grade(
    channel: str,
    domain: str = "general",
    is_twist: bool = False,
    matrix: dict[str, Any] | None = None,
) -> tuple[str, str]:
    """Single source of truth mapping LUT label -> real ffmpeg_grade_presets.py grade name."""
    mx = matrix or load_json(MATRIX_PATH)
    aff = (mx.get("channelAffinity") or {}).get(channel) or (mx.get("channelAffinity") or {}).get("main") or {}
    lut_map = mx.get("lutToFfmpegGrade") or {}
    if is_twist:
        lut = "noir_contrast"
    elif domain == "ocean_subsea_geo":
        lut = "deep_ocean"
    elif domain == "tech_ai_code":
        lut = "tech_cyber"
    elif domain == "crime_mystery_history":
        lut = "noir_contrast"
    elif domain == "product_phone_hardware":
        lut = "clean_daylight"
    elif domain == "aviation_engineering_space":
        lut = "cold_forensic"
    elif domain == "food_psychology_everyday":
        lut = "warm_editorial"
    else:
        lut = str(aff.get("lut") or "clean_daylight")
    grade = str(lut_map.get(lut) or lut_map.get("clean_daylight") or "kodachrome")
    return lut, grade


def decide_beat_style(
    text: str,
    channel: str,
    act: str,
    beat_idx: int,
    total_beats: int,
    prev_modules: list[str],
    mod_counts: Counter[str],
    fam_counts: Counter[str],
    matrix: dict[str, Any] | None = None,
    catalog: dict[str, Any] | None = None,
    prev_styles: list[str] | None = None,
    prev_engines: list[str] | None = None,
) -> dict[str, Any]:
    mx = matrix or load_json(MATRIX_PATH)
    cat = catalog or load_json(CATALOG_PATH)
    weights = mx.get("scoringWeights") or {}
    act_prof = (mx.get("actProfiles") or {}).get(act) or (mx.get("actProfiles") or {})["ACT3_LOOP"]
    ch_aff = (mx.get("channelAffinity") or {}).get(channel) or (mx.get("channelAffinity") or {})["main"]

    w_tok = float(weights.get("semanticTokenHit", 5.0))
    w_id = float(weights.get("idSubstringBonus", 2.5))
    w_ch = float(weights.get("channelAffinityBonus", 1.0))
    w_act = float(weights.get("actIntentBonus", 3.5))
    w_ready = float(weights.get("engineReadyBonus", 2.0))
    w_dom_pref = float(weights.get("domainPreferredBonus", 5.5))
    w_mood = float(weights.get("cpp3dMoodBonus", 2.0))
    w_repeat = float(weights.get("repeatPenalty", -6.0))
    w_same_fam = float(weights.get("sameFamilyRecentPenalty", -2.5))

    toks = _tokens(text)
    text_low = text.lower()
    entries = list(cat.get("entries") or [])

    # 1. Detect best semantic domain trigger(s)
    best_domain: dict[str, Any] | None = None
    best_dom_hits = 0
    matched_dom_kws: list[str] = []
    for dom in mx.get("domainTriggers") or []:
        dkws = [k.lower() for k in dom.get("keywords") or []]
        hits = [k for k in dkws if k in toks or (len(k) >= 4 and k in text_low)]
        if len(hits) > best_dom_hits:
            best_dom_hits = len(hits)
            best_domain = dom
            matched_dom_kws = hits

    # 2. Score ALL 1,087 catalog entries across ALL 9 engine pools (zero hard channel filter!)
    manifest_flags = _load_manifest_flags()
    allow_ui_saas = channel in {"product_3d_ad", "tech_fireship", "liquid_glass_saas"}
    pref_pools = list(ch_aff.get("preferredPools") or [])
    act_engines = set(act_prof.get("preferredEngines") or [])
    act_mods = set(act_prof.get("preferredModules") or [])
    dom_exp = set((best_domain or {}).get("explainerPreferred") or [])
    dom_rem = set((best_domain or {}).get("remotionPreferred") or [])
    dom_moods = {str(m).lower() for m in ((best_domain or {}).get("cpp3dMoods") or [])}
    dom_pbr = set((best_domain or {}).get("pbrHints") or [])
    dom_look = str((best_domain or {}).get("animatorLook") or "")
    recent_mods = set(prev_modules[-2:])
    recent_styles = set((prev_styles or [])[-2:])
    last_engine = (prev_engines or [])[-1] if prev_engines else ""

    scored_by_engine: dict[str, list[tuple[float, dict[str, Any], list[str], int]]] = {}
    all_scored: list[tuple[float, dict[str, Any], list[str], int]] = []

    for e in entries:
        eng = str(e.get("engine") or "")
        if eng not in LIVE_CATALOG_ENGINES:
            continue
        eid = str(e.get("id") or "")
        mflag = manifest_flags.get(f"{eng}/{eid}") or {}
        if eng in EXECUTABLE_SCENE_ENGINES:
            if mflag.get("needsPresenterMedia") or int(mflag.get("requiredImages") or 0) > 0 or mflag.get("requiresWebGpu"):
                continue
            if not allow_ui_saas and (mflag.get("uiSaasOnly") or mflag.get("antiBoxSafe") is False):
                continue
        kset = set(e.get("keywords") or [])
        overlap = sorted(toks & kset)
        id_sub = any(t in eid.lower() for t in toks if len(t) >= 3)
        sem_hits = len(overlap) + (1 if id_sub else 0)

        score = len(overlap) * w_tok
        if id_sub:
            score += w_id
        # Channel DNA is strictly a soft tie-breaker (max +1.0 pt, never overrides topic match!)
        if eng in pref_pools:
            score += w_ch * max(0.25, 1.0 - pref_pools.index(eng) * 0.12)
        if eng in act_engines:
            score += w_act
        if eng in LIVE_CATALOG_ENGINES:
            score += w_ready
        # Domain priors (across explainer, remotion, cpp-3d moods, PBR hints, 3d-animator look)
        in_dom_pref = eid in dom_exp or eid in dom_rem or eid in dom_pbr or (dom_look and eid == dom_look)
        if in_dom_pref:
            score += w_dom_pref
        if eng == "cpp-3d" and dom_moods and str(e.get("mood") or "").lower() in dom_moods:
            score += w_mood
        if eid in act_mods:
            score += 2.5
        # Anti-slop diversity penalties (actually enforced!)
        if eid in recent_mods or eid in recent_styles:
            score += w_repeat
        if last_engine and eng == last_engine and eng != "remotion-v9":
            score += w_same_fam
        # Mild global reuse penalty if this style/module was already used multiple times
        if mod_counts.get(eid, 0) > 0:
            score += min(-1.0, -1.5 * mod_counts[eid])

        if eng == "cpp-3d" and re.fullmatch(r"[0-9a-f]{2,4}", eid.lower()) and len(overlap) < 3:
            # Prevent short hex cpp-3d style IDs (e.g. '55d' Whip blades) from hijacking beats via 1-2 generic words
            continue
        row = (score, e, overlap[:5], sem_hits)
        scored_by_engine.setdefault(eng, []).append(row)
        all_scored.append(row)

    for eng in scored_by_engine:
        scored_by_engine[eng].sort(key=lambda x: (-x[0], -x[3], x[1]["id"]))
    all_scored.sort(key=lambda x: (-x[0], -x[3], x[1]["id"]))

    top_exp = scored_by_engine.get("explainer-video", [])[:3]
    top_cpp = scored_by_engine.get("cpp-3d", [])[:3]
    top_rem = scored_by_engine.get("remotion-v9", [])[:5]
    top_shot = scored_by_engine.get("video-shotcraft", [])[:2]
    top_deep = scored_by_engine.get("deepesh-style", [])[:2]
    top_look = scored_by_engine.get("3d-animator-look", [])[:2]
    top_pbr = scored_by_engine.get("img2threejs-pbr", [])[:2]

    # 3. Unified open competition across executable scene engines (modifiers attach as look/PBR hints!)
    exec_scored = [r for r in all_scored if r[1].get("engine") in EXECUTABLE_SCENE_ENGINES]
    best_row = exec_scored[0] if exec_scored else (all_scored[0] if all_scored else None)
    has_signal = bool(best_row and (best_row[3] >= 1 or (best_domain and best_dom_hits >= 1)))
    if best_row and has_signal:
        win_score, win_entry, win_ov, _ = best_row
        render_engine = str(win_entry.get("engine") or "remotion-v9")
        engine_style_id = str(win_entry.get("id") or "StudioHero3D")
        outside = render_engine not in pref_pools
        tag = " [OUTSIDE_CHANNEL_POOL]" if outside else ""
        dom_lbl = best_domain["domain"] if best_domain else "general"
        reason = (
            f"open-1087 winner={render_engine}/{engine_style_id} score={win_score:.1f}"
            f"{tag} domain={dom_lbl}({matched_dom_kws[:3]}) tok={win_ov[:4]} act={act}"
        )
    elif top_rem:
        win_score, win_entry, _, _ = top_rem[0]
        render_engine = "remotion-v9"
        engine_style_id = str(win_entry.get("id") or "StudioHero3D")
        outside = render_engine not in pref_pools
        reason = f"generic-bridge native remotion/{engine_style_id} score={win_score:.1f} (act={act}, ch={channel})"
    else:
        render_engine = "remotion-v9"
        engine_style_id = "StudioHero3D"
        outside = False
        reason = f"default studio fallback (act={act})"

    pbr_hints = list((best_domain or {}).get("pbrHints") or ["coating.painted-metal", "metal.steel-brushed"])
    if top_pbr and top_pbr[0][3] >= 1:
        top_pbr_id = str(top_pbr[0][1].get("id") or "")
        if top_pbr_id and top_pbr_id not in pbr_hints:
            pbr_hints = [top_pbr_id] + pbr_hints
    animator_look = (
        str(top_look[0][1].get("id") or "kit-lit")
        if (top_look and top_look[0][3] >= 1)
        else str((best_domain or {}).get("animatorLook") or "kit-lit")
    )

    top_overall = [
        {"engine": r[1]["engine"], "id": r[1]["id"], "score": round(r[0], 2), "hits": r[3]}
        for r in all_scored[:5]
    ]

    return {
        "beatIdx": beat_idx,
        "act": act,
        "domain": best_domain["domain"] if best_domain else "general",
        "matchedKeywords": matched_dom_kws[:6],
        "renderEngine": render_engine,
        "engineStyleId": engine_style_id,
        "outsideChannelPool": outside,
        "primaryTransition": str(ch_aff.get("primaryTransition") or "whip_blur"),
        "lutPreset": str(ch_aff.get("lut") or "clean_daylight"),
        "sfxCategory": str(act_prof.get("sfxCategory") or "whoosh"),
        "preferredShotSizes": list(act_prof.get("preferredShotSizes") or ["medium"]),
        "animatorLook": animator_look,
        "lookProfile": str((best_domain or {}).get("lookProfile") or "clean_science_editorial"),
        "environmentClass": str((best_domain or {}).get("environmentClass") or "interior_studio"),
        "renderingIntent": str((best_domain or {}).get("renderingIntent") or "photoreal_pbr"),
        "pbrMaterialHints": pbr_hints[:3],
        "topOverall": top_overall,
        "candidates": {
            "explainerVideo": [x[1]["id"] for x in top_exp],
            "cpp3d": [x[1]["id"] for x in top_cpp],
            "remotion": [x[1]["id"] for x in top_rem[:4]],
            "shotcraft": [x[1]["id"] for x in top_shot],
            "deepesh": [x[1]["id"] for x in top_deep],
            "animatorLook": [x[1]["id"] for x in top_look],
            "pbr": [x[1]["id"] for x in top_pbr],
        },
        "whyChosen": reason,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Test open 4-axis style decision across all 1,087 styles & 9 pools.")
    ap.add_argument("text")
    ap.add_argument("--channel", default="main")
    ap.add_argument("--act", default="ACT3_LOOP")
    ns = ap.parse_args(argv)
    res = decide_beat_style(ns.text, ns.channel, ns.act, 2, 9, [], Counter(), Counter())
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
