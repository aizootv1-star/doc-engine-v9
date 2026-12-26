#!/usr/bin/env python3
"""Deterministic 4-Gate Pre-Flight Audit (`spec`, `content`, `cost`, `rights`) for V9 Episodes.

Adapted cleanly from Apache-2.0 `dsh-montagex/src/providers/preflight.ts` for zero-token execution
before spending TTS, Flow image generation, Colab GPU, or GitHub Actions matrix minutes.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import DARK_POLARITY_MODULES, PLACEHOLDER_PATTERNS, load_channel_config, load_json

IP_RIGHTS_RISKS: tuple[tuple[str, str], ...] = (
    ("copyrighted_music_cue", r"\b(billboard hot 100|spotify track|taylor swift|drake song|hans zimmer score|john williams|sony music|universal music)\b"),
    ("live_trademark_confusion", r"\b(official trailer|disney pixar|marvel studios|nintendo switch rom|gta vi leak)\b"),
)


def run_preflight(episode: dict[str, Any], render_plan: dict[str, Any] | None = None) -> dict[str, Any]:
    beats = list(episode.get("beats") or [])
    niche = str(episode.get("niche") or "")
    fps = int(episode.get("fps") or 0)
    total_dur = round(sum(float(b.get("durationSec") or 0.0) for b in beats), 2)

    # Gate 1: Spec completeness
    spec_issues: list[str] = []
    if fps not in (24, 30, 60):
        spec_issues.append(f"Unsupported fps={fps}")
    if not beats:
        spec_issues.append("Zero beats in episode")
    if total_dur < 3.0:
        spec_issues.append(f"Total duration {total_dur}s too short (<3.0s)")
    if not str(episode.get("slug") or "").strip():
        spec_issues.append("Missing slug")

    # Gate 2: Content executability (placeholders, empty narration, channel module leaks)
    content_issues: list[str] = []
    content_notes: list[str] = []
    banned_mods: set[str] = set()
    try:
        ch_cfg = load_channel_config(niche) if niche else {}
        banned_mods = set(ch_cfg.get("bannedModules") or [])
    except FileNotFoundError:
        ch_cfg = {}

    dark_dur = 0.0
    for idx, b in enumerate(beats):
        bid = str(b.get("id") or f"beat[{idx}]")
        nar = str(b.get("narration") or "").strip()
        low = nar.lower()
        vmod = str(b.get("visualModule") or "")
        if vmod in DARK_POLARITY_MODULES:
            dark_dur += float(b.get("durationSec") or 0.0)
        if not nar:
            content_issues.append(f"{bid}: empty narration")
        for ph in PLACEHOLDER_PATTERNS:
            if ph in low:
                content_issues.append(f"{bid}: placeholder marker '{ph}'")
        if banned_mods and vmod in banned_mods:
            content_issues.append(f"{bid}: visualModule '{vmod}' is banned for niche '{niche}'")
        # Advisory TTS plain-text hygiene (adapted from realistic-3d-explainers/scripts/check_script.py)
        spoken = re.sub(r"\[CLAIM:[^\]]+\]", "", str(b.get("ttsPhoneticText") or nar)).strip()
        spoken_words = spoken.split()
        if len(spoken_words) > 26:
            content_notes.append(f"{bid}: long narration ({len(spoken_words)} words; split for cleaner captions/TTS)")
        if re.search(r"—|--", spoken):
            content_notes.append(f"{bid}: em-dash in narration (use comma/full stop for smoother TTS cadence)")
        if re.search(r"\b(?:e\.g|i\.e|etc)\b", spoken, re.I):
            content_notes.append(f"{bid}: unexpanded abbreviation in narration (spell out for TTS)")
        if re.search(r"[{}\[\]<>|]", spoken):
            content_notes.append(f"{bid}: stray bracket/symbol left in spoken text")
        vd = b.get("visualData") or {}
        if vd.get("renderEngine") and vd.get("renderEngine") not in {"remotion", "remotion-v9", "three"}:
            pres = str(vd.get("brollPresentation") or "full_stage")
            if pres == "full_stage" and vmod in {"AnatomyXRay3D", "ChartDataRaceStage", "CodeIdeStage", "SplitTalkingHead", "GsapMotionStage", "LottieRiveStage"}:
                content_issues.append(f"{bid}: full_stage external engine clashes with native Remotion module '{vmod}'")

    if total_dur > 0:
        content_notes.append(f"dark_ratio={dark_dur / total_dur:.1%}, total_sec={total_dur:.1f}s, beats={len(beats)}")

    # Gate 3: Deterministic compute / API budget estimate
    tts_chunks = len(beats)
    rp_workloads = (render_plan or {}).get("workloads") or {}
    gpu_tasks = len(rp_workloads.get("colab_vork_or_overflow_shots", []))
    cpu_shots = len([s for s in rp_workloads.get("github_cpu_shots", []) if s.get("render_engine") != "prisma-cpu"])
    prisma_shots = list(rp_workloads.get("prisma_shots") or [])
    prisma_shards = len(rp_workloads.get("prisma_matrix") or [])
    prisma_still = sum(1 for s in prisma_shots if s.get("prisma_mode") in {"still_parallax", "still"})
    prisma_anim_frames = sum(
        int(s.get("frame_count") or 0) for s in prisma_shots if s.get("prisma_mode") not in {"still_parallax", "still"}
    )
    hf_shots = sum(1 for b in beats if str((b.get("visualData") or {}).get("renderEngine") or "") == "hyperframes")
    cost_notes = [
        f"tts_beats={tts_chunks} ($0 offline WAV / ~{tts_chunks} TTS calls if --live-tts)",
        f"github_cpu_shots={cpu_shots}, hyperframes_shots={hf_shots}, prisma_shots={len(prisma_shots)} (still_parallax={prisma_still}, anim_frames={prisma_anim_frames}, shards={prisma_shards}), colab_gpu_shots={gpu_tasks}",
        "hero_ai_videos=0 (pure-code policy enforced)",
    ]
    if prisma_anim_frames > 240:
        cost_notes.append(
            f"ADVISORY: prisma_animate_frames={prisma_anim_frames} (>8s @ 30fps on CPU). "
            "Prefer prismaMode='still_parallax' (100x faster) or Colab T4 mitsuba-3 for long continuous sequences."
        )

    # Gate 4: Rights / IP / Music hygiene scan
    rights_notes: list[str] = []
    full_blob = " ".join(
        f"{b.get('narration', '')} {(b.get('typography') or {}).get('headline', '')}" for b in beats
    ).lower()
    for tag, pat in IP_RIGHTS_RISKS:
        m = re.search(pat, full_blob, re.I)
        if m:
            rights_notes.append(f"Review IP/rights flag ({tag}): matched '{m.group(0)}'")

    verdict = "fail" if (spec_issues or content_issues) else ("review" if rights_notes else "pass")
    return {
        "schemaVersion": "preflight.v1",
        "verdict": verdict,
        "gates": {
            "spec": {"pass": not spec_issues, "issues": spec_issues, "notes": [f"fps={fps}, dur={total_dur}s"]},
            "content": {"pass": not content_issues, "issues": content_issues, "notes": content_notes},
            "cost": {"pass": True, "issues": [], "notes": cost_notes},
            "rights": {"pass": True, "issues": [], "notes": rights_notes},
        },
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Run deterministic 4-gate V9 Pre-Flight audit.")
    ap.add_argument("--episode", required=True, type=Path)
    ap.add_argument("--plan", type=Path, default=None)
    ap.add_argument("--strict", action="store_true", help="Exit non-zero on spec/content failures")
    args = ap.parse_args(argv)

    ep = load_json(args.episode)
    plan = load_json(args.plan) if args.plan and args.plan.is_file() else None
    rep = run_preflight(ep, plan)
    print(json.dumps(rep, ensure_ascii=False, indent=2))
    if args.strict and rep["verdict"] == "fail":
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
