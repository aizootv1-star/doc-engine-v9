#!/usr/bin/env python3
"""Anti-Slideshow Viral Reel Motion/Luma/Sync Hard Gate (`pipeline/reel_motion_gate_v9.py`).

Measures finished MP4s against real benchmarks stored in `config/VIRAL_REEL_DNA.json`
so dark static Ken-Burns slideshows (e.g. luma=20.6, static=81.9%, kinetic=4.4%) are
blocked loudly instead of shipping to viewers.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any

import numpy as np

from v9_common import CONFIG_DIR, load_json

DNA_PATH = CONFIG_DIR / "VIRAL_REEL_DNA.json"


def analyze_reel_mp4(mp4_path: Path, mode: str = "default") -> dict[str, Any]:
    dna = load_json(DNA_PATH)
    thresholds = (dna.get("antiSlideshowHardThresholds") or {}).get(mode) or {
        "minLuma": 50.0,
        "maxStaticPct": 15.0,
        "minKineticPct": 60.0,
        "minDiffP50": 5.0,
        "lufsTarget": -14.2,
        "lufsTol": 0.8,
        "maxPeakDb": -0.3,
    }

    dur = float(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(mp4_path)],
            text=True,
        ).strip()
    )
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp4_path), "-vf", "fps=4,scale=64:112,format=gray", "-f", "rawvideo", "-"]
    )
    frame_sz = 64 * 112
    n = len(raw) // frame_sz
    arr = np.frombuffer(raw[: n * frame_sz], dtype=np.uint8).reshape(n, 112, 64).astype(np.float32)
    diffs = np.abs(arr[1:] - arr[:-1]).mean(axis=(1, 2))

    luma_mean = float(arr.mean())
    diff_p50 = float(np.percentile(diffs, 50)) if len(diffs) else 0.0
    diff_p90 = float(np.percentile(diffs, 90)) if len(diffs) else 0.0
    static_pct = float((diffs < 1.5).mean() * 100.0) if len(diffs) else 100.0
    kinetic_pct = float((diffs > 4.0).mean() * 100.0) if len(diffs) else 0.0

    sc = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(mp4_path), "-vf", "select='gt(scene,0.18)',showinfo", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    pts = [float(x) for x in re.findall(r"pts_time:([0-9.]+)", sc.stderr)]
    clean_cuts: list[float] = []
    for c in pts:
        if not clean_cuts or c - clean_cuts[-1] >= 0.35:
            clean_cuts.append(c)

    sc_hard = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(mp4_path), "-vf", "select='gt(scene,0.32)',showinfo", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    pts_hard = [float(x) for x in re.findall(r"pts_time:([0-9.]+)", sc_hard.stderr)]
    hard_cuts: list[float] = []
    for c in pts_hard:
        if not hard_cuts or c - hard_cuts[-1] >= 0.35:
            hard_cuts.append(c)

    ln = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(mp4_path), "-af", "loudnorm=print_format=json", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    m = re.search(r"\{[^{}]*input_i[^{}]*\}", ln.stderr, re.S)
    li = json.loads(m.group(0)) if m else {}
    lufs = float(li["input_i"]) if li.get("input_i") not in (None, "-inf") else None
    tp_db = float(li["input_tp"]) if li.get("input_tp") not in (None, "-inf") else None

    failures: list[str] = []
    if luma_mean < float(thresholds["minLuma"]):
        failures.append(f"LUMA {luma_mean:.1f} < {thresholds['minLuma']:.1f} (too dark / void-crushed)")
    if static_pct > float(thresholds["maxStaticPct"]):
        failures.append(f"STATIC {static_pct:.1f}% > {thresholds['maxStaticPct']:.1f}% (slideshow feel)")
    if kinetic_pct < float(thresholds["minKineticPct"]):
        failures.append(f"KINETIC {kinetic_pct:.1f}% < {thresholds['minKineticPct']:.1f}% (insufficient moving pixels)")
    if diff_p50 < float(thresholds["minDiffP50"]):
        failures.append(f"DIFF_P50 {diff_p50:.2f} < {thresholds['minDiffP50']:.2f} (weak optical motion energy)")
    if lufs is not None and abs(lufs - float(thresholds["lufsTarget"])) > float(thresholds["lufsTol"]):
        failures.append(f"LUFS {lufs:.2f} outside {thresholds['lufsTarget']} +- {thresholds['lufsTol']}")
    if tp_db is not None and tp_db > float(thresholds["maxPeakDb"]):
        failures.append(f"TRUE_PEAK {tp_db:.2f} dB > {thresholds['maxPeakDb']:.2f} dB")
    if "maxTrueCuts032" in thresholds and len(hard_cuts) > int(thresholds["maxTrueCuts032"]):
        failures.append(f"TRUE_CUTS_032 {len(hard_cuts)} > {int(thresholds['maxTrueCuts032'])} (too choppy vs Zack D. 0-3 continuous flow)")

    return {
        "schemaVersion": "reel_motion_gate.v2",
        "file": str(mp4_path),
        "mode": mode,
        "ok": len(failures) == 0,
        "metrics": {
            "durationSec": round(dur, 2),
            "lumaMean": round(luma_mean, 1),
            "diffP50": round(diff_p50, 2),
            "diffP90": round(diff_p90, 2),
            "staticPct": round(static_pct, 1),
            "kineticPct": round(kinetic_pct, 1),
            "cutsAt018": len(clean_cuts),
            "hardCutsAt032": len(hard_cuts),
            "aslSec": round(dur / max(1, len(clean_cuts) + 1), 2),
            "lufs": lufs,
            "truePeakDb": tp_db,
        },
        "thresholds": thresholds,
        "failures": failures,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Viral-DNA Anti-Slideshow Motion/Luma/Loudness Gate.")
    ap.add_argument("mp4", type=Path)
    ap.add_argument("--mode", choices=["default", "continuous_3d", "dark_noir_macro", "zack_explainer_3d"], default="default")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    rep = analyze_reel_mp4(args.mp4, mode=args.mode)
    if args.json:
        print(json.dumps(rep, indent=2))
    else:
        status = "PASS" if rep["ok"] else "FAIL"
        m = rep["metrics"]
        print(
            f"REEL MOTION GATE [{status}] ({rep['mode']}): "
            f"luma={m['lumaMean']} diff_p50={m['diffP50']} static={m['staticPct']}% "
            f"kinetic={m['kineticPct']}% asl={m['aslSec']}s lufs={m['lufs']} tp={m['truePeakDb']}"
        )
        for f in rep["failures"]:
            print(f"  - {f}")
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
