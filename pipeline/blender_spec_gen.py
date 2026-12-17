#!/usr/bin/env python3
"""Semantic Multi-Mode Blender Director & Shot Planner (`auto` | `mix` | `full-blender`).

Runs on Phone in <100ms (`$0` GPU load) so Cloud Blender (`cloud/blender_broll_builder.py`) receives
exact per-beat shot decisions, procedural archetypes, custom `.py` scene hooks, AgX palettes,
lens/camera choreography, and native aspect ratio (`1920x1080` or `1080x1920`), while Remotion
still composites captions (`MuseumSubtitleBar`), host rig (`TalkingHostRig`), HUD headlines,
transitions, and `-14.2 LUFS` mastered audio over every shot.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import atomic_write_json, load_json

NICHE_BLENDER_DEFAULTS: dict[str, dict[str, Any]] = {
    "business": {"preset": "daylight", "floor_hex": "#EAE3D2", "accent_hex": "#1D4E5F", "lens": 42.0, "camera_move": "crane"},
    "geopolitics": {"preset": "noir", "floor_hex": "#131722", "accent_hex": "#1546C0", "lens": 38.0, "camera_move": "orbit"},
    "mystery": {"preset": "amber", "floor_hex": "#1A1410", "accent_hex": "#8C6A2B", "lens": 50.0, "camera_move": "push_in"},
    "postmortem": {"preset": "noir", "floor_hex": "#141112", "accent_hex": "#C2410C", "lens": 45.0, "camera_move": "crane"},
    "science": {"preset": "daylight", "floor_hex": "#E6E3DC", "accent_hex": "#0B6B58", "lens": 40.0, "camera_move": "orbit"},
    "wealth": {"preset": "amber", "floor_hex": "#161914", "accent_hex": "#165B33", "lens": 45.0, "camera_move": "push_in"},
}

PREFERRED_HERO_MODULES = (
    "ZOcclusionCounterHero",
    "GoboDarkDesk",
    "IsometricDiorama3D",
    "CityScaleCubes3D",
    "CutawayMatrix3D",
    "PolarityFlipXRay",
    "DetectiveDeskHost",
)

ARCHETYPE_RULES: list[tuple[str, tuple[str, ...], tuple[str, ...]]] = [
    (
        "cutaway_housing",
        ("cutaway", "cross section", "cross-section", "engine", "turbine", "rotor", "valve", "piston", "reactor", "housing", "chamber", "inside", "machine", "mechanical"),
        ("CutawayMatrix3D",),
    ),
    (
        "exploded_assembly",
        ("chip", "silicon", "transistor", "wafer", "processor", "gpu", "pcb", "circuit", "battery", "hardware", "exploded", "lithography", "semiconductor", "repeater"),
        ("CutawayMatrix3D", "ZOcclusionCounterHero"),
    ),
    (
        "flow_network",
        ("pipeline", "subsea", "cable", "fiber", "strait", "hormuz", "tanker", "corridor", "packet", "network", "grid", "transmission", "shipping", "cargo", "sea"),
        ("GlobeChokepoint3D", "GeoLayers3DFlight"),
    ),
    (
        "city_monolith",
        ("billion", "trillion", "arab", "kharab", "skyscraper", "monolith", "city", "scale", "gdp", "valuation", "debt", "wealth", "economy"),
        ("CityScaleCubes3D",),
    ),
    (
        "dossier_tower",
        ("building", "tower", "vault", "crime", "floor", "warehouse", "room", "raid", "laser", "surveillance", "security", "dossier", "stealth", "lock", "tala"),
        ("IsometricDiorama3D", "GoboDarkDesk", "PolarityFlipXRay"),
    ),
]

ARCHETYPE_ROTATION = (
    "cutaway_housing",
    "flow_network",
    "exploded_assembly",
    "city_monolith",
    "dossier_tower",
)
ARCHETYPE_SKILL_PROFILES: dict[str, list[str]] = {
    "cutaway_housing": ["blender-director", "hard-surface", "blender-modeler", "materials", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "exploded_assembly": ["blender-director", "hard-surface", "blender-modeler", "materials", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "flow_network": ["blender-director", "procedural-modeling", "geometry-nodes", "materials", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "city_monolith": ["blender-director", "environment-artist", "procedural-modeling", "brutalist-mood", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "dossier_tower": ["blender-director", "archviz", "noir-style", "dark-gritty-mood", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "hero_glb": ["blender-director", "prop-artist", "lookdev", "lighting", "camera-cinematography", "compositing", "qa-review"],
    "custom_bpy": ["blender-director", "blender-modeler", "materials", "lighting", "camera-cinematography", "compositing", "qa-review"],
}
CAMERA_ROTATION = ("crane", "orbit", "push_in", "dolly_pan")
LENS_ROTATION = (38.0, 42.0, 50.0, 35.0)
REUSABLE_GLB_PRESETS = {"full_stage", "ZOcclusionCounterHero", "CityScaleCubes3D", "CutawayMatrix3D", "IsometricDiorama3D"}


def detect_style_shader(text_lower: str, vmod: str) -> str:
    """Route `blender-skills` shader look (`pbr` | `cel_toon` | `blueprint_xray`) from beat mood."""
    if _keyword_score(text_lower, ("anime", "cartoon", "cel", "comic", "stylized", "doodle")) > 0 or vmod == "PaperDoodleStage":
        return "cel_toon"
    if _keyword_score(text_lower, ("xray", "x-ray", "blueprint", "schematic", "scan", "internal")) > 0 or vmod == "PolarityFlipXRay":
        return "blueprint_xray"
    return "pbr"


def _keyword_score(text_lower: str, keywords: tuple[str, ...]) -> int:
    return sum(1 for kw in keywords if re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text_lower))


def classify_beat_for_blender(
    beat: dict[str, Any],
    beat_idx: int,
    episode_dir: Path | None = None,
) -> dict[str, Any]:
    """Score a single beat to decide `remotion` vs `blender` and pick archetype/custom bpy/glb."""
    bid = str(beat.get("id") or f"b{beat_idx + 1:03d}")
    vmod = str(beat.get("visualModule") or "TornStripUnroll")
    vdata = beat.get("visualData") or {}
    narration = str(beat.get("narration") or "").lower()
    headline = str((beat.get("typography") or {}).get("headline") or "").lower()
    text_blob = f"{narration} {headline}"

    if episode_dir is not None:
        custom_py = episode_dir / "blender_shots" / f"{bid}.py"
        if custom_py.is_file():
            return {
                "beat_id": bid,
                "archetype": "custom_bpy",
                "score": 12,
                "reason": f"Custom bpy script present: {custom_py.name}",
                "scene_py": f"episodes/{episode_dir.name}/blender_shots/{bid}.py",
                "glb_path": str(vdata.get("glbPropPath") or ""),
            }

    if vdata.get("blenderArchetype"):
        explicit = str(vdata["blenderArchetype"])
        return {
            "beat_id": bid,
            "archetype": explicit,
            "score": 10,
            "reason": f"Explicit visualData.blenderArchetype={explicit}",
            "scene_py": "",
            "glb_path": str(vdata.get("glbPropPath") or ""),
        }

    if vdata.get("glbPropPath"):
        return {
            "beat_id": bid,
            "archetype": "hero_glb",
            "score": 9,
            "reason": f"Beat carries GLB prop {vdata['glbPropPath']}",
            "scene_py": "",
            "glb_path": str(vdata["glbPropPath"]),
        }

    best_arch = ARCHETYPE_ROTATION[beat_idx % len(ARCHETYPE_ROTATION)]
    best_score = 0
    matched_reason = f"Rotated fallback ({best_arch})"

    for arch, kws, mod_hints in ARCHETYPE_RULES:
        sc = _keyword_score(text_blob, kws)
        if vmod in mod_hints:
            sc += 1
        if sc > best_score:
            best_score = sc
            best_arch = arch
            matched_reason = f"Semantic match -> {arch} (score={sc})"

    if beat.get("tensionPeak"):
        best_score += 2
        matched_reason += " + tensionPeak"
    if vmod in {"DetectiveDeskHost", "ThermalReceiptPrinter", "TornStripUnroll"} and best_score < 2:
        # Pure desk/receipt/newspaper beats prefer fast Remotion editorial in `auto`
        best_score = 0

    return {
        "beat_id": bid,
        "archetype": best_arch,
        "score": best_score,
        "reason": matched_reason,
        "scene_py": "",
        "glb_path": "",
    }


def select_hero_beat(episode: dict[str, Any]) -> dict[str, Any]:
    beats = episode.get("beats") or []
    if not beats:
        raise ValueError("Episode has zero beats")

    for b in beats:
        if (b.get("visualData") or {}).get("glbPropPath"):
            return b
    for b in beats:
        if b.get("tensionPeak") and b.get("visualModule") in PREFERRED_HERO_MODULES:
            return b
    for mod in PREFERRED_HERO_MODULES:
        for b in beats:
            if b.get("visualModule") == mod:
                return b
    return beats[0]


def _make_shot_entry(
    beat: dict[str, Any],
    beat_idx: int,
    decision: dict[str, Any],
    niche: str,
    defaults: dict[str, Any],
    fps: int,
    width: int,
    height: int,
    samples: int,
    slug: str,
    presentation: str,
    single_shot_legacy_rel: str | None = None,
) -> dict[str, Any]:
    bid = str(beat.get("id") or f"b{beat_idx + 1:03d}")
    # +0.50s TransitionSeries overlap headroom so <OffthreadVideo> never freezes on final 8 overlap frames
    dur_sec = max(2.0, min(12.5, float(beat.get("durationSec") or 4.5) + 0.50))
    vmod = str(beat.get("visualModule") or "ZOcclusionCounterHero")
    # Polarity diversity: dark twist beats use noir even on daylight niches
    preset = "noir" if vmod in {"GoboDarkDesk", "PolarityFlipXRay", "IsometricDiorama3D"} else str(defaults["preset"])
    cam_move = CAMERA_ROTATION[beat_idx % len(CAMERA_ROTATION)]
    lens = LENS_ROTATION[beat_idx % len(LENS_ROTATION)]
    out_rel = single_shot_legacy_rel or f"episodes/{slug}/assets_raw/blender_shots/{bid}.mp4"
    nar_lower = str(beat.get("narration") or "").lower()
    arch = str(decision["archetype"])
    style_shader = detect_style_shader(nar_lower, vmod)

    return {
        "beat_id": bid,
        "beat_index": beat_idx,
        "visual_module": vmod,
        "archetype": arch,
        "style_shader": style_shader,
        "compositor": True,
        "blender_skills": list(ARCHETYPE_SKILL_PROFILES.get(arch, ARCHETYPE_SKILL_PROFILES["custom_bpy"])),
        "score": decision["score"],
        "reason": decision["reason"],
        "presentation": presentation,
        "preset": preset,
        "floor_hex": defaults["floor_hex"],
        "accent_hex": defaults["accent_hex"],
        "lens": lens,
        "camera_move": cam_move,
        "samples": int(samples),
        "seconds": round(dur_sec, 2),
        "fps": fps,
        "width": width,
        "height": height,
        "glb_path": decision["glb_path"] or "assets/3d/fintech_vault_prop.glb",
        "scene_py": decision["scene_py"],
        "video_broll_rel": out_rel,
    }


def plan_blender_shots(
    episode: dict[str, Any],
    mode: str | None = None,
    samples: int = 48,
    max_shots: int = 6,
    width: int | None = None,
    height: int | None = None,
    episode_dir: Path | None = None,
) -> dict[str, Any]:
    """Build multi-mode Blender shot plan (`auto` | `mix` | `full-blender`) plus backward-compatible hero fields."""
    slug = str(episode.get("slug") or "episode")
    niche = str(episode.get("niche") or "geopolitics")
    defaults = NICHE_BLENDER_DEFAULTS.get(niche, NICHE_BLENDER_DEFAULTS["geopolitics"])
    render_mode = (mode or str(episode.get("renderMode") or "auto")).strip().lower()
    if render_mode not in {"auto", "mix", "full-blender"}:
        render_mode = "auto"

    ep_mode = str(episode.get("mode") or "pilot")
    out_w = int(width or (1080 if ep_mode == "shorts-9x16" else 1920))
    out_h = int(height or (1920 if ep_mode == "shorts-9x16" else 1080))
    fps = int(episode.get("fps") or 30)
    beats = list(episode.get("beats") or [])
    if not beats:
        raise ValueError("Episode has zero beats")

    classified = [(idx, b, classify_beat_for_blender(b, idx, episode_dir=episode_dir)) for idx, b in enumerate(beats)]
    selected: list[tuple[int, dict[str, Any], dict[str, Any], str]] = []

    if render_mode == "full-blender":
        prev_arch: str | None = None
        for idx, b, dec in classified:
            d = dict(dec)
            # Ensure back-to-back variety if consecutive shots had identical non-custom archetype
            if d["archetype"] not in {"custom_bpy", "hero_glb"} and d["archetype"] == prev_arch:
                d["archetype"] = ARCHETYPE_ROTATION[(idx + 1) % len(ARCHETYPE_ROTATION)]
            prev_arch = d["archetype"]
            selected.append((idx, b, d, "full_stage"))
    elif render_mode == "mix":
        ranked = sorted(classified, key=lambda x: (-x[2]["score"], x[0]))
        cap = min(max_shots, len(beats)) if max_shots <= 1 else max(2, min(max_shots, len(beats)))
        chosen_idxs = {x[0] for x in ranked[:cap]}
        hero_b = select_hero_beat(episode)
        hero_id = str(hero_b.get("id"))
        for idx, b, dec in classified:
            if idx in chosen_idxs or str(b.get("id")) == hero_id:
                pres = "full_stage" if (str(b.get("id")) == hero_id or b.get("visualModule") in REUSABLE_GLB_PRESETS) else "pip_exhibit"
                selected.append((idx, b, dec, pres))
    else:
        # `auto`: only beats needing physical 3D explainers / cutaways / custom bpy / glb props
        cap = max(1, min(max_shots, max(2, math.ceil(len(beats) * 0.45)))) if len(beats) > 1 else 1
        candidates = [x for x in classified if x[2]["score"] >= 2]
        candidates.sort(key=lambda x: (-x[2]["score"], x[0]))
        chosen_idxs = {x[0] for x in candidates[:cap]}
        for idx, b, dec in classified:
            if idx in chosen_idxs:
                pres = "full_stage" if (dec["score"] >= 3 or b.get("visualModule") in REUSABLE_GLB_PRESETS) else "pip_exhibit"
                selected.append((idx, b, dec, pres))

    hero_beat = select_hero_beat(episode)
    hero_id = str(hero_beat.get("id"))
    single_shot_mode = len(selected) == 1

    shots = [
        _make_shot_entry(
            beat=b,
            beat_idx=idx,
            decision=dec,
            niche=niche,
            defaults=defaults,
            fps=fps,
            width=out_w,
            height=out_h,
            samples=samples,
            slug=slug,
            presentation=pres,
            single_shot_legacy_rel=f"episodes/{slug}/assets_raw/blender_hero.mp4" if single_shot_mode else None,
        )
        for idx, b, dec, pres in selected
    ]

    vdata_hero = hero_beat.get("visualData") or {}
    dur_hero = max(3.0, min(8.0, float(hero_beat.get("durationSec") or 5.0)))
    glb_rel = str(vdata_hero.get("glbPropPath") or "assets/3d/fintech_vault_prop.glb")

    remotion_count = len(beats) - len(shots)
    return {
        "schemaVersion": "v9.0",
        "slug": slug,
        "niche": niche,
        "render_mode": render_mode,
        "target_beat_id": hero_id,
        "visual_module": str(hero_beat.get("visualModule")),
        "preset": defaults["preset"],
        "floor_hex": defaults["floor_hex"],
        "accent_hex": defaults["accent_hex"],
        "lens": defaults["lens"],
        "camera_move": defaults["camera_move"],
        "samples": int(samples),
        "seconds": round(dur_hero, 2),
        "fps": fps,
        "glb_path": glb_rel,
        "video_broll_rel": shots[0]["video_broll_rel"] if shots else f"episodes/{slug}/assets_raw/blender_hero.mp4",
        "shot_count": len(shots),
        "remotion_beat_count": remotion_count,
        "decision_summary": f"mode={render_mode}: {len(shots)} Blender beat(s), {remotion_count} Remotion beat(s); post-composite captions/host/audio applied to ALL {len(beats)} beats",
        "shots": shots,
        "blender_skills_profile": {
            "naming": "COL_Geo/COL_Lights/COL_Cameras + SM_* + MAT_LightInst_*",
            "color_management": "AgX",
            "denoiser": "OPTIX",
        },
    }


def build_blender_spec(episode: dict[str, Any], samples: int = 48) -> dict[str, Any]:
    """Legacy single-hero wrapper over `plan_blender_shots(..., mode='mix')`."""
    return plan_blender_shots(episode, mode="mix", samples=samples, max_shots=1)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Semantic multi-mode Blender 3D shot planner (auto | mix | full-blender).")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--mode", default=None, choices=["auto", "mix", "full-blender"], help="Render mode override (defaults to episode.renderMode or auto).")
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--max-shots", type=int, default=6)
    p.add_argument("--width", type=int, default=None)
    p.add_argument("--height", type=int, default=None)
    args = p.parse_args(argv)

    ep = load_json(args.episode)
    plan = plan_blender_shots(
        ep,
        mode=args.mode,
        samples=args.samples,
        max_shots=args.max_shots,
        width=args.width,
        height=args.height,
        episode_dir=args.episode.parent,
    )
    out_path = args.out or (args.episode.parent / "blender_shots.json")
    atomic_write_json(out_path, plan)
    print(
        json.dumps(
            {
                "ok": True,
                "out": str(out_path),
                "render_mode": plan["render_mode"],
                "shot_count": plan["shot_count"],
                "target_beat_id": plan["target_beat_id"],
                "preset": plan["preset"],
            }
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
