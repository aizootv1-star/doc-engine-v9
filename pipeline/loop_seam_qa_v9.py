#!/usr/bin/env python3
"""Clean-room frame-0 luma spread, 0.5s motion, and loop-seam ratio QA (L068).

Complements pipeline/qa_suite_v9.py (`3-point framemd5 seek` from L066) and
WALL-08 (`seam-gate.mjs` cut velocity) with pure-Python + ffmpeg 270px proxy
checks (zero OpenCV / numpy / Chromium / extra npm dependencies):
  1. First frame is a real image (green-channel std dev > 12.0).
  2. Visible motion occurs within the first 0.5s (mean RGB delta > 0.15).
  3. Optional loop-closure check (`--require-loop`):
     seam(last_frame, first_frame) <= p85(12 normal 1-frame steps) * 1.3 + 0.05.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any


def _probe_video(mp4_path: Path) -> tuple[int, int, float, float]:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,r_frame_rate,duration:format=duration",
            "-of",
            "json",
            str(mp4_path),
        ],
        text=True,
    )
    info = json.loads(out)
    stream = (info.get("streams") or [{}])[0]
    w = int(stream.get("width") or 0)
    h = int(stream.get("height") or 0)
    rfr = str(stream.get("r_frame_rate") or "30/1")
    if "/" in rfr:
        num, den = rfr.split("/", 1)
        fps = float(num) / max(float(den), 1e-9)
    else:
        fps = float(rfr)
    dur_raw = stream.get("duration") or (info.get("format") or {}).get("duration") or 0.0
    duration = float(dur_raw)
    if w <= 0 or h <= 0 or fps <= 0 or duration <= 0:
        raise ValueError(f"Invalid video metadata for {mp4_path}: w={w} h={h} fps={fps} dur={duration}")
    return w, h, fps, duration


def _grab_rgb24(mp4_path: Path, t_sec: float, proxy_w: int, proxy_h: int) -> bytes:
    expected = proxy_w * proxy_h * 3
    res = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{max(0.0, t_sec):.6f}",
            "-i",
            str(mp4_path),
            "-map",
            "0:v:0",
            "-frames:v",
            "1",
            "-vf",
            f"scale={proxy_w}:{proxy_h}:flags=area",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if res.returncode != 0 or len(res.stdout) < expected:
        raise RuntimeError(
            f"ffmpeg frame extract failed at {t_sec:.4f}s (got {len(res.stdout)}/{expected} bytes): "
            f"{res.stderr.decode('utf-8', 'replace').strip()[:200]}"
        )
    return res.stdout[:expected]


def _green_spread(buf: bytes) -> float:
    n = len(buf) // 3
    if n == 0:
        return 0.0
    g_vals = buf[1::3]
    mean_g = sum(g_vals) / n
    var_g = sum((v - mean_g) ** 2 for v in g_vals) / n
    return math.sqrt(var_g)


def _mean_rgb_diff(a: bytes, b: bytes) -> float:
    if not a or len(a) != len(b):
        return 0.0
    total = 0
    # sum(|a[i] - b[i]|) / (n_pixels * 3) == sum(|a[i] - b[i]|) / len(a)
    for x, y in zip(a, b):
        total += abs(x - y)
    return total / len(a)


def analyze_loop_seam(
    mp4_path: Path,
    require_loop: bool = False,
    spread_min: float = 12.0,
    motion_min: float = 0.15,
    proxy_width: int = 270,
    min_duration_motion: float = 0.5,
) -> dict[str, Any]:
    if not mp4_path.is_file():
        raise FileNotFoundError(f"Video not found: {mp4_path}")

    w, h, fps, duration = _probe_video(mp4_path)
    pw = max(32, int(proxy_width))
    ph = max(32, round(pw * h / w))
    step = 1.0 / fps

    f0 = _grab_rgb24(mp4_path, 0.0, pw, ph)
    spread = _green_spread(f0)

    t_motion = min(max(step, min_duration_motion), max(step, duration - step))
    f_half = _grab_rgb24(mp4_path, t_motion, pw, ph)
    motion_diff = _mean_rgb_diff(f0, f_half)

    checks: list[dict[str, Any]] = [
        {
            "check": "frame0_non_blank",
            "passed": spread > spread_min,
            "value": round(spread, 3),
            "threshold": f"> {spread_min}",
        },
        {
            "check": "motion_within_half_sec",
            "passed": motion_diff > motion_min,
            "value": round(motion_diff, 3),
            "threshold": f"> {motion_min}",
            "sample_sec": round(t_motion, 3),
        },
    ]

    loop_metrics: dict[str, Any] | None = None
    if require_loop or duration >= 14 * step:
        n_frames = max(2, int(round(duration * fps)))
        step_diffs: list[float] = []
        sample_count = min(12, max(1, n_frames - 2))
        for i in range(1, sample_count + 1):
            t_cur = min((n_frames - 2) * step, math.floor(n_frames * i / (sample_count + 2)) * step)
            fa = _grab_rgb24(mp4_path, t_cur, pw, ph)
            fb = _grab_rgb24(mp4_path, t_cur + step, pw, ph)
            step_diffs.append(_mean_rgb_diff(fa, fb))
        step_diffs.sort()
        p85_idx = min(len(step_diffs) - 1, int(round(0.85 * (len(step_diffs) - 1))))
        normal_p85 = step_diffs[p85_idx] if step_diffs else 0.0
        last_t = max(0.0, duration - 1.5 * step)
        f_last = _grab_rgb24(mp4_path, last_t, pw, ph)
        seam_diff = _mean_rgb_diff(f_last, f0)
        limit = normal_p85 * 1.3 + 0.05
        loop_ok = seam_diff <= limit
        loop_metrics = {
            "seam_diff": round(seam_diff, 3),
            "normal_step_p85": round(normal_p85, 3),
            "limit": round(limit, 3),
            "within_loop_tolerance": loop_ok,
        }
        if require_loop:
            checks.append({
                "check": "loop_closes",
                "passed": loop_ok,
                "value": round(seam_diff, 3),
                "threshold": f"<= {limit:.3f} (p85={normal_p85:.3f} * 1.3 + 0.05)",
            })

    passed = all(c["passed"] for c in checks)
    return {
        "gate": "LOOP-SEAM-QA",
        "file": str(mp4_path),
        "width": w,
        "height": h,
        "fps": round(fps, 3),
        "duration_sec": round(duration, 3),
        "proxy": f"{pw}x{ph}",
        "require_loop": require_loop,
        "passed": passed,
        "checks": checks,
        "loop_metrics": loop_metrics,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mp4", type=Path, help="Input MP4 video path")
    ap.add_argument("--require-loop", action="store_true", help="Fail if loop seam exceeds p85 step * 1.3 + 0.05")
    ap.add_argument("--spread-min", type=float, default=12.0)
    ap.add_argument("--motion-min", type=float, default=0.15)
    ap.add_argument("--proxy-width", type=int, default=270)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    rep = analyze_loop_seam(
        mp4_path=args.mp4,
        require_loop=args.require_loop,
        spread_min=args.spread_min,
        motion_min=args.motion_min,
        proxy_width=args.proxy_width,
    )
    if args.json:
        print(json.dumps(rep, indent=2))
    else:
        for c in rep["checks"]:
            tag = "PASS" if c["passed"] else "FAIL"
            print(f"[{tag}] {c['check']}: {c['value']} ({c['threshold']})")
        if rep["loop_metrics"] and not args.require_loop:
            lm = rep["loop_metrics"]
            print(f"[INFO] loop_seam={lm['seam_diff']} vs limit={lm['limit']} (p85={lm['normal_step_p85']})")
        print(f"OVERALL: {'PASS' if rep['passed'] else 'FAIL'}")
    return 0 if rep["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
