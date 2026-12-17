#!/usr/bin/env python3
"""Omni AI Showrunner Brain (V9-ULTIMATE Zero-Confusion Multi-Engine Director).

Reads raw Hinglish/English scripts, creative briefs, raw footage paths, or Channel DNA
configs and deterministically chooses:
  1. Best Channel DNA (across 10 built-in channels + custom Design DNA extracts)
  2. Aspect / FPS / Caption Preset / LUT + Halation finishing package
  3. Per-beat visualModule + MotionCurveId + multi-engine compute route:
     - Fast GitHub 20-PC parallel shards: remotion-v9, explainer-video, cpp-3d, manim-ce,
       jolteon, sculta-bonedry, raw-edl
     - Dedicated Colab T4 GPU barrier: mitsuba-3, three-pathtracer, ltx-video, vork,
       plus optional Hunyuan3D / MapAnything / RIFE / Depth / Kokoro-GPU
  4. Strict `gpu_manifest_request.json` with shared `dispatch_uuid` so GitHub Actions
     NEVER triggers or composes on incomplete Colab GPU artifacts.
"""

from __future__ import annotations

import argparse
import hashlib
import re
import sys
import uuid
from pathlib import Path
from typing import Any

from hybrid_director_v9 import build_hybrid_render_plan
from style_director_v9 import auto_direct_episode, build_from_raw_script
from v9_common import CHANNELS_DIR, LUTS_DIR, atomic_write_json, load_channel_config, load_json

CHANNEL_KEYWORD_SCORES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("medical_zach_3d", ("heart", "lung", "lungs", "brain", "kidney", "liver", "organ", "anatomy", "x-ray", "xray", "what happens if", "inside the body", "skeleton", "artery", "vein", "zack", "medical")),
    ("tech_fireship", ("javascript", "python", "rust", "react", "api", "benchmark", "framework", "dev", "fireship", "github", "docker", "llm", "agent", "bug", "latency", "code", "terminal", "typescript")),
    ("product_3d_ad", ("unbox", "product", "hardware", "gpu", "shader", "pathtrace", "render", "chipset", "camera", "chassis", "launch", "3d ad", "commercial", "specular", "studio")),
    ("talking_head_pro", ("podcast", "interview", "my take", "talking head", "b-roll", "footage", "raw clip", "creator", "opinion", "vlog", "reaction")),
    ("cartoon_story", ("cartoon", "character", "mascot", "rive", "lottie", "storytime", "animation", "2d puppet", "comic", "kids", "story")),
    ("geopolitics", ("strait", "corridor", "border", "maritime", "navy", "sanction", "pipeline", "port", "shipping", "chokepoint", "geopolit", "bilateral", "tariff", "trade route")),
    ("science", ("physics", "equation", "formula", "theorem", "manim", "quantum", "optics", "lithography", "laser", "mirror", "euv", "molecule", "battery", "grid", "wavelength")),
    ("postmortem", ("collapse", "bankrupt", "fraud", "scam", "postmortem", "downfall", "insolvent", "defaulted", "wipeout", "shutdown", "burned")),
    ("mystery", ("secret", "classified", "murder", "forensic", "evidence", "suspect", "timeline", "dossier", "anonymous", "leak")),
    ("wealth", ("nifty", "sensex", "gdp", "inflation", "interest rate", "portfolio", "tax", "compound", "sip", "rbI", "fed", "dividend")),
    ("business", ("monopoly", "revenue", "margin", "profit", "valuation", "supply chain", "startup", "company", "market share", "ceo")),
)

MANIM_KWS = ("equation", "formula", "theorem", "proof", "matrix", "integral", "fourier", "graph", "eigen", "logarithm", "geometry", "calculus", "vector", "derivative")
PATH_TRACE_KWS = ("mitsuba", "caustic", "glass", "lens", "optics", "euv", "refraction", "pathtrace", "studio product", "studio prism", "prism", "metallic", "mirror")
SCULPT_RIG_KWS = ("character rig", "mascot", "creature", "statue", "sculpt", "avatar", "biped", "skeleton")
LTX_VIDEO_KWS = ("cinematic diffusion", "photoreal drone", "ocean storm", "lava", "clouds flying", "slow motion explosion")

OMNI_UPGRADE_MODULES: tuple[tuple[tuple[str, ...], str, str], ...] = (
    (("heart", "lung", "lungs", "brain", "kidney", "liver", "organ", "anatomy", "x-ray", "blood", "ribcage", "body"), "AnatomyXRay3D", "POP_OVER"),
    (("bar chart", "ranking", "top 10", "leaderboard", "growth rate", "chart race", "vs ", "comparison"), "ChartDataRaceStage", "SNAP_SETTLE"),
    (("function ", "typescript", "python", "commit", "terminal", "ide", "syntax", "snippet", "refactor"), "CodeIdeStage", "CRASH_IN"),
    (("terrain", "relief", "mountain", "elevation", "topography", "corridor", "altitude", "ridge"), "TerrainMap3D", "GLIDE"),
    (("depth", "parallax", "foreground", "background layer", "2.5d", "photo zoom"), "DepthParallaxMesh3D", "SNAP_SETTLE"),
    (("wafer", "product", "hardware", "device", "lens", "prism", "chassis", "monolith"), "StudioHero3D", "POP_OVER"),
    (("signal", "waveform", "harmonic", "particle", "network", "flow", "oscilloscope", "algorithm"), "CanvasGenerativeStage", "CRASH_IN"),
    (("cartoon", "mascot", "puppet", "lottie", "rive", "character", "gear"), "LottieRiveStage", "POP_OVER"),
    (("host", "podcast", "creator", "opinion", "explains", "split", "talking"), "SplitTalkingHead", "SOFT_LAND"),
)


def detect_channel_from_text(script_text: str, default_niche: str = "business") -> str:
    lower = script_text.lower()
    best_niche = default_niche
    best_score = 0
    for channel_id, kws in CHANNEL_KEYWORD_SCORES:
        hits = sum(1 for kw in kws if kw in lower)
        if hits > best_score:
            best_score = hits
            best_niche = channel_id
    return best_niche


def _needs_gpu_barrier(plan: dict[str, Any]) -> list[dict[str, Any]]:
    gpu_tasks: list[dict[str, Any]] = []
    slug = str(plan.get("slug") or "episode")
    for beat_dec in plan.get("beats") or []:
        eng = str(beat_dec.get("render_engine") or "")
        target = str(beat_dec.get("compute_target") or "")
        if target == "colab_gpu" or eng in {"mitsuba-3", "three-pathtracer", "ltx-video", "vork"}:
            bid = str(beat_dec["beat_id"])
            gpu_tasks.append({
                "id": f"gpu_{bid}_{eng}",
                "beatId": bid,
                "engine": eng or "three-pathtracer",
                "styleId": str(beat_dec.get("engine_style_id") or "studio"),
                "durationSec": float(beat_dec.get("durationSec") or 3.5),
                "width": int(plan.get("width") or 1920),
                "height": int(plan.get("height") or 1080),
                "fps": int(plan.get("fps") or 30),
                "expectedRelPath": str(beat_dec.get("video_broll_rel") or f"episodes/{slug}/assets_raw/engine_shots/{bid}.mp4"),
                "mediaType": "video",
            })
    return gpu_tasks


def omni_direct_episode(
    script_text: str | None = None,
    episode: dict[str, Any] | None = None,
    slug: str = "omni-episode",
    niche: str = "auto",
    title: str | None = None,
    mode: str = "pilot",
    render_mode: str = "hybrid",
    fps: int | None = None,
    footage_paths: list[str] | None = None,
    prefer_gpu_3d: bool = False,
    allow_ltx: bool = False,
    ledger: dict[str, Any] | None = None,
    episode_dir: Path | None = None,
) -> dict[str, Any]:
    """End-to-end Zero-Confusion AI Showrunner producing episode + render_plan + GPU barrier manifest."""
    if episode is None and not script_text:
        raise ValueError("Provide either script_text or episode dict")

    resolved_niche = niche
    if resolved_niche == "auto":
        source_blob = script_text or " ".join(str(b.get("narration", "")) for b in (episode or {}).get("beats", []))
        resolved_niche = detect_channel_from_text(source_blob, default_niche="business")
        if footage_paths and resolved_niche in {"business", "wealth"}:
            resolved_niche = "talking_head_pro"

    channel_cfg = load_channel_config(resolved_niche)

    if episode is not None:
        base_ep = dict(episode)
        base_ep["niche"] = resolved_niche
        ep = auto_direct_episode(base_ep)
        out_ledger = ledger or {"episode": slug, "claims": []}
    else:
        ep, out_ledger = build_from_raw_script(
            script_text or "",
            slug=slug,
            niche=resolved_niche,
            title=title,
            ledger=ledger,
        )

    ep["mode"] = mode if mode in {"full", "pilot", "shorts-9x16"} else ep.get("mode", "pilot")
    ep["renderMode"] = render_mode
    ep["fps"] = int(fps or channel_cfg.get("fps") or ep.get("fps") or 30)
    ep["formatPack"] = str(channel_cfg.get("formatPack") or "doc-forensic-16x9")
    ep["captionPreset"] = str(channel_cfg.get("captionPreset") or "museum_bar")
    ep["channelPalette"] = channel_cfg.get("palette")
    ep["postProcessing"] = {
        "lutPreset": str(channel_cfg.get("lutPreset") or "clean_daylight"),
        "halationOpacity": float(channel_cfg.get("halationOpacity") or 0.08),
        "grainStrength": int(channel_cfg.get("grainStrength") or 3),
        "crtScanlines": bool(channel_cfg.get("crtScanlines", False)),
    }

    # Inject Omni Modules + Advanced Engines deterministically without violating 3-in-a-row monotony
    prev_mods: list[str] = []
    for idx, beat in enumerate(ep.get("beats", [])):
        blob = f"{beat.get('narration', '')} {(beat.get('typography') or {}).get('headline', '')}".lower()
        vd = dict(beat.get("visualData") or {})

        # Assign Omni Remotion visual modules when keywords strongly match and monotony rule holds
        chosen_mod = beat.get("visualModule")
        chosen_curve = beat.get("motionCurve")
        if resolved_niche == "talking_head_pro" and (idx % 2 == 0 or footage_paths):
            chosen_mod = "SplitTalkingHead"
            chosen_curve = "SOFT_LAND"
            if footage_paths:
                vd["sourceClipPath"] = footage_paths[idx % len(footage_paths)]
        elif resolved_niche == "cartoon_story" and idx % 2 == 0:
            chosen_mod = "LottieRiveStage"
            chosen_curve = "POP_OVER"
        elif resolved_niche == "product_3d_ad" and idx % 2 == 0:
            chosen_mod = "StudioHero3D"
            chosen_curve = "POP_OVER"
        elif resolved_niche == "medical_zach_3d" and idx % 2 == 0:
            chosen_mod = "AnatomyXRay3D"
            chosen_curve = "POP_OVER"
            for org in ("lungs", "brain", "kidney", "liver", "heart"):
                if org.rstrip("s") in blob:
                    vd["organPreset"] = org
                    break
        elif resolved_niche == "tech_fireship" and idx % 3 == 1:
            chosen_mod = "CodeIdeStage" if any(k in blob for k in ("code", "function", "commit", "ts", "py")) else "SplitTalkingHead"
            chosen_curve = "CRASH_IN"
        else:
            for kws, cand_mod, cand_curve in OMNI_UPGRADE_MODULES:
                if any(kw in blob for kw in kws):
                    if not (len(prev_mods) >= 2 and prev_mods[-1] == cand_mod and prev_mods[-2] == cand_mod):
                        chosen_mod = cand_mod
                        chosen_curve = cand_curve
                        if cand_mod == "AnatomyXRay3D" and "organPreset" not in vd:
                            for org in ("lungs", "brain", "kidney", "liver", "heart"):
                                if org.rstrip("s") in blob:
                                    vd["organPreset"] = org
                                    break
                    break

        if len(prev_mods) >= 2 and prev_mods[-1] == chosen_mod and prev_mods[-2] == chosen_mod:
            chosen_mod = "CanvasGenerativeStage" if chosen_mod != "CanvasGenerativeStage" else "TornStripUnroll"
        beat["visualModule"] = chosen_mod
        beat["motionCurve"] = chosen_curve
        prev_mods.append(str(chosen_mod))

        # Route advanced CPU/GPU specialized engines when keywords or flags clearly win
        if not vd.get("renderEngine"):
            if any(k in blob for k in MANIM_KWS):
                vd["renderEngine"] = "manim-ce"
                vd["engineStyleId"] = "manim-equation"
                vd["computeTarget"] = "github_cpu"
                vd["brollPresentation"] = "full_stage"
            elif prefer_gpu_3d and any(k in blob for k in PATH_TRACE_KWS):
                vd["renderEngine"] = "mitsuba-3" if "optics" in blob or "caustic" in blob else "three-pathtracer"
                vd["engineStyleId"] = "pathtrace-studio"
                vd["computeTarget"] = "colab_gpu"
                vd["brollPresentation"] = "full_stage"
            elif any(k in blob for k in SCULPT_RIG_KWS):
                vd["renderEngine"] = "sculta-bonedry"
                vd["engineStyleId"] = "procedural-rig"
                vd["computeTarget"] = "github_cpu"
                vd["brollPresentation"] = "pip_exhibit"
            elif allow_ltx and any(k in blob for k in LTX_VIDEO_KWS):
                vd["renderEngine"] = "ltx-video"
                vd["engineStyleId"] = "ltx-t2v"
                vd["computeTarget"] = "colab_gpu"
                vd["brollPresentation"] = "full_stage"

        beat["visualData"] = vd

    plan = build_hybrid_render_plan(
        ep,
        mode=render_mode,
        prefer_vork=prefer_gpu_3d,
        episode_dir=episode_dir,
    )

    dispatch_seed = hashlib.sha1(f"{ep['slug']}:{resolved_niche}:{len(ep['beats'])}".encode()).hexdigest()[:8]
    dispatch_uuid = f"{ep['slug']}-{dispatch_seed}-{uuid.uuid4().hex[:8]}"

    gpu_tasks = _needs_gpu_barrier(plan)
    manim_shots = [b for b in plan.get("beats", []) if b.get("render_engine") == "manim-ce"]
    rust_3d_shots = [b for b in plan.get("beats", []) if b.get("render_engine") in {"sculta-bonedry", "jolteon"}]

    plan["dispatch_uuid"] = dispatch_uuid
    plan["formatPack"] = ep["formatPack"]
    plan["captionPreset"] = ep["captionPreset"]
    plan["postProcessing"] = ep["postProcessing"]
    plan["requires_gpu_barrier"] = len(gpu_tasks) > 0
    plan["workloads"]["manim_cpu_shots"] = manim_shots
    plan["workloads"]["rust_3d_shots"] = rust_3d_shots
    plan["workloads"]["colab_gpu_shots"] = gpu_tasks

    gpu_manifest_request = {
        "schemaVersion": "gpu_barrier.v1",
        "dispatch_uuid": dispatch_uuid,
        "slug": ep["slug"],
        "requires_gpu_barrier": len(gpu_tasks) > 0,
        "expectedReleaseTag": f"colabsync-{ep['slug']}-{dispatch_seed}",
        "tasks": gpu_tasks,
    }

    return {
        "episode": ep,
        "ledger": out_ledger,
        "render_plan": plan,
        "gpu_manifest_request": gpu_manifest_request,
        "channel_config": channel_cfg,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Omni AI Showrunner Brain (Zero-Confusion Multi-Engine Director).")
    p.add_argument("--script", type=Path, default=None, help="Raw script/brief file")
    p.add_argument("--episode", type=Path, default=None, help="Existing episode.v9.json")
    p.add_argument("--slug", default="omni-demo")
    p.add_argument("--niche", default="auto", help="auto or any Channel DNA id in config/channels/")
    p.add_argument("--mode", default="pilot", choices=["full", "pilot", "shorts-9x16"])
    p.add_argument("--render-mode", default="hybrid", choices=["off", "auto", "mix", "hybrid"])
    p.add_argument("--fps", type=int, default=None)
    p.add_argument("--footage", nargs="*", default=None, help="Optional raw camera footage clip paths")
    p.add_argument("--prefer-gpu-3d", action="store_true", help="Route heavy optics/studio 3D to Colab GPU barrier")
    p.add_argument("--allow-ltx", action="store_true", help="Allow LTX-Video diffusion B-roll on Colab T4")
    p.add_argument("--out-dir", required=True, type=Path)
    args = p.parse_args(argv)

    script_text = args.script.read_text(encoding="utf-8") if args.script else None
    ep_in = load_json(args.episode) if args.episode else None

    result = omni_direct_episode(
        script_text=script_text,
        episode=ep_in,
        slug=args.slug,
        niche=args.niche,
        mode=args.mode,
        render_mode=args.render_mode,
        fps=args.fps,
        footage_paths=args.footage,
        prefer_gpu_3d=args.prefer_gpu_3d,
        allow_ltx=args.allow_ltx,
        episode_dir=args.out_dir,
    )

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    atomic_write_json(out_dir / "episode.v9.json", result["episode"])
    atomic_write_json(out_dir / "render_plan.json", result["render_plan"])
    atomic_write_json(out_dir / "gpu_manifest_request.json", result["gpu_manifest_request"])
    if result["ledger"].get("claims"):
        atomic_write_json(out_dir / "claim_ledger.json", result["ledger"])

    plan = result["render_plan"]
    print(
        f"OMNI DIRECTOR READY: slug={result['episode']['slug']} niche={result['episode']['niche']} "
        f"lut={result['episode']['postProcessing']['lutPreset']} gpu_barrier={plan['requires_gpu_barrier']} "
        f"engines={plan['engine_counts']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
