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
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

from format_router_v9 import route_episode_formats
from hybrid_director_v9 import NATIVE_FIRST_MODULES, build_hybrid_render_plan
from style_director_v9 import auto_direct_episode, build_from_raw_script
from v9_common import DARK_POLARITY_MODULES, atomic_write_json, load_channel_config, load_json

VISUAL_FAMILY_MAP: dict[str, str] = {
    "TornStripUnroll": "editorial",
    "ThermalReceiptPrinter": "editorial",
    "GoboDarkDesk": "editorial",
    "PolarityFlipXRay": "editorial",
    "ZOcclusionCounterHero": "editorial",
    "SubSecondMontage": "editorial",
    "DetectiveDeskHost": "host_narrative",
    "SplitEvidencePresenter": "host_narrative",
    "SplitTalkingHead": "host_narrative",
    "GlobeChokepoint3D": "3d_world",
    "IsometricDiorama3D": "3d_world",
    "CityScaleCubes3D": "3d_world",
    "CutawayMatrix3D": "3d_world",
    "DepthParallaxMesh3D": "3d_world",
    "TerrainMap3D": "3d_world",
    "StudioHero3D": "3d_world",
    "AnatomyXRay3D": "3d_world",
    "GeoLayers3DFlight": "3d_world",
    "ChartDataRaceStage": "data_ui",
    "CodeIdeStage": "data_ui",
    "PaperDoodleStage": "motion_vector",
    "GsapMotionStage": "motion_vector",
    "CanvasGenerativeStage": "motion_vector",
    "LottieRiveStage": "motion_vector",
}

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
    ("wealth", ("nifty", "sensex", "gdp", "inflation", "interest rate", "portfolio", "tax", "compound", "sip", "rbi", "fed", "dividend")),
    ("business", ("monopoly", "revenue", "margin", "profit", "valuation", "supply chain", "startup", "company", "market share", "ceo")),
)

MANIM_KWS = ("equation", "formula", "theorem", "proof", "matrix", "integral", "fourier", "graph", "eigen", "logarithm", "geometry", "calculus", "vector", "derivative")
PATH_TRACE_KWS = ("mitsuba", "caustic", "glass", "lens", "optics", "euv", "refraction", "pathtrace", "studio product", "studio prism", "prism", "metallic", "mirror")
SCULPT_RIG_KWS = ("character rig", "mascot", "creature", "statue", "sculpt", "avatar", "biped", "skeleton")
LTX_VIDEO_KWS = ("cinematic diffusion", "photoreal drone", "ocean storm", "lava", "clouds flying", "slow motion explosion")

OMNI_UPGRADE_MODULES: tuple[tuple[tuple[str, ...], str, str], ...] = (
    (("heart", "lung", "lungs", "brain", "kidney", "liver", "organ", "anatomy", "x-ray", "blood", "ribcage", "body"), "AnatomyXRay3D", "POP_OVER"),
    (("bar chart", "ranking", "top 10", "leaderboard", "growth rate", "chart race", "vs", "comparison"), "ChartDataRaceStage", "SNAP_SETTLE"),
    (("function", "typescript", "python", "commit", "terminal", "ide", "syntax", "snippet", "refactor"), "CodeIdeStage", "CRASH_IN"),
    (("terrain", "relief", "mountain", "elevation", "topography", "corridor", "altitude", "ridge"), "TerrainMap3D", "GLIDE"),
    (("depth", "parallax", "foreground", "background layer", "2.5d", "photo zoom"), "DepthParallaxMesh3D", "SNAP_SETTLE"),
    (("wafer", "product", "hardware", "device", "lens", "prism", "chassis", "monolith"), "StudioHero3D", "POP_OVER"),
    (("signal", "waveform", "harmonic", "particle", "network", "flow", "oscilloscope", "algorithm"), "CanvasGenerativeStage", "CRASH_IN"),
    (("ai chat", "chatbot", "prompt bar", "search bar", "typing", "ui simulation", "chat simulation", "flow chart", "morph"), "GsapMotionStage", "TACTILE_SNAP"),
    (("cartoon", "mascot", "puppet", "lottie", "rive", "character", "gear"), "LottieRiveStage", "POP_OVER"),
    (("host", "podcast", "creator", "opinion", "explains", "split", "talking"), "SplitTalkingHead", "SOFT_LAND"),
)


def _kw_hits(text_lower: str, kws: tuple[str, ...]) -> int:
    """Strict word-boundary keyword hit counter (prevents 'ide' matching 'inside')."""
    score = 0
    for raw_kw in kws:
        kw = raw_kw.strip().lower()
        if not kw:
            continue
        if kw == "%":
            if "%" in text_lower:
                score += 1
        elif re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", text_lower):
            score += 1
    return score


def _has_kw(text_lower: str, kws: tuple[str, ...]) -> bool:
    return _kw_hits(text_lower, kws) > 0


def _stage_external_asset(val: Any, episode_dir: Path | None, slug: str) -> Any:
    if not isinstance(val, str) or not val.strip() or episode_dir is None:
        return val
    p = Path(val.strip())
    if not p.is_file():
        return val
    ep_resolved = episode_dir.resolve()
    p_resolved = p.resolve()
    if ep_resolved in p_resolved.parents:
        try:
            rel = p_resolved.relative_to(ep_resolved).as_posix()
            return f"episodes/{slug}/{rel}"
        except ValueError:
            return val
    dest_dir = ep_resolved / "assets_raw"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / p.name
    if not dest.exists() or dest.stat().st_size != p.stat().st_size:
        shutil.copy2(p, dest)
    return f"episodes/{slug}/assets_raw/{p.name}"


def detect_channel_from_text(script_text: str, default_niche: str = "business") -> str:
    lower = script_text.lower()
    best_niche = default_niche
    best_score = 0
    for channel_id, kws in CHANNEL_KEYWORD_SCORES:
        hits = _kw_hits(lower, kws)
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
        ep_niche = str((episode or {}).get("niche") or "").strip()
        if ep_niche and ep_niche != "auto":
            resolved_niche = ep_niche
        else:
            source_blob = script_text or " ".join(str(b.get("narration", "")) for b in (episode or {}).get("beats", []))
            resolved_niche = detect_channel_from_text(source_blob, default_niche="business")
            if footage_paths and resolved_niche in {"business", "wealth"}:
                resolved_niche = "talking_head_pro"

    channel_cfg = load_channel_config(resolved_niche)

    # Honor explicitly locked/approved storyboards so ship_and_fetch never clobbers curated beats
    if episode is not None and bool(episode.get("userApprovedLock", False)):
        ep_locked = dict(episode)
        ep_locked["mode"] = mode if mode in {"full", "pilot", "shorts-9x16"} else ep_locked.get("mode", "pilot")
        ep_locked["renderMode"] = render_mode
        ep_locked["fps"] = int(fps or ep_locked.get("fps") or channel_cfg.get("fps") or 30)
        ep_locked.setdefault("formatPack", str(channel_cfg.get("formatPack") or "doc-forensic-16x9"))
        ep_locked.setdefault("captionPreset", str(channel_cfg.get("captionPreset") or "museum_bar"))
        ep_locked.setdefault("channelPalette", channel_cfg.get("palette"))
        ep_locked.setdefault("postProcessing", {
            "lutPreset": str(channel_cfg.get("lutPreset") or "clean_daylight"),
            "ffmpegGrade": str(channel_cfg.get("ffmpegGrade") or ""),
            "halationOpacity": float(channel_cfg.get("halationOpacity") or 0.08),
            "grainStrength": int(channel_cfg.get("grainStrength") or 3),
            "crtScanlines": bool(channel_cfg.get("crtScanlines", False)),
        })
        plan = build_hybrid_render_plan(ep_locked, mode=render_mode, prefer_vork=prefer_gpu_3d, episode_dir=episode_dir)
        dispatch_seed = hashlib.sha1(f"{ep_locked['slug']}:{resolved_niche}:{len(ep_locked.get('beats', []))}".encode()).hexdigest()[:8]
        beats_sig = hashlib.sha1(json.dumps(plan.get("beats") or [], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:8]
        dispatch_uuid = f"{ep_locked['slug']}-{dispatch_seed}-{beats_sig}"
        gpu_tasks = _needs_gpu_barrier(plan)
        plan["dispatch_uuid"] = dispatch_uuid
        plan["formatPack"] = ep_locked["formatPack"]
        plan["captionPreset"] = ep_locked["captionPreset"]
        plan["postProcessing"] = ep_locked["postProcessing"]
        plan["requires_gpu_barrier"] = len(gpu_tasks) > 0
        plan["workloads"]["manim_cpu_shots"] = [b for b in plan.get("beats", []) if b.get("render_engine") == "manim-ce"]
        plan["workloads"]["rust_3d_shots"] = [b for b in plan.get("beats", []) if b.get("render_engine") in {"sculta-bonedry", "jolteon"}]
        plan["workloads"]["colab_gpu_shots"] = gpu_tasks
        gpu_manifest_request = {
            "schemaVersion": "gpu_barrier.v1",
            "dispatch_uuid": dispatch_uuid,
            "slug": ep_locked["slug"],
            "requires_gpu_barrier": len(gpu_tasks) > 0,
            "expectedReleaseTag": f"colabsync-{ep_locked['slug']}-{dispatch_seed}",
            "tasks": gpu_tasks,
        }
        fmt_plan = route_episode_formats(ep_locked)
        plan["formatPlanSummary"] = {
            "dominant_track": fmt_plan["dominant_track"],
            "is_hybrid_multi_format": fmt_plan["is_hybrid_multi_format"],
            "anti_toy_passed": fmt_plan["anti_toy_passed"],
            "track_counts": fmt_plan["track_counts"],
        }
        return {
            "episode": ep_locked,
            "ledger": ledger or {"episode": slug, "claims": []},
            "render_plan": plan,
            "format_plan": fmt_plan,
            "gpu_manifest_request": gpu_manifest_request,
            "channel_config": channel_cfg,
        }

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
        "ffmpegGrade": str(channel_cfg.get("ffmpegGrade") or ""),
        "halationOpacity": float(channel_cfg.get("halationOpacity") or 0.08),
        "grainStrength": int(channel_cfg.get("grainStrength") or 3),
        "crtScanlines": bool(channel_cfg.get("crtScanlines", False)),
    }

    allowed_mods = set(channel_cfg.get("allowedModules") or [])
    banned_mods = set(channel_cfg.get("bannedModules") or [])
    allowed_engines = set(channel_cfg.get("allowedEngines") or [])
    fallback_mod = str(channel_cfg.get("defaultFallbackModule") or "StudioHero3D")
    dark_cap = float(channel_cfg.get("darkRatioCap", 0.32))
    eligible_pool = [
        m for m in (channel_cfg.get("allowedModules") or [fallback_mod])
        if m not in banned_mods
    ] or [fallback_mod]

    def _mod_ok(mod_name: str | None) -> bool:
        if not mod_name or mod_name in banned_mods:
            return False
        return (not allowed_mods) or (mod_name in allowed_mods)

    def _eng_ok(eng_name: str) -> bool:
        return (not allowed_engines) or (eng_name in allowed_engines)

    # Inject Omni Modules + Advanced Engines deterministically under strict Channel DNA & anti-slop diversity
    from collections import Counter

    prev_mods: list[str] = []
    mod_counts: Counter[str] = Counter()
    fam_counts: Counter[str] = Counter()
    total_beats = max(1, len(ep.get("beats", [])))
    mod_cap = max(2, 2 * ((total_beats + 9) // 10))
    running_total = 0.0
    running_dark = 0.0
    for idx, beat in enumerate(ep.get("beats", [])):
        blob = f"{beat.get('narration', '')} {(beat.get('typography') or {}).get('headline', '')}".lower()
        vd = dict(beat.get("visualData") or {})
        dur = float(beat.get("durationSec") or 4.0)

        for key in ("sourceClipPath", "glbPropPath", "imageAssetPath"):
            if vd.get(key):
                vd[key] = _stage_external_asset(vd[key], episode_dir, ep["slug"])

        chosen_mod = beat.get("visualModule")
        chosen_curve = beat.get("motionCurve")
        last_mod = prev_mods[-1] if prev_mods else None
        if resolved_niche == "talking_head_pro" and last_mod != "SplitTalkingHead" and (idx % 3 == 0 or (footage_paths and idx % 2 == 0)):
            chosen_mod = "SplitTalkingHead"
            chosen_curve = "SOFT_LAND"
            if footage_paths:
                vd["sourceClipPath"] = _stage_external_asset(footage_paths[idx % len(footage_paths)], episode_dir, ep["slug"])
        elif resolved_niche == "cartoon_story" and idx % 3 == 0 and last_mod != "LottieRiveStage":
            chosen_mod = "LottieRiveStage"
            chosen_curve = "POP_OVER"
        elif resolved_niche == "product_3d_ad" and idx % 3 == 0 and last_mod != "StudioHero3D":
            chosen_mod = "StudioHero3D"
            chosen_curve = "POP_OVER"
        elif resolved_niche == "medical_zach_3d" and idx % 3 == 0 and last_mod != "AnatomyXRay3D":
            chosen_mod = "AnatomyXRay3D"
            chosen_curve = "POP_OVER"
            for org in ("lungs", "brain", "kidney", "liver", "heart"):
                if _has_kw(blob, (org, org.rstrip("s"))):
                    vd["organPreset"] = org
                    break
            vd["illustrationBadge"] = True
            if _has_kw(blob, ("wormhole", "portal", "time machine", "galaxy", "black hole", "space", "universe")):
                vd["scaleBand"] = "deep_space_cosmic"
                vd["zackLightingPreset"] = "deep_space_vacuum"
                vd["portalRing"] = True
            elif _has_kw(blob, ("earth", "planet", "orbit", "mars", "moon", "satellite")):
                vd["scaleBand"] = "earth_atmosphere_orbital"
                vd["zackLightingPreset"] = "deep_space_vacuum"
            elif _has_kw(blob, ("atom", "quantum", "cell", "dna", "bacteria", "virus", "micro", "neuron")):
                vd["scaleBand"] = "quantum_micro"
                vd["zackLightingPreset"] = "bright_physics_cyan"
            elif _has_kw(blob, ("water", "cup", "glass", "salt", "apple", "garlic", "broccoli", "blender")):
                vd["scaleBand"] = "tabletop_macro_demo"
                vd["zackLightingPreset"] = "dark_noir_macro"
            else:
                vd["scaleBand"] = "inside_body_anatomy"
                vd["zackLightingPreset"] = "overcast_cinema_zack"
        elif resolved_niche == "tech_fireship" and idx % 3 == 1 and last_mod != "CodeIdeStage":
            chosen_mod = "CodeIdeStage" if _has_kw(blob, ("code", "function", "commit", "typescript", "python", "ts", "py")) else "SplitTalkingHead"
            chosen_curve = "CRASH_IN"
        else:
            for kws, cand_mod, cand_curve in OMNI_UPGRADE_MODULES:
                if not _mod_ok(cand_mod) or cand_mod == last_mod:
                    continue
                if _has_kw(blob, kws):
                    chosen_mod = cand_mod
                    chosen_curve = cand_curve
                    if cand_mod == "AnatomyXRay3D" and "organPreset" not in vd:
                        for org in ("lungs", "brain", "kidney", "liver", "heart"):
                            if _has_kw(blob, (org, org.rstrip("s"))):
                                vd["organPreset"] = org
                                break
                    elif cand_mod == "ChartDataRaceStage" and "chartVariant" not in vd:
                        if _has_kw(blob, ("candlestick", "ohlc", "stock market", "nifty", "sensex", "share price", "rally", "crash")):
                            vd["chartVariant"] = "candlestick"
                    elif cand_mod == "GsapMotionStage" and "gsapPreset" not in vd:
                        if _has_kw(blob, ("chat", "chatbot", "reply", "assistant")):
                            vd["gsapPreset"] = "ai_chat_sim"
                        elif _has_kw(blob, ("prompt", "search bar", "typing", "query")):
                            vd["gsapPreset"] = "prompt_bar"
                    break

        if not _mod_ok(chosen_mod):
            chosen_mod = next((m for m in eligible_pool if m not in DARK_POLARITY_MODULES and m != last_mod), fallback_mod)

        # Enforce dark ratio cap cleanly within eligible channel pool
        proj_dark = (running_dark + (dur if chosen_mod in DARK_POLARITY_MODULES else 0.0)) / max(1.0, running_total + dur)
        if chosen_mod in DARK_POLARITY_MODULES and proj_dark > dark_cap:
            non_dark = [m for m in eligible_pool if m not in DARK_POLARITY_MODULES and m != last_mod]
            if non_dark:
                chosen_mod = non_dark[idx % len(non_dark)]

        # Break consecutive repeats, ABAB ping-pong & lazy >cap repetition across underrepresented visual families
        needs_swap = (
            (last_mod and chosen_mod == last_mod)
            or (len(prev_mods) >= 2 and prev_mods[-2] == chosen_mod and len(eligible_pool) >= 4)
            or (len(eligible_pool) >= 6 and mod_counts[str(chosen_mod)] >= mod_cap)
        )
        if needs_swap:
            recent = set(prev_mods[-2:])
            candidates = [
                m for m in eligible_pool
                if m not in recent
                and mod_counts[m] < mod_cap
                and (m not in DARK_POLARITY_MODULES or (running_dark + dur) / max(1.0, running_total + dur) <= dark_cap)
            ]
            if not candidates:
                candidates = [m for m in eligible_pool if m not in recent and (m not in DARK_POLARITY_MODULES or dark_cap >= 0.45)]
            if candidates:
                # Prefer least-used visual family first, then least-used module (zero lazy template lock-in!)
                candidates.sort(key=lambda m: (fam_counts[VISUAL_FAMILY_MAP.get(m, "other")], mod_counts[m], m))
                chosen_mod = candidates[0]

        # Channel-aware cinematography lens, transition rhythm & static-hold cap (<= 2.0s)
        ch_transitions = {
            "tech_fireship": ("mosaic_glitch", "whip_blur", "halftone_dot"),
            "product_3d_ad": ("light_leak_flash", "silhouette_wipe", "polaroid_morph"),
            "medical_zach_3d": ("mosaic_glitch", "whip_blur", "silhouette_wipe"),
            "cartoon_story": ("book_page_turn", "halftone_dot", "whip_blur"),
            "mystery": ("silhouette_wipe", "mosaic_glitch", "light_leak_flash"),
            "talking_head_pro": ("whip_blur", "light_leak_flash", "polaroid_morph"),
        }.get(resolved_niche, ("whip_blur", "book_page_turn", "light_leak_flash", "polaroid_morph"))
        beat["transitionType"] = ch_transitions[idx % len(ch_transitions)]
        beat["maxStaticHoldSec"] = min(float(beat.get("maxStaticHoldSec") or 1.8), 2.0)
        vd.setdefault(
            "lensCombo",
            "s35-85" if chosen_mod in {"AnatomyXRay3D", "StudioHero3D"} else ("s35-24" if chosen_mod in {"GlobeChokepoint3D", "TerrainMap3D"} else "s35-35"),
        )

        beat["visualModule"] = chosen_mod
        beat["motionCurve"] = chosen_curve
        if chosen_mod == "StudioHero3D":
            if "lookStyle3d" not in vd:
                for ls, lkws in (
                    ("blueprint", ("blueprint", "schematic", "cad")),
                    ("thermal", ("thermal", "infrared", "heat map")),
                    ("chrome", ("chrome", "mirror polish", "liquid metal")),
                    ("clay", ("clay", "maquette", "sculpt")),
                    ("neon", ("synthwave", "neon", "cyberpunk")),
                ):
                    if _has_kw(blob, lkws):
                        vd["lookStyle3d"] = ls
                        break
            if "moveWeight" not in vd:
                for mw, mkws in (
                    ("apart", ("take apart", "disassemble", "exploded", "exploded view")),
                    ("jump", ("jump", "leap", "gravity drop")),
                    ("squish", ("squish", "compress", "flatten")),
                    ("stretch", ("stretch", "elongate")),
                ):
                    if _has_kw(blob, mkws):
                        vd["moveWeight"] = mw
                        break
        elif chosen_mod == "ChartDataRaceStage" and "chartVariant" not in vd:
            if _has_kw(blob, ("candlestick", "ohlc", "stock market", "nifty", "sensex", "share price", "rally", "crash")):
                vd["chartVariant"] = "candlestick"
        elif chosen_mod == "GsapMotionStage" and "gsapPreset" not in vd:
            if _has_kw(blob, ("chat", "chatbot", "reply", "assistant")):
                vd["gsapPreset"] = "ai_chat_sim"
            elif _has_kw(blob, ("prompt", "search bar", "typing", "query")):
                vd["gsapPreset"] = "prompt_bar"
        # Sync hostMode, lightingMode & bgmStem to chosen_mod so DESK_HERO never covers bespoke 3D/Chart/IDE stages
        if chosen_mod in {"DetectiveDeskHost"}:
            beat["hostMode"] = "DESK_HERO"
            beat["lightingMode"] = "tungsten_cone"
        elif chosen_mod in {"SplitEvidencePresenter", "SplitTalkingHead"}:
            beat["hostMode"] = "SPLIT_EVIDENCE" if chosen_mod == "SplitEvidencePresenter" else "NONE"
            beat["lightingMode"] = "clean_daylight"
        elif chosen_mod in {"AnatomyXRay3D", "StudioHero3D", "CodeIdeStage", "ChartDataRaceStage", "LottieRiveStage", "CutawayMatrix3D", "IsometricDiorama3D", "DepthParallaxMesh3D", "CanvasGenerativeStage"}:
            if beat.get("hostMode") in {"DESK_HERO", "SPLIT_EVIDENCE"}:
                beat["hostMode"] = "CORNER_PIP" if chosen_mod in {"AnatomyXRay3D", "ChartDataRaceStage", "DepthParallaxMesh3D"} else "NONE"
            beat["lightingMode"] = "polar_crimson_dark" if chosen_mod in DARK_POLARITY_MODULES else (
                "gobo_blinds" if chosen_mod == "CutawayMatrix3D" else "clean_daylight"
            )
        elif chosen_mod in DARK_POLARITY_MODULES:
            beat["hostMode"] = "NONE"
            beat["lightingMode"] = "polar_crimson_dark" if chosen_mod == "PolarityFlipXRay" else "gobo_blinds"
        elif beat.get("hostMode") == "DESK_HERO":
            beat["hostMode"] = "CORNER_PIP"
        if chosen_mod in DARK_POLARITY_MODULES and beat.get("bgmStem") == "bgm_ticking.mp3":
            beat["bgmStem"] = "bgm_tension.mp3"
        prev_mods.append(str(chosen_mod))
        mod_counts[str(chosen_mod)] += 1
        fam_counts[VISUAL_FAMILY_MAP.get(str(chosen_mod), "other")] += 1
        running_total += dur
        if chosen_mod in DARK_POLARITY_MODULES:
            running_dark += dur

        # Route advanced CPU/GPU specialized engines when keywords + allowedEngines agree & prevent full_stage clobber
        default_pres = "pip_exhibit" if str(chosen_mod) in NATIVE_FIRST_MODULES else "full_stage"
        if not vd.get("renderEngine"):
            if _eng_ok("manim-ce") and _has_kw(blob, MANIM_KWS):
                vd["renderEngine"] = "manim-ce"
                vd["engineStyleId"] = "manim-equation"
                vd["computeTarget"] = "github_cpu"
                vd["brollPresentation"] = default_pres
            elif prefer_gpu_3d and _has_kw(blob, PATH_TRACE_KWS):
                gpu_eng = "mitsuba-3" if _has_kw(blob, ("optics", "caustic")) else "three-pathtracer"
                if _eng_ok(gpu_eng):
                    vd["renderEngine"] = gpu_eng
                    vd["engineStyleId"] = "pathtrace-studio"
                    vd["computeTarget"] = "colab_gpu"
                    vd["brollPresentation"] = default_pres
            elif _eng_ok("sculta-bonedry") and _has_kw(blob, SCULPT_RIG_KWS):
                vd["renderEngine"] = "sculta-bonedry"
                vd["engineStyleId"] = "procedural-rig"
                vd["computeTarget"] = "github_cpu"
                vd["brollPresentation"] = "pip_exhibit"
        elif vd.get("renderEngine") not in {"remotion", "remotion-v9", "three"} and str(chosen_mod) in NATIVE_FIRST_MODULES:
            if vd.get("brollPresentation") == "full_stage":
                vd["brollPresentation"] = "pip_exhibit"

        vd.setdefault("shotIntent", str((beat.get("typography") or {}).get("headline") or str(beat.get("narration") or "")[:48] or chosen_mod))
        vd.setdefault("informationRole", "hook" if idx == 0 else ("climax" if bool(beat.get("tensionPeak")) else "mechanism"))
        vd.setdefault("narrativeRole", "ACT1_HOOK" if idx == 0 else ("ACT4_CLIMAX" if bool(beat.get("tensionPeak")) else "ACT3_LOOP"))
        vd.setdefault("textureKeywords", ["brushed metal", "matte slate", "micro grain"] if "3D" in str(chosen_mod) else ["editorial print", "crisp ink"])
        vd.setdefault("realismProfile", "colab_t4_imax" if str(vd.get("renderEngine") or "") in {"three-pathtracer", "mitsuba-3"} else "swangle_cpu_cinema")
        vd.setdefault("toneMapping", str((ep.get("postProcessing") or {}).get("toneMapping") or "agx_punchy"))
        vd.setdefault("lookProfile", str((ep.get("postProcessing") or {}).get("lookProfile") or "clean_science_editorial"))
        vd.setdefault("enablePostFx", True)
        beat["visualData"] = vd

    plan = build_hybrid_render_plan(
        ep,
        mode=render_mode,
        prefer_vork=prefer_gpu_3d,
        episode_dir=episode_dir,
    )

    dispatch_seed = hashlib.sha1(f"{ep['slug']}:{resolved_niche}:{len(ep['beats'])}".encode()).hexdigest()[:8]
    beats_sig = hashlib.sha1(json.dumps(plan.get("beats") or [], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:8]
    dispatch_uuid = f"{ep['slug']}-{dispatch_seed}-{beats_sig}"

    gpu_tasks = _needs_gpu_barrier(plan)
    manim_shots = [b for b in plan.get("beats", []) if b.get("render_engine") == "manim-ce"]
    rust_3d_shots = [b for b in plan.get("beats", []) if b.get("render_engine") in {"sculta-bonedry", "jolteon"}]

    plan["dispatch_uuid"] = dispatch_uuid
    fp = str(ep.get("formatPack") or "doc-forensic-16x9")
    if str(ep.get("mode") or "") == "shorts-9x16" and fp.endswith("-16x9"):
        fp = fp.replace("-16x9", "-9x16")
    plan["formatPack"] = fp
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

    fmt_plan = route_episode_formats(ep)
    plan["formatPlanSummary"] = {
        "dominant_track": fmt_plan["dominant_track"],
        "is_hybrid_multi_format": fmt_plan["is_hybrid_multi_format"],
        "anti_toy_passed": fmt_plan["anti_toy_passed"],
        "track_counts": fmt_plan["track_counts"],
    }

    return {
        "episode": ep,
        "ledger": out_ledger,
        "render_plan": plan,
        "format_plan": fmt_plan,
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
    p.add_argument("--ledger", type=Path, default=None, help="Optional verified claim_ledger.json (auto-detected inside --out-dir)")
    p.add_argument("--prefer-gpu-3d", action="store_true", help="Route heavy optics/studio 3D to Colab GPU barrier")
    p.add_argument("--allow-ltx", action="store_true", help="[DISABLED by policy: 0 AI video diffusion]")
    p.add_argument("--out-dir", required=True, type=Path)
    args = p.parse_args(argv)

    script_text = args.script.read_text(encoding="utf-8") if args.script else None
    ep_in = load_json(args.episode) if args.episode else None
    ledger_path = args.ledger or ((args.out_dir / "claim_ledger.json") if (args.out_dir / "claim_ledger.json").is_file() else None)
    ledger_in = load_json(ledger_path) if ledger_path and ledger_path.is_file() else None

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
        ledger=ledger_in,
        episode_dir=args.out_dir,
    )

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    atomic_write_json(out_dir / "episode.v9.json", result["episode"])
    atomic_write_json(out_dir / "render_plan.json", result["render_plan"])
    atomic_write_json(out_dir / "format_plan.json", result["format_plan"])
    atomic_write_json(out_dir / "gpu_manifest_request.json", result["gpu_manifest_request"])
    if result["ledger"].get("claims") and ledger_in is None:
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
