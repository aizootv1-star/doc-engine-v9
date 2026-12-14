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
AUDIO_VAULT_DIR = ASSETS_DIR / "audio"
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
)

SNAPPY_CURVES = frozenset({"TACTILE_SNAP", "WHIP_PAN", "SPRING_SLAM", "STAMP_DECEL"})

HOST_MODES = ("NONE", "DESK_HERO", "SPLIT_EVIDENCE", "CORNER_PIP", "WORLD_3D_EMBED")
HOST_POSES = ("neutral_explain", "lean_forward_intense", "point_exhibit", "skeptical_hands")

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
