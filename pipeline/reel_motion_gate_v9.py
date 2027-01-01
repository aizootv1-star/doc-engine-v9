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


def compute_aligned_rigidity(gray_1fps: np.ndarray, *, max_pairs: int = 20) -> dict[str, float]:
    """Cancel global FFT translation + zoom (0.96..1.04) on caption-free center crop.

    Catches Ken-Burns zoom/pan over static JPEGs that fool raw frame-diff kinetic checks:
      - Real 3D/animated scenes (zack_v2_heart_proof, zack_multiscale_test_18s): corr_p50 ~0.54-0.65
      - Static JPG zoom/pan slideshow (heart_attack_60s_imax_v105): corr_p50 ~0.954, high_corr ~76%
    """
    n = int(gray_1fps.shape[0])
    if n < 2:
        return {"alignedCorrP50": 0.0, "alignedDiffP50": 0.0, "highCorrPct": 0.0, "pairsChecked": 0}
    h_full = int(gray_1fps.shape[1])
    y0, y1 = int(h_full * 0.15), max(int(h_full * 0.15) + 8, int(h_full * 0.75))
    crop = gray_1fps[:, y0:y1, :]
    h, w = int(crop.shape[1]), int(crop.shape[2])
    m = max(4, min(10, min(h, w) // 8))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cy, cx = h * 0.5, w * 0.5
    step = max(1, (n - 1) // max(1, max_pairs))

    corrs: list[float] = []
    res_diffs: list[float] = []
    for i in range(0, n - 1, step):
        a, b = crop[i], crop[i + 1]
        fa = np.fft.rfft2(a - a.mean())
        fb = np.fft.rfft2(b - b.mean())
        cc = np.fft.irfft2(fb * np.conj(fa))
        py, px = np.unravel_index(int(np.argmax(cc)), cc.shape)
        dy = int(py if py < h // 2 else py - h)
        dx = int(px if px < w // 2 else px - w)
        sa = np.roll(np.roll(a, dy, axis=0), dx, axis=1)
        ca = sa[m:-m, m:-m].flatten()
        cb = b[m:-m, m:-m].flatten()
        best_r = float(np.corrcoef(ca, cb)[0, 1]) if ca.std() > 1e-3 and cb.std() > 1e-3 else 1.0
        best_d = float(np.mean(np.abs(cb - ca)))
        for sc in (0.92, 0.95, 0.98, 1.02, 1.05, 1.08):
            sy = np.clip(np.round((yy - cy) / sc + cy).astype(int), 0, h - 1)
            sx = np.clip(np.round((xx - cx) / sc + cx).astype(int), 0, w - 1)
            za = sa[sy, sx][m:-m, m:-m].flatten()
            c2 = float(np.corrcoef(za, cb)[0, 1]) if za.std() > 1e-3 and cb.std() > 1e-3 else best_r
            if c2 > best_r:
                best_r = c2
                best_d = float(np.mean(np.abs(cb - za)))
        corrs.append(best_r)
        res_diffs.append(best_d)

    c_arr = np.asarray(corrs, dtype=np.float32)
    return {
        "alignedCorrP50": round(float(np.median(c_arr)), 3),
        "alignedDiffP50": round(float(np.median(res_diffs)), 2),
        "highCorrPct": round(float((c_arr > 0.88).mean() * 100.0), 1),
        "pairsChecked": len(corrs),
    }


def analyze_reel_mp4(mp4_path: Path, mode: str = "default") -> dict[str, Any]:
    dna = load_json(DNA_PATH)
    thresholds = (dna.get("antiSlideshowHardThresholds") or {}).get(mode) or {
        "minLuma": 50.0,
        "maxStaticPct": 15.0,
        "minKineticPct": 60.0,
        "minDiffP50": 5.0,
        "maxAlignedCorrP50": 0.86,
        "maxHighCorrPct": 65.0,
        "maxShotSec018": 12.0,
        "lufsTarget": -14.2,
        "lufsTol": 0.8,
        "maxPeakDb": -1.0,
    }

    dur = float(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(mp4_path)],
            text=True,
        ).strip()
    )
    raw_rgb = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp4_path), "-vf", "fps=4,scale=64:64,format=rgb24", "-f", "rawvideo", "-"]
    )
    frame_sz = 64 * 64 * 3
    n = len(raw_rgb) // frame_sz
    rgb = np.frombuffer(raw_rgb[: n * frame_sz], dtype=np.uint8).reshape(n, 64, 64, 3).astype(np.float32)
    arr = rgb.mean(axis=3)
    diffs = np.abs(arr[1:] - arr[:-1]).mean(axis=(1, 2))

    luma_mean = float(arr.mean())
    motion_mean = float(diffs.mean()) if len(diffs) else 0.0
    rel_motion_pct = float(motion_mean / max(1.0, luma_mean) * 100.0)
    diff_p50 = float(np.percentile(diffs, 50)) if len(diffs) else 0.0
    diff_p90 = float(np.percentile(diffs, 90)) if len(diffs) else 0.0
    static_pct = float((diffs < 1.5).mean() * 100.0) if len(diffs) else 100.0
    kinetic_pct = float((diffs > 4.0).mean() * 100.0) if len(diffs) else 0.0

    # Exposure-invariant act-to-act visual/world diversity across 8 interior windows (L098/L099)
    # Uses z-normalized spatial cosine similarity so dark moody cinema plates are NOT penalized vs bright flat voids.
    win_count = min(8, n)
    lo_idx = int(n * 0.06) if n >= 16 else 0
    hi_idx = int(n * 0.92) if n >= 16 else max(0, n - 1)
    idxs = np.linspace(lo_idx, hi_idx, max(1, win_count)).astype(int)
    hists: list[np.ndarray] = []
    vecs: list[np.ndarray] = []
    for idx in idxs:
        im = rgb[idx]
        hr, _ = np.histogram(im[:, :, 0], bins=8, range=(0, 256))
        hg, _ = np.histogram(im[:, :, 1], bins=8, range=(0, 256))
        hb, _ = np.histogram(im[:, :, 2], bins=8, range=(0, 256))
        h = np.concatenate([hr, hg, hb]).astype(np.float32)
        h /= max(1e-6, float(h.sum()))
        hists.append(h)
        v = im.reshape(8, 8, 8, 8, 3).mean(axis=(1, 3)).flatten()
        v = (v - v.mean()) / (v.std() + 1e-6)
        vecs.append(v)
    pair_hist = [float(np.abs(hists[i] - hists[j]).sum() / 2.0) for i in range(len(hists)) for j in range(i + 1, len(hists))]
    pair_corr = [float(np.dot(vecs[i], vecs[j]) / len(vecs[i])) for i in range(len(vecs)) for j in range(i + 1, len(vecs))]
    hist_div = float(np.mean(pair_hist)) if pair_hist else 0.0
    struct_div = float(1.0 - np.mean(pair_corr)) if pair_corr else 0.0
    world_diversity = round(struct_div, 3)
    clusters: list[np.ndarray] = []
    for v in vecs:
        if not any(float(np.dot(v, c) / len(v)) > 0.72 for c in clusters):
            clusters.append(v)
    distinct_acts = len(clusters)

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

    # Anti-Ken-Burns-JPG-slideshow residual check (L121): cancels FFT shift + zoom on center stage
    raw_1fps = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(mp4_path), "-vf", "fps=1,scale=96:160,format=rgb24", "-f", "rawvideo", "-"]
    )
    f1_sz = 96 * 160 * 3
    n1 = len(raw_1fps) // f1_sz
    rgb_1fps = np.frombuffer(raw_1fps[: n1 * f1_sz], dtype=np.uint8).reshape(n1, 160, 96, 3).astype(np.float32)
    gray_1fps = 0.2126 * rgb_1fps[..., 0] + 0.7152 * rgb_1fps[..., 1] + 0.0722 * rgb_1fps[..., 2]
    rigidity = compute_aligned_rigidity(gray_1fps)
    bounds_018 = [0.0, *clean_cuts, dur]
    max_shot_sec_018 = round(max((bounds_018[i + 1] - bounds_018[i] for i in range(len(bounds_018) - 1)), default=dur), 2)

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
    if "minMotionMean" in thresholds and motion_mean < float(thresholds["minMotionMean"]):
        failures.append(f"MOTION_MEAN {motion_mean:.2f} < {thresholds['minMotionMean']:.2f} (flat pacing vs IMAX refs)")
    if "minRelMotionPct" in thresholds and rel_motion_pct < float(thresholds["minRelMotionPct"]):
        failures.append(f"REL_MOTION {rel_motion_pct:.1f}% < {thresholds['minRelMotionPct']:.1f}% (weak exposure-normalized motion)")
    if dur >= 15.0:
        if "minWorldDiversity" in thresholds and world_diversity < float(thresholds["minWorldDiversity"]):
            failures.append(f"WORLD_DIVERSITY {world_diversity:.3f} < {thresholds['minWorldDiversity']:.3f} (single-void / repeated world — L098/L099)")
        if "minDistinctActs" in thresholds and distinct_acts < int(thresholds["minDistinctActs"]):
            failures.append(f"DISTINCT_ACTS {distinct_acts}/{win_count} < {int(thresholds['minDistinctActs'])} (needs distinct visual worlds — L098/L099)")
    if rigidity["pairsChecked"] >= 3:
        max_corr = float(thresholds.get("maxAlignedCorrP50", 0.86))
        max_hc = float(thresholds.get("maxHighCorrPct", 65.0))
        if rigidity["alignedCorrP50"] > max_corr:
            failures.append(
                f"ALIGNED_RIGIDITY_SLIDESHOW corr_p50={rigidity['alignedCorrP50']:.3f} > {max_corr:.2f} "
                "(zoom/pan over static image fooled raw diff — L121)"
            )
        if rigidity["highCorrPct"] > max_hc:
            failures.append(
                f"ALIGNED_RIGIDITY_SLIDESHOW high_corr={rigidity['highCorrPct']:.1f}% > {max_hc:.1f}% "
                "(too many frames are rigid shifts/zooms of same still — L121)"
            )
    if dur >= 20.0 and "maxShotSec018" in thresholds and max_shot_sec_018 > float(thresholds["maxShotSec018"]):
        failures.append(
            f"SHOT_TOO_LONG max_shot={max_shot_sec_018:.2f}s > {float(thresholds['maxShotSec018']):.1f}s "
            "(excessive continuous hold without visual change — L121)"
        )
    if lufs is not None and abs(lufs - float(thresholds["lufsTarget"])) > float(thresholds["lufsTol"]):
        failures.append(f"LUFS {lufs:.2f} outside {thresholds['lufsTarget']} +- {thresholds['lufsTol']}")
    if tp_db is not None and tp_db > float(thresholds["maxPeakDb"]):
        failures.append(f"TRUE_PEAK {tp_db:.2f} dB > {thresholds['maxPeakDb']:.2f} dB")
    if "maxTrueCuts032" in thresholds and len(hard_cuts) > int(thresholds["maxTrueCuts032"]):
        failures.append(f"TRUE_CUTS_032 {len(hard_cuts)} > {int(thresholds['maxTrueCuts032'])} (too choppy vs Zack D. 0-3 continuous flow)")

    return {
        "schemaVersion": "reel_motion_gate.v4",
        "file": str(mp4_path),
        "mode": mode,
        "ok": len(failures) == 0,
        "metrics": {
            "durationSec": round(dur, 2),
            "lumaMean": round(luma_mean, 1),
            "motionMean": round(motion_mean, 2),
            "relMotionPct": round(rel_motion_pct, 1),
            "diffP50": round(diff_p50, 2),
            "diffP90": round(diff_p90, 2),
            "staticPct": round(static_pct, 1),
            "kineticPct": round(kinetic_pct, 1),
            "alignedCorrP50": rigidity["alignedCorrP50"],
            "alignedDiffP50": rigidity["alignedDiffP50"],
            "highCorrPct": rigidity["highCorrPct"],
            "histDiv": round(hist_div, 3),
            "structDiv": round(struct_div, 3),
            "worldDiversity": world_diversity,
            "distinctActs": distinct_acts,
            "windowCount": win_count,
            "cutsAt018": len(clean_cuts),
            "hardCutsAt032": len(hard_cuts),
            "maxShotSec018": max_shot_sec_018,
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
    ap.add_argument("--mode", choices=["default", "continuous_3d", "dark_noir_macro", "zack_explainer_3d", "hybrid_imax_no_ai"], default="default")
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
            f"luma={m['lumaMean']} mean={m['motionMean']} rel={m['relMotionPct']}% p50={m['diffP50']} p90={m['diffP90']} "
            f"static={m['staticPct']}% kinetic={m['kineticPct']}% sdiv={m['structDiv']} acts={m['distinctActs']}/{m['windowCount']} "
            f"asl={m['aslSec']}s lufs={m['lufs']} tp={m['truePeakDb']}"
        )
        for f in rep["failures"]:
            print(f"  - {f}")
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
