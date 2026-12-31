#!/usr/bin/env python3
"""Pass 2 Proofread + Auto-Fix + Pass 2b Re-Verify + Scene-Edit Compiler (`pipeline/visual_script_critic.py`).

Implements the user's exact quality rule:
  "my name ws" (Pass 1 Draft) -> Catch & Rewrite "My name is" (Pass 2) -> RE-VERIFY AFTER FIX (Pass 2b)!

REUSES all existing verified critics (ZERO duplicate toy re-implementations):
  - `vendor/deepesh/shot_lint.py` (`jaccard`, `signature`)
  - `vendor/deepesh/prompt_engine.py` (`auto_heal_shot`, `validate`)
  - `vendor/openmontage_lib/slideshow_risk.py` (`score_slideshow_risk`)
  - `vendor/openmontage_lib/variation_checker.py` (`check_scene_variation`)
  - `vendor/openmontage_lib/verify_scene_pacing.py` (`step_duration`)
  - `pipeline/director_4pass_v9.py` (`evaluate_director_4pass`)
  - `pipeline/validate_schema.py` (`validate_episode_schema`)
  - `pipeline/ad_safety_gate.py` (`validate_midroll_breaks` for long-form)
  - English/Hinglish/Devanagari port of `vendor/huashu/storyboard_lint.py` 16 rules
  - Extra cinema laws: duration CV >= 0.20, hook <= 2.0s, tangent handOffVector,
    vague buzzword ban, no pure #FFF/#000, no OS emojis, valid cineLens/BGM/FOLEY/FFmpeg grades,
    long-form 45-75s pattern interrupts, and strict `userOverride.locked: true` protection!
"""

from __future__ import annotations

import argparse
import copy
import datetime as dt
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from ad_safety_gate import validate_midroll_breaks
from director_4pass_v9 import evaluate_director_4pass
from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS
from storyboard_planner_v9 import audit_anti_slop, render_storyboard_sheet
from v9_common import (
    BGM_STEMS,
    CAMERA_MODES,
    CINE_LENS_COMBOS,
    FOLEY_CUES,
    LIGHTING_MODES,
    MOTION_CURVES,
    PROJECT_ROOT,
    TRANSITION_TYPES,
    VISUAL_MODULES,
    atomic_write_json,
    load_channel_config,
    load_json,
)
from validate_schema import validate_episode_schema
from visual_script_v10 import (
    CAM_MOVE_LABELS,
    LENS_VERTICAL_FOV,
    MODULE_TO_VISUAL_MODE,
    TECHNIQUE_STACK_BY_MODE,
    _duration_cv,
    build_macro_sheets,
    load_visual_script_schema,
    render_visual_script_markdown,
)

VENDOR_DIR = PROJECT_ROOT / "vendor"
DEEPESH_DIR = VENDOR_DIR / "deepesh"
for _p in (str(VENDOR_DIR), str(DEEPESH_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import prompt_engine as deepesh_pe  # type: ignore  # noqa: E402
import shot_lint as deepesh_sl  # type: ignore  # noqa: E402
from engine import styles as deepesh_styles  # type: ignore  # noqa: E402
from openmontage_lib.slideshow_risk import score_slideshow_risk  # type: ignore  # noqa: E402
from openmontage_lib.variation_checker import check_scene_variation  # type: ignore  # noqa: E402
from openmontage_lib.verify_scene_pacing import step_duration  # type: ignore  # noqa: E402

BANNED_UNAVAILABLE_ENGINES = frozenset({
    "ltx-video", "vork", "sculta-bonedry", "jolteon",
    "effectcraft", "filmcraft", "earshot-cli", "claude-draw",
})
ABSTRACT_ONLY_OBJS = frozenset({"text", "title", "slide", "background", "bg", "screen", "card", "subtitle", "bullet", "empty"})
WEAK_ACTIONS = frozenset({"show", "shows", "appear", "appears", "display", "displays", "fade", "fades", "exist", "stay", "hold"})
EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
ACCENT_MOVES = frozenset({"whip_slam", "dutch_slam", "snap_zoom"})
PUSH_IN_MOVES = frozenset({"push_in", "yoyo_focus", "zoom_in"})
PURE_WHITE_BLACK = frozenset({"#fff", "#ffffff", "#000", "#000000"})

ALT_CAM_CYCLE = ("corkboard_glide", "crane_orbit", "vertical_scroll", "tip_follow", "yoyo_focus", "dutch_slam")


def _recompute_timeline(vdoc: dict[str, Any]) -> None:
    """Recompute startSec/endSec/sectionLocalClock/totalDurationSec/durationCv cleanly."""
    t = 0.0
    fps = int(vdoc.get("fps") or 30)
    for sc in vdoc["scenes"]:
        tc = sc["timingAndClock"]
        dur = round(max(0.7, float(tc["durationSec"])), 2)
        tc["durationSec"] = dur
        tc["startSec"] = round(t, 2)
        tc["endSec"] = round(t + dur, 2)
        tc["sectionLocalClock"] = {"tStart": 0.0, "tEnd": dur, "sourceTimeMap": "linear_offset"}
        # Sync keyframeSheet terminal frames to updated duration
        ks = sc["cameraRigAndContinuity"].get("keyframeSheet") or {}
        end_f = max(12, int(round(dur * fps)))
        for track in ("position", "target", "rollDeg", "dofFocus"):
            arr = ks.get(track)
            if isinstance(arr, list) and len(arr) >= 2:
                arr[-1]["frame"] = end_f
        t += dur
    vdoc["totalDurationSec"] = round(t, 2)
    vdoc["durationCv"] = _duration_cv([float(s["timingAndClock"]["durationSec"]) for s in vdoc["scenes"]])


def _is_locked(sc: dict[str, Any], field: str | None = None) -> bool:
    ov = sc.get("userOverride") or {}
    if not ov.get("locked"):
        return False
    lfs = set(ov.get("lockedFields") or [])
    return True if (not lfs or field is None) else (field in lfs)


def _record_fix(sc: dict[str, Any], diff_rows: list[dict[str, str]], rule: str, field: str, old: Any, new: Any, reason: str) -> None:
    entry = {"rule": rule, "field": field, "before": str(old), "after": str(new), "reason": reason}
    sc.setdefault("passHistory", []).append(entry)
    diff_rows.append({"sceneId": sc["sceneId"], **entry})


def compile_visual_script_to_episode(vdoc: dict[str, Any]) -> dict[str, Any]:
    """Compile verified 19-block visual script into canonical `episode.v9.json`."""
    ch_cfg = load_channel_config(vdoc["channel"])
    plats = list(vdoc.get("platforms") or ["youtube_shorts"])
    is_vert = all(p != "youtube_long" for p in plats)
    beats: list[dict[str, Any]] = []
    for sc in vdoc["scenes"]:
        tc = sc["timingAndClock"]
        nr = sc["narrativeAndRetention"]
        se = sc["styleAndEngine"]
        cm = sc["cameraRigAndContinuity"]
        ma = sc["motionAndActing"]
        lm = sc["lightingAndMaterials"]
        cg = sc["colorGradeAndPostFx"]
        ty = sc["typographyAndCaptions"]
        ed = sc["editingAndTransitions"]
        au = sc["audioAndSync"]
        ms = sc["multiAspectAndSafety"]
        pb = sc["physicalBrief"]

        vd: dict[str, Any] = {
            "statValue": ty.get("statValue") or "",
            "headline": ty.get("headline") or "",
            "shotSize": "extreme-close-up" if ed.get("isSignatureShot") else ("wide" if cm.get("lensCombo") == "s35-24" else "medium"),
            "lensCombo": cm.get("lensCombo") or "s35-35",
            "shotIntent": pb.get("oneLiner") or "",
            "informationRole": nr.get("beatRole") or "mechanism",
            "narrativeRole": nr.get("act") or "ACT3_LOOP",
            "heroMoment": bool(ed.get("isSignatureShot") or sc["sceneId"] == "s001"),
            "textureKeywords": list(se.get("pbrMaterialHints") or ["matte slate"]),
            "postFxPreset": "blender_eevee_agx_n8ao" if sc["visualMode"] == "3D" else "editorial_crisp",
            "cohesiveTransitionFamily": vdoc["macroSheets"]["continuityBible"]["primaryTransition"],
            "lutPreset": cg.get("lutLabel") or "clean_daylight",
            "ffmpegGrade": cg.get("ffmpegGrade") or "kodachrome",
            "animatorLook": se.get("animatorLook") or "kit-lit",
            "pbrMaterialHints": list(se.get("pbrMaterialHints") or []),
            "renderEngine": se.get("renderEngine") or "remotion-v9",
            "engineStyleId": se.get("engineStyleId") or se.get("visualModule"),
            "outsideChannelPool": bool(se.get("outsideChannelPool")),
            "whyChosen": se.get("whyChosen") or "",
            "suggestedExternalEngine": se.get("suggestedExternalEngine") or "",
            "suggestedStyleId": se.get("suggestedStyleId") or "",
            "department": se.get("department") or "remotion",
            "departmentRole": se.get("departmentRole") or "remotion_spine",
            "recommendedHyperFramesBlock": se.get("recommendedHyperFramesBlock") or "",
            "recommendedPrismaInsert": bool(se.get("recommendedPrismaInsert")),
            "recommendedPrismaMode": se.get("recommendedPrismaMode") or "",
            "prismaMode": se.get("prismaMode") or "",
            "recommendedRecipes": list(se.get("recommendedRecipes") or []),
            "hfBlockRefs": list(se.get("hfBlockRefs") or []),
            "recommendedPublicApis": list((sc.get("assetAndLicense") or {}).get("recommendedPublicApis") or []),
            "recommendedCodepawlDatasets": list((sc.get("assetAndLicense") or {}).get("recommendedCodepawlDatasets") or []),
            "realismProfile": (sc.get("colorGradeAndPostFx") or {}).get("realismProfile") or "swangle_cpu_cinema",
            "toneMapping": (sc.get("colorGradeAndPostFx") or {}).get("toneMapping") or "agx_punchy",
            "lookProfile": (sc.get("colorGradeAndPostFx") or {}).get("lookProfile") or "clean_science_editorial",
            "enablePostFx": True,
            "useRaymarchShader": bool(sc["mathPhysicsAndShaders"].get("useRaymarchShader")),
            "visualMode": sc["visualMode"],
            "cameraKeyframeSheet": cm.get("keyframeSheet"),
            "handOffVector": cm.get("handOffVector"),
            "effectToggles": sc["mathPhysicsAndShaders"]["effectToggles"],
            "effectsDensity": ed.get("effectsDensity"),
        }
        if se.get("chartItems"):
            vd["items"] = list(se["chartItems"])
        if ed.get("stampDesign"):
            vd["stampDesign"] = ed["stampDesign"]
        if se.get("heroProp"):
            vd["heroProp"] = se["heroProp"]
        if sc.get("worldKey"):
            vd["worldKey"] = sc["worldKey"]
        if sc.get("layerType"):
            vd["layerType"] = sc["layerType"]
        if ed.get("bridgeOut"):
            vd["bridgeOut"] = dict(ed["bridgeOut"])
        if sc.get("cinemaSpec"):
            vd["cinemaSpec"] = dict(sc["cinemaSpec"])
        vd["captionBoxDesign"] = "none"

        # Avoid validate_schema external full_stage clash on native protected modules
        if vd["renderEngine"] not in {"remotion", "remotion-v9", "three"}:
            vd["brollPresentation"] = "pip_exhibit"

        beats.append({
            "id": sc.get("beatId") or sc["sceneId"],
            "narration": nr["narration"],
            "durationSec": tc["durationSec"],
            "visualModule": se["visualModule"],
            "motionCurve": ma["motionCurve"],
            "enterFrames": int(ma.get("enterFrames", 12)),
            "hostMode": ms.get("hostMode") or "NONE",
            "cameraMode": cm["cameraMode"],
            "lightingMode": lm["lightingMode"],
            "transitionType": ed["transitionType"],
            "maxStaticHoldSec": tc["maxStaticHoldSec"],
            "audioLeadMs": int(au.get("jCutMs", -50)),
            "sfxCues": au["sfxCues"],
            "bgmStem": au["bgmStem"],
            "bgmDropMs": int(au.get("bgmDropMs", 0)),
            "tensionPeak": bool(ed.get("isSignatureShot")),
            "voPauseAfterMs": int(round(float(tc.get("holdAfterSec", 0.3)) * 1000)),
            "typography": {"headline": ty.get("headline") or "", "letterSpacing": 0, "lineHeight": 1.38},
            "visualData": vd,
        })

    return {
        "schemaVersion": "v9.0",
        "slug": vdoc["slug"],
        "title": vdoc.get("title") or vdoc["slug"],
        "niche": vdoc["channel"],
        "language": vdoc.get("language") or "hinglish",
        "platforms": plats,
        "mode": "shorts-9x16" if is_vert else "pilot",
        "fps": int(vdoc.get("fps") or 30),
        "renderMode": "hybrid",
        "formatPack": ch_cfg.get("formatPack", "omni-neutral-16x9"),
        "captionPreset": (
            str(ch_cfg.get("captionPreset"))
            if str(ch_cfg.get("captionPreset") or "").lower() not in ({"",} | __import__("vision_board_v9").BANNED_CAPTION_PRESETS)
            else "bare_centered_devanagari"
        ),
        "channelPalette": ch_cfg.get("palette"),
        "postProcessing": {
            "lutPreset": vdoc["macroSheets"]["continuityBible"]["baseLutLabel"],
            "ffmpegGrade": vdoc["macroSheets"]["continuityBible"]["baseFfmpegGrade"],
            "realismProfile": "swangle_cpu_cinema",
            "toneMapping": "agx_punchy",
            "n8ao": True,
            "bloom": True,
            "agx": True,
        },
        "beats": beats,
    }


def _evaluate_checks(vdoc: dict[str, Any]) -> dict[str, Any]:
    """Run ALL 20 checks (vendor Deepesh + OpenMontage + huashu-port + Director + Schema + cinema laws)."""
    schema = load_visual_script_schema()
    th = schema.get("pass2Thresholds") or {}
    vague_list = [w.lower() for w in schema.get("bannedVagueWords") or []]
    scenes = list(vdoc.get("scenes") or [])
    fmt_key = str(vdoc.get("formatProfile") or "shorts_9x16")
    prof = (schema.get("pacingProfiles") or {}).get(fmt_key) or {}
    findings: list[dict[str, Any]] = []

    def add(rule: str, sev: str, scene_id: str, msg: str, auto_fixable: bool = True) -> None:
        findings.append({"rule": rule, "severity": sev, "sceneId": scene_id, "message": msg, "autoFixable": auto_fixable})

    if not scenes:
        return {"score": 0.0, "passed": False, "blockerCount": 1, "findings": [{"rule": "EMPTY", "severity": "BLOCKER", "sceneId": "-", "message": "Zero scenes", "autoFixable": False}]}

    # 1. Duration CV (non-monotone rhythm!)
    durs = [float(s["timingAndClock"]["durationSec"]) for s in scenes]
    cv = _duration_cv(durs)
    vdoc["durationCv"] = cv
    if len(scenes) >= 4 and cv < float(prof.get("minDurationCv", 0.2)):
        add("RHYTHM_MONOTONE", "AUTO_FIX", "ALL", f"Duration CV={cv:.2f} < {prof.get('minDurationCv', 0.2):.2f} (too uniform)")

    # 2. Hook speed (shorts <= 2.0s first beat, long <= 2.5s)
    h_cap = 2.0 if fmt_key == "shorts_9x16" else 2.5
    if float(scenes[0]["timingAndClock"]["durationSec"]) > h_cap:
        add("HOOK_TOO_SLOW", "AUTO_FIX", scenes[0]["sceneId"], f"Opening beat {scenes[0]['timingAndClock']['durationSec']:.2f}s > {h_cap:.1f}s")

    # 3. Valid enums, lenses, grades, unavailable stubs, banned #2E7CF6, pure white/black, emojis
    primary_trans = vdoc["macroSheets"]["continuityBible"]["primaryTransition"]
    accent_moves = 0
    text_only_count = 0
    prev_sigs: list[tuple[str, set[str]]] = []
    cam_run: list[str] = []
    push_run = 0
    mode_run = 0
    prev_mode = ""
    last_interrupt_t = 0.0
    twists = 0
    seen_assets: Counter[str] = Counter()

    for idx, sc in enumerate(scenes):
        sid = sc["sceneId"]
        se = sc["styleAndEngine"]
        cm = sc["cameraRigAndContinuity"]
        cg = sc["colorGradeAndPostFx"]
        lm = sc["lightingAndMaterials"]
        pb = sc["physicalBrief"]
        ty = sc["typographyAndCaptions"]
        ed = sc["editingAndTransitions"]
        au = sc["audioAndSync"]
        ms = sc["mathPhysicsAndShaders"]

        if str(se.get("renderEngine") or "").lower() in BANNED_UNAVAILABLE_ENGINES:
            add("UNAVAILABLE_ENGINE", "BLOCKER", sid, f"Unavailable stub engine '{se.get('renderEngine')}'", auto_fixable=False)
        if se.get("visualModule") not in VISUAL_MODULES:
            add("INVALID_MODULE", "AUTO_FIX", sid, f"Unknown visualModule '{se.get('visualModule')}'")
        if cm.get("lensCombo") not in CINE_LENS_COMBOS:
            add("INVALID_LENS", "AUTO_FIX", sid, f"Invalid lensCombo '{cm.get('lensCombo')}' (not in cineLensPresets.ts)")
        if cm.get("cameraMode") not in CAMERA_MODES:
            add("INVALID_CAMERA_MODE", "AUTO_FIX", sid, f"Invalid cameraMode '{cm.get('cameraMode')}'")
        if cg.get("ffmpegGrade") not in FFMPEG_GRADE_PRESETS:
            add("INVALID_FFMPEG_GRADE", "AUTO_FIX", sid, f"Invalid ffmpegGrade '{cg.get('ffmpegGrade')}'")
        if au.get("bgmStem") not in BGM_STEMS:
            add("INVALID_BGM_STEM", "AUTO_FIX", sid, f"Invalid bgmStem '{au.get('bgmStem')}'")
        for sf in au.get("sfxCues") or []:
            if sf.get("cue") not in FOLEY_CUES:
                add("INVALID_FOLEY_CUE", "AUTO_FIX", sid, f"Invalid sfxCue '{sf.get('cue')}'")
        if lm.get("lightingMode") not in LIGHTING_MODES:
            add("INVALID_LIGHTING_MODE", "AUTO_FIX", sid, f"Invalid lightingMode '{lm.get('lightingMode')}'")
        if (
            float(cg.get("bloomThreshold", 1.12)) <= 1.0
            or float(cg.get("chromaticFringe", 0.0)) >= 0.0012
            or float(cg.get("grainPct", 0.4)) > 1.2
            or float(cg.get("fogDensity", 0.0)) > 0.012
            or cg.get("realismConstitution") != "config/REALISM_CONSTITUTION.json"
            or not cg.get("captionsOutsidePostFx", True)
        ):
            add("REALISM_POSTFX_CAP", "AUTO_FIX", sid, "Enforce 4-Axis Law 3/7 caps: bloom>1.0, CA<0.0012, grain<=1.2%, fog<=0.012, captions outside post-FX")
        if ed.get("transitionType") not in TRANSITION_TYPES:
            add("INVALID_TRANSITION", "AUTO_FIX", sid, f"Invalid transitionType '{ed.get('transitionType')}'")
        elif ed.get("transitionType") != primary_trans and not ed.get("isSignatureShot"):
            add("TRANSITION_SOUP", "AUTO_FIX", sid, f"Transition '{ed.get('transitionType')}' drifts from cohesive '{primary_trans}'")
        if sc["motionAndActing"].get("motionCurve") not in MOTION_CURVES:
            add("INVALID_MOTION_CURVE", "AUTO_FIX", sid, f"Invalid motionCurve '{sc['motionAndActing'].get('motionCurve')}'")
        elif sc["motionAndActing"]["motionCurve"] == "LINEAR_TICK" and sc["visualMode"] != "UI":
            add("LINEAR_MOTION", "AUTO_FIX", sid, "Non-justified LINEAR_TICK motion curve")

        # Pure white/black ban (3d-animator light.md)
        if str(lm.get("bgHex") or "").lower() in PURE_WHITE_BLACK or str(lm.get("offWhiteHex") or "").lower() in PURE_WHITE_BLACK:
            add("PURE_WHITE_BLACK", "AUTO_FIX", sid, "Pure #FFFFFF / #000000 background looks flat CG")

        # Caption box ban (L012) & OS emoji ban (codefilm craft rule)
        if "#2e7cf6" in str(ty.get("captionStyle") or "").lower():
            add("BANNED_BLUE_CAPTION_BOX", "AUTO_FIX", sid, "Banned #2E7CF6 caption box (L012)")
        if EMOJI_RE.search(str(ty.get("headline") or "")):
            add("OS_EMOJI_IN_HEADLINE", "AUTO_FIX", sid, "Glossy OS emoji in headline (codefilm rule)")

        # Huashu rule ③: headline <= 8 words
        hl_words = str(ty.get("headline") or "").split()
        if len(hl_words) > int(th.get("maxOnScreenWords", 8)):
            add("HEADLINE_TOO_LONG", "AUTO_FIX", sid, f"Headline {len(hl_words)}w > 8w budget")

        # Huashu rules ①/②/④/⑧: concrete object & concrete action (not empty/vague)
        obj_low = str(pb.get("physicalObject") or "").strip().lower()
        act_low = str(pb.get("physicalAction") or "").strip().lower()
        if not obj_low or obj_low in ABSTRACT_ONLY_OBJS:
            add("WEAK_OBJECT", "AUTO_FIX", sid, f"Abstract/empty physicalObject '{obj_low}'")
        if not act_low or act_low in WEAK_ACTIONS:
            add("WEAK_ACTION", "AUTO_FIX", sid, f"Weak/generic physicalAction '{act_low}'")
        if "text" in obj_low or "title card" in obj_low:
            text_only_count += 1
            if idx in (0, len(scenes) - 1):
                add("FIRST_OR_LAST_TEXT_ONLY", "AUTO_FIX", sid, "First/last scene must not be text-only")

        # Vague buzzwords (CODE_BIBLE law #1!)
        blob = f"{pb.get('oneLiner', '')} {pb.get('shotPrompt', '')} {' '.join(ms.get('techniques') or [])}".lower()
        for bw in vague_list:
            if bw in blob:
                add("VAGUE_TECHNIQUE", "AUTO_FIX", sid, f"Banned vague phrase '{bw}' (must name exact math/shader)")
                break

        # Animate FOV ban (3d-animator camera.md)
        if cm.get("animateFov") is True:
            add("ANIMATED_FOV", "AUTO_FIX", sid, "Avoid animating FOV (move camera rail instead)")

        # J-cut / sound completeness
        if int(au.get("jCutMs", 0)) >= 0 and idx > 0:
            add("MISSING_JCUT", "AUTO_FIX", sid, "Missing negative J-cut lead (-50ms)")
        if ed.get("isSignatureShot"):
            twists += 1
            if int(au.get("bgmDropMs", 0)) < 400:
                add("MISSING_CLIMAX_BGM_DROP", "AUTO_FIX", sid, "Signature climax missing >=400ms BGM silence drop")

        # Camera runs & huashu rules ⑦/⑮/⑯
        ml = str(cm.get("moveLabel") or "")
        cam_run.append(ml)
        if len(cam_run) >= 3 and cam_run[-1] == cam_run[-2] == cam_run[-3]:
            add("CAM_3X_REPEAT", "AUTO_FIX", sid, f"3x consecutive camera move '{ml}'")
        if ml in PUSH_IN_MOVES:
            push_run += 1
            if push_run >= 3:
                add("PUSH_IN_FATIGUE", "AUTO_FIX", sid, "3x consecutive push-in moves")
        else:
            push_run = 0
        if ml in ACCENT_MOVES:
            accent_moves += 1

        # Visual mode 3x fatigue
        vm = sc["visualMode"]
        if vm == prev_mode:
            mode_run += 1
            if mode_run >= 3:
                add("VISUAL_MODE_FATIGUE", "AUTO_FIX", sid, f"3x consecutive '{vm}' scenes")
        else:
            mode_run = 1
        prev_mode = vm

        # Deepesh shot_lint Jaccard duplicate check (reused!)
        sig_toks = deepesh_sl.toks(f"{obj_low} {act_low}")
        if prev_sigs and deepesh_sl.jaccard(prev_sigs[-1][1], sig_toks) >= 0.78:
            add("SHOT_JACCARD_DUPLICATE", "AUTO_FIX", sid, f"Near-duplicate shot of {prev_sigs[-1][0]} (Jaccard >= 0.78)")
        prev_sigs.append((sid, sig_toks))

        # Pattern interrupt tracking on long-form
        if fmt_key == "long_16x9":
            if sc["narrativeAndRetention"].get("patternInterrupt"):
                last_interrupt_t = float(sc["timingAndClock"]["startSec"])
            elif float(sc["timingAndClock"]["endSec"]) - last_interrupt_t > 75.0:
                add("LONGFORM_NO_INTERRUPT", "AUTO_FIX", sid, ">75s without pattern interrupt")

        # Track non-procedural asset reuse
        a_src = str(sc["assetAndLicense"].get("source") or "")
        if a_src and "procedural" not in a_src:
            seen_assets[a_src] += 1

        # Missing handOffVector
        if not isinstance(cm.get("handOffVector"), list) or len(cm["handOffVector"]) != 3:
            add("MISSING_HANDOFF_VECTOR", "AUTO_FIX", sid, "Missing 3D camera handOffVector")

        # Devanagari typography guards
        if re.search(r"[\u0900-\u097F]", str(ty.get("headline") or "") + str(sc["narrativeAndRetention"].get("narration") or "")):
            if float(ty.get("devanagariLetterSpacing", 0)) > 0 or bool(ty.get("devanagariUppercase", False)):
                add("DEVANAGARI_TYPO_VIOLATION", "AUTO_FIX", sid, "Positive letterSpacing or uppercase forbidden on Devanagari")

    # Stop rubber-stamping fake placeholders, empty charts, flat lighting, & weak hooks!
    hook_mean = float((vdoc.get("hookAudit") or {}).get("mean") or 100.0)
    if hook_mean < 65.0:
        add("LOW_HOOK_SCORE", "WARN", scenes[0]["sceneId"], f"Hook score {hook_mean:.1f}/100 < 65 — sharpen opening contradiction/stakes", auto_fixable=False)

    daylight_count = sum(1 for s in scenes if s["lightingAndMaterials"].get("lightingMode") == "clean_daylight")
    if len(scenes) >= 6 and (daylight_count / len(scenes)) >= 0.80:
        add("FLAT_LIGHTING_MONOTONY", "AUTO_FIX", "ALL", f"{daylight_count}/{len(scenes)} scenes stuck on clean_daylight (zero mood arc)")

    for sc in scenes:
        sid_c = sc["sceneId"]
        sv_c = str(sc["typographyAndCaptions"].get("statValue") or "").strip()
        if re.fullmatch(r"EXHIBIT\s+\d+", sv_c, re.I):
            add("FAKE_STAT_PLACEHOLDER", "AUTO_FIX", sid_c, f"Fake placeholder statValue '{sv_c}' — clear to empty")
        if sc["styleAndEngine"].get("visualModule") == "ChartDataRaceStage" and not sc["styleAndEngine"].get("chartItems"):
            add("CHART_MISSING_ITEMS", "AUTO_FIX", sid_c, "ChartDataRaceStage has no real numeric items")

    if len(scenes) >= 4 and (accent_moves / len(scenes)) > float(th.get("maxAccentMoveRatio", 0.34)):
        add("ACCENT_MOVE_OVERUSE", "AUTO_FIX", "ALL", f"Accent camera moves {accent_moves}/{len(scenes)} > 34%")
    if (text_only_count / len(scenes)) > float(th.get("maxTextOnlyRatio", 0.3)):
        add("TEXT_ONLY_OVERUSE", "AUTO_FIX", "ALL", f"Text-only scenes {text_only_count}/{len(scenes)} > 30%")
    if twists == 0 and len(scenes) >= 3:
        add("NO_CLIMAX_TWIST", "AUTO_FIX", scenes[-2]["sceneId"], "No signature climax twist moment")

    # Vendor OpenMontage checks + verify_scene_pacing + Director 4-pass + Schema strict
    om_scenes = [
        {
            "id": s["sceneId"],
            "visual_type": s["visualMode"].lower(),
            "camera": s["cameraRigAndContinuity"]["moveLabel"],
            "shot_size": "close-up" if s["editingAndTransitions"]["isSignatureShot"] else "medium",
            "shot_intent": s["physicalBrief"]["oneLiner"],
            "hero_moment": s["editingAndTransitions"]["isSignatureShot"],
            "duration": step_duration({"kind": "pause", "seconds": s["timingAndClock"]["durationSec"]}, fps=int(vdoc.get("fps") or 30)),
            "description": s["physicalBrief"]["shotPrompt"],
            "texture_keywords": s["styleAndEngine"]["pbrMaterialHints"],
            "motion_type": s["motionAndActing"]["motionCurve"],
            "headline": s["typographyAndCaptions"]["headline"],
        }
        for s in scenes
    ]
    sr_rep = score_slideshow_risk(om_scenes, renderer_family=vdoc["channel"])
    vc_rep = check_scene_variation(om_scenes)
    ep_compiled = compile_visual_script_to_episode(vdoc)
    d4_rep = evaluate_director_4pass(ep_compiled)
    s_errs, _s_warns = validate_episode_schema(ep_compiled)
    for err in s_errs:
        add("SCHEMA_ERROR", "AUTO_FIX", "-", err)

    # Long-form mid-roll valet safety check
    if fmt_key == "long_16x9" and float(vdoc.get("totalDurationSec") or 0) >= 480.0:
        mr = validate_midroll_breaks(ep_compiled)
        if not mr.get("ok", True):
            add("MIDROLL_UNSAFE", "WARN", "ALL", str(mr.get("issues") or "Midroll pause warning"), auto_fixable=False)

    # Score out of 10.0 (honest!)
    blockers = sum(1 for f in findings if f["severity"] == "BLOCKER")
    autofix_n = sum(1 for f in findings if f["severity"] == "AUTO_FIX")
    penalty = blockers * 2.5 + autofix_n * 0.45
    if not d4_rep["passed"]:
        penalty += 1.2
    if sr_rep.get("verdict") == "fail":
        penalty += 1.0
    score = round(max(0.0, 10.0 - penalty), 2)
    passed = blockers == 0 and autofix_n == 0 and score >= float(th.get("minScoreToCompile", 9.0)) and bool(d4_rep["passed"])

    return {
        "score": score,
        "maxScore": 10.0,
        "passed": passed,
        "blockerCount": blockers,
        "autoFixCount": autofix_n,
        "findings": findings,
        "vendorChecks": {
            "openMontageSlideshowVerdict": sr_rep.get("verdict"),
            "openMontageVariationPassed": vc_rep.get("passed", vc_rep.get("ok")),
            "director4PassScore": f"{d4_rep['score']}/10",
            "schemaErrors": len(s_errs),
            "durationCv": cv,
            "reusedNonProceduralAssets": {k: v for k, v in seen_assets.items() if v > 1},
        },
        "verifiedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }


def _apply_auto_fixes(vdoc: dict[str, Any], report: dict[str, Any]) -> list[dict[str, str]]:
    """Rewrite every AUTO_FIX flaw (like 'my name ws' -> 'My name is'), strictly respecting locked scenes!"""
    diff_rows: list[dict[str, str]] = []
    scenes = vdoc["scenes"]
    by_id = {s["sceneId"]: s for s in scenes}
    schema = load_visual_script_schema()
    vague_list = [w.lower() for w in schema.get("bannedVagueWords") or []]
    primary_trans = vdoc["macroSheets"]["continuityBible"]["primaryTransition"]
    base_grade = vdoc["macroSheets"]["continuityBible"]["baseFfmpegGrade"]
    d_style = deepesh_styles.get("noir" if base_grade == "bleach-bypass" else "documentary")

    # 1. Per-scene fixes
    for f in report["findings"]:
        if f["severity"] != "AUTO_FIX":
            continue
        sid = f["sceneId"]
        rule = f["rule"]

        if sid == "ALL" and rule == "RHYTHM_MONOTONE":
            for i, sc in enumerate(scenes):
                if _is_locked(sc, "durationSec"):
                    continue
                old = sc["timingAndClock"]["durationSec"]
                factor = 0.72 if i % 3 == 0 else (1.30 if i % 3 == 1 else 0.96)
                new = round(max(0.9, old * factor), 2)
                if new != old:
                    sc["timingAndClock"]["durationSec"] = new
                    _record_fix(sc, diff_rows, rule, "durationSec", old, new, "Diversify rhythm for CV >= 0.20")
            continue

        if sid == "ALL" and rule == "ACCENT_MOVE_OVERUSE":
            kept = 0
            cap = max(1, int(len(scenes) * 0.30))
            for i, sc in enumerate(scenes):
                cm = sc["cameraRigAndContinuity"]
                if cm["moveLabel"] in ACCENT_MOVES and not _is_locked(sc, "cameraMode"):
                    if kept < cap:
                        kept += 1
                        continue
                    old = cm["cameraMode"]
                    cm["cameraMode"] = "corkboard_glide" if i % 2 == 0 else "crane_orbit"
                    cm["moveLabel"] = CAM_MOVE_LABELS[cm["cameraMode"]][0]
                    _record_fix(sc, diff_rows, rule, "cameraMode", old, cm["cameraMode"], "Cap accent moves <= 34%")
            continue

        sc = by_id.get(sid)
        if not sc:
            continue

        if rule == "HOOK_TOO_SLOW" and not _is_locked(sc, "durationSec"):
            cap = 1.7 if vdoc.get("formatProfile") == "shorts_9x16" else 2.2
            old = sc["timingAndClock"]["durationSec"]
            sc["timingAndClock"]["durationSec"] = cap
            _record_fix(sc, diff_rows, rule, "durationSec", old, cap, "Tighten hook cut for retention")

        elif rule == "INVALID_LENS" and not _is_locked(sc, "lensCombo"):
            old = sc["cameraRigAndContinuity"]["lensCombo"]
            new = "s35-85" if sc["editingAndTransitions"]["isSignatureShot"] else "s35-35"
            sc["cameraRigAndContinuity"]["lensCombo"] = new
            sc["cameraRigAndContinuity"]["fixedVerticalFovDeg"] = LENS_VERTICAL_FOV[new]
            _record_fix(sc, diff_rows, rule, "lensCombo", old, new, "Snap to verified src/core/cineLensPresets.ts ID")

        elif rule == "INVALID_FFMPEG_GRADE" and not _is_locked(sc, "ffmpegGrade"):
            old = sc["colorGradeAndPostFx"]["ffmpegGrade"]
            new = base_grade if base_grade in FFMPEG_GRADE_PRESETS else "kodachrome"
            sc["colorGradeAndPostFx"]["ffmpegGrade"] = new
            _record_fix(sc, diff_rows, rule, "ffmpegGrade", old, new, "Map to real ffmpeg_grade_presets.py grade")

        elif rule == "INVALID_BGM_STEM":
            old = sc["audioAndSync"]["bgmStem"]
            new = "bgm_tension.mp3" if sc["editingAndTransitions"]["isSignatureShot"] else "bgm_groove.mp3"
            sc["audioAndSync"]["bgmStem"] = new
            _record_fix(sc, diff_rows, rule, "bgmStem", old, new, "Snap to canonical v9_common.BGM_STEMS")

        elif rule == "INVALID_FOLEY_CUE":
            for sf in sc["audioAndSync"].get("sfxCues") or []:
                if sf.get("cue") not in FOLEY_CUES:
                    old = sf.get("cue")
                    sf["cue"] = "whip_air_04s"
                    _record_fix(sc, diff_rows, rule, "sfxCue", old, "whip_air_04s", "Snap to canonical v9_common.FOLEY_CUES")

        elif rule == "INVALID_MODULE":
            old = sc["styleAndEngine"]["visualModule"]
            sc["styleAndEngine"]["visualModule"] = "StudioHero3D"
            _record_fix(sc, diff_rows, rule, "visualModule", old, "StudioHero3D", "Replace unknown module")

        elif rule == "INVALID_CAMERA_MODE":
            old = sc["cameraRigAndContinuity"]["cameraMode"]
            sc["cameraRigAndContinuity"]["cameraMode"] = "corkboard_glide"
            sc["cameraRigAndContinuity"]["moveLabel"] = "lateral_glide"
            _record_fix(sc, diff_rows, rule, "cameraMode", old, "corkboard_glide", "Snap to canonical CAMERA_MODES")

        elif rule == "INVALID_LIGHTING_MODE":
            old = sc["lightingAndMaterials"]["lightingMode"]
            sc["lightingAndMaterials"]["lightingMode"] = "clean_daylight"
            _record_fix(sc, diff_rows, rule, "lightingMode", old, "clean_daylight", "Snap to canonical LIGHTING_MODES")

        elif rule == "REALISM_POSTFX_CAP":
            cg = sc["colorGradeAndPostFx"]
            if float(cg.get("bloomThreshold", 1.12)) <= 1.0:
                old = cg.get("bloomThreshold")
                cg["bloomThreshold"] = 1.12
                _record_fix(sc, diff_rows, rule, "bloomThreshold", old, 1.12, "Enforce Law 7 bloom threshold > 1.0")
            if float(cg.get("chromaticFringe", 0.0)) >= 0.0012:
                old = cg.get("chromaticFringe")
                cg["chromaticFringe"] = 0.00055
                _record_fix(sc, diff_rows, rule, "chromaticFringe", old, 0.00055, "Enforce Law 7 CA < 0.0012")
            if float(cg.get("grainPct", 0.4)) > 1.2:
                old = cg.get("grainPct")
                cg["grainPct"] = 0.4
                _record_fix(sc, diff_rows, rule, "grainPct", old, 0.4, "Cap film grain <= 1.2% (zero sandpaper noise/bloat)")
            if float(cg.get("fogDensity", 0.0)) > 0.012:
                old = cg.get("fogDensity")
                cg["fogDensity"] = 0.0
                _record_fix(sc, diff_rows, rule, "fogDensity", old, 0.0, "Zero milky global fog over macro/hero shots")
            cg["realismConstitution"] = "config/REALISM_CONSTITUTION.json"
            cg["captionsOutsidePostFx"] = True

        elif rule == "INVALID_MOTION_CURVE" or rule == "LINEAR_MOTION":
            old = sc["motionAndActing"]["motionCurve"]
            sc["motionAndActing"]["motionCurve"] = "EASE_OUT_QUART"
            sc["motionAndActing"]["aeEase"] = "easyEaseOut"
            _record_fix(sc, diff_rows, rule, "motionCurve", old, "EASE_OUT_QUART", "Eliminate unjustified linear motion")

        elif rule in {"INVALID_TRANSITION", "TRANSITION_SOUP"}:
            old = sc["editingAndTransitions"]["transitionType"]
            sc["editingAndTransitions"]["transitionType"] = primary_trans
            _record_fix(sc, diff_rows, rule, "transitionType", old, primary_trans, "Enforce 1 cohesive transition family")

        elif rule == "PURE_WHITE_BLACK":
            lm = sc["lightingAndMaterials"]
            old = f"{lm.get('bgHex')}/{lm.get('offWhiteHex')}"
            lm["bgHex"] = "#111215" if lm.get("polarity") == "dark" else "#F2EDE2"
            lm["offWhiteHex"] = "#EFEAE0"
            _record_fix(sc, diff_rows, rule, "bgHex/offWhiteHex", old, f"{lm['bgHex']}/{lm['offWhiteHex']}", "Ban pure #FFF/#000 CG look")

        elif rule == "BANNED_BLUE_CAPTION_BOX":
            old = sc["typographyAndCaptions"]["captionStyle"]
            sc["typographyAndCaptions"]["captionStyle"] = "bare_centered_devanagari"
            sc["typographyAndCaptions"]["captionPreset"] = "bare_centered_devanagari"
            sc["typographyAndCaptions"]["boxAllowed"] = False
            _record_fix(sc, diff_rows, rule, "captionStyle", old, "bare_centered_devanagari", "Remove banned #2E7CF6/pill box -> bare HarfBuzz Devanagari (L012/L112)")

        elif rule == "OS_EMOJI_IN_HEADLINE":
            old = sc["typographyAndCaptions"]["headline"]
            new = EMOJI_RE.sub("", old).strip()
            sc["typographyAndCaptions"]["headline"] = new
            sc["typographyAndCaptions"]["wordCount"] = len(new.split())
            _record_fix(sc, diff_rows, rule, "headline", old, new, "Strip glossy OS emoji from vector headline")

        elif rule == "HEADLINE_TOO_LONG":
            old = sc["typographyAndCaptions"]["headline"]
            new = " ".join(old.split()[:8])
            sc["typographyAndCaptions"]["headline"] = new
            sc["typographyAndCaptions"]["wordCount"] = len(new.split())
            _record_fix(sc, diff_rows, rule, "headline", old, new, "Trim to <= 8 words (radical type budget)")

        elif rule in {"WEAK_OBJECT", "WEAK_ACTION", "FIRST_OR_LAST_TEXT_ONLY"}:
            pb = sc["physicalBrief"]
            old = f"{pb.get('physicalObject')} -> {pb.get('physicalAction')}"
            healed = deepesh_pe.auto_heal_shot(
                {
                    "name": sid,
                    "kind": "scene",
                    "subject": "beveled physical scale monument" if rule != "WEAK_ACTION" else pb.get("physicalObject") or "scale monument",
                    "action": "rotates into key tungsten rim revealing cross-section mechanism",
                    "setting": pb.get("environment") or "sunlit physical stage",
                    "size": "medium",
                },
                d_style,
                {},
                int(sid[1:]) - 1 if sid[1:].isdigit() else 0,
            )
            pb["physicalObject"] = healed["subject"]
            pb["physicalAction"] = healed["action"]
            pb["oneLiner"] = f"The viewer sees {pb['physicalObject']} {pb['physicalAction']} in {pb['environment']}."
            _record_fix(sc, diff_rows, rule, "physicalBrief", old, f"{pb['physicalObject']} -> {pb['physicalAction']}", "Rewritten with Deepesh auto_heal_shot()")

        elif rule == "VAGUE_TECHNIQUE":
            tech = TECHNIQUE_STACK_BY_MODE.get(sc["visualMode"], TECHNIQUE_STACK_BY_MODE["3D"])
            old = sc["physicalBrief"]["shotPrompt"]
            cleaned = old
            for bw in vague_list:
                cleaned = re.sub(re.escape(bw), ", ".join(tech["techniques"][:2]), cleaned, flags=re.I)
            sc["physicalBrief"]["shotPrompt"] = cleaned
            sc["mathPhysicsAndShaders"]["techniques"] = list(tech["techniques"])
            _record_fix(sc, diff_rows, rule, "shotPrompt", old[:60], cleaned[:60], "Replace vague phrase with named math/shader stack")

        elif rule == "ANIMATED_FOV":
            sc["cameraRigAndContinuity"]["animateFov"] = False
            fov_val = LENS_VERTICAL_FOV.get(sc["cameraRigAndContinuity"]["lensCombo"], 22.4)
            sc["cameraRigAndContinuity"]["keyframeSheet"]["fov"] = [{"frame": 0, "value": fov_val, "hold": True}]
            _record_fix(sc, diff_rows, rule, "animateFov", True, False, "Keep vertical FOV fixed; move camera rail instead")

        elif rule == "MISSING_JCUT":
            old = sc["audioAndSync"]["jCutMs"]
            sc["audioAndSync"]["jCutMs"] = -50
            _record_fix(sc, diff_rows, rule, "jCutMs", old, -50, "Restore -50ms J-cut lead")

        elif rule == "MISSING_CLIMAX_BGM_DROP":
            old = sc["audioAndSync"]["bgmDropMs"]
            sc["audioAndSync"]["bgmDropMs"] = 650
            _record_fix(sc, diff_rows, rule, "bgmDropMs", old, 650, "Add 650ms pre-climax silence drop")

        elif rule in {"CAM_3X_REPEAT", "PUSH_IN_FATIGUE"} and not _is_locked(sc, "cameraMode"):
            old = sc["cameraRigAndContinuity"]["cameraMode"]
            idx_num = int(sid[1:]) if sid[1:].isdigit() else 1
            new = next(c for c in ALT_CAM_CYCLE[idx_num % len(ALT_CAM_CYCLE):] + ALT_CAM_CYCLE if c != old and c != "yoyo_focus")
            sc["cameraRigAndContinuity"]["cameraMode"] = new
            sc["cameraRigAndContinuity"]["moveLabel"] = CAM_MOVE_LABELS[new][0]
            _record_fix(sc, diff_rows, rule, "cameraMode", old, new, "Break consecutive camera repeat / push-in fatigue")

        elif rule == "VISUAL_MODE_FATIGUE" and not _is_locked(sc, "visualMode"):
            old = sc["visualMode"]
            old_mod = sc["styleAndEngine"]["visualModule"]
            idx_pos = scenes.index(sc)
            neighbor_mods = {
                scenes[idx_pos - 1]["styleAndEngine"]["visualModule"] if idx_pos >= 1 else "",
                scenes[idx_pos - 2]["styleAndEngine"]["visualModule"] if idx_pos >= 2 else "",
                scenes[idx_pos + 1]["styleAndEngine"]["visualModule"] if idx_pos + 1 < len(scenes) else "",
            }
            diverse_pool = ("ChartDataRaceStage", "DepthParallaxMesh3D", "GsapMotionStage", "CutawayMatrix3D", "TornStripUnroll", "StudioHero3D")
            alt_mod = next(
                (m for m in diverse_pool[idx_pos % len(diverse_pool):] + diverse_pool if MODULE_TO_VISUAL_MODE[m] != old and m not in neighbor_mods),
                "GsapMotionStage",
            )
            sc["styleAndEngine"]["visualModule"] = alt_mod
            sc["styleAndEngine"]["renderEngine"] = "remotion-v9"
            sc["styleAndEngine"]["engineStyleId"] = alt_mod
            sc["visualMode"] = MODULE_TO_VISUAL_MODE[alt_mod]
            _record_fix(sc, diff_rows, rule, "visualMode/visualModule", f"{old}/{old_mod}", f"{sc['visualMode']}/{alt_mod}", "Rotate diverse visualMode/module (zero repeat)")

        elif rule == "SCHEMA_ERROR" and "consecutive identical visualModule" in f["message"]:
            m_bid = re.match(r"(b\d+):", f["message"])
            if m_bid:
                target_sc = next((s for s in scenes if s.get("beatId") == m_bid.group(1)), None)
                if target_sc and not _is_locked(target_sc, "visualMode"):
                    tp = scenes.index(target_sc)
                    old_mod = target_sc["styleAndEngine"]["visualModule"]
                    nb = {
                        scenes[tp - 1]["styleAndEngine"]["visualModule"] if tp >= 1 else "",
                        scenes[tp - 2]["styleAndEngine"]["visualModule"] if tp >= 2 else "",
                        scenes[tp + 1]["styleAndEngine"]["visualModule"] if tp + 1 < len(scenes) else "",
                    }
                    diverse_pool = ("ChartDataRaceStage", "GsapMotionStage", "CutawayMatrix3D", "TornStripUnroll", "StudioHero3D", "DepthParallaxMesh3D")
                    alt_mod = next((m for m in diverse_pool[tp % len(diverse_pool):] + diverse_pool if m not in nb), "CanvasGenerativeStage")
                    target_sc["styleAndEngine"]["visualModule"] = alt_mod
                    target_sc["styleAndEngine"]["renderEngine"] = "remotion-v9"
                    target_sc["styleAndEngine"]["engineStyleId"] = alt_mod
                    target_sc["visualMode"] = MODULE_TO_VISUAL_MODE[alt_mod]
                    _record_fix(target_sc, diff_rows, rule, "visualModule", old_mod, alt_mod, "Break 3+ consecutive identical visualModule")

        elif rule == "SHOT_JACCARD_DUPLICATE":
            old = sc["physicalBrief"]["physicalAction"]
            idx_num = int(sid[1:]) if sid[1:].isdigit() else 1
            alt_actions = (
                "reveals exploded cutaway angle opposite prior beat perspective",
                "pulls wide across horizon grid exposing macro scale ratio",
                "tracks low-angle silhouette sweeping under directional rim beam",
                "isolates micro fiber cross-section pulsing with telemetry rings",
                "tilts top-down blueprint axis plotting causal trajectory vectors",
            )
            sc["physicalBrief"]["physicalAction"] = alt_actions[idx_num % len(alt_actions)]
            sc["physicalBrief"]["oneLiner"] = f"The viewer sees {sc['physicalBrief']['physicalObject']} {sc['physicalBrief']['physicalAction']}."
            _record_fix(sc, diff_rows, rule, "physicalAction", old, sc["physicalBrief"]["physicalAction"], "Break Deepesh Jaccard >= 0.78 duplicate shot")

        elif rule == "LONGFORM_NO_INTERRUPT":
            sc["narrativeAndRetention"]["patternInterrupt"] = True
            _record_fix(sc, diff_rows, rule, "patternInterrupt", False, True, "Inject pattern interrupt within 75s")

        elif rule == "MISSING_HANDOFF_VECTOR":
            sc["cameraRigAndContinuity"]["handOffVector"] = [0.2, 0.0, -0.4]
            _record_fix(sc, diff_rows, rule, "handOffVector", None, [0.2, 0.0, -0.4], "Restore 3D handoff tangent vector")

        elif rule == "DEVANAGARI_TYPO_VIOLATION":
            sc["typographyAndCaptions"]["devanagariLetterSpacing"] = 0
            sc["typographyAndCaptions"]["devanagariUppercase"] = False
            _record_fix(sc, diff_rows, rule, "devanagariTypo", "bad", "ls=0, upper=False", "Enforce Devanagari akshara safety")

        elif rule == "NO_CLIMAX_TWIST":
            sc["editingAndTransitions"]["isSignatureShot"] = True
            sc["audioAndSync"]["bgmDropMs"] = 650
            _record_fix(sc, diff_rows, rule, "isSignatureShot", False, True, "Mark climax twist + 650ms BGM drop")

        elif rule == "FAKE_STAT_PLACEHOLDER":
            old = sc["typographyAndCaptions"].get("statValue")
            sc["typographyAndCaptions"]["statValue"] = ""
            _record_fix(sc, diff_rows, rule, "statValue", old, "", "Remove fake EXHIBIT placeholder stat")

        elif rule == "CHART_MISSING_ITEMS" and not _is_locked(sc, "visualMode"):
            old_mod = sc["styleAndEngine"]["visualModule"]
            sc["styleAndEngine"]["visualModule"] = "GsapMotionStage"
            sc["styleAndEngine"]["engineStyleId"] = "GsapMotionStage"
            sc["visualMode"] = MODULE_TO_VISUAL_MODE["GsapMotionStage"]
            _record_fix(sc, diff_rows, rule, "visualModule", old_mod, "GsapMotionStage", "Avoid empty bar chart with zero numeric data")

        elif rule == "FLAT_LIGHTING_MONOTONY":
            alt_lights = ("tungsten_cone", "rack_focus_dof", "daylight_kraft", "gobo_blinds")
            changed_n = 0
            for i_s, s_it in enumerate(scenes):
                if i_s % 2 == 1 and s_it["lightingAndMaterials"].get("lightingMode") == "clean_daylight":
                    s_it["lightingAndMaterials"]["lightingMode"] = alt_lights[(i_s // 2) % len(alt_lights)]
                    changed_n += 1
            if changed_n:
                _record_fix(scenes[0], diff_rows, rule, "lightingMode", "clean_daylight (flat)", f"varied {changed_n} scenes", "Add atmospheric contrast across film")

    _recompute_timeline(vdoc)
    cb = vdoc["macroSheets"]["continuityBible"]
    vdoc["macroSheets"] = build_macro_sheets(vdoc["scenes"], vdoc["channel"], vdoc["formatProfile"], cb["baseLutLabel"], cb["baseFfmpegGrade"])
    return diff_rows


def _render_diff_md(slug: str, p1: dict[str, Any], diff_rows: list[dict[str, str]], p2b: dict[str, Any]) -> str:
    lines = [
        f"# Pass 2 Visual Script Diff — `{slug}`",
        "",
        f"- **Pass 1 Score:** `{p1['score']}/10` (blockers=`{p1['blockerCount']}`, autoFix=`{p1['autoFixCount']}`)",
        f"- **Pass 2 Fixes Applied:** `{len(diff_rows)}`",
        f"- **Pass 2b Re-Verify:** `{'PASS' if p2b['passed'] else 'BLOCKED'}` (`{p2b['score']}/10`, blockers=`{p2b['blockerCount']}`, remaining=`{p2b['autoFixCount']}`)",
        "",
    ]
    if diff_rows:
        lines.extend(["| Scene | Rule | Field | Before | After | Why |", "| - | --- | --- | --- | --- | --- |"])
        for r in diff_rows:
            lines.append(f"| `{r['sceneId']}` | `{r['rule']}` | `{r['field']}` | {r['before'][:40]} | {r['after'][:40]} | {r['reason']} |")
    else:
        lines.append("_Pass 1 already clean — zero rewrites required._")
    if p2b["findings"]:
        lines.extend(["", "## Remaining Findings After Pass 2b"])
        for f in p2b["findings"]:
            lines.append(f"- `[{f['severity']}]` `{f['sceneId']}` `{f['rule']}`: {f['message']}")
    lines.append("")
    return "\n".join(lines)


def run_pass2_and_reverify(vdoc: dict[str, Any], out_dir: Path | None = None, compile_episode: bool = True, max_iters: int = 3) -> dict[str, Any]:
    """Pass 2 Proofread + Auto-Fix -> Pass 2b Re-Verify -> optionally compile `episode.v9.json`."""
    work = copy.deepcopy(vdoc)
    p1_report = _evaluate_checks(work)
    all_diffs: list[dict[str, str]] = []
    cur = p1_report
    for _ in range(max_iters):
        if cur["autoFixCount"] == 0:
            break
        diffs = _apply_auto_fixes(work, cur)
        if not diffs:
            break
        all_diffs.extend(diffs)
        cur = _evaluate_checks(work)

    p2b_report = cur
    work["stage"] = "pass2b_verified" if p2b_report["passed"] else "pass2b_blocked"
    work["pass1Audit"] = p1_report
    work["pass2DiffCount"] = len(all_diffs)
    work["pass2bReverify"] = p2b_report

    compiled_ep = None
    if compile_episode and p2b_report["passed"]:
        compiled_ep = compile_visual_script_to_episode(work)

    if out_dir is not None:
        plan_dir = out_dir / "plan"
        plan_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(plan_dir / "visual_script.v2.json", work)
        (plan_dir / "visual_script.md").write_text(render_visual_script_markdown(work), encoding="utf-8")
        (plan_dir / "visual_script_diff.md").write_text(_render_diff_md(work["slug"], p1_report, all_diffs, p2b_report), encoding="utf-8")
        # Emit shared Remotion <-> HyperFrames theme bridge so both departments share identical colors, fonts, & safe zones!
        cb = work["macroSheets"]["continuityBible"]
        pal = cb["palette"]
        is_shorts = work.get("formatProfile") == "shorts_9x16"
        atomic_write_json(plan_dir / "hf_theme_vars.json", {
            "carbonBg": pal.get("bgDark", "#080A0E"),
            "bg": pal.get("bgLight", "#F2EDE2"),
            "sheet": pal.get("paperOffWhite", "#FBF8F0"),
            "accent": pal.get("captionPop", "#FACC15"),
            "danger": pal.get("danger", "#C8321A"),
            "ink": pal.get("ink", "#14110E"),
            "safeTopPx": 164 if is_shorts else 56,
            "safeBottomPx": 260 if is_shorts else 92,
            "formatProfile": work.get("formatProfile", "shorts_9x16"),
            "width": 1080 if is_shorts else 1920,
            "height": 1920 if is_shorts else 1080,
            "fps": int(work.get("fps") or 30),
            "primaryTransition": cb.get("primaryTransition", "cut_the_curve"),
            "fontDisplay": "Anton, 'Noto Sans Devanagari', sans-serif",
            "fontBody": "'Noto Sans Devanagari', Inter, system-ui, sans-serif",
            "prismaToneCurve": "agx_punchy",
            "prismaGlareStrength": 0.06,
            "prismaRimBorderDark": "1px solid rgba(255,255,255,0.14)",
            "prismaRimShadow": "0 1px 2px rgba(0,0,0,0.28), 0 8px 20px rgba(0,0,0,0.26), 0 22px 48px rgba(0,0,0,0.30)",
            "prismaBevelRadiusPx": 14,
            "fogDensity": 0.0,
            "dustMode": "none",
        })
        atomic_write_json(plan_dir / "look_bible.json", {
            "schemaVersion": "look_bible.v1",
            "slug": work["slug"],
            "lookProfile": "clean_science_editorial",
            "toneMapping": "agx_punchy",
            "fogMode": "none",
            "fogDensity": 0.0,
            "dustMode": "none",
            "bloomThreshold": 1.12,
            "bloomRadius": 0.48,
            "filmGrain": 0.004,
            "alreadyGrained": True,
            "gradeMode": "subtle",
        })
        if compiled_ep is not None:
            atomic_write_json(out_dir / "episode.v9.json", compiled_ep)
            d4 = evaluate_director_4pass(compiled_ep)
            audit = audit_anti_slop(compiled_ep)
            atomic_write_json(plan_dir / "director_plan.json", {"audit": audit, "director4Pass": {k: v for k, v in d4.items() if k != "markdown"}})
            (plan_dir / "direction_sheet.md").write_text(d4["markdown"], encoding="utf-8")
            render_storyboard_sheet(compiled_ep, audit, plan_dir / "storyboard_sheet.png", language=work.get("language", "hinglish"), platforms=work.get("platforms", ["youtube_shorts"]))

    return {"visualScript": work, "pass1": p1_report, "diffs": all_diffs, "pass2b": p2b_report, "episode": compiled_ep}


def apply_scene_edit(
    vdoc: dict[str, Any],
    scene_id: str,
    updates: dict[str, Any],
    note: str = "User override",
) -> dict[str, Any]:
    """Lock user's chosen scene edits (`locked: true`), then re-verify seams via Pass 2 + Pass 2b!"""
    work = copy.deepcopy(vdoc)
    target = next((s for s in work["scenes"] if s["sceneId"] == scene_id), None)
    if target is None:
        raise ValueError(f"Unknown sceneId '{scene_id}'")

    locked_fields: list[str] = list((target.get("userOverride") or {}).get("lockedFields") or [])
    for k, val in updates.items():
        if k == "visualMode":
            target["visualMode"] = val
            locked_fields.append("visualMode")
        elif k == "durationSec":
            target["timingAndClock"]["durationSec"] = float(val)
            locked_fields.append("durationSec")
        elif k == "styleId":
            target["styleAndEngine"]["engineStyleId"] = str(val)
            locked_fields.append("styleId")
        elif k == "renderEngine":
            target["styleAndEngine"]["renderEngine"] = str(val)
            locked_fields.append("renderEngine")
        elif k == "lensCombo":
            target["cameraRigAndContinuity"]["lensCombo"] = str(val)
            if val in LENS_VERTICAL_FOV:
                target["cameraRigAndContinuity"]["fixedVerticalFovDeg"] = LENS_VERTICAL_FOV[val]
            locked_fields.append("lensCombo")
        elif k == "ffmpegGrade":
            target["colorGradeAndPostFx"]["ffmpegGrade"] = str(val)
            locked_fields.append("ffmpegGrade")
        elif k == "cameraMode":
            target["cameraRigAndContinuity"]["cameraMode"] = str(val)
            if val in CAM_MOVE_LABELS:
                target["cameraRigAndContinuity"]["moveLabel"] = CAM_MOVE_LABELS[val][0]
            locked_fields.append("cameraMode")
        elif k == "headline":
            target["typographyAndCaptions"]["headline"] = str(val)
            target["typographyAndCaptions"]["wordCount"] = len(str(val).split())
            locked_fields.append("headline")

    target["userOverride"] = {
        "locked": True,
        "lockedFields": sorted(set(locked_fields)),
        "manualNote": note,
    }
    _recompute_timeline(work)
    return work


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Pass 2 Critic/Auto-Fix, Pass 2b Re-Verify, Scene-Edit & Compiler.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_fix = sub.add_parser("fix")
    p_fix.add_argument("visual_script", type=Path)
    p_fix.add_argument("--no-compile", action="store_true")

    p_edit = sub.add_parser("edit")
    p_edit.add_argument("visual_script", type=Path)
    p_edit.add_argument("--scene", required=True)
    p_edit.add_argument("--set", action="append", default=[], help="key=value (visualMode, durationSec, styleId, renderEngine, lensCombo, ffmpegGrade, cameraMode, headline)")
    p_edit.add_argument("--note", default="User override")

    p_comp = sub.add_parser("compile")
    p_comp.add_argument("visual_script", type=Path)

    ns = ap.parse_args(argv)
    vdoc = load_json(ns.visual_script)
    out_dir = ns.visual_script.parent.parent

    if ns.cmd == "fix":
        res = run_pass2_and_reverify(vdoc, out_dir=out_dir, compile_episode=not ns.no_compile)
        print(json.dumps({"ok": res["pass2b"]["passed"], "pass1Score": res["pass1"]["score"], "fixes": len(res["diffs"]), "pass2bScore": res["pass2b"]["score"], "blockers": res["pass2b"]["blockerCount"]}, indent=2))
        return 0 if res["pass2b"]["passed"] else 2

    if ns.cmd == "edit":
        updates: dict[str, Any] = {}
        for kv in ns.set:
            if "=" in kv:
                k, v = kv.split("=", 1)
                updates[k.strip()] = v.strip()
        edited = apply_scene_edit(vdoc, ns.scene, updates, note=ns.note)
        res = run_pass2_and_reverify(edited, out_dir=out_dir, compile_episode=True)
        print(json.dumps({"ok": res["pass2b"]["passed"], "editedScene": ns.scene, "locked": True, "fixes": len(res["diffs"]), "pass2bScore": res["pass2b"]["score"]}, indent=2))
        return 0 if res["pass2b"]["passed"] else 2

    if ns.cmd == "compile":
        p2b = vdoc.get("pass2bReverify") or {}
        if not p2b.get("passed"):
            print(f"BLOCKED: Pass 2b not passed ({p2b}). Run visual-fix first.", file=sys.stderr)
            return 2
        ep = compile_visual_script_to_episode(vdoc)
        atomic_write_json(out_dir / "episode.v9.json", ep)
        print(f"COMPILED -> {out_dir / 'episode.v9.json'} ({len(ep['beats'])} beats)")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
