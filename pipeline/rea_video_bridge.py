#!/usr/bin/env python3
"""Hybrid bridge for vendored Apache-2.0 `vendor/rea_video/` forensics (L067).

Tier 1 (Mobile Termux + Cloud x64, zero cv2 / zero extra installs):
  - `probe`        : mdat-skipping ISO BMFF/C2PA/GB 45438/transcode provenance scan
  - `audio`        : pure-numpy HPSS, steady-tone rejection, BPM, Krumhansl key, chorus repetition
  - `prosody`      : per-line speaking rate, F0 median, p10-p90 semitone spread, pause & dB
  - `sound-source` : cut-boundary noise-floor spectral jump detector

Tier 2 (Cloud x64 / CI only — requires `opencv-python-headless` / `cv2`):
  - `cv-check`     : honestly reports Tier 2 module readiness (`shots`, `transitions`,
                     `camera_track`, `features`, `layers`, `aspects/*`)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
REA_PARENT = ROOT / "vendor" / "rea_video"
if str(REA_PARENT) not in sys.path:
    sys.path.insert(0, str(REA_PARENT))


def _parse_cuts(raw: str) -> list[float]:
    if not raw.strip():
        return []
    return [float(tok.strip()) for tok in raw.split(",") if tok.strip()]


def run_probe(media_path: Path) -> dict[str, Any]:
    from rea_video.media import video_info  # type: ignore
    from rea_video.probe import provenance  # type: ignore

    info = video_info(str(media_path))
    return {"tier": 1, "mode": "termux+cloud", "provenance": provenance(info)}


def run_audio(media_path: Path, cuts: list[float] | None = None) -> dict[str, Any]:
    from rea_video.audio import SR, analyze_audio  # type: ignore  # noqa: F401

    res = analyze_audio(str(media_path), cut_times=cuts or None)
    return {"tier": 1, "mode": "termux+cloud", "audio": res}


def run_prosody(media_path: Path, lines_json: Path) -> dict[str, Any]:
    from rea_video.audio import SR  # type: ignore
    from rea_video.media import extract_audio  # type: ignore
    from rea_video.prosody import describe, measure  # type: ignore

    lines = json.loads(lines_json.read_text(encoding="utf-8"))
    if not isinstance(lines, list):
        raise ValueError("--lines JSON must be a list of {start, end, text} dicts")
    pcm = extract_audio(str(media_path), sr=SR)
    stats = measure(pcm, SR, lines, pitch=True)
    for ln, st in zip(lines, stats):
        if st:
            st["summary"] = describe(st, pause=True)
    return {"tier": 1, "mode": "termux+cloud", "lines": stats}


def run_sound_source(media_path: Path, cuts: list[float]) -> dict[str, Any]:
    from rea_video.media import duration_s  # type: ignore
    from rea_video.sound_source import per_clip_audio  # type: ignore

    dur = duration_s(str(media_path))
    return {"tier": 1, "mode": "termux+cloud", "duration_s": round(dur, 3), "per_clip": per_clip_audio(str(media_path), cuts, dur)}


def check_tier2_cv() -> dict[str, Any]:
    has_cv2 = False
    cv2_ver = None
    try:
        import cv2  # type: ignore

        has_cv2 = True
        cv2_ver = getattr(cv2, "__version__", "unknown")
    except Exception:
        has_cv2 = False
    modules = [
        "rea_video.shots",
        "rea_video.transitions",
        "rea_video.camera_track",
        "rea_video.features",
        "rea_video.layers",
        "rea_video.aspects",
    ]
    loaded: list[str] = []
    errors: dict[str, str] = {}
    if has_cv2:
        for mod in modules:
            try:
                __import__(mod)
                loaded.append(mod)
            except Exception as exc:
                errors[mod] = str(exc)
    return {
        "tier": 2,
        "has_cv2": has_cv2,
        "cv2_version": cv2_ver,
        "ready": bool(has_cv2 and not errors and len(loaded) == len(modules)),
        "modules_loaded": loaded,
        "errors": errors,
        "note": (
            "Tier 2 Cloud x64 cv2 forensics ready."
            if (has_cv2 and not errors)
            else "Tier 2 requires opencv-python-headless (run on GitHub Cloud / Colab x64; use Tier 1 on bare Termux)."
        ),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Hybrid rea-video forensics bridge (L067).")
    ap.add_argument("action", choices=["probe", "audio", "prosody", "sound-source", "cv-check"])
    ap.add_argument("input", nargs="?", type=Path)
    ap.add_argument("--cuts", default="")
    ap.add_argument("--lines", type=Path, default=None)
    ns = ap.parse_args(argv)

    if ns.action == "cv-check":
        print(json.dumps(check_tier2_cv(), indent=2, ensure_ascii=False))
        return 0

    if ns.input is None or not ns.input.is_file():
        print(f"ERROR: input media file required and must exist (got {ns.input})", file=sys.stderr)
        return 2

    cuts = _parse_cuts(ns.cuts)
    if ns.action == "probe":
        out = run_probe(ns.input)
    elif ns.action == "audio":
        out = run_audio(ns.input, cuts=cuts)
    elif ns.action == "prosody":
        if ns.lines is None or not ns.lines.is_file():
            print("ERROR: --lines <file.json> required for prosody", file=sys.stderr)
            return 2
        out = run_prosody(ns.input, ns.lines)
    elif ns.action == "sound-source":
        out = run_sound_source(ns.input, cuts=cuts)
    else:
        return 2

    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
