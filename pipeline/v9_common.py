#!/usr/bin/env python3
"""Shared configuration, canonical V9 enums, and atomic I/O helpers."""

from __future__ import annotations

import json
import os
import tempfile
import tomllib
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = PROJECT_ROOT / "config"
MODELS_TOML = CONFIG_DIR / "models.toml"
CHANNELS_DIR = CONFIG_DIR / "channels"
ASSETS_DIR = PROJECT_ROOT / "assets"
LUTS_DIR = ASSETS_DIR / "luts"
AUDIO_VAULT_DIR = ASSETS_DIR / "audio"
CLOUD_DIR = PROJECT_ROOT / "cloud"
EPISODES_DIR = PROJECT_ROOT / "episodes"

VISUAL_MODULES = (
    "TornStripUnroll",
    "ThermalReceiptPrinter",
    "DetectiveDeskHost",
    "PolarityFlipXRay",
    "SplitEvidencePresenter",
    "GoboDarkDesk",
    "ZOcclusionCounterHero",
    "GeoLayers3DFlight",
    "SubSecondMontage",
    "GlobeChokepoint3D",
    "IsometricDiorama3D",
    "CityScaleCubes3D",
    "CutawayMatrix3D",
    "PaperDoodleStage",
    "GsapMotionStage",
    "DepthParallaxMesh3D",
    "TerrainMap3D",
    "StudioHero3D",
    "CanvasGenerativeStage",
    "SplitTalkingHead",
    "LottieRiveStage",
    "AnatomyXRay3D",
    "ChartDataRaceStage",
    "CodeIdeStage",
)

DARK_POLARITY_MODULES = frozenset({"PolarityFlipXRay", "GoboDarkDesk"})

MOTION_CURVES = (
    "TACTILE_SNAP",
    "WHIP_PAN",
    "SPRING_SLAM",
    "MAP_GLIDE",
    "EDITORIAL_EASE",
    "LINEAR_TICK",
    "BREATH_FLOAT",
    "STAMP_DECEL",
    "MAP_FLY",
    "EASE_OUT_QUAD",
    "EASE_IN_OUT_QUAD",
    "EASE_IN_OUT_EXPO",
    "EASE_OUT_QUART",
    "EASE_OUT_CIRC",
    "CRASH_IN",
    "POP_OVER",
    "SNAP_SETTLE",
    "SOFT_LAND",
    "ACCEL_EXIT",
    "GLIDE",
)

SNAPPY_CURVES = frozenset({
    "TACTILE_SNAP",
    "WHIP_PAN",
    "SPRING_SLAM",
    "STAMP_DECEL",
    "EASE_OUT_CIRC",
    "EASE_IN_OUT_EXPO",
    "CRASH_IN",
    "POP_OVER",
    "SNAP_SETTLE",
    "SOFT_LAND",
    "ACCEL_EXIT",
    "GLIDE",
})

CAMERA_MODES = (
    "static_drift",
    "dutch_slam",
    "yoyo_focus",
    "corkboard_glide",
    "tip_follow",
    "vertical_scroll",
    "crane_orbit",
)
# Exact mirror of src/core/cineLensPresets.ts CineLensComboId (checked by test_63!)
CINE_LENS_COMBOS = (
    "s35-24",
    "s35-35",
    "s35-50",
    "s35-85",
    "ff-24",
    "ff-50",
    "ff-85",
)

LIGHTING_MODES = (
    "clean_daylight",
    "daylight_kraft",
    "tungsten_cone",
    "gobo_blinds",
    "polar_crimson_dark",
    "rack_focus_dof",
)

TRANSITION_TYPES = (
    "whip_blur",
    "light_leak_flash",
    "halftone_dot",
    "mosaic_glitch",
    "silhouette_wipe",
    "book_page_turn",
    "polaroid_morph",
    "cut_the_curve",
    "zoom_through",
    "inverse_zoom_through",
    "rack_focus_cut",
)

HOST_MODES = ("NONE", "DESK_HERO", "SPLIT_EVIDENCE", "CORNER_PIP", "WORLD_3D_EMBED")
HOST_POSES = ("neutral_explain", "lean_forward_intense", "point_exhibit", "skeptical_hands")
RENDER_MODES = ("off", "auto", "mix", "hybrid")
RENDER_ENGINES = (
    "remotion",
    "remotion-v9",
    "three",
    "explainer-video",
    "cpp-3d",
    "vork",
    "manim-ce",
    "mitsuba-3",
    "three-pathtracer",
    "jolteon",
    "sculta-bonedry",
    "ltx-video",
    "raw-edl",
    "earshot",
    "claude-draw",
    "codefilm-webgl",
    "webgpu-vrooom",
    "effectcraft",
    "3d-animator-look",
    "video-shotcraft",
    "deepesh-style",
    "img2threejs-pbr",
    "img2threejs",
    "realistic-stage-3d",
    "banana3-25d",
    "gl-transitions-remotion",
    "hyperframes",
    "prisma-cpu",
)
NARRATIVE_ACTS = ("ACT1_HOOK", "ACT2_STAKES", "ACT3_LOOP", "ACT4_CLIMAX", "ACT5_ECHO")
STORY_BEAT_TYPES = (
    "HOOK_IN_MEDIAS_RES",
    "HUMAN_ANCHOR",
    "CHEKHOV_PLANT",
    "SYSTEMIC_MYTH",
    "MICRO_PAYOFF",
    "REHOOK_BUT",
    "CALM_BEFORE_STORM",
    "FALSE_RESOLUTION",
    "CHEKHOV_PAYOFF",
    "ECHO_OUTRO",
)

BGM_STEMS = (
    "bgm_ticking.mp3",
    "bgm_tension.mp3",
    "bgm_groove.mp3",
    "bgm_calm.mp3",
    "bgm.mp3",
)

FOLEY_CUES = (
    "paper_tear",
    "page_curl",
    "page_flip_fast",
    "stamp_slam",
    "typewriter_tick",
    "splitflap_clack",
    "marker_brush",
    "brush_circle",
    "whip_air_04s",
    "curtain_wipe",
    "shutter_snap",
    "clock_tick",
    "geiger_tick",
    "glitch_burst",
    "radar_ping",
    "coin_clink",
    "sub_pulse_tight",
    "whoosh",
    "click",
    "pop",
    "riser",
    "sub_drop",
)

PLACEHOLDER_PATTERNS = (
    "$22b peak",
    "lorem ipsum",
    "tbd",
    "placeholder",
    "[insert",
    "example.com",
    "dummy stat",
)


def load_models_config(path: Path = MODELS_TOML) -> dict[str, Any]:
    with path.open("rb") as f:
        return tomllib.load(f)


def load_channel_config(niche: str) -> dict[str, Any]:
    candidate = CHANNELS_DIR / f"{niche}.json"
    if not candidate.exists():
        available = sorted(p.stem for p in CHANNELS_DIR.glob("*.json"))
        raise FileNotFoundError(
            f"Unknown channel niche '{niche}'. Available: {', '.join(available)}"
        )
    return json.loads(candidate.read_text(encoding="utf-8"))


def load_sound_catalog() -> dict[str, Any]:
    catalog_path = AUDIO_VAULT_DIR / "sound_catalog.json"
    if not catalog_path.exists():
        return {"bgm": list(BGM_STEMS), "sfx": list(FOLEY_CUES)}
    return json.loads(catalog_path.read_text(encoding="utf-8"))


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def atomic_write_json(path: Path, data: Any, indent: int = 2) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=indent) + "\n"
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(payload)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise
