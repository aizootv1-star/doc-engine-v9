#!/usr/bin/env python3
"""Pass 1 Draft Visual Script Generator (`pipeline/visual_script_v10.py`).

ZERO-DUPLICATION design: REUSES existing verified engines rather than cloning them:
  - `factory_director.build_unified_plan` (chunking, open 1,087-style routing across 9 engines, Deepesh variety, 274 SFX bank)
  - `style_decision_engine` (single source of truth for primary transition & LUT->FFmpeg grade)
  - `ffmpeg_grade_presets.FFMPEG_GRADE_PRESETS` (16 real FFmpeg cinema grades)
  - `hinglish_hookscore.score_hook` (real Devanagari/Hinglish/English hook audit)
  - `vendor/deepesh/prompt_engine` (`pick_camera`, `layer_prompt`, `validate`)
  - `vendor/openmontage_lib/shot_prompt_builder` + `playbook_generator`
  - Real `src/core/` mirrors (`CameraKeyframeSheet`, `AE_EASE_PRESETS`, `cineLensPresets`, `byoxShaderKit`, `blenderPostFx`)

Emits `plan/visual_script.v1.json` (19 complete blocks per scene + 4 whole-video macro sheets)
and human-readable `plan/visual_script.md`.
"""

from __future__ import annotations

import argparse
import math
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from factory_director import LENS_BY_SHOT_SIZE, _pick_curated_sfx, build_unified_plan
from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS
from hinglish_hookscore import score_hook
from storyboard_planner_v9 import module_to_family, render_storyboard_sheet
from style_decision_engine import get_channel_lut_and_grade, get_channel_primary_transition
from local_skill_rag import load_hf_block_docs, load_skill_docs, bm25_search
from auto_data_enricher import suggest_public_apis
from asset_harvester_v9 import suggest_codepawl_datasets
from v9_common import (
    BGM_STEMS,
    CAMERA_MODES,
    CINE_LENS_COMBOS,
    CONFIG_DIR,
    DARK_POLARITY_MODULES,
    FOLEY_CUES,
    LIGHTING_MODES,
    MOTION_CURVES,
    PROJECT_ROOT,
    TRANSITION_TYPES,
    atomic_write_json,
    load_channel_config,
    load_json,
)

VENDOR_DIR = PROJECT_ROOT / "vendor"
DEEPESH_DIR = VENDOR_DIR / "deepesh"
for _p in (str(VENDOR_DIR), str(DEEPESH_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import prompt_engine as deepesh_pe  # type: ignore  # noqa: E402
from engine import styles as deepesh_styles  # type: ignore  # noqa: E402
from openmontage_lib.playbook_generator import generate_playbook  # type: ignore  # noqa: E402
from openmontage_lib.shot_prompt_builder import build_shot_prompt  # type: ignore  # noqa: E402

SCHEMA_PATH = CONFIG_DIR / "VISUAL_SCRIPT_SCHEMA.json"
AUDIO_CAT_PATH = CONFIG_DIR / "audio_bank_catalog.json"

LENS_VERTICAL_FOV: dict[str, float] = {
    "s35-24": 32.2,
    "s35-35": 24.0,
    "s35-50": 18.5,
    "s35-85": 16.2,
    "ff-24": 53.1,
    "ff-50": 27.0,
    "ff-85": 18.2,
}

# Verified non-pure white/black palette (3d-animator/references/light.md law!)
SAFE_LIGHT_BG = "#F2EDE2"
SAFE_DARK_BG = "#111215"
SAFE_OFF_WHITE = "#EFEAE0"

# Named real shader/math/effect stack per visual mode (zero vague "cinematic" / "realistic"!)
TECHNIQUE_STACK_BY_MODE: dict[str, dict[str, Any]] = {
    "3D": {
        "techniques": [
            "PhysicalWorld3D + RealisticStage3D",
            "PCFShadowMap 2048 tight frustum",
            "blenderPostFx (N8AO + selectiveBloom + AgX)",
            "img2threejsMaterials PBR roughness/metalness",
        ],
        "mathModel": "CubicBezierCurve3 camera rail + damped spring (zeta=0.72, omega=11.0)",
        "effectToggles": {"n8ao": True, "bloom": True, "agx": True, "dof": True, "shutterBlur": True, "dustMotes": True},
    },
    "2.5D": {
        "techniques": [
            "DepthParallaxMesh3D (DA2S ONNX Z-displacement)",
            "18px-dilated disocclusion mask",
            "Halton thin-lens bokeh drift (6mm)",
            "3-layer FG/MID/BG parallax (0.2/0.5/1.0)",
        ],
        "mathModel": "Inverse-Z vertex displacement + AE_EASE_PRESETS.cinematicDrift",
        "effectToggles": {"n8ao": False, "bloom": False, "agx": True, "dof": True, "shutterBlur": True, "dustMotes": True},
    },
    "2D": {
        "techniques": [
            "GsapMotionKit deterministic frame seek",
            "measureText() dynamic pill sizing",
            "±16px padded SVG/chart clip rect",
            "Subtle 3% temporal film grain",
        ],
        "mathModel": "Newton-Raphson cubic-bezier (expoOut / backOvershoot) + tabular odometer interpolation",
        "effectToggles": {"n8ao": False, "bloom": False, "agx": False, "dof": False, "shutterBlur": True, "dustMotes": False},
    },
    "REAL_FOOTAGE": {
        "techniques": [
            "smart_crop_v9 salience anchor reframe",
            "ffmpeg_grade_presets unified LUT pass",
            "Code-owned HUD/caption overlay layer",
            "3% luminance film grain match",
        ],
        "mathModel": "Salience centroid crop smoothing + optical scale push (1.00->1.06 easeOutQuart)",
        "effectToggles": {"n8ao": False, "bloom": False, "agx": False, "dof": False, "shutterBlur": False, "dustMotes": False},
    },
    "UI": {
        "techniques": [
            "CodeIdeStage / ChartDataRaceStage vector layer",
            "Monospace tabular-nums counter roll",
            "Hard-edge focus highlight scrim",
            "Zero OS emoji geometric SVG icons",
        ],
        "mathModel": "Step-interpolated keystroke cursor + AE_EASE_PRESETS.snapPunch",
        "effectToggles": {"n8ao": False, "bloom": False, "agx": False, "dof": False, "shutterBlur": True, "dustMotes": False},
    },
    "DOSSIER": {
        "techniques": [
            "Mineral paper texture (#F2EDE2, 2px #14110E)",
            "doc_scanner_v9 perspective dewarp",
            "RoughHighlighter ink stroke reveal",
            "Deepesh variety-budgeted stamp/tape/tab",
        ],
        "mathModel": "Homography perspective warp + AE_EASE_PRESETS.heavySettle",
        "effectToggles": {"n8ao": False, "bloom": False, "agx": False, "dof": False, "shutterBlur": True, "dustMotes": False},
    },
}

MODULE_TO_VISUAL_MODE: dict[str, str] = {
    "GlobeChokepoint3D": "3D",
    "IsometricDiorama3D": "3D",
    "CityScaleCubes3D": "3D",
    "CutawayMatrix3D": "3D",
    "TerrainMap3D": "3D",
    "StudioHero3D": "3D",
    "AnatomyXRay3D": "3D",
    "GeoLayers3DFlight": "3D",
    "DepthParallaxMesh3D": "2.5D",
    "ZOcclusionCounterHero": "2.5D",
    "SplitEvidencePresenter": "2.5D",
    "ChartDataRaceStage": "UI",
    "CodeIdeStage": "UI",
    "TornStripUnroll": "DOSSIER",
    "ThermalReceiptPrinter": "DOSSIER",
    "DetectiveDeskHost": "DOSSIER",
    "PolarityFlipXRay": "DOSSIER",
    "GoboDarkDesk": "DOSSIER",
    "SubSecondMontage": "REAL_FOOTAGE",
    "GsapMotionStage": "2D",
    "CanvasGenerativeStage": "2D",
    "PaperDoodleStage": "2D",
    "LottieRiveStage": "2D",
    "SplitTalkingHead": "REAL_FOOTAGE",
}

CAM_MOVE_LABELS: dict[str, tuple[str, list[float], list[float], list[float], list[float]]] = {
    # mode -> (label, startPos, endPos, startTarget, endTarget)
    "corkboard_glide": ("lateral_glide", [-1.6, 0.4, 5.2], [1.4, 0.2, 4.9], [-0.4, 0.0, 0.0], [0.4, 0.0, 0.0]),
    "dutch_slam": ("whip_slam", [0.8, 0.6, 6.2], [0.0, 0.1, 3.6], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]),
    "yoyo_focus": ("push_in", [0.0, 0.2, 5.4], [0.0, 0.15, 4.1], [0.0, 0.0, 0.0], [0.0, 0.05, 0.0]),
    "crane_orbit": ("orbit_crane", [-2.2, 2.0, 5.6], [1.8, 0.7, 4.8], [0.0, 0.0, 0.0], [0.0, 0.1, 0.0]),
    "vertical_scroll": ("tilt_reveal", [0.0, 2.2, 5.0], [0.0, -0.5, 4.7], [0.0, 0.8, 0.0], [0.0, -0.2, 0.0]),
    "tip_follow": ("track_pan", [-1.2, 0.3, 4.6], [1.2, 0.3, 4.6], [-0.6, 0.0, 0.0], [0.6, 0.0, 0.0]),
    "static_drift": ("subtle_drift", [0.0, 0.1, 5.0], [0.08, 0.14, 4.85], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]),
}

CURVE_TO_AE_EASE: dict[str, str] = {
    "SPRING_SLAM": "snapPunch",
    "CRASH_IN": "snapPunch",
    "POP_OVER": "backOvershoot",
    "STAMP_DECEL": "heavySettle",
    "WHIP_PAN": "expoOut",
    "TACTILE_SNAP": "expoOut",
    "EASE_OUT_QUART": "easyEaseOut",
    "EASE_IN_OUT_EXPO": "expoOut",
    "EASE_IN_OUT_QUAD": "easyEase",
    "SOFT_LAND": "heavySettle",
    "ACCEL_EXIT": "power2In",
    "GLIDE": "cinematicDrift",
    "MAP_FLY": "cinematicDrift",
    "MAP_GLIDE": "cinematicDrift",
    "LINEAR_TICK": "linear",
}


def load_visual_script_schema() -> dict[str, Any]:
    return load_json(SCHEMA_PATH)


def _format_family(platforms: list[str]) -> str:
    return "long_16x9" if any(p == "youtube_long" for p in platforms) else "shorts_9x16"


def _compute_dynamic_duration(
    idx: int,
    total: int,
    t_acc: float,
    text: str,
    act: str,
    is_twist: bool,
    fmt_key: str,
    wps: float,
    schema: dict[str, Any],
) -> tuple[float, float, str]:
    """Return (durationSec, holdAfterSec, whyThisDuration) with natural Burst & Breath rhythm."""
    prof = (schema.get("pacingProfiles") or {}).get(fmt_key) or {}
    words = max(2, len(re.sub(r"\[CLAIM:[^\]]+\]", "", text).split()))
    raw_vo = words / max(1.6, wps)
    is_list = bool(re.search(r"(\b\d+\b.*,\s*\d+|first|second|third|pehla|dusra|teesra)", text, re.I))
    has_num = any(ch.isdigit() for ch in text)

    if fmt_key == "shorts_9x16":
        if t_acc < float(prof.get("hookWindowSec", 5.0)) or act == "ACT1_HOOK":
            lo, hi = prof.get("hookBeatRangeSec", [0.9, 1.8])
            dur = max(lo, min(hi, raw_vo * 0.78))
            return round(dur, 2), 0.15, "Hook micro-cut (0-5s scroll-stop interrupt)"
        if is_twist or act == "ACT4_CLIMAX":
            lo, hi = prof.get("climaxBeatRangeSec", [1.2, 2.2])
            hlo, hhi = prof.get("climaxHoldSec", [0.4, 0.8])
            return round(max(lo, min(hi, raw_vo)), 2), round((hlo + hhi) * 0.5, 2), "Climax twist hit + earned settle hold"
        if idx == total - 1 or act == "ACT5_ECHO":
            lo, hi = prof.get("echoBeatRangeSec", [1.5, 2.6])
            return round(max(lo, min(hi, raw_vo)), 2), 0.5, "Payoff & seamless loop callback to frame 0"
        if is_list:
            lo, hi = prof.get("listBeatRangeSec", [0.8, 1.4])
            return round(max(lo, min(hi, raw_vo * 0.75)), 2), 0.1, "Rapid-fire escalation burst (1 item = 1 beat)"
        if act == "ACT2_STAKES":
            lo, hi = prof.get("stakesBeatRangeSec", [1.8, 2.8])
            return round(max(lo, min(hi, raw_vo)), 2), 0.25, "Relatable stakes beat (breath before mechanism)"
        lo, hi = prof.get("mechanismBeatRangeSec", [1.6, 3.4])
        dur = max(lo, min(hi, raw_vo * (1.08 if has_num else 0.96)))
        return round(dur, 2), 0.3, "Mechanism / visual proof with progressive build"

    # Long-form 16:9 pacing (3-20 min documentary)
    if t_acc < float(prof.get("hookWindowSec", 30.0)) or act == "ACT1_HOOK":
        lo, hi = prof.get("hookBeatRangeSec", [0.9, 2.2])
        return round(max(lo, min(hi, raw_vo * 0.85)), 2), 0.2, "Cold-open micro-cut (0-30s retention hook)"
    if is_twist or act == "ACT4_CLIMAX":
        lo, hi = prof.get("climaxBeatRangeSec", [3.0, 6.0])
        hlo, hhi = prof.get("climaxHoldSec", [0.6, 1.2])
        return round(max(lo, min(hi, raw_vo * 1.1)), 2), round((hlo + hhi) * 0.5, 2), "Long-form climax reveal + dramatic hold"
    if idx == total - 1 or act == "ACT5_ECHO":
        lo, hi = prof.get("echoBeatRangeSec", [3.5, 6.0])
        return round(max(lo, min(hi, raw_vo * 1.15)), 2), 0.9, "Long-form chapter echo / outro settle"
    if has_num:
        lo, hi = prof.get("dataBeatRangeSec", [2.5, 5.0])
        return round(max(lo, min(hi, raw_vo)), 2), 0.45, "Data / map reading window (progressive tick)"
    if idx % 3 == 0:
        lo, hi = prof.get("deepExplainBeatRangeSec", [4.0, 8.5])
        return round(max(lo, min(hi, raw_vo * 1.35)), 2), 0.55, "Deep 3D/diagram orbit (event every 1.5s)"
    lo, hi = prof.get("setupBeatRangeSec", [2.5, 4.5])
    return round(max(lo, min(hi, raw_vo)), 2), 0.35, "Chapter setup & spatial grounding"


def _infer_concrete_object(text: str, visual_mod: str, domain: str) -> str:
    low = text.lower()
    nouns = [
        ("anchor", "heavy steel ship anchor"),
        ("shark", "deep-sea shark silhouette"),
        ("cable", "armored subsea fiber-optic cable"),
        ("titanic", "Titanic hull wreck silhouette"),
        ("earth", "3D equirectangular Earth globe"),
        ("prithvi", "3D equirectangular Earth globe"),
        ("globe", "3D equirectangular Earth globe"),
        ("samundar", "layered dark ocean trench cutaway"),
        ("ocean", "layered dark ocean trench cutaway"),
        ("phone", "beveled smartphone glass slab"),
        ("reel", "beveled smartphone scrolling viewport"),
        ("upi", "digital payment rail ledger node"),
        ("paisa", "metallic coin flow conduit"),
        ("chip", "silicon wafer & GPU die cutaway"),
        ("token", "glowing neural token lattice"),
        ("heart", "anatomical heart cross-section"),
        ("bullet", "ballistic projectile & glass barrier"),
        ("train", "moving locomotive bogie & rail track"),
        ("receipt", "creased thermal paper receipt"),
        ("chart", "rising tabular bar monument"),
        ("code", "split-panel monospace terminal frame"),
        # Aviation / Engineering / Space
        ("window", "pressurized fuselage cabin window frame"),
        ("khidki", "pressurized fuselage cabin window frame"),
        ("comet", "1950s De Havilland Comet aluminum fuselage"),
        ("jet", "pressurized commercial jetliner fuselage"),
        ("flight", "commercial jetliner cabin cutaway"),
        ("plane", "pressurized commercial jetliner fuselage"),
        ("airplane", "pressurized commercial jetliner fuselage"),
        ("tank", "steel water-pressure test tank rig"),
        ("crack", "microscopic aluminum fatigue crack seam"),
        ("fatigue", "stressed aircraft skin rivet lattice"),
        ("corner", "sharp 90-degree cutout stress corner"),
        ("kona", "sharp 90-degree cutout stress corner"),
        ("stress", "color-mapped stress-concentration mesh"),
        ("curve", "rounded load-distributing bezel curve"),
        ("rocket", "multi-stage orbital launch vehicle cutaway"),
        ("satellite", "solar-array orbital satellite chassis"),
        ("engine", "cutaway high-bypass turbine core"),
        ("metal", "riveted brushed aluminum skin panel"),
        # Food / Biology / Psychology / Everyday Science
        ("honey", "amber glass honey jar with golden meniscus"),
        ("shahad", "amber glass honey jar with golden meniscus"),
        ("tomb", "ancient carved stone Egyptian tomb chamber"),
        ("egypt", "ancient carved stone Egyptian tomb chamber"),
        ("sugar", "translucent crystalline sugar lattice"),
        ("bacteria", "microscopic bacterial cell membrane"),
        ("acid", "pH reagent indicator glass beaker"),
        ("door", "wooden threshold doorway portal frame"),
        ("memory", "layered glowing neural memory node"),
        ("sleep", "circadian brain-wave oscillating ribbon"),
        ("coffee", "ceramic espresso cup steam plume"),
    ]
    for kw, obj in nouns:
        if kw in low:
            return obj
    # Smart topic-aware fallback: extract top 2 content words from narration (no lazy 'general' label!)
    from style_decision_engine import _tokens as _sd_tokens
    topic_words = [w for w in re.findall(r"[a-zA-Z]{4,}", text) if w.lower() in _sd_tokens(text)][:2]
    topic_phrase = " ".join(topic_words).lower() if topic_words else domain.replace("_", " ")
    if topic_phrase == "general":
        topic_phrase = "physical documentary"
    fallback = {
        "3D": f"3D {topic_phrase} scale model",
        "2.5D": f"layered 2.5D {topic_phrase} depth plate",
        "UI": f"interactive {topic_phrase} data instrument",
        "DOSSIER": f"annotated {topic_phrase} evidence sheet",
        "REAL_FOOTAGE": f"salience-framed {topic_phrase} shot",
        "2D": f"kinetic vector {topic_phrase} diagram",
    }
    return fallback.get(MODULE_TO_VISUAL_MODE.get(visual_mod, "3D"), f"{topic_phrase} scale prop")


def _infer_concrete_action(text: str, is_twist: bool, visual_mod: str) -> str:
    low = text.lower()
    actions = [
        ("anchor", "slams downward snapping steel armor sheath with dust plume"),
        ("shark", "glides tangentially past cable casting caustic rim shadow"),
        ("scroll", "accelerates vertically diving cleanly through luminous glass screen"),
        ("reel", "accelerates vertically diving cleanly through luminous glass screen"),
        ("upi", "routes glowing pulse packet across verified bank settlement gates"),
        ("paisa", "routes glowing pulse packet across verified bank settlement gates"),
        ("cable", "fires high-frequency light pulses across cross-section fiber core"),
        ("prithvi", "orbits wrapping glowing great-circle fiber arcs 35 times"),
        ("globe", "orbits wrapping glowing great-circle fiber arcs 35 times"),
        ("titanic", "descends past 3,800m Titanic hull line into 8,000m abyssal trench"),
        ("chip", "explodes apart vertically revealing copper interconnects & logic dies"),
        ("heart", "pulses rhythmically cutting open aortic valve flow vector"),
        ("bullet", "impacts laminated glass decelerating to 25% slow-motion shock ripple"),
        ("tank", "floods with pressurized water cycling fuselage walls inward & outward"),
        ("crack", "propagates sharply outward from 90-degree corner under cyclic load"),
        ("fatigue", "cycles tension-compression ribs until hairline fracture flashes crimson"),
        ("stress", "maps heat-gradient force lines dispersing evenly around rounded rim"),
        ("curve", "redirects force vectors smoothly across perimeter eliminating hotspot"),
        ("balloon", "expands rhythmically under cabin differential pressure against cold sky"),
        ("phoolta", "expands rhythmically under cabin differential pressure against cold sky"),
        ("honey", "seals golden moisture-free surface repelling incoming microbe spheres"),
        ("shahad", "seals golden moisture-free surface repelling incoming microbe spheres"),
        ("bacteria", "shrinks via osmotic pressure unable to pierce low-water barrier"),
        ("door", "swings open resetting mental event-boundary layer in crisp rack focus"),
    ]
    for kw, act in actions:
        if kw in low:
            return act
    if is_twist:
        return "snaps into tight forensic close-up as polarity flips to crimson tungsten rim"
    if "Chart" in visual_mod:
        return "extrudes ranked bars upward with live tabular counter roll"
    return "tracks smoothly along primary kinetic axis revealing causal mechanism"


def _compute_camera_rig(
    cam_mode: str,
    lens_combo: str,
    dur_sec: float,
    fps: int,
    ease_name: str,
    is_twist: bool,
    prev_end_vec: list[float] | None,
) -> dict[str, Any]:
    label, sp, ep, st, et = CAM_MOVE_LABELS.get(cam_mode, CAM_MOVE_LABELS["corkboard_glide"])
    valid_lens = lens_combo if lens_combo in CINE_LENS_COMBOS else "s35-35"
    fov = LENS_VERTICAL_FOV.get(valid_lens, 22.4)
    total_f = max(12, int(round(dur_sec * fps)))
    # Tangent handoff: nudge start slightly along previous travel vector for unbroken glide
    handoff = [round(ep[i] - sp[i], 3) for i in range(3)]
    if prev_end_vec and not is_twist:
        sp = [round(sp[i] - prev_end_vec[i] * 0.08, 3) for i in range(3)]
    return {
        "cameraMode": cam_mode if cam_mode in CAMERA_MODES else "corkboard_glide",
        "moveLabel": label,
        "lensCombo": valid_lens,
        "fixedVerticalFovDeg": fov,
        "animateFov": False,
        "apertureMm": 0.0 if is_twist else 6.0,
        "depthLayers": ["BG_horizon_haze", "MID_world_stage", "FG_hero_prop"],
        "axis180Deg": "L_to_R",
        "impactShakePx": 4 if is_twist else 0,
        "impactShakeMs": 180 if is_twist else 0,
        "handOffVector": handoff,
        "tangentMatchedPrev": bool(prev_end_vec and not is_twist),
        "keyframeSheet": {
            "fps": fps,
            "position": [
                {"frame": 0, "value": sp, "ease": ease_name},
                {"frame": total_f, "value": ep, "ease": "heavySettle" if is_twist else ease_name},
            ],
            "target": [
                {"frame": 0, "value": st, "ease": ease_name},
                {"frame": total_f, "value": et, "ease": ease_name},
            ],
            "fov": [{"frame": 0, "value": fov, "hold": True}],
            "rollDeg": [
                {"frame": 0, "value": -2.0 if is_twist else 0.0, "ease": ease_name},
                {"frame": total_f, "value": 0.0, "ease": "heavySettle"},
            ],
            "dofFocus": [
                {"frame": 0, "value": round(abs(sp[2] - st[2]), 2), "ease": ease_name},
                {"frame": total_f, "value": round(abs(ep[2] - et[2]), 2), "ease": ease_name},
            ],
        },
        "maxCameraSpeedPerFrame": round(math.dist(sp, ep) / max(1, total_f), 4),
    }


def _density_level(effect_count: int) -> str:
    if effect_count >= 4:
        return "HIGH"
    if effect_count >= 2:
        return "MEDIUM"
    return "LOW"


def build_macro_sheets(scenes: list[dict[str, Any]], channel: str, fmt_key: str, lut_base: str, ffmpeg_grade: str) -> dict[str, Any]:
    """Build the 4 whole-video macro sheets (claude video prompt builder + codefilm + continuity bible)."""
    fx_counts: Counter[str] = Counter()
    fx_scenes: dict[str, list[str]] = {}
    for sc in scenes:
        sid = sc["sceneId"]
        fx_list = list(sc["mathPhysicsAndShaders"]["techniques"]) + [sc["editingAndTransitions"]["transitionType"]]
        for fx in fx_list:
            fx_counts[fx] += 1
            fx_scenes.setdefault(fx, []).append(sid)

    master_effects = [
        {"effect": fx, "count": cnt, "scenes": fx_scenes[fx], "role": "visual_craft"}
        for fx, cnt in fx_counts.most_common()
    ]

    density_map = [
        {
            "window": f"{sc['timingAndClock']['startSec']:.2f}-{sc['timingAndClock']['endSec']:.2f}s",
            "sceneId": sc["sceneId"],
            "level": sc["editingAndTransitions"]["effectsDensity"],
            "effectCount": sc["editingAndTransitions"]["effectCount"],
        }
        for sc in scenes
    ]

    energy_arc = []
    for i, sc in enumerate(scenes):
        act = sc["narrativeAndRetention"]["act"]
        is_tw = sc["editingAndTransitions"]["isSignatureShot"]
        base_e = {"ACT1_HOOK": 7.5, "ACT2_STAKES": 5.5, "ACT3_LOOP": 6.8, "ACT4_CLIMAX": 9.5, "ACT5_ECHO": 6.2}.get(act, 6.0)
        if is_tw:
            base_e = min(10.0, max(base_e, 9.2))
        elif sc["timingAndClock"]["durationSec"] <= 1.4:
            base_e = min(9.0, base_e + 0.8)
        energy_arc.append({
            "sceneId": sc["sceneId"],
            "t": sc["timingAndClock"]["startSec"],
            "act": act,
            "energy0to10": round(base_e, 1),
        })

    ch_cfg = load_channel_config(channel)
    pal = ch_cfg.get("palette") or {}
    continuity_bible = {
        "channel": channel,
        "formatProfile": fmt_key,
        "palette": {
            "bgLight": pal.get("bg") or SAFE_LIGHT_BG,
            "bgDark": pal.get("carbonBg") or SAFE_DARK_BG,
            "paperOffWhite": SAFE_OFF_WHITE,
            "accent": pal.get("accent") or "#1E3A8A",
            "danger": pal.get("danger") or "#C8321A",
            "ink": pal.get("ink") or "#14110E",
            "captionPop": "#FACC15",
            "bannedCaptionBoxes": ["#2E7CF6"],
        },
        "fonts": ch_cfg.get("fonts") or {"hammer": "Anton", "editorial": "Playfair Display", "mono": "JetBrains Mono", "devanagari": "Noto Sans Devanagari"},
        "baseLutLabel": lut_base,
        "baseFfmpegGrade": ffmpeg_grade,
        "primaryTransition": get_channel_primary_transition(channel),
        "screenDirectionAxis": "L_to_R",
        "bookendLoop": {
            "firstSceneId": scenes[0]["sceneId"] if scenes else "",
            "lastSceneId": scenes[-1]["sceneId"] if scenes else "",
            "matchRequired": True,
        },
        "totalAssetsReferenced": len({sc["assetAndLicense"]["source"] for sc in scenes}),
    }
    return {
        "masterEffectsInventory": master_effects,
        "effectsDensityMap": density_map,
        "energyAndRetentionArc": energy_arc,
        "continuityBible": continuity_bible,
    }


def render_visual_script_markdown(vdoc: dict[str, Any]) -> str:
    hook_rep = vdoc.get("hookAudit") or {}
    lines = [
        f"# Visual Script — `{vdoc['slug']}` ({vdoc['channel']} · {vdoc['formatProfile']})",
        "",
        f"- **Stage:** `{vdoc.get('stage')}` | **Scenes:** {len(vdoc['scenes'])} | **Total:** {vdoc['totalDurationSec']:.2f}s | **Duration CV:** {vdoc['durationCv']:.2f}",
        f"- **Primary Transition:** `{vdoc['macroSheets']['continuityBible']['primaryTransition']}` | **Base FFmpeg Grade:** `{vdoc['macroSheets']['continuityBible']['baseFfmpegGrade']}`",
        f"- **Hook Audit (Scene 0):** `{hook_rep.get('mean', 'n/a')}/100` (`{hook_rep.get('grade', 'n/a')}`) — weakest: `{(hook_rep.get('weakest') or {}).get('dimension', '-')}`",
    ]
    p2b = vdoc.get("pass2bReverify")
    if p2b:
        lines.append(f"- **Pass 2b Re-Verify:** `{'PASS' if p2b['passed'] else 'BLOCKED'}` (`{p2b['score']}/10`, blockers=`{p2b['blockerCount']}`)")
    lines.extend([
        "",
        "| # | Time | Dur | Mode | Engine / Style | Object -> Action | Cam / Lens | Grade | Density | Transition | Lock |",
        "| - | --- | - | - | --- | --- | --- | --- | - | --- | - |",
    ])
    for sc in vdoc["scenes"]:
        t = sc["timingAndClock"]
        se = sc["styleAndEngine"]
        pb = sc["physicalBrief"]
        cm = sc["cameraRigAndContinuity"]
        cg = sc["colorGradeAndPostFx"]
        ed = sc["editingAndTransitions"]
        lock = "LOCK" if sc["userOverride"]["locked"] else "-"
        lines.append(
            f"| {sc['sceneId']} | {t['startSec']:.1f}-{t['endSec']:.1f}s | {t['durationSec']:.2f}s | `{sc['visualMode']}` | "
            f"`{se['renderEngine']}/{se['engineStyleId']}` | {pb['physicalObject']} → {pb['physicalAction'][:42]} | "
            f"`{cm['moveLabel']}` / `{cm['lensCombo']}` | `{cg['ffmpegGrade']}` | `{ed['effectsDensity']}` | `{ed['transitionType']}` | {lock} |"
        )
    lines.extend([
        "",
        "## Continuity & Energy Summary",
        f"- **Effects tracked:** {len(vdoc['macroSheets']['masterEffectsInventory'])}",
        f"- **Energy peak:** {max((e['energy0to10'] for e in vdoc['macroSheets']['energyAndRetentionArc']), default=0):.1f}/10",
        f"- **Department Split:** Remotion=`{sum(1 for s in vdoc['scenes'] if s['styleAndEngine'].get('department') != 'hyperframes')}` | HyperFrames-ready=`{sum(1 for s in vdoc['scenes'] if s['styleAndEngine'].get('department') == 'hyperframes')}` | Prisma-recommended=`{sum(1 for s in vdoc['scenes'] if s['styleAndEngine'].get('recommendedPrismaInsert'))}`",
        f"- **Lazy Vault / HF Block Recipes Attached:** {sum(len(s['styleAndEngine'].get('recommendedRecipes') or []) for s in vdoc['scenes'])}",
        "",
    ])
    return "\n".join(lines)


def _duration_cv(durs: list[float]) -> float:
    if len(durs) < 2:
        return 0.0
    mean = sum(durs) / len(durs)
    if mean <= 0:
        return 0.0
    var = sum((x - mean) ** 2 for x in durs) / len(durs)
    return round(math.sqrt(var) / mean, 3)


def generate_visual_script_pass1(
    script_text: str,
    slug: str,
    channel: str = "main",
    lang: str = "hinglish",
    platforms: list[str] | None = None,
    target_sec: float | None = None,
    out_dir: Path | None = None,
    write_files: bool = True,
    handoff_path: Path | None = None,
) -> dict[str, Any]:
    """Build Pass 1 Draft Visual Script reusing ALL verified existing factory/vendor tools."""
    plats = platforms or ["youtube_shorts"]
    fmt_key = _format_family(plats)
    schema = load_visual_script_schema()
    wps = 2.75 if lang == "en" else (2.45 if lang == "hi" else 2.55)
    fps = 30

    # Auto-detect v10.2 brain_handoff.v1.json so Mind's locked worlds/cinemaSpec propagate directly.
    resolved_ho: Path | None = handoff_path
    if resolved_ho is None and out_dir is not None:
        cand_ho = out_dir / "plan" / "brain_handoff.v1.json"
        if cand_ho.is_file():
            resolved_ho = cand_ho
    if resolved_ho is None:
        cand_ep_ho = PROJECT_ROOT / "episodes" / slug / "plan" / "brain_handoff.v1.json"
        if cand_ep_ho.is_file():
            resolved_ho = cand_ep_ho
    handoff_doc: dict[str, Any] = load_json(resolved_ho) if (resolved_ho and resolved_ho.is_file()) else {}
    mind_plan: dict[str, Any] = dict(handoff_doc.get("mindPlan") or {})
    mind_worlds: list[dict[str, Any]] = list(mind_plan.get("worlds") or [])
    has_brain_handoff = bool(handoff_doc and mind_plan)

    # 1. REUSE factory_director.build_unified_plan() (zero duplicated routing/chunking/variety!)
    base = build_unified_plan(
        script_text=script_text,
        slug=slug,
        channel=channel,
        lang=lang,
        platforms=plats,
        out_dir=None,
        target_sec=target_sec,
    )
    ep = base["episode"]
    beats = list(ep["beats"])
    base_lut, base_grade = get_channel_lut_and_grade(channel)
    hook_rep = score_hook(beats[0]["narration"]) if beats else {"score": 0}
    d_style = deepesh_styles.get("noir" if base_grade == "bleach-bypass" else "documentary")

    # 2. Optional OpenMontage playbook summary (reuses vendor/openmontage_lib/playbook_generator.py)
    om_playbook = generate_playbook(
        name=f"{slug}_playbook",
        context={"channel": channel, "format": fmt_key, "language": lang, "style": "open_1087_catalog", "hasBrainHandoff": has_brain_handoff},
    )

    scenes: list[dict[str, Any]] = []
    t_acc = 0.0
    prev_end_vec: list[float] | None = None
    last_interrupt_t = 0.0
    audio_items = list(load_json(AUDIO_CAT_PATH).get("items") or []) if AUDIO_CAT_PATH.is_file() else []

    for idx, b in enumerate(beats):
        sid = f"s{idx + 1:03d}"
        vd = dict(b.get("visualData") or {})
        vmod = str(b.get("visualModule") or "StudioHero3D")
        vis_mode = MODULE_TO_VISUAL_MODE.get(vmod, "3D")
        act = str(vd.get("narrativeRole") or ("ACT1_HOOK" if idx == 0 else "ACT3_LOOP"))
        if act == "ACT3_BODY":
            act = "ACT3_LOOP"
        is_twist = bool(b.get("tensionPeak"))
        domain = str(vd.get("decisionDomain") or "general")

        # Dynamic Shorts vs Long-Form pacing (never flat equal durations!)
        dur, hold_after, why_dur = _compute_dynamic_duration(
            idx=idx,
            total=len(beats),
            t_acc=t_acc,
            text=str(b["narration"]),
            act=act,
            is_twist=is_twist,
            fmt_key=fmt_key,
            wps=wps,
            schema=schema,
        )
        # Inject pattern interrupt cadence on long-form every ~50s
        pat_int = False
        if fmt_key == "long_16x9" and (t_acc - last_interrupt_t) >= 50.0:
            pat_int = True
            dur = round(max(1.2, min(2.0, dur)), 2)
            last_interrupt_t = t_acc
            why_dur = "Long-form 45-75s pattern interrupt reset"

        # Scale proportionally if user explicitly requested target_sec in plausible range
        start_s = round(t_acc, 2)
        end_s = round(t_acc + dur, 2)

        phys_obj = _infer_concrete_object(str(b["narration"]), vmod, domain)
        phys_act = _infer_concrete_action(str(b["narration"]), is_twist, vmod)
        env_desc = "dark carbon forensic studio" if vmod in DARK_POLARITY_MODULES else "sunlit atmospheric physical stage"
        phys_brief_line = f"The viewer sees {phys_obj} {phys_act} in {env_desc}, revealing {vd.get('informationRole', 'key idea')}."

        # REUSE vendor/deepesh/prompt_engine (pick_camera — exact ROT keys: wide|medium|close|detail)
        deepesh_size_map = {
            "establishing": "wide",
            "wide": "wide",
            "medium": "medium",
            "medium-close": "medium",
            "close-up": "close",
            "extreme-close-up": "close",
            "macro": "detail",
        }
        dp_size = deepesh_size_map.get(str(vd.get("shotSize") or "medium"), "medium")
        dp_shot = {
            "name": sid,
            "kind": "scene",
            "subject": phys_obj,
            "action": phys_act,
            "setting": env_desc,
            "size": dp_size,
            "depth": "mid",
            "mood": "dramatic" if is_twist else "curious",
        }
        dp_cam = deepesh_pe.pick_camera(dp_shot, idx)
        om_prompt = build_shot_prompt(
            {
                "subject": phys_obj,
                "action": phys_act,
                "environment": env_desc,
                "camera": dp_cam,
                "shot_size": dp_shot["size"],
                "mood": dp_shot["mood"],
            },
            style_context={"style": vd.get("engineStyleId"), "lut": vd.get("ffmpegGrade") or base_grade},
        )

        curve = str(b.get("motionCurve") or "TACTILE_SNAP")
        if curve not in MOTION_CURVES:
            curve = "TACTILE_SNAP"
        ae_ease = CURVE_TO_AE_EASE.get(curve, "expoOut")
        cam_mode = str(b.get("cameraMode") or "corkboard_glide")
        if cam_mode not in CAMERA_MODES:
            cam_mode = "corkboard_glide"
        lens = str(vd.get("lensCombo") or LENS_BY_SHOT_SIZE.get(str(vd.get("shotSize") or "medium"), "s35-35"))
        if lens not in CINE_LENS_COMBOS:
            lens = "s35-35"
        cam_rig = _compute_camera_rig(cam_mode, lens, dur, fps, ae_ease, is_twist, prev_end_vec)
        prev_end_vec = cam_rig["handOffVector"]

        lut_lbl, ff_grade = get_channel_lut_and_grade(channel, domain=domain, is_twist=is_twist)
        if ff_grade not in FFMPEG_GRADE_PRESETS:
            ff_grade = "kodachrome"

        tech = TECHNIQUE_STACK_BY_MODE.get(vis_mode, TECHNIQUE_STACK_BY_MODE["3D"])
        eff_count = len(tech["techniques"]) + (1 if is_twist else 0) + (1 if pat_int else 0)
        bgm_stem = str(b.get("bgmStem") or "bgm_groove.mp3")
        if bgm_stem not in BGM_STEMS:
            bgm_stem = "bgm_groove.mp3"
        sfx_list = list(b.get("sfxCues") or [_pick_curated_sfx("whoosh", idx, audio_items)])
        for sf in sfx_list:
            if sf.get("cue") not in FOLEY_CUES:
                sf["cue"] = "whip_air_04s"

        trans = str(b.get("transitionType") or get_channel_primary_transition(channel))
        if trans not in TRANSITION_TYPES:
            trans = "whip_blur"

        light_mode = str(b.get("lightingMode") or ("polar_crimson_dark" if vmod in DARK_POLARITY_MODULES else "clean_daylight"))
        if light_mode not in LIGHTING_MODES:
            light_mode = "clean_daylight"

        headline = str((b.get("typography") or {}).get("headline") or "")
        # Trim headline strictly <= 8 words for radical type budget (huashu rule ③!)
        hl_words = headline.split()
        if len(hl_words) > 8:
            headline = " ".join(hl_words[:8])

        raw_narr_clean = re.sub(r"\[CLAIM:[^\]]+\]", "", str(b["narration"])).strip()
        # Auto-query lazy skill vault + vendored HyperFrames blocks once per beat so zero cached gems are ignored!
        rag_query = f"{phys_obj} {phys_act} {vmod} {domain.replace('_', ' ')} {raw_narr_clean[:120]}"
        if "_rag_corpus_cache" not in locals():
            _rag_corpus_cache = load_skill_docs() + load_hf_block_docs()
        _rag_hits = bm25_search(rag_query, _rag_corpus_cache, top_k=4)
        if not _rag_hits:
            # Hinglish / sparse-English fallback maps visualMode -> relevant vendored motion & craft recipes
            mode_fallback_q = {
                "3D": "threejs shader orbit camera depth parallax",
                "2.5D": "parallax depth layers dolly zoom camera",
                "2D": "manim motion doctrine waterfall cut-the-curve",
                "UI": "chart race terminal dashboard motion",
                "DOSSIER": "captions overlay broll zoom still cut-the-curve",
                "TALKING": "add zooms captions overlay suggest sfx",
            }.get(vis_mode, "motion doctrine cut-the-curve seam craft captions overlay")
            _rag_hits = bm25_search(mode_fallback_q, _rag_corpus_cache, top_k=3)
        recommended_recipes = [
            {"source": h["source"], "title": h["title"], "ref": h["ref"], "score": h["score"]}
            for h in _rag_hits
        ]
        hf_block_refs = [h["ref"] for h in _rag_hits if h["source"] == "hf_blocks"][:2]
        words_tok = raw_narr_clean.split()
        stressed_word = next((w for w in words_tok if any(c.isdigit() for c in w)), words_tok[-1] if words_tok else "")
        claim_match = re.search(r"\[CLAIM:([^\]]+)\]", str(b["narration"]))

        is_sphere_like = vmod in {"GlobeChokepoint3D", "TerrainMap3D"} or "earth" in phys_obj.lower() or "globe" in phys_obj.lower()
        asset_src = (
            "public/subsea-v4/earth_equirect_2k.jpg"
            if is_sphere_like and (PROJECT_ROOT / "public/subsea-v4/earth_equirect_2k.jpg").is_file()
            else ("procedural_code_3d" if vis_mode == "3D" else f"pipeline_plate_{vis_mode.lower()}")
        )
        bottom_safe = max(
            int((schema["pacingProfiles"]["shorts_9x16"]["safeBottomPx"]).get(p, 260))
            for p in plats
        ) if fmt_key == "shorts_9x16" else 92

        scene: dict[str, Any] = {
            "sceneId": sid,
            "beatId": b["id"],
            "timingAndClock": {
                "startSec": start_s,
                "endSec": end_s,
                "durationSec": dur,
                "holdAfterSec": hold_after,
                "sectionLocalClock": {"tStart": 0.0, "tEnd": dur, "sourceTimeMap": "linear_offset"},
                "whyThisDuration": why_dur,
                "maxStaticHoldSec": 1.4 if start_s < 5.0 else (1.8 if fmt_key == "shorts_9x16" else 2.2),
            },
            "narrativeAndRetention": {
                "act": act,
                "beatRole": str(vd.get("informationRole") or "mechanism"),
                "narration": str(b["narration"]),
                "stressedWord": stressed_word,
                "openLoopOrPayoff": "open_loop" if idx == 0 else ("payoff" if idx == len(beats) - 1 else ("twist" if is_twist else "escalation")),
                "chekhovLink": "loop_frame_0" if idx in (0, len(beats) - 1) else ("climax_anchor" if is_twist else ""),
                "patternInterrupt": pat_int or is_twist or idx == 0,
                "hookScore": round(float(hook_rep.get("mean", 0.0)), 1) if idx == 0 else None,
                "hookGrade": str(hook_rep.get("grade") or "") if idx == 0 else None,
            },
            "physicalBrief": {
                "physicalObject": phys_obj,
                "physicalAction": phys_act,
                "environment": env_desc,
                "oneLiner": phys_brief_line,
                "noTextTest2s": True,
                "shotPrompt": om_prompt[:360],
                "deepeshCameraHint": dp_cam,
            },
            "visualMode": vis_mode,
            "styleAndEngine": {
                "visualModule": vmod,
                "visualFamily": module_to_family(vmod),
                "renderEngine": str(vd.get("renderEngine") or "remotion-v9"),
                "engineStyleId": str(vd.get("engineStyleId") or vmod),
                "outsideChannelPool": bool(vd.get("outsideChannelPool")),
                "formatTrack": str(vd.get("formatTrack") or "PHOTOREAL_PLATE_25D"),
                "animatorLook": str(vd.get("animatorLook") or "kit-lit"),
                "pbrMaterialHints": list(vd.get("pbrMaterialHints") or ["coating.painted-metal"]),
                "whyChosen": str(vd.get("whyChosen") or ""),
                "heroProp": str(vd.get("heroProp") or ""),
                "suggestedExternalEngine": str(vd.get("suggestedExternalEngine") or ""),
                "suggestedStyleId": str(vd.get("suggestedStyleId") or ""),
                "department": str(vd.get("department") or "remotion"),
                "departmentRole": str(vd.get("departmentRole") or "remotion_spine"),
                "recommendedHyperFramesBlock": str(vd.get("recommendedHyperFramesBlock") or ""),
                "recommendedPrismaInsert": bool(vd.get("recommendedPrismaInsert")),
                "recommendedPrismaMode": str(vd.get("recommendedPrismaMode") or ""),
                "prismaMode": str(vd.get("prismaMode") or ""),
                "chartItems": list(vd.get("items") or []),
                "recommendedRecipes": recommended_recipes,
                "hfBlockRefs": hf_block_refs,
            },
            "progressiveBuild": [
                {"phase": "stage_grid", "t0": 0.0, "t1": round(min(0.3, dur * 0.18), 2)},
                {"phase": "primary_action", "t0": round(min(0.3, dur * 0.18), 2), "t1": round(min(1.6, dur * 0.65), 2)},
                {"phase": "punchline_sfx", "t0": round(min(1.6, dur * 0.65), 2), "t1": round(max(0.2, dur - hold_after), 2)},
                {"phase": "settle_hold", "t0": round(max(0.2, dur - hold_after), 2), "t1": dur},
            ],
            "assetAndLicense": {
                "source": asset_src,
                "kind": "equirect_map" if is_sphere_like else ("procedural_code" if vis_mode in {"3D", "UI", "2D"} else "licensed_or_plate"),
                "license": "NASA_public_domain" if "earth_equirect" in asset_src else "owned_procedural_code",
                "requiresEquirectCheck": is_sphere_like,
                "requiresCutout": vis_mode == "2.5D",
                "requiresDa2sDepth": vis_mode == "2.5D",
                "requiresPerspDewarp": vis_mode == "DOSSIER",
                "requiresGlbValidate": False,
                "pbrMaterialHints": list(vd.get("pbrMaterialHints") or []),
                "recommendedPublicApis": suggest_public_apis(
                    raw_narr_clean,
                    visual_module=vmod,
                    domain=domain,
                    visual_mode=vis_mode,
                    commercial_only=True,
                ),
                "recommendedCodepawlDatasets": suggest_codepawl_datasets(
                    raw_narr_clean,
                    visual_module=vmod,
                    domain=domain,
                ),
            },
            "mathPhysicsAndShaders": {
                "techniques": list(tech["techniques"]),
                "mathModel": tech["mathModel"],
                "effectToggles": dict(tech["effectToggles"]),
                "dustDriftMmPerSec": 24 if tech["effectToggles"].get("dustMotes") else 0,
                "useRaymarchShader": bool(vis_mode == "2.5D"),
            },
            "cameraRigAndContinuity": cam_rig,
            "motionAndActing": {
                "motionCurve": curve,
                "aeEase": ae_ease,
                "enterFrames": 10 if start_s < 5.0 else 14,
                "anticipationPct": 20,
                "followThroughFrames": 4,
                "squashStretch": [0.92, 1.08] if is_twist else [1.0, 1.0],
                "staggerMs": 40,
                "shutterBlur": "0.8/30" if cam_mode == "dutch_slam" or is_twist else "0.5/30",
                "idleLifePct": 2.0,
            },
            "lightingAndMaterials": {
                "lightingMode": light_mode,
                "polarity": "dark" if vmod in DARK_POLARITY_MODULES else "daylight",
                "keyLightDir": "top_left_38deg",
                "keyKelvin": 3200 if is_twist else 5600,
                "rimLight": True,
                "rectAreaSoftbox": True,
                "proceduralPmremFallback": True,
                "shadowBias": -0.0005,
                "noPureWhiteOrBlack": True,
                "dielectricAlbedoBounds": [0.04, 0.85],
                "offWhiteHex": SAFE_OFF_WHITE,
                "bgHex": SAFE_DARK_BG if vmod in DARK_POLARITY_MODULES else SAFE_LIGHT_BG,
                "shadowFrustumTight": True,
                "stencilWindowPortal": vis_mode == "3D",
                "flickerSyncedToClickSfx": False,
            },
            "colorGradeAndPostFx": {
                "realismConstitution": "config/REALISM_CONSTITUTION.json",
                "realismProfile": (
                    "prisma_cpu_photoreal"
                    if str(vd.get("renderEngine") or "") == "prisma-cpu"
                    else ("colab_t4_imax" if str(vd.get("renderEngine") or "") in {"three-pathtracer", "mitsuba-3"} else "swangle_cpu_cinema")
                ),
                "toneMapping": "agx_punchy",
                "shutterAngleDeg": 180,
                "lutLabel": lut_lbl,
                "ffmpegGrade": ff_grade,
                "exposureEv": -0.1 if is_twist else 0.0,
                "contrast": 1.1 if is_twist else 1.06,
                "saturation": 1.1 if idx == 0 else (1.02 if vmod in DARK_POLARITY_MODULES else 1.04),
                "bloomStrength": 0.24 if tech["effectToggles"].get("bloom") else 0.0,
                "bloomThreshold": 1.12,
                "bloomRadius": 0.48,
                "grainPct": 0.4,
                "fogDensity": 0.0,
                "dustMode": "none",
                "vignetteCorner": 0.16 if not is_twist else 0.18,
                "chromaticFringe": 0.00055 if vis_mode == "3D" else 0.0,
                "dithering": "tpdf",
                "smaaPreset": "ULTRA",
                "captionsOutsidePostFx": True,
            },
            "typographyAndCaptions": {
                "headline": headline,
                "statValue": str(vd.get("statValue") or ""),
                "wordCount": len(headline.split()),
                "codeOwnedDigits": True,
                "zeroOsEmojis": True,
                "measureTextDynamic": True,
                "chartClipPadPx": 16 if vis_mode == "UI" else 0,
                "captionStyle": str(mind_plan.get("captionPreset") or "bare_centered_devanagari"),
                "captionPreset": str(mind_plan.get("captionPreset") or "bare_centered_devanagari"),
                "boxAllowed": False,
                "devanagariScaleEm": 0.9,
                "devanagariLetterSpacing": 0,
                "devanagariUppercase": False,
                "bodyLineHeight": 1.38,
            },
            "editingAndTransitions": {
                "cutIn": "cold_open" if idx == 0 else ("match_cut" if cam_rig["tangentMatchedPrev"] else "cut_on_action"),
                "cutOut": "seamless_loop" if idx == len(beats) - 1 else ("whip_out" if is_twist else "match_cut"),
                "transitionType": trans,
                "transitionMs": 220 if is_twist else 180,
                "speedRampPct": [100, 25, 100] if is_twist else [100],
                "isSignatureShot": is_twist,
                "effectCount": eff_count,
                "effectsDensity": _density_level(eff_count),
                "stampDesign": str(vd.get("stampDesign") or ""),
                "captionBoxDesign": "none",
                "entrancePreset": str(vd.get("entrancePreset") or "rise"),
                "bridgeOut": (
                    dict((mind_worlds[idx] if idx < len(mind_worlds) else {}).get("bridgeOut") or {})
                    or {"type": "shape" if idx % 2 == 0 else "color", "object": str(vd.get("heroProp") or "focal_anchor"), "targetNext": f"s{min(len(beats), idx + 2):03d}"}
                ),
            },
            "worldKey": str((mind_worlds[idx] if idx < len(mind_worlds) else {}).get("worldKey") or vd.get("worldKey") or f"world_{idx + 1:02d}_{vmod.lower()}"),
            "layerType": str((mind_worlds[idx] if idx < len(mind_worlds) else {}).get("plateOrMesh") or vd.get("layerType") or ("true_3d_threejs" if vis_mode == "3D" else "photoreal_plate_25d")),
            "cinemaSpec": dict(
                (mind_worlds[idx] if idx < len(mind_worlds) else {}).get("cinemaSpec")
                or mind_plan.get("cinemaSpec")
                or {
                    "enableV103": True,
                    "lookProfile": str(mind_plan.get("lookProfile") or vd.get("lookProfile") or "clean_science_editorial"),
                    "drtMode": "agx_punchy",
                    "focalMm": 85 if is_twist else (24 if vmod in {"GlobeChokepoint3D", "TerrainMap3D", "CityScaleCubes3D"} else (35 if idx in {0, len(beats) - 1} else 50)),
                    "fStop": 1.4 if is_twist else (5.6 if vmod in {"GlobeChokepoint3D", "TerrainMap3D", "CityScaleCubes3D"} else (2.0 if idx in {0, len(beats) - 1} else 2.8)),
                    "focusDistM": 1.6 if vis_mode == "3D" else 2.8,
                    "halation": {"enabled": False, "thresh": 1.15, "strength": 0.0},
                    "atmosphere": {"environmentClass": "macro_tabletop" if vis_mode == "3D" else "interior_studio", "fog": False, "tyndallBeams": False},
                }
            ),
            "audioAndSync": {
                "bgmStem": bgm_stem,
                "bgmDuckDb": -22,
                "bgmDropMs": 650 if is_twist else 0,
                "jCutMs": -50,
                "lCutMs": 120,
                "sfxSyncTolFrames": 1,
                "sfxCues": sfx_list,
                "targetLufs": -14.2,
                "preAacCeilingDbfs": -1.8,
            },
            "multiAspectAndSafety": {
                "platforms": plats,
                "formatProfile": fmt_key,
                "safeTopPx": 250 if fmt_key == "shorts_9x16" else 72,
                "safeBottomPx": bottom_safe,
                "smartCropSalience": True,
                "claimId": claim_match.group(1) if claim_match else None,
                "midrollSafePause": bool(fmt_key == "long_16x9" and hold_after >= 0.5 and start_s >= 90.0),
                "hostMode": str(b.get("hostMode") or "NONE"),
            },
            "renderBudgetAndQA": {
                "targetDevice": "colab_gpu" if vis_mode == "3D" and dur >= 4.0 else "cloud_cpu",
                "cloudWorkersCap": 2,
                "stillsFrames": [int(round(dur * fps * 0.2)), int(round(dur * fps * 0.75))],
                "readcheckRequired": True,
                "honestGapNote": "",
            },
            "userOverride": {"locked": False, "lockedFields": [], "manualNote": ""},
            "passHistory": [],
        }
        scenes.append(scene)
        t_acc = end_s

    durs = [s["timingAndClock"]["durationSec"] for s in scenes]
    macros = build_macro_sheets(scenes, channel, fmt_key, base_lut, base_grade)
    vdoc: dict[str, Any] = {
        "schemaVersion": "visual_script.v10",
        "stage": "pass1_draft",
        "slug": slug,
        "title": ep.get("title") or slug.replace("-", " ").title(),
        "channel": channel,
        "language": lang,
        "platforms": plats,
        "formatProfile": fmt_key,
        "fps": fps,
        "totalDurationSec": round(t_acc, 2),
        "durationCv": _duration_cv(durs),
        "hookAudit": hook_rep,
        "openMontagePlaybook": {"name": om_playbook.get("name"), "format": fmt_key},
        "deepeshStyleRef": d_style.get("name") if isinstance(d_style, dict) else "vox",
        "macroSheets": macros,
        "scenes": scenes,
    }

    if write_files and out_dir is not None:
        plan_dir = out_dir / "plan"
        plan_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(plan_dir / "visual_script.v1.json", vdoc)
        (plan_dir / "visual_script.md").write_text(render_visual_script_markdown(vdoc), encoding="utf-8")
        # Also write storyboard sheet from base episode scaffold
        render_storyboard_sheet(ep, base["audit"], plan_dir / "storyboard_sheet.png", language=lang, platforms=plats)
    return vdoc


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Pass 1 Draft Visual Script Generator (19 blocks + 4 macro sheets).")
    ap.add_argument("--script", type=Path, required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--channel", default="main")
    ap.add_argument("--lang", default="hinglish")
    ap.add_argument("--platforms", default="youtube_shorts")
    ap.add_argument("--target-sec", type=float, default=None)
    ap.add_argument("--out-dir", type=Path, default=None)
    ns = ap.parse_args(argv)
    plats = [x.strip() for x in ns.platforms.split(",") if x.strip()]
    out_dir = ns.out_dir or (PROJECT_ROOT / "episodes" / ns.slug)
    vdoc = generate_visual_script_pass1(
        script_text=ns.script.read_text(encoding="utf-8"),
        slug=ns.slug,
        channel=ns.channel,
        lang=ns.lang,
        platforms=plats,
        target_sec=ns.target_sec,
        out_dir=out_dir,
    )
    print(f"PASS 1 DRAFT READY -> {out_dir / 'plan' / 'visual_script.v1.json'} ({len(vdoc['scenes'])} scenes, {vdoc['totalDurationSec']}s, CV={vdoc['durationCv']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
