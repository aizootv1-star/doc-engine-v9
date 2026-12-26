#!/usr/bin/env python3
"""Unified 4-Engine Hybrid Director & Multi-Cloud Workload Router (`V9-ULTIMATE`).

Routes every episode beat scene-by-scene across 4 rendering engines:
  1. `remotion-v9`    — Editorial paper/receipts/host/counters/maps, `@remotion/gsap` (`GsapMotionStage`),
                        and `@remotion/three` (`CutawayMatrix3D`, `CityScaleCubes3D`, `GlobeChokepoint3D`,
                        `IsometricDiorama3D`, `<ScultaProp3D>` `.glb` props)
  2. `explainer-video`— 132 YouTube Canvas/SVG/Three.js styles (`github_cpu` Chromium)
  3. `cpp-3d`         — 630 pure-CPU C++20 optics/weather/film styles (`github_cpu` c++20)
  4. `vork`           — Vulkan ray-query path tracing (`colab_gpu` L4+, fallback -> `remotion-v9`)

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

from v9_common import atomic_write_json, load_channel_config, load_json

# Only strictly host/paper/IDE stages stay permanently locked to native Remotion;
# 3D/data/motion stages may pull specialized external B-roll (`pip_exhibit`) when script cues match.
NATIVE_FIRST_MODULES = frozenset({
    "DetectiveDeskHost",
    "ThermalReceiptPrinter",
    "TornStripUnroll",
    "SplitEvidencePresenter",
    "CodeIdeStage",
    "SplitTalkingHead",
})

NATIVE_PROTECTED_NO_CLOBBER = NATIVE_FIRST_MODULES | frozenset({
    "AnatomyXRay3D",
    "ChartDataRaceStage",
    "LottieRiveStage",
    "GsapMotionStage",
    "PaperDoodleStage",
    "CanvasGenerativeStage",
    "DepthParallaxMesh3D",
})

ENGINES_REGISTRY_PATH = Path(__file__).resolve().parent.parent / "config" / "engines_registry.json"


def _load_registry_unavailable() -> set[str]:
    try:
        data = json.loads(ENGINES_REGISTRY_PATH.read_text(encoding="utf-8"))
        return {k for k, v in (data.get("engines") or {}).items() if v.get("status") == "unavailable"}
    except Exception:
        return set()

# Curated verified IDs from `$HOME/.cache/doorlessai/explainer-video/styles/`
EXPLAINER_STYLE_RULES: list[tuple[str, tuple[str, ...], list[str]]] = [
    ("vox-halftone", ("vox", "halftone", "shoreline", "city hall", "neighborhood", "urban plan", "relief map"), ["explainer-video"]),
    ("geopolitics-chokepoint", ("hormuz", "strait", "geopolitical", "chokepoint", "blockade", "maritime route", "tariff route"), ["explainer-video"]),
    ("branch-hardware-3d", ("transistor", "voltage", "gate", "nanometer", "mosfet", "silicon wafer", "cpu die", "lithography", "cutaway", "exploded"), ["explainer-video"]),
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
    allowed_engines: set[str] | None = None,
) -> dict[str, Any]:
    bid = str(beat.get("id") or f"b{beat_idx + 1:03d}")
    vmod = str(beat.get("visualModule") or "TornStripUnroll")
    vdata = beat.get("visualData") or {}
    nar_lower = str(beat.get("narration") or "").lower()
    head_lower = str((beat.get("typography") or {}).get("headline") or "").lower()
    blob = f"{nar_lower} {head_lower}"
    dur_sec = round(max(1.5, min(12.0, float(beat.get("durationSec") or 4.5))), 2)

    if mode == "off":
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
            "reason": f"renderMode=off -> native Remotion V9 ({vmod})",
        }

    # 1. Explicit per-beat custom script overrides (`engine_shots/<id>.{cpp,html}`)
    if episode_dir is not None:
        if (episode_dir / "engine_shots" / f"{bid}.cpp").is_file():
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
        if (episode_dir / "engine_shots" / f"{bid}.prisma.json").is_file():
            pmode = str(vdata.get("prismaMode") or "still_parallax").strip().lower()
            if pmode not in {"still_parallax", "animate", "still"}:
                pmode = "still_parallax"
            return {
                "beat_id": bid,
                "durationSec": dur_sec,
                "render_engine": "prisma-cpu",
                "engine_style_id": str(vdata.get("engineStyleId") or f"prisma_{pmode}"),
                "source_file": f"episodes/{slug}/engine_shots/{bid}.prisma.json",
                "prisma_mode": pmode,
                "prisma_spp": int(vdata.get("prismaSpp") or (96 if pmode in {"still_parallax", "still"} else 48)),
                "prisma_slices": int(vdata.get("prismaSlices") or (1 if pmode in {"still_parallax", "still"} else 4)),
                "prisma_shutter": float(vdata.get("prismaShutter") if vdata.get("prismaShutter") is not None else (0.0 if pmode in {"still_parallax", "still"} else 0.5)),
                "compute_target": "github_cpu",
                "presentation": str(vdata.get("brollPresentation") or "full_stage"),
                "video_broll_rel": "" if pmode == "still" else f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
                "image_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.png" if pmode in {"still_parallax", "still"} else "",
                "recommended_skills": ["prisma-render", "img2threejs"],
                "reason": f"Custom per-beat Apache-2.0 Prisma CPU recipe ({pmode})",
            }
        if (episode_dir / "engine_shots" / f"{bid}.html").is_file() and str(vdata.get("renderEngine") or "").strip().lower() not in {"hyperframes", "webgpu-vrooom", "codefilm-webgl"}:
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
    if explicit_engine in {
        "cpp-3d",
        "explainer-video",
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
        "banana3-25d",
        "gl-transitions-remotion",
        "hyperframes",
        "prisma-cpu",
    }:
        colab_engines = {"vork", "mitsuba-3", "three-pathtracer", "ltx-video"}
        compute = "colab_gpu" if explicit_engine in colab_engines else ("remotion_composite" if explicit_engine == "raw-edl" else "github_cpu")
        skills = ["code-to-video-cpp"] if explicit_engine == "cpp-3d" else (["prisma-render"] if explicit_engine == "prisma-cpu" else [explicit_engine])
        out_dec: dict[str, Any] = {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": explicit_engine,
            "engine_style_id": str(vdata.get("engineStyleId") or explicit_engine),
            "source_file": str(vdata.get("sourceFile") or vdata.get("source_file") or vdata.get("sourceClipPath") or ""),
            "compute_target": compute,
            "fallback_engine": "remotion-v9",
            "presentation": str(vdata.get("brollPresentation") or "full_stage"),
            "video_broll_rel": "" if explicit_engine == "raw-edl" else f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": skills,
            "reason": f"Explicit visualData.renderEngine={explicit_engine}",
        }
        if explicit_engine == "prisma-cpu":
            pmode = str(vdata.get("prismaMode") or "still_parallax").strip().lower()
            if pmode not in {"still_parallax", "animate", "still"}:
                pmode = "still_parallax"
            out_dec["prisma_mode"] = pmode
            out_dec["prisma_spp"] = int(vdata.get("prismaSpp") or (96 if pmode in {"still_parallax", "still"} else 48))
            out_dec["prisma_slices"] = int(vdata.get("prismaSlices") or (1 if pmode in {"still_parallax", "still"} else 4))
            out_dec["prisma_shutter"] = float(vdata.get("prismaShutter") if vdata.get("prismaShutter") is not None else (0.0 if pmode in {"still_parallax", "still"} else 0.5))
            if pmode == "still":
                out_dec["video_broll_rel"] = ""
            if pmode in {"still_parallax", "still"}:
                out_dec["image_broll_rel"] = f"episodes/{slug}/assets_raw/engine_shots/{bid}.png"
        return out_dec

    if vdata.get("glbPropPath"):
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "remotion-v9",
            "engine_style_id": "ScultaProp3D",
            "source_file": str(vdata["glbPropPath"]),
            "compute_target": "remotion_composite",
            "presentation": "native",
            "video_broll_rel": "",
            "recommended_skills": ["documentary-master-26", "v9-ultimate-studio", "remotion-best-practices"],
            "reason": "Native @remotion/three GLB prop stage (<ScultaProp3D>)",
        }

    # 3. Compare scores across cpp-3d, explainer-video, and vork in hybrid/auto/mix mode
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

    # Prefer fast Editorial / Bespoke Remotion when beat uses a dedicated native Remotion module (zero clobber!)
    if vmod in NATIVE_FIRST_MODULES:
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
            "reason": f"Native Remotion V9 owns stage ({vmod})",
        }

    unavailable_engines = _load_registry_unavailable()
    pres_default = "pip_exhibit" if vmod in NATIVE_PROTECTED_NO_CLOBBER else "full_stage"

    def _eng_allowed(name: str) -> bool:
        if name in unavailable_engines:
            return False
        return not allowed_engines or name in allowed_engines

    if prefer_vork and _eng_allowed("vork") and vork_score >= 2:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "vork",
            "engine_style_id": "std/final",
            "source_file": "",
            "compute_target": "colab_gpu",
            "fallbackPolicy": "FAIL",
            "presentation": pres_default,
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": ["vork"],
            "reason": f"Path-traced VFX/physics signals (score={vork_score})",
        }

    if _eng_allowed("cpp-3d") and cpp_score >= 1 and cpp_score >= exp_score:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "cpp-3d",
            "engine_style_id": cpp_best_id,
            "source_file": "",
            "compute_target": "github_cpu",
            "fallbackPolicy": "FAIL",
            "presentation": pres_default,
            "video_broll_rel": f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4",
            "recommended_skills": ["code-to-video-cpp"],
            "reason": f"Pure-CPU C++20 optics/atmosphere match -> #{cpp_best_id} (score={cpp_score})",
        }

    if _eng_allowed("explainer-video") and exp_score >= 1 and exp_best_id:
        return {
            "beat_id": bid,
            "durationSec": dur_sec,
            "render_engine": "explainer-video",
            "engine_style_id": exp_best_id,
            "source_file": "",
            "compute_target": "github_cpu",
            "fallbackPolicy": "FAIL",
            "presentation": pres_default,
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
    width: int | None = None,
    height: int | None = None,
    episode_dir: Path | None = None,
) -> dict[str, Any]:
    """Build unified 4-engine `render_plan.json`."""
    slug = str(episode.get("slug") or "episode")
    niche = str(episode.get("niche") or "geopolitics")
    ep_mode = str(episode.get("mode") or "pilot")
    out_w = int(width or (1080 if ep_mode == "shorts-9x16" else 1920))
    out_h = int(height or (1920 if ep_mode == "shorts-9x16" else 1080))
    fps = int(episode.get("fps") or 30)
    raw_mode = (mode or str(episode.get("renderMode") or "hybrid")).strip().lower()
    if raw_mode not in {"off", "auto", "mix", "hybrid"}:
        raw_mode = "hybrid"

    verified_explainer = _load_verified_explainer_styles()
    allowed_engines: set[str] | None = None
    try:
        ch_cfg = load_channel_config(niche)
        if ch_cfg.get("allowedEngines"):
            allowed_engines = set(ch_cfg["allowedEngines"])
    except FileNotFoundError:
        allowed_engines = None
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
            allowed_engines=allowed_engines,
        )
        for idx, b in enumerate(beats)
    ]

    counts: dict[str, int] = {}
    dept_counts: dict[str, int] = {"remotion": 0, "hyperframes": 0, "prisma_hero_cpu": 0, "colab_gpu_raytrace": 0}
    github_cpu_shots: list[dict[str, Any]] = []
    prisma_shots: list[dict[str, Any]] = []
    prisma_matrix: list[dict[str, Any]] = []
    colab_overflow_shots: list[dict[str, Any]] = []

    dept_cfg_p = Path(__file__).resolve().parent.parent / "config" / "ENGINE_DEPARTMENTS.json"
    dept_cfg = json.loads(dept_cfg_p.read_text(encoding="utf-8")) if dept_cfg_p.is_file() else {}
    shard_cfg = ((dept_cfg.get("departments") or {}).get("prisma_hero_cpu") or {}).get("sharding") or {}
    split_thresh = int(shard_cfg.get("splitThresholdFrames", 48))
    frames_per_shard = int(shard_cfg.get("framesPerShard", 24))
    max_shards_per_shot = int(shard_cfg.get("maxShardsPerShot", 6))

    for d in beat_decisions:
        eng = d["render_engine"]
        counts[eng] = counts.get(eng, 0) + 1
        render_s = round(float(d["durationSec"]) + 0.50, 2)
        d_full = {
            **d,
            "renderSeconds": render_s,
            "width": out_w,
            "height": out_h,
            "fps": fps,
            "aspect": "9:16" if out_h > out_w else "16:9",
        }
        if eng == "prisma-cpu":
            dept_counts["prisma_hero_cpu"] += 1
            pmode = str(d.get("prisma_mode") or "still_parallax")
            p_fps = min(fps, 24) if pmode == "animate" else fps
            n_frames = 1 if pmode in {"still_parallax", "still"} else max(1, int(round(render_s * p_fps)))
            d_full["prisma_fps"] = p_fps
            d_full["frame_count"] = n_frames
            github_cpu_shots.append(d_full)
            prisma_shots.append(d_full)
            if pmode in {"still_parallax", "still"} or n_frames <= split_thresh:
                prisma_matrix.append({
                    "beat_id": d["beat_id"],
                    "shard_idx": 0,
                    "shard_count": 1,
                    "mode": pmode,
                    "frame_start": 0,
                    "frame_end": n_frames,
                    "width": out_w,
                    "height": out_h,
                    "fps": p_fps,
                    "spp": int(d.get("prisma_spp") or (96 if pmode != "animate" else 48)),
                    "slices": int(d.get("prisma_slices") or (1 if pmode != "animate" else 4)),
                    "shutter": float(d.get("prisma_shutter") or 0.0),
                    "durationSec": render_s,
                    "source_file": d.get("source_file") or "",
                    "video_broll_rel": d.get("video_broll_rel") or "",
                    "image_broll_rel": d.get("image_broll_rel") or "",
                })
            else:
                import math as _math
                n_shards = max(1, min(max_shards_per_shot, _math.ceil(n_frames / frames_per_shard)))
                step = _math.ceil(n_frames / n_shards)
                for si in range(n_shards):
                    fs = si * step
                    fe = min(n_frames, (si + 1) * step)
                    if fs < fe:
                        prisma_matrix.append({
                            "beat_id": d["beat_id"],
                            "shard_idx": si,
                            "shard_count": n_shards,
                            "mode": "animate",
                            "frame_start": fs,
                            "frame_end": fe,
                            "width": out_w,
                            "height": out_h,
                            "fps": p_fps,
                            "spp": int(d.get("prisma_spp") or 48),
                            "slices": int(d.get("prisma_slices") or 4),
                            "shutter": float(d.get("prisma_shutter") if d.get("prisma_shutter") is not None else 0.5),
                            "durationSec": render_s,
                            "source_file": d.get("source_file") or "",
                            "video_broll_rel": d.get("video_broll_rel") or "",
                            "image_broll_rel": "",
                        })
        elif d["compute_target"] == "github_cpu":
            dept_counts["hyperframes" if eng == "hyperframes" else "remotion"] += 1
            github_cpu_shots.append(d_full)
        elif d["compute_target"] == "colab_gpu":
            dept_counts["colab_gpu_raytrace"] += 1
            colab_overflow_shots.append(d_full)
        else:
            dept_counts["remotion"] += 1

    return {
        "schemaVersion": "v9.0",
        "slug": slug,
        "niche": niche,
        "mode": raw_mode,
        "aspect": "9:16" if out_h > out_w else "16:9",
        "width": out_w,
        "height": out_h,
        "fps": fps,
        "requires_gpu_barrier": len(colab_overflow_shots) > 0,
        "engine_counts": counts,
        "department_counts": dept_counts,
        "workloads": {
            "github_cpu_shots": github_cpu_shots,
            "prisma_shots": prisma_shots,
            "prisma_matrix": prisma_matrix,
            "colab_vork_or_overflow_shots": colab_overflow_shots,
        },
        "beats": beat_decisions,
        "post_composite": "Remotion MainV9 handles Hinglish captions, TalkingHostRig, HUD cards, TransitionSeries & -14.2 LUFS audio over ALL beats.",
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Unified 4-Engine Hybrid Director & Multi-Cloud Router (V9).")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--mode", default=None, choices=["off", "auto", "mix", "hybrid"])
    p.add_argument("--prefer-vork", action="store_true")
    p.add_argument("--width", type=int, default=None)
    p.add_argument("--height", type=int, default=None)
    p.add_argument("--out", type=Path, default=None, help="Output render_plan.json path.")
    args = p.parse_args(argv)

    ep = load_json(args.episode)
    plan = build_hybrid_render_plan(
        ep,
        mode=args.mode,
        prefer_vork=args.prefer_vork,
        width=args.width,
        height=args.height,
        episode_dir=args.episode.parent,
    )
    out_plan = args.out or (args.episode.parent / "render_plan.json")
    atomic_write_json(out_plan, plan)
    print(json.dumps({"ok": True, "render_plan": str(out_plan), "engine_counts": plan["engine_counts"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
