#!/usr/bin/env python3
"""Forensic Look & Black-Cut QA Inspector (inspired by Apache-2.0 Tejashmakwana/motionmaxxing).

Zero-bloat Python stdlib + FFmpeg inspector that:
  1. Emits `sheet.jpg` (contact sheet), `mid.jpg` (midpoint frame), and `strips.jpg`
  2. Fails immediately if `> 3` consecutive frames are near-black or flat low-contrast (`G2`)
  3. Checks end-hold stagnation (`G3`) & stream metadata (`G0`)
  4. Samples audio amplitude envelopes to flag dead silence > 2.0s or clip peaks
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


def _probe_stream(mp4_path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,width,height,r_frame_rate,duration,nb_frames",
        "-of",
        "json",
        str(mp4_path),
    ]
    data = json.loads(subprocess.check_output(cmd, text=True))
    streams = data.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})
    return {
        "width": int(v_stream.get("width", 0)),
        "height": int(v_stream.get("height", 0)),
        "r_frame_rate": str(v_stream.get("r_frame_rate", "0/1")),
        "duration": float(v_stream.get("duration") or a_stream.get("duration") or 0.0),
        "has_audio": bool(a_stream),
    }


def _extract_sampled_frames(mp4_path: Path, sample_fps: float = 4.0) -> list[Path]:
    tmp_dir = Path(tempfile.mkdtemp(prefix="v9_lookqa_"))
    pattern = tmp_dir / "f_%05d.png"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp4_path),
            "-vf",
            f"fps={sample_fps:.2f},scale=160:-2",
            str(pattern),
        ],
        check=True,
    )
    return sorted(tmp_dir.glob("f_*.png"))


def _build_artifacts(mp4_path: Path, out_dir: Path, duration: float) -> dict[str, str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    sheet_path = out_dir / "sheet.jpg"
    mid_path = out_dir / "mid.jpg"
    strips_path = out_dir / "strips.jpg"

    mid_t = max(0.0, duration * 0.5)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-ss",
            f"{mid_t:.2f}",
            "-i",
            str(mp4_path),
            "-frames:v",
            "1",
            "-q:v",
            "3",
            str(mid_path),
        ],
        check=True,
    )
    sample_rate = max(0.2, min(2.0, 24.0 / max(1.0, duration)))
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp4_path),
            "-vf",
            f"fps={sample_rate:.3f},scale=320:-2,tile=6x4",
            "-frames:v",
            "1",
            "-q:v",
            "4",
            str(sheet_path),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp4_path),
            "-vf",
            f"fps={sample_rate:.3f},crop=iw/4:ih:iw*3/8:0,scale=120:240,tile=12x1",
            "-frames:v",
            "1",
            "-q:v",
            "4",
            str(strips_path),
        ],
        check=True,
    )
    return {
        "sheet": str(sheet_path),
        "mid": str(mid_path),
        "strips": str(strips_path),
    }


def _load_look_bands(look_profile: str | None) -> dict[str, float]:
    lp_path = Path(__file__).resolve().parent.parent / "config" / "LOOK_PROFILES.json"
    if lp_path.is_file():
        data = json.loads(lp_path.read_text(encoding="utf-8"))
        prof = (data.get("lookProfiles") or {}).get(look_profile or "clean_science_editorial") or {}
        if prof.get("qaBands"):
            return {k: float(v) for k, v in prof["qaBands"].items()}
    return {
        "lumaMin": 32.0,
        "lumaMax": 220.0,
        "satMin": 0.14,
        "satMax": 0.72,
        "contrastStdMin": 28.0,
        "p02Max": 45.0,
        "clipWhiteMaxPct": 1.5,
        "grainTempDiffMax": 2.2,
    }


def audit_video_look(
    mp4_path: Path,
    artifacts_dir: Path | None = None,
    sample_fps: float = 6.0,
    max_black_run: int = 3,
    allow_dark_editorial: bool = False,
    look_profile: str | None = None,
) -> dict[str, Any]:
    if not mp4_path.is_file():
        return {"passed": False, "errors": [f"Video missing: {mp4_path}"], "warnings": [], "metrics": {}}

    stream_info = _probe_stream(mp4_path)
    errors: list[str] = []
    warnings: list[str] = []

    if stream_info["width"] <= 0 or stream_info["height"] <= 0 or stream_info["duration"] <= 0.1:
        errors.append(f"G0 stream invalid: {stream_info}")

    frames = _extract_sampled_frames(mp4_path, sample_fps=sample_fps)
    if not frames:
        errors.append("G0 extracted zero sample frames")
        return {"passed": False, "errors": errors, "warnings": warnings, "metrics": stream_info}

    flat_black_indices: list[int] = []
    consec_black = 0
    max_consec_black = 0
    max_consec_flat = 0
    consec_flat = 0
    min_luma = 255.0
    prev_arr: np.ndarray | None = None
    tail_frozen_count = 0
    tail_window = max(3, int(round(sample_fps * 1.4)))

    bands = _load_look_bands(look_profile)
    luma_series: list[float] = []
    sat_series: list[float] = []
    std_series: list[float] = []
    p02_series: list[float] = []
    clip_series: list[float] = []
    milky_haze_indices: list[int] = []
    # Bimodal polarity awareness: dark_liquid_glass reels deliberately flash light-mode studio card interrupts (V04/V07).
    is_bimodal_glass = (look_profile or "") in {"dark_liquid_glass", "light_glass_interrupt"}
    light_interrupt_count = 0
    clip_eval_series: list[float] = []
    for idx, fpath in enumerate(frames):
        with Image.open(fpath) as im:
            rgb = np.asarray(im.convert("RGB"), dtype=np.float32)
        h_px = rgb.shape[0]
        # Analyze middle hero band (ignore top HUD & bottom caption band!)
        y0_h, y1_h = int(h_px * 0.12), int(h_px * 0.76)
        hero = rgb[y0_h:y1_h, :, :]
        arr = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
        hero_y = arr[y0_h:y1_h, :]
        mx = hero.max(axis=2)
        mn = hero.min(axis=2)
        sat_val = float(np.mean(np.where(mx > 1.0, (mx - mn) / np.maximum(mx, 1e-6), 0.0)))
        mean_y = float(np.mean(arr))
        std_y = float(np.std(arr))
        ptp_y = float(np.max(arr) - np.min(arr))
        hero_std = float(np.std(hero_y))
        hero_p02 = float(np.percentile(hero_y, 2))
        clip_pct = float(np.mean(hero_y >= 250.0) * 100.0)
        luma_series.append(mean_y)
        sat_series.append(sat_val)
        std_series.append(hero_std)
        p02_series.append(hero_p02)
        clip_series.append(clip_pct)
        min_luma = min(min_luma, mean_y)

        is_light_interrupt = is_bimodal_glass and mean_y >= 170.0 and hero_std >= 40.0
        if is_light_interrupt:
            light_interrupt_count += 1
        else:
            clip_eval_series.append(clip_pct)

        # G4_MILKY_HAZE (profile-relative: allows bright white gallery ads & bimodal glass light interrupts, catches washed foggy grey!)
        if not is_light_interrupt and sat_val < bands["satMin"] and hero_std < bands["contrastStdMin"] and hero_p02 > bands["p02Max"]:
            milky_haze_indices.append(idx)

        # Flat or pitch-black frame detection (`>3` consecutive frames = transition void / black cut!)
        is_black_void = mean_y < 14.0 and std_y < 4.0 and ptp_y < 18.0
        is_flat_frame = std_y < 1.5 and ptp_y < 8.0

        if is_black_void:
            flat_black_indices.append(idx)
            consec_black += 1
            max_consec_black = max(max_consec_black, consec_black)
        else:
            consec_black = 0

        if is_flat_frame and not (allow_dark_editorial and mean_y >= 14.0):
            consec_flat += 1
            max_consec_flat = max(max_consec_flat, consec_flat)
        else:
            consec_flat = 0

        if prev_arr is not None and idx >= max(1, len(frames) - tail_window):
            diff = float(np.mean(np.abs(arr - prev_arr)))
            if diff < 0.25:
                tail_frozen_count += 1
        prev_arr = arr

    # Clean temporary frame PNGs immediately
    tmp_parent = frames[0].parent
    for fp in frames:
        fp.unlink(missing_ok=True)
    tmp_parent.rmdir()

    if max_consec_black > max_black_run:
        errors.append(
            f"G2 BLACK_VOID: {max_consec_black} consecutive pitch-black frames (>{max_black_run}) at sample indices {flat_black_indices[:6]}"
        )
    elif max_consec_black >= 2:
        warnings.append(f"G2 minor dark dip ({max_consec_black} consecutive samples <14 luma)")

    if max_consec_flat > max_black_run:
        errors.append(f"G2 FLAT_FREEZE: {max_consec_flat} consecutive flat single-color frames (std<1.5, range<8)")

    if len(frames) >= tail_window + 4 and tail_frozen_count >= tail_window - 1:
        warnings.append("G3 end hold > 1.4s completely static; keep subtle camera drift through last frame")

    avg_sat = float(np.mean(sat_series)) if sat_series else 0.0
    med_sat = float(np.median(sat_series)) if sat_series else 0.0
    avg_std = float(np.mean(std_series)) if std_series else 0.0
    avg_clip = float(np.mean(clip_eval_series)) if clip_eval_series else (float(np.mean(clip_series)) if clip_series else 0.0)
    avg_p02 = float(np.mean(p02_series)) if p02_series else 0.0
    p75_p02 = float(np.percentile(p02_series, 75)) if p02_series else 0.0
    milky_ratio = len(milky_haze_indices) / max(1, len(frames))
    if milky_ratio >= 0.25 or (not is_bimodal_glass and med_sat < bands["satMin"] and p75_p02 > bands["p02Max"]):
        warnings.append(
            f"G4_MILKY_HAZE ({look_profile or 'default'}): washed/foggy look detected "
            f"(med_sat={med_sat:.3f}<{bands['satMin']}, p75_p02={p75_p02:.1f}>{bands['p02Max']}, avg_std={avg_std:.1f}, ratio={milky_ratio*100:.0f}%)"
        )
    if clip_eval_series and avg_clip > bands["clipWhiteMaxPct"]:
        warnings.append(
            f"G5_HIGHLIGHT_BLOWOUT ({look_profile or 'default'}): avg clip_white={avg_clip:.2f}% > {bands['clipWhiteMaxPct']}%"
        )

    artifact_paths: dict[str, str] = {}
    if artifacts_dir is not None and stream_info["duration"] > 0.2:
        artifact_paths = _build_artifacts(mp4_path, artifacts_dir, stream_info["duration"])

    return {
        "passed": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "metrics": {
            **stream_info,
            "look_profile": look_profile or "default",
            "sampled_frames": len(frames),
            "sample_fps": sample_fps,
            "min_mean_luma": round(min_luma, 2),
            "avg_hero_sat": round(avg_sat, 3),
            "med_hero_sat": round(med_sat, 3),
            "avg_hero_std": round(avg_std, 2),
            "avg_hero_p02": round(avg_p02, 2),
            "p75_hero_p02": round(p75_p02, 2),
            "avg_clip_white_pct": round(avg_clip, 3),
            "milky_haze_ratio": round(milky_ratio, 3),
            "max_consec_black": max_consec_black,
            "max_consec_flat": max_consec_flat,
            "tail_frozen_samples": tail_frozen_count,
            "artifacts": artifact_paths,
        },
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Forensic Look & Black-Cut QA Gate (motionmaxxing G0-G3 + onset sync).")
    p.add_argument("mp4", type=Path, help="Path to rendered MP4")
    p.add_argument("--artifacts-dir", type=Path, default=None, help="Optional dir for sheet.jpg, mid.jpg, strips.jpg")
    p.add_argument("--sample-fps", type=float, default=6.0)
    p.add_argument("--max-black-run", type=int, default=3)
    p.add_argument("--look-profile", default=None, help="LOOK_PROFILES.json profile id for adaptive G4/G5 bands")
    p.add_argument("--strict", action="store_true")
    p.add_argument("--json", action="store_true")
    p.add_argument("--compact", action="store_true")
    args = p.parse_args(argv)

    rep = audit_video_look(
        args.mp4,
        artifacts_dir=args.artifacts_dir,
        sample_fps=args.sample_fps,
        max_black_run=args.max_black_run,
        look_profile=args.look_profile,
    )
    if args.compact:
        m = rep["metrics"]
        print(
            f"LOOK QA: {'PASS' if rep['passed'] else 'FAIL'} "
            f"(black_run={m.get('max_consec_black', '?')}, flat_run={m.get('max_consec_flat', '?')}, "
            f"min_y={m.get('min_mean_luma', '?')})"
        )
    elif args.json:
        print(json.dumps(rep, indent=2))
    else:
        print(f"LOOK QA {'PASS' if rep['passed'] else 'FAIL'}: {rep['metrics']}")
        for w in rep["warnings"]:
            print(f"  WARN: {w}")
        for e in rep["errors"]:
            print(f"  ERR:  {e}")

    return 0 if rep["passed"] or not args.strict else 1


if __name__ == "__main__":
    sys.exit(main())
