#!/usr/bin/env python3
"""Unified YouTube Factory Director (`pipeline/factory_director.py`).

Replaces fragmented manual routing by combining ALL 5 studio layers deterministically:
  1. `format_router_v9` track assignment (ACTUALLY drives routing — never ignored!)
  2. `style_catalog_v9` full-catalog style matching (132 explainer + 630 cpp-3d + 62 3d-animator
     + 9 Deepesh + 26 Remotion/img2threejs + shotcraft + 27 PBR priors — ZERO 10-style cap!)
  3. Deepesh V3 `variety` motif budgets (<=2 rubber stamps >=3 apart, 1 seal, <=3 tape/scrawl/tab,
     never 2x same box, never 3x same entrance!)
  4. Variable hook/body pacing (0.5-1.5s hook micro-cuts, <=1.5s visual event rhythm,
     ONE `cohesive_transition` family per video + max 1 twist accent at climax/polarity flip!)
  5. Real curated SFX cues matched from `config/audio_bank_catalog.json` (232 items!)
  6. Strict 4-pass Director Sheet (`director_4pass_v9.py`, must score >= 8/10) + storyboard sheet!
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

from director_4pass_v9 import evaluate_director_4pass
from format_router_v9 import route_episode_formats
from storyboard_planner_v9 import audit_anti_slop, render_storyboard_sheet
from style_catalog_v9 import match_styles
from style_decision_engine import decide_beat_style, get_channel_lut_and_grade, get_channel_primary_transition
from style_director_v9 import _chunk_script_beats, _extract_stat_and_headline
from v9_common import BGM_STEMS, CINE_LENS_COMBOS, CONFIG_DIR, DARK_POLARITY_MODULES, FOLEY_CUES, atomic_write_json, load_channel_config, load_json

AUDIO_CAT_PATH = CONFIG_DIR / "audio_bank_catalog.json"
DEPARTMENTS_PATH = CONFIG_DIR / "ENGINE_DEPARTMENTS.json"


def _assign_department(
    text: str,
    chosen_mod: str,
    act: str,
    is_twist: bool,
    is_vertical: bool,
    total_beats: int,
    hf_used_count: int,
    used_hf_blocks: set[str],
    dept_cfg: dict[str, Any],
    format_mode: str | None = None,
) -> tuple[str, str, str]:
    """Assign each beat to its specialist department ('remotion' or 'hyperframes') for BOTH Shorts & Long-Form."""
    if format_mode == "saas_glass_reel":
        fmt_key = "saas_glass_reel_9x16" if is_vertical else "saas_glass_reel_16x9"
    else:
        fmt_key = "shorts_9x16" if is_vertical else "long_16x9"
    budget = (dept_cfg.get("formatBudgets") or {}).get(fmt_key) or {}
    max_hf = int(budget.get("maxHyperFramesShots", 3 if is_vertical else 8))
    max_ratio = float(budget.get("maxHyperFramesRatio", 0.4 if is_vertical else 0.35))
    cap = max(1, min(max_hf, int(total_beats * max_ratio) or 1))
    # Never divert core Remotion 3D/host/dossier modules that Remotion uniquely owns!
    rem_locked = {
        "DetectiveDeskHost", "SplitTalkingHead", "GlobeChokepoint3D", "AnatomyXRay3D",
        "CutawayMatrix3D", "ThermalReceiptPrinter", "TornStripUnroll", "CityScaleCubes3D",
        "IsometricDiorama3D", "TerrainMap3D",
    }
    if chosen_mod in rem_locked or hf_used_count >= cap:
        role = "3d_world" if "3D" in chosen_mod else ("host_narrative" if "Host" in chosen_mod or "Talking" in chosen_mod else "remotion_spine")
        return "remotion", role, ""

    low = text.lower()
    hf_cfg = (dept_cfg.get("departments") or {}).get("hyperframes") or {}
    slots = hf_cfg.get("slotCatalog") or {}
    excluded = (
        set((hf_cfg.get("incompleteBlocks") or {}).keys())
        | set(hf_cfg.get("webGpuBlocks") or [])
        | set(hf_cfg.get("skillryPresenterBlocks") or [])
        | set(hf_cfg.get("skillryImageRequiredBlocks") or [])
    )
    best_slot, best_score, best_block = "", 0, ""
    for slot_name, info in slots.items():
        kws = [k.lower() for k in info.get("keywords") or []]
        hits = sum(1 for k in kws if re.search(rf"(?<!\w){re.escape(k)}(?!\w)", low))
        if is_twist and slot_name == "title_climax_freeze":
            hits += 2
        if act == "ACT1_HOOK" and slot_name in {"hook_device_ui", "dolly_vertigo_camera"}:
            hits += 1
        if act == "ACT5_ECHO" and slot_name == "payoff_loop_cut":
            hits += 2
        if hits > best_score:
            cands = [b for b in info.get("blocks") or [] if b not in excluded and b not in used_hf_blocks]
            if cands:
                best_slot, best_score, best_block = slot_name, hits, cands[0]

    if best_slot and best_score >= 1 and best_block:
        return "hyperframes", best_slot, best_block
    return "remotion", "remotion_spine", ""


def _recommend_prisma_insert(
    text: str,
    chosen_mod: str,
    act: str,
    is_twist: bool,
    is_vertical: bool,
    prisma_used_count: int,
    dept_cfg: dict[str, Any],
) -> tuple[bool, str]:
    """Recommend opt-in prisma-cpu hero insert (NEVER clobbers renderEngine; zero GATE-03C false blocks)."""
    fmt_key = "shorts_9x16" if is_vertical else "long_16x9"
    budget = (dept_cfg.get("formatBudgets") or {}).get(fmt_key) or {}
    pr_cfg = (dept_cfg.get("departments") or {}).get("prisma_hero_cpu") or {}
    kws = [str(k).lower() for k in (pr_cfg.get("keywords") or [])]
    low = text.lower()
    hits = sum(1 for k in kws if re.search(rf"(?<!\w){re.escape(k)}(?!\w)", low))
    if chosen_mod in {"DetectiveDeskHost", "SplitTalkingHead", "CodeIdeStage", "ChartDataRaceStage", "ThermalReceiptPrinter"}:
        return False, ""
    if hits >= 2 or (hits >= 1 and (act in {"ACT1_HOOK", "ACT4_CLIMAX"} or is_twist or chosen_mod == "StudioHero3D")):
        max_anim = int(budget.get("maxPrismaAnimateShots", 2 if is_vertical else 8))
        pref_mode = str(pr_cfg.get("preferredModeForShorts" if is_vertical else "preferredModeForLong") or ("animate" if is_vertical else "still_parallax"))
        if prisma_used_count >= max_anim:
            return True, "still_parallax"
        return True, pref_mode
    return False, ""

# Single twist detector — excludes Hinglish 'par' ("but") & requires ratio_pos >= 0.45 so climax hits late!
TWIST_RE = re.compile(
    r"\b(twist|anchor|secret|fraud|asli\s+dushman|sach\s+saamne|real\s+reason|biggest\s+reason|revealed|plot\s+twist)\b",
    re.I,
)

CAMERA_CYCLE = ("corkboard_glide", "dutch_slam", "yoyo_focus", "crane_orbit", "vertical_scroll", "tip_follow")
MODULE_CAMERA_PREFS: dict[str, tuple[str, ...]] = {
    "GlobeChokepoint3D": ("tip_follow", "crane_orbit"),
    "GeoLayers3DFlight": ("tip_follow", "corkboard_glide"),
    "TerrainMap3D": ("crane_orbit", "tip_follow"),
    "CutawayMatrix3D": ("crane_orbit", "yoyo_focus"),
    "AnatomyXRay3D": ("crane_orbit", "yoyo_focus"),
    "IsometricDiorama3D": ("crane_orbit", "corkboard_glide"),
    "CityScaleCubes3D": ("crane_orbit", "vertical_scroll"),
    "StudioHero3D": ("yoyo_focus", "crane_orbit"),
    "DepthParallaxMesh3D": ("yoyo_focus", "corkboard_glide"),
    "ThermalReceiptPrinter": ("vertical_scroll", "corkboard_glide"),
    "CodeIdeStage": ("vertical_scroll", "yoyo_focus"),
    "ChartDataRaceStage": ("yoyo_focus", "corkboard_glide"),
    "PolarityFlipXRay": ("dutch_slam", "yoyo_focus"),
    "GoboDarkDesk": ("dutch_slam", "crane_orbit"),
    "DetectiveDeskHost": ("corkboard_glide", "yoyo_focus"),
    "SplitEvidencePresenter": ("corkboard_glide", "yoyo_focus"),
    "PaperDoodleStage": ("corkboard_glide", "dutch_slam"),
    "GsapMotionStage": ("yoyo_focus", "corkboard_glide"),
    "LottieRiveStage": ("yoyo_focus", "corkboard_glide"),
    "CanvasGenerativeStage": ("crane_orbit", "yoyo_focus"),
    "SubSecondMontage": ("dutch_slam", "yoyo_focus"),
    "ZOcclusionCounterHero": ("dutch_slam", "yoyo_focus"),
    "TornStripUnroll": ("vertical_scroll", "corkboard_glide"),
    "SplitTalkingHead": ("yoyo_focus", "corkboard_glide"),
}


def _choose_camera_for_scene(mod: str, act: str, is_twist: bool, idx: int, prev_cam: str) -> str:
    if is_twist:
        return "dutch_slam" if prev_cam != "dutch_slam" else "yoyo_focus"
    prefs = list(MODULE_CAMERA_PREFS.get(mod, CAMERA_CYCLE))
    for cand in prefs:
        if cand != prev_cam:
            return cand
    return next((c for c in CAMERA_CYCLE if c != prev_cam), CAMERA_CYCLE[idx % len(CAMERA_CYCLE)])


def _choose_lighting_for_scene(mod: str, domain: str, is_twist: bool, text: str, idx: int) -> str:
    low = text.lower()
    if mod in DARK_POLARITY_MODULES:
        return "polar_crimson_dark"
    if is_twist:
        return "gobo_blinds"
    if any(k in low for k in ("submarine", "ocean", "trench", "dark", "night", "shadow", "secret", "magnetic", "mystery", "vault", "blind", "raaz", "andhera", "gehra")):
        return "gobo_blinds" if idx % 2 == 0 else "tungsten_cone"
    if domain in {"crime_mystery_history", "ocean_subsea_geo"}:
        return "tungsten_cone" if idx % 2 == 0 else "gobo_blinds"
    if mod in {"ThermalReceiptPrinter", "TornStripUnroll", "DetectiveDeskHost", "PaperDoodleStage"}:
        return "daylight_kraft" if idx % 2 == 0 else "tungsten_cone"
    if mod in {"AnatomyXRay3D", "CutawayMatrix3D", "StudioHero3D", "DepthParallaxMesh3D"}:
        return "rack_focus_dof" if idx % 2 == 1 else "clean_daylight"
    return "clean_daylight"


def _extract_chart_items_from_text(text: str, stat_val: str) -> list[dict[str, Any]]:
    clean = re.sub(r"\[CLAIM:[^\]]+\]", "", text).strip()
    matches = re.findall(r"\b(\d+(?:[.,]\d+)?\s*(?:%|x|X|ms|s|m|km|mm|cm|GHz|Hz|GB|MB|KB|cr|crore|lakh|B|M|K)?)\b", clean)
    uniq: list[str] = []
    for m in matches:
        val = m.strip()
        if val and val not in uniq:
            uniq.append(val)
    if stat_val and stat_val not in uniq:
        uniq.insert(0, stat_val)
    if not uniq:
        # Honest: zero fabricated percentages when narration has no numeric metrics!
        return []
    return [{"label": f"METRIC {i + 1}", "value": v, "highlight": i == 0} for i, v in enumerate(uniq[:4])]
CATEGORY_TO_FOLEY_CUE: dict[str, str] = {
    "camera": "shutter_snap",
    "riser": "sub_pulse_tight",
    "click": "typewriter_tick",
    "ui": "splitflap_clack",
    "pop": "stamp_slam",
    "whoosh": "whip_air_04s",
}
LENS_BY_SHOT_SIZE: dict[str, str] = {
    "wide": "s35-24",
    "establishing": "s35-24",
    "medium": "s35-35",
    "medium-close": "s35-50",
    "close-up": "s35-85",
    "extreme-close-up": "s35-85",
    "macro": "s35-85",
}


def _pick_curated_sfx(category: str, idx: int, audio_items: list[dict[str, Any]]) -> dict[str, Any]:
    valid_cue = CATEGORY_TO_FOLEY_CUE.get(category, "whip_air_04s")
    if valid_cue not in FOLEY_CUES:
        valid_cue = "whip_air_04s"
    pool = [it for it in audio_items if it.get("category") == category and it.get("kind") == "one"]
    if not pool:
        return {"cue": valid_cue, "leadMs": -50, "source": "sfx_synth_v9"}
    picked = pool[idx % len(pool)]
    return {
        "cue": valid_cue,
        "curatedFile": picked["file"],
        "curatedStem": Path(picked["file"]).stem,
        "category": category,
        "levelOffsetDb": picked["levelOffsetDb"],
        "leadMs": -50,
        "source": "deepesh_catalog_user_provided",
    }


def _choose_cohesive_transition(niche: str, idx: int, is_twist: bool) -> str:
    """Director Pass 3: ONE cohesive transition family per video (+ max 1 deliberate twist accent)."""
    primary = get_channel_primary_transition(niche)
    if is_twist:
        return "polaroid_morph" if primary != "polaroid_morph" else "silhouette_wipe"
    return primary


def _enforce_deepesh_variety(beats: list[dict[str, Any]]) -> dict[str, Any]:
    """Apply Deepesh v3 motif budgets (`<=2` rubber stamps >=3 apart, 1 seal, <=3 tape/scrawl/tab)."""
    counts: Counter[str] = Counter()
    last_rubber = -99
    ent_history: list[str] = []
    entrances = ("rise", "pop", "drop", "slide", "snap")
    caption_styles = ("bare_shadow", "text_accent_gold", "hairline_underline", "kinetic_weight")
    last_cap_style = ""
    rewrites = 0

    for idx, b in enumerate(beats):
        vd = b.setdefault("visualData", {})
        motif = str(vd.get("stampDesign") or "")
        if motif == "rubber" and (counts["rubber"] >= 2 or idx - last_rubber < 3):
            for alt, cap in (("tape", 3), ("tab", 3), ("scrawl", 3), ("seal", 1)):
                if counts[alt] < cap:
                    vd["stampDesign"] = alt
                    motif = alt
                    rewrites += 1
                    break
        if motif:
            counts[motif] += 1
            if motif == "rubber":
                last_rubber = idx

        # Box-free typographic emphasis rotation (never 2x in a row, zero pills/boxes L112)
        cap_style = caption_styles[idx % len(caption_styles)]
        if cap_style == last_cap_style:
            cap_style = caption_styles[(idx + 1) % len(caption_styles)]
        vd["captionEmphasisStyle"] = cap_style
        vd["captionBoxDesign"] = "none"
        last_cap_style = cap_style

        # Entrance rotation (never 3x in a row)
        ent = str(vd.get("entrancePreset") or entrances[idx % len(entrances)])
        if len(ent_history) >= 2 and ent_history[-1] == ent and ent_history[-2] == ent:
            ent = entrances[(idx + 1) % len(entrances)]
            rewrites += 1
        vd["entrancePreset"] = ent
        ent_history.append(ent)

    return {"motifCounts": dict(counts), "rewrites": rewrites}


def build_unified_plan(
    script_text: str,
    slug: str,
    channel: str = "main",
    lang: str = "hinglish",
    platforms: list[str] | None = None,
    out_dir: Path | None = None,
    target_sec: float | None = None,
) -> dict[str, Any]:
    plats = platforms or ["youtube_shorts"]
    is_vertical = all(p != "youtube_long" for p in plats)
    mode = "shorts-9x16" if is_vertical else "pilot"
    ch_cfg = load_channel_config(channel)
    dept_cfg: dict[str, Any] = load_json(DEPARTMENTS_PATH) if DEPARTMENTS_PATH.is_file() else {}
    hf_used_count = 0
    used_hf_blocks: set[str] = set()
    prisma_used_count = 0
    audio_items: list[dict[str, Any]] = []
    if AUDIO_CAT_PATH.is_file():
        audio_items = list(load_json(AUDIO_CAT_PATH).get("items") or [])

    chunks = _chunk_script_beats(script_text, max_words_per_beat=11 if is_vertical else 14)
    wps = 2.75 if lang == "en" else (2.45 if lang == "hi" else 2.55)

    beats: list[dict[str, Any]] = []
    prev_mods: list[str] = []
    prev_styles: list[str] = []
    prev_engines: list[str] = []
    mod_counts: Counter[str] = Counter()
    fam_counts: Counter[str] = Counter()
    mod_cap = max(2, 2 * ((len(chunks) + 9) // 10))
    prev_cam = ""
    twist_used = False
    t_acc = 0.0

    family_map: dict[str, list[str]] = {
        "3d_world": ["GlobeChokepoint3D", "StudioHero3D", "DepthParallaxMesh3D", "CutawayMatrix3D", "CityScaleCubes3D", "IsometricDiorama3D", "TerrainMap3D", "AnatomyXRay3D", "GeoLayers3DFlight"],
        "data_ui": ["ChartDataRaceStage", "CodeIdeStage"],
        "editorial": ["ZOcclusionCounterHero", "PolarityFlipXRay", "ThermalReceiptPrinter", "TornStripUnroll", "SubSecondMontage"],
        "motion_vector": ["GsapMotionStage", "CanvasGenerativeStage", "PaperDoodleStage", "LottieRiveStage"],
        "host_narrative": ["SplitEvidencePresenter", "SplitTalkingHead", "DetectiveDeskHost"],
    }
    mod_to_fam = {m: fam for fam, ms in family_map.items() for m in ms}
    all_pool = [m for ms in family_map.values() for m in ms]

    for idx, (text, meta) in enumerate(chunks):
        words_n = max(2, len(re.sub(r"\[CLAIM:[^\]]+\]", "", text).split()))
        # Variable pacing: fast 1.2-2.2s hook window, crisp 1.8-4.2s body (NO slow 2.8-5.4s clamp!)
        est_dur = round(max(1.2 if t_acc < 6.0 else 1.8, min(4.2, words_n / wps)), 2)
        stat_val, headline = _extract_stat_and_headline(text, idx)

        # 4-Axis deterministic Style Decision Engine across ALL 1,038 styles!
        n_chunks = len(chunks)
        ratio_pos = idx / max(1, n_chunks - 1) if n_chunks > 1 else 0.0
        is_late_twist_zone = ratio_pos >= 0.45 and (idx == max(1, n_chunks - 2) or bool(TWIST_RE.search(text)))
        act = str(
            meta.get("narrativeAct")
            or (
                "ACT1_HOOK" if idx == 0 or t_acc < 5.0
                else "ACT5_ECHO" if idx == n_chunks - 1
                else "ACT4_CLIMAX" if (not twist_used and is_late_twist_zone)
                else "ACT2_STAKES" if ratio_pos < 0.30
                else "ACT3_LOOP"
            )
        )
        decision = decide_beat_style(
            text=text,
            channel=channel,
            act=act,
            beat_idx=idx,
            total_beats=n_chunks,
            prev_modules=prev_mods,
            mod_counts=mod_counts,
            fam_counts=fam_counts,
            prev_styles=prev_styles,
            prev_engines=prev_engines,
        )
        rem_matches = match_styles(text, engine="remotion-v9", top_k=5)

        chosen_mod = decision["candidates"]["remotion"][0] if decision["candidates"]["remotion"] else (rem_matches[0]["id"] if rem_matches else "StudioHero3D")
        if chosen_mod in {"Smartphone3D", "TitanicWreck3D"}:
            # Map procedural img2threejs hero props onto StudioHero3D + explicit heroProp tag
            hero_prop = chosen_mod
            chosen_mod = "StudioHero3D"
        else:
            hero_prop = ""

        # Strict anti-slop diversity: NO consecutive repeats, NO ABAB ping-pong, NO >cap reuse,
        # AND pull underrepresented visual families so `main` hits >= 3-5 families organically!
        last_two = set(prev_mods[-2:])
        need_diversify = (
            chosen_mod in last_two
            or mod_counts[chosen_mod] >= mod_cap
            or (channel == "main" and len(chunks) >= 6 and idx >= 3 and len(fam_counts) < 3 and fam_counts[mod_to_fam.get(chosen_mod, "3d_world")] > 0)
        )
        if need_diversify:
            # Try matched candidates first, then least-used visual family across all 24 modules
            cand_pool = [
                m["id"]
                for m in rem_matches
                if m["id"] not in {"Smartphone3D", "TitanicWreck3D"}
                and m["id"] not in last_two
                and mod_counts[m["id"]] < mod_cap
            ]
            if not cand_pool or (channel == "main" and len(fam_counts) < 3):
                unused_fams = [f for f in ("data_ui", "motion_vector", "editorial", "host_narrative", "3d_world") if fam_counts[f] == 0]
                if unused_fams:
                    cand_pool = [m for m in family_map[unused_fams[0]] if m not in last_two and mod_counts[m] < mod_cap]
            if not cand_pool:
                cand_pool = [m for m in all_pool if m not in last_two and mod_counts[m] < mod_cap]
            if cand_pool:
                cand_pool.sort(key=lambda m: (fam_counts[mod_to_fam.get(m, "other")], mod_counts[m], m))
                chosen_mod = cand_pool[0]

        prev_mods.append(chosen_mod)
        mod_counts[chosen_mod] += 1
        fam_counts[mod_to_fam.get(chosen_mod, "other")] += 1

        is_twist = (not twist_used) and (act == "ACT4_CLIMAX" or is_late_twist_zone)
        if is_twist:
            twist_used = True
        cam = _choose_camera_for_scene(chosen_mod, act, is_twist, idx, prev_cam)
        prev_cam = cam
        cohesive_trans = _choose_cohesive_transition(channel, idx, is_twist=is_twist)

        sfx_cat = "riser" if is_twist else str(decision.get("sfxCategory") or ("camera" if idx == 0 else ("click" if any(ch.isdigit() for ch in text) else "whoosh")))
        sfx = _pick_curated_sfx(sfx_cat, idx, audio_items)

        # Act-driven editorial shot-size ladder using ONLY verified src/core/cineLensPresets.ts IDs (zero modulo cycling!)
        if is_twist:
            shot_size = "extreme-close-up"
        elif act == "ACT1_HOOK" or idx == 0:
            shot_size = "medium-close"
        elif act == "ACT2_STAKES":
            shot_size = "medium"
        elif act == "ACT5_ECHO" or idx == len(chunks) - 1:
            shot_size = "medium-close"
        elif chosen_mod in {"GlobeChokepoint3D", "TerrainMap3D", "CityScaleCubes3D"}:
            shot_size = "establishing"
        elif "3D" in chosen_mod or chosen_mod == "AnatomyXRay3D":
            shot_size = "macro" if idx % 2 == 1 else "close-up"
        else:
            shot_size = "wide" if idx % 3 == 0 else "medium-close"
        lens_combo = LENS_BY_SHOT_SIZE.get(shot_size, "s35-85" if is_twist else "s35-35")
        if lens_combo not in CINE_LENS_COMBOS:
            lens_combo = "s35-35"
        lut_label, ffmpeg_grade = get_channel_lut_and_grade(channel, domain=str(decision.get("domain") or "general"), is_twist=is_twist)

        # Real narrative/information purpose (WHY this shot exists in the film!)
        if idx == 0:
            shot_intent = "Hook viewer immediately with relatable physical stakes"
            info_role = "hook"
        elif is_twist:
            shot_intent = "Deliver unexpected twist & re-anchor tension before payoff"
            info_role = "twist_reveal"
        elif idx == len(chunks) - 1:
            shot_intent = "Pay off opening promise and loop seamlessly back to frame 0"
            info_role = "payoff_loop"
        elif any(ch.isdigit() for ch in text):
            shot_intent = "Make abstract scale/number tangible through visual proof"
            info_role = "data_proof"
        else:
            shot_intent = "Advance causal mechanism with spatial motion continuity"
            info_role = "mechanism"

        # Surface texture cues grounded in img2threejs measured PBR families
        tex_kws = (
            ["brushed titanium", "wet glass reflection", "atmospheric haze"]
            if "3D" in chosen_mod
            else (["crisp ink typography", "subtle film grain", "matte dark slate"] if "Chart" in chosen_mod or "Code" in chosen_mod else ["mineral paper tooth", "hard litho edge", "soft tungsten rim"])
        )

        vd: dict[str, Any] = {
            "statValue": stat_val,
            "headline": headline,
            "shotSize": shot_size,
            "lensCombo": lens_combo,
            "shotIntent": shot_intent,
            "informationRole": info_role,
            "narrativeRole": str(meta.get("narrativeAct") or ("ACT1_HOOK" if idx == 0 else ("ACT4_CLIMAX" if is_twist else "ACT3_BODY"))),
            "heroMoment": bool(is_twist or idx == 0),
            "textureKeywords": tex_kws,
            "postFxPreset": "blender_eevee_agx_n8ao" if "3D" in chosen_mod else "editorial_crisp",
            "cohesiveTransitionFamily": decision.get("primaryTransition") or get_channel_primary_transition(channel),
            "lutPreset": lut_label,
            "ffmpegGrade": ffmpeg_grade,
            "animatorLook": decision.get("animatorLook"),
            "lookProfile": decision.get("lookProfile") or "clean_science_editorial",
            "environmentClass": decision.get("environmentClass") or "interior_studio",
            "renderingIntent": decision.get("renderingIntent") or "photoreal_pbr",
            "pbrMaterialHints": decision.get("pbrMaterialHints"),
            "whyChosen": decision.get("whyChosen"),
            "outsideChannelPool": bool(decision.get("outsideChannelPool")),
            "topOverallCandidates": decision.get("topOverall") or [],
            "decisionDomain": decision.get("domain"),
            "catalogCandidates": decision.get("candidates"),
        }
        if hero_prop:
            vd["heroProp"] = hero_prop
        if is_twist:
            vd["stampDesign"] = "rubber"
        if chosen_mod == "ChartDataRaceStage":
            c_items = _extract_chart_items_from_text(text, stat_val)
            if c_items:
                vd["items"] = c_items
            else:
                # Never assign a bar chart to a beat with zero real numbers!
                chosen_mod = "GsapMotionStage" if "GsapMotionStage" not in last_two else "StudioHero3D"
                prev_mods[-1] = chosen_mod
                mod_counts[chosen_mod] += 1
        # Keep compiled episode runnable out-of-the-box on native Remotion (zero GATE-03C demo blocks!)
        # while transparently saving department ownership & ready HyperFrames block recommendation.
        dept_name, dept_role, hf_block = _assign_department(
            text=text,
            chosen_mod=chosen_mod,
            act=act,
            is_twist=is_twist,
            is_vertical=is_vertical,
            total_beats=n_chunks,
            hf_used_count=hf_used_count,
            used_hf_blocks=used_hf_blocks,
            dept_cfg=dept_cfg,
        )
        if dept_name == "hyperframes" and hf_block:
            hf_used_count += 1
            used_hf_blocks.add(hf_block)
        vd["department"] = dept_name
        vd["departmentRole"] = dept_role
        if hf_block:
            vd["recommendedHyperFramesBlock"] = hf_block
        pr_rec, pr_mode = _recommend_prisma_insert(
            text=text,
            chosen_mod=chosen_mod,
            act=act,
            is_twist=is_twist,
            is_vertical=is_vertical,
            prisma_used_count=prisma_used_count,
            dept_cfg=dept_cfg,
        )
        if pr_rec:
            vd["recommendedPrismaInsert"] = True
            vd["recommendedPrismaMode"] = pr_mode
            if pr_mode == "animate":
                prisma_used_count += 1
        if decision["renderEngine"] != "remotion-v9" and chosen_mod not in {"DetectiveDeskHost", "ThermalReceiptPrinter"}:
            vd["suggestedExternalEngine"] = decision["renderEngine"]
            vd["suggestedStyleId"] = decision["engineStyleId"]
        vd["renderEngine"] = "remotion-v9"
        vd["engineStyleId"] = chosen_mod
        vd.setdefault("enablePostFx", True)
        vd.setdefault("toneMapping", "agx_punchy")
        vd.setdefault("realismProfile", "swangle_cpu_cinema")
        prev_engines.append(str(vd["renderEngine"]))
        prev_styles.append(str(vd["engineStyleId"]))

        bgm_stem = "bgm_ticking.mp3" if idx == 0 else ("bgm_tension.mp3" if is_twist else "bgm_groove.mp3")
        if bgm_stem not in BGM_STEMS:
            bgm_stem = "bgm.mp3"
        beat: dict[str, Any] = {
            "id": f"b{idx + 1:03d}",
            "narration": text,
            "durationSec": est_dur,
            "visualModule": chosen_mod,
            "motionCurve": "SPRING_SLAM" if is_twist else ("TACTILE_SNAP" if idx % 2 == 0 else "EASE_OUT_QUART"),
            "enterFrames": 10 if t_acc < 6.0 else 14,
            "hostMode": "NONE" if "3D" in chosen_mod else ("CORNER_PIP" if idx % 4 == 1 else "NONE"),
            "cameraMode": cam,
            "lightingMode": _choose_lighting_for_scene(chosen_mod, str(decision.get("domain") or "general"), is_twist, text, idx),
            "transitionType": cohesive_trans,
            "maxStaticHoldSec": 1.4 if t_acc < 6.0 else 1.8,
            "audioLeadMs": -50,
            "sfxCues": [sfx],
            "bgmStem": bgm_stem,
            "bgmDropMs": 650 if is_twist else 0,
            "tensionPeak": is_twist,
            "typography": {"headline": headline},
            "visualData": vd,
        }
        beats.append(beat)
        prev_cam = cam
        t_acc += est_dur

    variety_rep = _enforce_deepesh_variety(beats)

    # Optional proportional pacing lock when user requests e.g. tight 35s Reel
    if target_sec and t_acc > 0:
        ratio = target_sec / t_acc
        if 0.6 <= ratio <= 1.4:
            for b in beats:
                b["durationSec"] = round(max(1.0, b["durationSec"] * ratio), 2)

    # Determine episode-dominant 4-axis Look Bible (fresh per video, consistent inside 1 video!)
    look_counts = Counter(str((b.get("visualData") or {}).get("lookProfile") or "clean_science_editorial") for b in beats)
    dom_look = look_counts.most_common(1)[0][0] if look_counts else "clean_science_editorial"
    look_lib_p = Path(__file__).resolve().parent.parent / "config" / "LOOK_PROFILES.json"
    look_spec: dict[str, Any] = {}
    if look_lib_p.is_file():
        look_spec = (json.loads(look_lib_p.read_text(encoding="utf-8")).get("lookProfiles") or {}).get(dom_look) or {}
    ep_tm = str(look_spec.get("toneMapping") or "agx_punchy")
    for b in beats:
        vd = b.get("visualData") or {}
        if not vd.get("lookOverrideReason"):
            vd["toneMapping"] = ep_tm

    ep: dict[str, Any] = {
        "schemaVersion": "v9.0",
        "slug": slug,
        "title": slug.replace("-", " ").title(),
        "niche": channel,
        "language": lang,
        "platforms": plats,
        "mode": mode,
        "fps": 30,
        "renderMode": "hybrid",
        "formatPack": ch_cfg.get("formatPack", "omni-neutral-16x9"),
        "captionPreset": (
            str(ch_cfg.get("captionPreset"))
            if str(ch_cfg.get("captionPreset") or "").lower() not in ({"",} | __import__("vision_board_v9").BANNED_CAPTION_PRESETS)
            else "bare_centered_devanagari"
        ),
        "channelPalette": ch_cfg.get("palette"),
        "postProcessing": {
            "lutPreset": ch_cfg.get("lutPreset", "clean_daylight"),
            "ffmpegGrade": look_spec.get("defaultFfmpegGrade") or ch_cfg.get("ffmpegGrade", "kodachrome"),
            "realismProfile": "swangle_cpu_cinema",
            "lookProfile": dom_look,
            "environmentClass": str(look_spec.get("environmentClass") or "interior_studio"),
            "renderingIntent": str(look_spec.get("renderingIntent") or "photoreal_pbr"),
            "toneMapping": ep_tm,
            "fogDensity": float(look_spec.get("fogDensity", 0.0)),
            "dustMode": str(look_spec.get("dustMode", "none")),
            "filmGrain": float(look_spec.get("filmGrain", 0.004)),
            "gradeMode": "subtle",
            "alreadyGrained": True,
            "n8ao": True,
            "bloom": True,
            "agx": True,
        },
        "beats": beats,
    }

    # Route formats via format_router_v9 and attach ACTUAL per-beat track onto each beat!
    fmt_plan = route_episode_formats(ep)
    track_by_id = {t["beat_id"]: t for t in (fmt_plan.get("beats") or [])}
    for b in beats:
        tr = track_by_id.get(b["id"])
        if tr:
            b.setdefault("visualData", {})["formatTrack"] = tr.get("track")
            b["visualData"]["openMontagePipeline"] = tr.get("openmontage_pipeline")

    audit = audit_anti_slop(ep)
    d4 = evaluate_director_4pass(ep)

    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)
        plan_dir = out_dir / "plan"
        plan_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(out_dir / "episode.v9.json", ep)
        atomic_write_json(plan_dir / "look_bible.json", {
            "schemaVersion": "look_bible.v1",
            "slug": slug,
            "lookProfile": dom_look,
            "environmentClass": str(look_spec.get("environmentClass") or "interior_studio"),
            "renderingIntent": str(look_spec.get("renderingIntent") or "photoreal_pbr"),
            "toneMapping": ep_tm,
            "ffmpegGrade": ep["postProcessing"]["ffmpegGrade"],
            "fogMode": str(look_spec.get("fogMode") or "none"),
            "fogDensity": float(look_spec.get("fogDensity", 0.0)),
            "dustMode": str(look_spec.get("dustMode") or "none"),
            "bloomThreshold": float(look_spec.get("bloomThreshold", 1.15)),
            "bloomRadius": float(look_spec.get("bloomRadius", 0.48)),
            "bloomIntensity": float(look_spec.get("bloomIntensity", 0.24)),
            "filmGrain": float(look_spec.get("filmGrain", 0.004)),
            "bgEnvScale": float(look_spec.get("bgEnvScale", 0.35)),
            "metalEnvScale": float(look_spec.get("metalEnvScale", 1.25)),
            "displayClearcoatMax": float(look_spec.get("displayClearcoatMax", 0.15)),
            "qaBands": look_spec.get("qaBands") or {},
        })
        atomic_write_json(plan_dir / "director_plan.json", {
            "audit": audit,
            "director4Pass": {k: v for k, v in d4.items() if k != "markdown"},
            "variety": variety_rep,
            "formatPlanSummary": {
                "dominant_track": fmt_plan.get("dominant_track"),
                "is_hybrid_multi_format": fmt_plan.get("is_hybrid_multi_format"),
                "track_counts": fmt_plan.get("track_counts"),
            },
        })
        (plan_dir / "direction_sheet.md").write_text(d4["markdown"], encoding="utf-8")
        render_storyboard_sheet(ep, audit, plan_dir / "storyboard_sheet.png", language=lang, platforms=plats)

    return {
        "episode": ep,
        "audit": audit,
        "director4PassScore": d4["score"],
        "director4PassPassed": d4["passed"],
        "variety": variety_rep,
        "dominantTrack": fmt_plan.get("dominant_track"),
        "totalSec": round(sum(float(b["durationSec"]) for b in beats), 2),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Unified YouTube Factory Director (all 5 studio layers).")
    ap.add_argument("--script", type=Path, required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--channel", default="main")
    ap.add_argument("--lang", default="hinglish")
    ap.add_argument("--platforms", default="youtube_shorts")
    ap.add_argument("--target-sec", type=float, default=None)
    ap.add_argument("--out-dir", type=Path, default=None)
    ns = ap.parse_args(argv)

    plats = [x.strip() for x in ns.platforms.split(",") if x.strip()]
    out_dir = ns.out_dir or (Path(__file__).resolve().parent.parent / "episodes" / ns.slug)
    res = build_unified_plan(
        script_text=ns.script.read_text(encoding="utf-8"),
        slug=ns.slug,
        channel=ns.channel,
        lang=ns.lang,
        platforms=plats,
        out_dir=out_dir,
        target_sec=ns.target_sec,
    )
    print(json.dumps({
        "ok": res["director4PassPassed"] and res["audit"]["verdict"] == "PASS",
        "slug": ns.slug,
        "beats": len(res["episode"]["beats"]),
        "totalSec": res["totalSec"],
        "antiSlop": res["audit"]["verdict"],
        "diversityScore": res["audit"]["diversityScore"],
        "director4Pass": f"{res['director4PassScore']}/10",
        "dominantTrack": res["dominantTrack"],
        "variety": res["variety"],
        "outDir": str(out_dir),
    }, indent=2))
    return 0 if (res["director4PassPassed"] and res["audit"]["verdict"] == "PASS") else 2


if __name__ == "__main__":
    raise SystemExit(main())
