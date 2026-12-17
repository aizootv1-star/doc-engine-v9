#!/usr/bin/env python3
"""Unified 5-Engine Hybrid Director & Multi-Cloud Workload Router (`V9-ULTIMATE`).

Routes every episode beat scene-by-scene across 5 rendering engines:
  1. `remotion-v9`    — Editorial paper/receipts/host/counters/maps (native React/Three)
  2. `explainer-video`— 132 YouTube Canvas/SVG/Three.js styles (`github_cpu` Chromium)
  3. `cpp-3d`         — 630 pure-CPU C++20 optics/weather/film styles (`github_cpu` c++20)
  4. `blender`        — Blender 4.2 Cycles OPTIX/AgX (`kaggle_gpu` 2x T4 / `colab_gpu`)
  5. `vork`           — Vulkan ray-query path tracing (`colab_gpu` L4+, auto-fallback -> `blender` on T4)

Every external pre-rendered beat clip converges back into Remotion `MainV9` (`EngineFullStage` /
`BrollExhibitOverlay`) for Hinglish captions (`MuseumSubtitleBar`), talking host lip-sync,
HUD callouts, whip/light-leak transitions, `1440p` `bt709` conform, and `-14.2 LUFS` J-cut audio.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from blender_spec_gen import (
    ARCHETYPE_SKILL_PROFILES,
    NICHE_BLENDER_DEFAULTS,
    classify_beat_for_blender,
    plan_blender_shots,
)
from v9_common import atomic_write_json, load_json

# Curated verified IDs from `$HOME/.cache/doorlessai/explainer-video/styles/`
EXPLAINER_STYLE_RULES: list[tuple[str, tuple[str, ...], list[str]]] = [
    ("vox-halftone", ("vox", "halftone", "shoreline", "city hall", "neighborhood", "urban plan", "relief map"), ["explainer-video"]),
    ("geopolitics-chokepoint", ("hormuz", "strait", "geopolitical", "chokepoint", "blockade", "maritime route", "tariff route"), ["explainer-video"]),
    ("branch-hardware-3d", ("transistor", "voltage", "gate", "nanometer", "mosfet", "silicon wafer", "cpu die"), ["explainer-video"]),
    ("llm-transformer-3d", ("token", "attention", "transformer", "neural matrix", "embedding", "llm", "context window"), ["explainer-video"]),
    ("wealth-scale-skyscraper", ("billion cubes", "million-dollar", "1,000 cubes", "skyscraper stack", "size comparison", "trillion scale"), ["explainer-video"]),
    ("fern-3d-crime-room", ("crime scene", "room b", "seven seconds", "forensic floor plan", "security walk"), ["explainer-video"]),
    ("lemmino-noir-dossier", ("minimalist mystery", "witness", "missing person", "seventy-five minutes", "dossier timeline"), ["explainer-video"]),
    ("desktop-stickman-studio", ("stickman", "stick figure", "cursor", "marquee", "desktop code", "alan becker"), ["explainer-video"]),
    ("clean-vector-explainer", ("kurzgesagt", "prism", "dispersion", "cosmos", "atom", "biology", "molecule"), ["explainer-video"]),
    ("3d-globe-network", ("orbital", "satellite", "undersea cable", "transatlantic", "low earth orbit", "neoexplains"), ["explainer-video"]),
]

# Curated verified SQLite IDs from `cpp-3d-styles/skills/code-to-video-cpp/scripts/styles.py`
CPP3D_STYLE_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("503", ("rain", "wet street", "puddle", "asphalt", "headlamp", "night reflection", "neon street", "tram")),
    ("566", ("sodium street", "amber night", "monochrome beam", "dark highway", "streetlamp")),
    ("267", ("wind tunnel", "light pipe", "aerodynamic", "streamline", "contour line")),
    ("wet-enamel", ("brass", "enamel", "scratch", "signal lamp", "shutter blade", "water droplet", "corrosion")),
]

VORK_KEYWORDS = ("volumetric smoke", "caustic", "cloth physics", "rigid fracture", "million birds", "crowd simulation", "fluid spill")


def _kw_hits(text_lower: str, kws: tuple[str, ...]) -> int:
    return sum(1 for kw in kws if re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text_lower))


def _load_verified_explainer_styles() -> set[str]:
    root = Path(os.environ.get("EXPLAINER_ROOT") or (Path.home() / ".cache" / "doorlessai" / "explainer-video"))
    sdir = root / "styles"
    if not sdir.is_dir():
        return set()
    return {p.name for p in sdir.iterdir() if p.is_dir() and (p / "STYLE.md").is_file()}


def _classify_beat_hybrid(
    beat: dict[str, Any],
    beat_idx: int,
    slug: str,
    niche: str,
    mode: str,
    episode_dir: Path | None,
    verified_explainer: set[str],
    prefer_vork: bool,
) -> dict[str, Any]:
    bid = str(beat.get("id") or f"b{beat_idx + 1:03d}")
    vmod = str(beat.get("visualModule") or "TornStripUnroll")
    vdata = beat.get("visualData") or {}
    nar_lower = str(beat.get("narration") or "").lower()
    head_lower = str((beat.get("typography") or {}).get("headline") or "").lower()
    blob = f"{nar_lower} {head_lower}"
    dur_sec = round(max(1.5, min(12.0, float(beat.get("durationSec") or 4.5))), 2)

    # 1. Explicit per-beat custom script overrides (`blender_shots/<id>.py` or `engine_shots/<id>.{cpp,html}`)
    if episode_dir is not None:
        if (episode_dir / "engine_shots" / f"{bid}.cpp").is_file() and mode != "full-blender":
            return {
                "beat_id": bid,
                "durationSec": dur_sec,
                "render_engine": "cpp-3d",
                "engine_style_id": "custom_cpp",
                "source_file": f"episodes/{slug}/engine_shots/{bid}.cpp",
                "compute_target": "github_cpu",
                "presentation": "full_stage",
                "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
                "recommended_skills": ["code-to-video-cpp"],
                "reason": "Custom per-beat C++20 script",
            }
        if (episode_dir / "engine_shots" / f"{bid}.html").is_file() and mode != "full-blender":
            return {
                "beat_id": bid,
                "durationSec": dur_sec,
                "render_engine": "explainer-video",
                "engine_style_id": "custom_html",
                "source_file": f"episodes/{slug}/engine_shots/{bid}.html",
                "compute_target": "github_cpu",
                "presentation": "full_stage",
                "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
                "recommended_skills": ["explainer-video"],
                "reason": "Custom per-beat HTML/Three.js explainer scene",
            }

    # 2. Explicit episode/beat engine override
    explicit_engine = str(vdata.get("renderEngine") or "").strip().lower()
    if mode != "full-blender" and explicit_engine in {"cpp-3d", "explainer-video", "vork"}:
        skills = ["code-to-video-cpp"] if explicit_engine == "cpp-3d" else ([explicit_engine])
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": explicit_engine,
            "engine_style_id": str(vdata.get("engineStyleId") or ("503" if explicit_engine == "cpp-3d" else "vox-halftone")),
            "source_file": "",
            "compute_target": "colab_gpu" if explicit_engine == "vork" else "github_cpu",
            "fallback_engine": "blender" if explicit_engine == "vork" else "remotion-v9",
            "presentation": str(vdata.get("blenderPresentation") or "full_stage"),
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": skills,
            "reason": f"Explicit visualData.renderEngine={explicit_engine}",
        }

    # 3. Full-blender forced mode routes cleanly through Blender Cycles + Remotion composite
    b_dec = classify_beat_for_blender(beat, beat_idx, episode_dir=episode_dir)
    if mode == "full-blender":
        arch = str(b_dec["archetype"])
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "blender",
            "engine_style_id": arch,
            "source_file": b_dec["scene_py"],
            "compute_target": "kaggle_gpu",
            "presentation": "full_stage",
            "video_broll_rel": f"episodes/{slug}/assets_raw/blender_shots/{bid}.mp4",
            "recommended_skills": list(ARCHETYPE_SKILL_PROFILES.get(arch, ARCHETYPE_SKILL_PROFILES["custom_bpy"])),
            "reason": f"full-blender mode ({b_dec['reason']})",
            "blender_score": b_dec["score"],
        }

    # 4. Compare scores across cpp-3d, explainer-video, blender, and vork in hybrid/auto/mix mode
    cpp_best_id, cpp_score = "", 0
    for sid, kws in CPP3D_STYLE_RULES:
        sc = _kw_hits(blob, kws)
        if sc > cpp_score:
            cpp_best_id, cpp_score = sid, sc

    exp_best_id, exp_score = "", 0
    for sid, kws, _ in EXPLAINER_STYLE_RULES:
        if verified_explainer and sid not in verified_explainer:
            continue
        sc = _kw_hits(blob, kws)
        if sc > exp_score:
            exp_best_id, exp_score = sid, sc

    vork_score = _kw_hits(blob, VORK_KEYWORDS) + (1 if prefer_vork else 0)
    b_score = int(b_dec["score"])

    # Prefer fast Editorial Remotion when beat is primarily host/receipt/newsstrip without strong 3D signals
    if vmod in {"DetectiveDeskHost", "ThermalReceiptPrinter", "TornStripUnroll", "SplitEvidencePresenter"} and max(cpp_score, exp_score, b_score) < 2:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "remotion-v9",
            "engine_style_id": vmod,
            "source_file": "",
            "compute_target": "remotion_composite",
            "presentation": "native",
            "video_broll_rel": "",
            "recommended_skills": ["documentary-master-26", "v9-ultimate-studio", "remotion-best-practices"],
            "reason": f"Fast native V9 editorial ({vmod})",
        }

    # Pick highest-scoring external/3D engine cleanly
    if b_dec["archetype"] in {"custom_bpy", "hero_glb"} or (b_score >= 2 and b_score >= cpp_score and b_score >= exp_score):
        arch = str(b_dec["archetype"])
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "blender",
            "engine_style_id": arch,
            "source_file": b_dec["scene_py"],
            "compute_target": "kaggle_gpu",
            "presentation": "full_stage" if b_score >= 3 else "pip_exhibit",
            "video_broll_rel": f"episodes/{slug}/assets_raw/blender_shots/{bid}.mp4",
            "recommended_skills": list(ARCHETYPE_SKILL_PROFILES.get(arch, ARCHETYPE_SKILL_PROFILES["custom_bpy"])),
            "reason": b_dec["reason"],
            "blender_score": b_score,
        }

    if prefer_vork and vork_score >= 2:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "vork",
            "engine_style_id": "std/final",
            "source_file": "",
            "compute_target": "colab_gpu",
            "fallback_engine": "blender",
            "presentation": "full_stage",
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": ["vork"],
            "reason": f"Path-traced VFX/physics signals (score={vork_score}; T4 falls back to Blender)",
        }

    if cpp_score >= 1 and cpp_score >= exp_score:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "cpp-3d",
            "engine_style_id": cpp_best_id,
            "source_file": "",
            "compute_target": "github_cpu",
            "presentation": "full_stage",
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": ["code-to-video-cpp"],
            "reason": f"Pure-CPU C++20 optics/atmosphere match -> #{cpp_best_id} (score={cpp_score})",
        }

    if exp_score >= 1 and exp_best_id:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "explainer-video",
            "engine_style_id": exp_best_id,
            "source_file": "",
            "compute_target": "github_cpu",
            "presentation": "full_stage",
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": ["explainer-video"],
            "reason": f"132-template explainer match -> {exp_best_id} (score={exp_score})",
        }

    return {
        "beat_id": bid,
        "durationSec": dur_sec,
        "render_engine": "remotion-v9",
        "engine_style_id": vmod,
        "source_file": "",
        "compute_target": "remotion_composite",
        "presentation": "native",
        "video_broll_rel": "",
        "recommended_skills": ["documentary-master-26", "v9-ultimate-studio", "remotion-best-practices"],
        "reason": f"Default native Remotion V9 module ({vmod})",
    }


def build_hybrid_render_plan(
    episode: dict[str, Any],
    mode: str | None = None,
    prefer_vork: bool = False,
    samples: int = 48,
    width: int | None = None,
    height: int | None = None,
    episode_dir: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Build unified 5-engine `render_plan.json` AND companion `blender_shots.json`."""
    slug = str(episode.get("slug") or "episode")
    niche = str(episode.get("niche") or "geopolitics")
    ep_mode = str(episode.get("mode") or "pilot")
    out_w = int(width or (1080 if ep_mode == "shorts-9x16" else 1920))
    out_h = int(height or (1920 if ep_mode == "shorts-9x16" else 1080))
    fps = int(episode.get("fps") or 30)
    raw_mode = (mode or str(episode.get("renderMode") or "hybrid")).strip().lower()
    if raw_mode not in {"auto", "mix", "hybrid", "full-blender"}:
        raw_mode = "hybrid"

    verified_explainer = _load_verified_explainer_styles()
    beats = list(episode.get("beats") or [])
    if not beats:
        raise ValueError("Episode has zero beats")

    beat_decisions = [
        _classify_beat_hybrid(
            beat=b,
            beat_idx=idx,
            slug=slug,
            niche=niche,
            mode=raw_mode,
            episode_dir=episode_dir,
            verified_explainer=verified_explainer,
            prefer_vork=prefer_vork,
        )
        for idx, b in enumerate(beats)
    ]

    # Build exact Blender shots plan synced to beats assigned to Blender (or fallback_engine='blender')
    blender_mode = "full-blender" if raw_mode == "full-blender" else "mix"
    blender_beats = [d["beat_id"] for d in beat_decisions if d["render_engine"] == "blender" or d.get("fallback_engine") == "blender"]
    blender_plan = plan_blender_shots(
        episode,
        mode=blender_mode,
        samples=samples,
        max_shots=max(1, len(blender_beats)) if raw_mode != "full-blender" else len(beats),
        width=out_w,
        height=out_h,
        episode_dir=episode_dir,
    )
    if raw_mode != "full-blender":
        allowed = set(blender_beats)
        blender_plan["shots"] = [s for s in blender_plan["shots"] if s["beat_id"] in allowed]
        blender_plan["shot_count"] = len(blender_plan["shots"])

    counts: dict[str, int] = {}
    github_cpu_shots: list[dict[str, Any]] = []
    kaggle_gpu_shots: list[dict[str, Any]] = list(blender_plan["shots"])
    colab_overflow_shots: list[dict[str, Any]] = []

    for d in beat_decisions:
        eng = d["render_engine"]
        counts[eng] = counts.get(eng, 0) + 1
        d_full = {
            **d,
            "renderSeconds": round(float(d["durationSec"]) + 0.50, 2),
            "width": out_w,
            "height": out_h,
            "fps": fps,
            "aspect": "9:16" if out_h > out_w else "16:9",
        }
        if d["compute_target"] == "github_cpu":
            github_cpu_shots.append(d_full)
        elif d["compute_target"] == "colab_gpu":
            colab_overflow_shots.append(d_full)

    plan = {
        "schemaVersion": "v9.0",
        "slug": slug,
        "niche": niche,
        "mode": raw_mode,
        "aspect": "9:16" if out_h > out_w else "16:9",
        "width": out_w,
        "height": out_h,
        "fps": fps,
        "engine_counts": counts,
        "workloads": {
            "github_cpu_shots": github_cpu_shots,
            "kaggle_gpu_blender_shots": kaggle_gpu_shots,
            "colab_vork_or_overflow_shots": colab_overflow_shots,
        },
        "beats": beat_decisions,
        "blender_preset": NICHE_BLENDER_DEFAULTS.get(niche, NICHE_BLENDER_DEFAULTS["geopolitics"])["preset"],
        "post_composite": "Remotion MainV9 handles Hinglish captions, TalkingHostRig, HUD cards, TransitionSeries & -14.2 LUFS audio over ALL beats.",
    }
    return plan, blender_plan


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Unified 5-Engine Hybrid Director & Multi-Cloud Router (V9).")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--mode", default=None, choices=["auto", "mix", "hybrid", "full-blender"])
    p.add_argument("--prefer-vork", action="store_true")
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--width", type=int, default=None)
    p.add_argument("--height", type=int, default=None)
    p.add_argument("--out", type=Path, default=None, help="Output render_plan.json path.")
    p.add_argument("--blender-out", type=Path, default=None, help="Output blender_shots.json path.")
    args = p.parse_args(argv)

    ep = load_json(args.episode)
    plan, blender_plan = build_hybrid_render_plan(
        ep,
        mode=args.mode,
        prefer_vork=args.prefer_vork,
        samples=args.samples,
        width=args.width,
        height=args.height,
        episode_dir=args.episode.parent,
    )
    out_plan = args.out or (args.episode.parent / "render_plan.json")
    out_blender = args.blender_out or (args.episode.parent / "blender_shots.json")
    atomic_write_json(out_plan, plan)
    atomic_write_json(out_blender, blender_plan)
    print(json.dumps({"ok": True, "render_plan": str(out_plan), "blender_shots": str(out_blender), "engine_counts": plan["engine_counts"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
