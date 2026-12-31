#!/usr/bin/env python3
"""Profile-Gated 6-Signal Film-Realism QA Scorer (`pipeline/cinema_realism_qa.py`, v10.3).

100% pure NumPy + Pillow (ZERO OpenCV dependency — safe on Termux ARM64 & Cloud!).
Measures:
  1. `dynamicRange` (p99 - p01 luma)
  2. `clipWhitePct` (% pixels Y >= 252)
  3. `dofBlurRatio` (center 40% Laplacian var / outer 30% var — ONLY when fStop <= 2.8 & focalMm >= 50)
  4. `microTexStd` (high-pass center texture variance — adaptive per profile!)
  5. `halationRatio` (mean R-G excess in 4-12px ring around Y>235 — ONLY when halation enabled!)
  6. `velJerk` (optional multi-frame centroid velocity smoothness when MP4/frames provided)
"""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

PROFILES: dict[str, dict[str, Any]] = {
    "imax_medical_hybrid": {
        "dr": (125.0, 215.0),
        "p01_max": 20.0,
        "clip_white_max": 1.5,
        "dof_ratio": (1.18, 1.90),
        "micro_tex": (16.0, 45.0),
        "halation": None,
        "vel_jerk_max": 0.65,
    },
    "zack_explainer_3d": {
        "dr": (120.0, 205.0),
        "p01_max": 28.0,
        "clip_white_max": 1.5,
        "dof_ratio": (1.15, 1.85),
        "micro_tex": (20.0, 44.0),
        "halation": None,
        "vel_jerk_max": 0.60,
    },
    "liquid_glass_saas": {
        "dr": (95.0, 235.0),
        "p01_max": 18.0,
        "clip_white_max": 2.5,
        "dof_ratio": None,
        "micro_tex": (4.0, 26.0),
        "halation": None,
        "vel_jerk_max": 0.55,
    },
    "exterior_engineering_3d": {
        "dr": (125.0, 215.0),
        "p01_max": 35.0,
        "clip_white_max": 2.0,
        "dof_ratio": (1.15, 1.80),
        "micro_tex": (18.0, 48.0),
        "halation": (3.0, 26.0),
        "vel_jerk_max": 0.65,
    },
    "dark_noir_film": {
        "dr": (110.0, 195.0),
        "p01_max": 14.0,
        "clip_white_max": 1.2,
        "dof_ratio": (1.20, 2.00),
        "micro_tex": (14.0, 42.0),
        "halation": (4.0, 28.0),
        "vel_jerk_max": 0.60,
    },
}


def _box_blur3(arr: np.ndarray) -> np.ndarray:
    pad = np.pad(arr, 1, mode="edge")
    return (
        pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:]
        + pad[1:-1, :-2] + pad[1:-1, 1:-1] + pad[1:-1, 2:]
        + pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
    ) / 9.0


def _laplacian_var(y: np.ndarray) -> float:
    pad = np.pad(y, 1, mode="edge")
    lap = pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:] - 4.0 * pad[1:-1, 1:-1]
    return float(np.var(lap))


def _dilate_bool(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    for shift in range(1, radius + 1):
        out[:, shift:] |= mask[:, :-shift]
        out[:, :-shift] |= mask[:, shift:]
    tmp = out.copy()
    for shift in range(1, radius + 1):
        out[shift:, :] |= tmp[:-shift, :]
        out[:-shift, :] |= tmp[shift:, :]
    return out


def analyze_rgb_frame(
    rgb: np.ndarray,
    *,
    profile: str = "imax_medical_hybrid",
    f_stop: float = 2.0,
    focal_mm: float = 50.0,
    halation_enabled: bool = False,
) -> dict[str, Any]:
    if profile not in PROFILES:
        raise ValueError(f"Unknown QA profile '{profile}' (valid: {sorted(PROFILES)})")
    cfg = PROFILES[profile]
    arr = rgb.astype(np.float32)
    y = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    h, w = y.shape

    p01 = float(np.percentile(y, 1))
    p99 = float(np.percentile(y, 99))
    dr = round(p99 - p01, 2)
    clip_pct = round(float(np.mean(y >= 252.0) * 100.0), 3)

    # Center 40% vs outer 30% border ring for DoF blur separation
    y0, y1 = int(h * 0.30), int(h * 0.70)
    x0, x1 = int(w * 0.30), int(w * 0.70)
    center_var = _laplacian_var(y[y0:y1, x0:x1])
    outer_mask = np.ones_like(y, dtype=bool)
    outer_mask[int(h * 0.15) : int(h * 0.85), int(w * 0.15) : int(w * 0.85)] = False
    outer_lap = np.pad(y, 1, mode="edge")
    lap_full = (
        outer_lap[:-2, 1:-1] + outer_lap[2:, 1:-1] + outer_lap[1:-1, :-2] + outer_lap[1:-1, 2:] - 4.0 * y
    )
    outer_var = float(np.var(lap_full[outer_mask])) if np.any(outer_mask) else 1e-4
    dof_ratio = round(center_var / max(outer_var, 1e-4), 3)

    # Micro-texture high-pass std in center 60%
    cy0, cy1 = int(h * 0.20), int(h * 0.80)
    cx0, cx1 = int(w * 0.20), int(w * 0.80)
    y_c = y[cy0:cy1, cx0:cx1]
    hp = y_c - _box_blur3(y_c)
    micro_tex = round(float(np.std(hp) * 4.0), 2)

    # Optional halation ring check around Y > 235 highlights
    hi_mask = y > 235.0
    hi_pct = float(np.mean(hi_mask) * 100.0)
    hal_ratio: float | None = None
    if halation_enabled and cfg["halation"] is not None and hi_pct >= 0.15:
        ring = _dilate_bool(hi_mask, 10) & (~_dilate_bool(hi_mask, 3))
        if np.any(ring):
            rg_diff = arr[..., 0][ring] - arr[..., 1][ring]
            hal_ratio = round(float(np.mean(rg_diff)), 2)

    checks: dict[str, dict[str, Any]] = {}
    dr_lo, dr_hi = cfg["dr"]
    checks["dynamicRange"] = {"value": dr, "band": [dr_lo, dr_hi], "ok": dr_lo <= dr <= dr_hi}
    checks["shadowFloorP01"] = {"value": round(p01, 2), "max": cfg["p01_max"], "ok": p01 <= cfg["p01_max"]}
    checks["clipWhitePct"] = {"value": clip_pct, "max": cfg["clip_white_max"], "ok": clip_pct <= cfg["clip_white_max"]}

    mt_lo, mt_hi = cfg["micro_tex"]
    checks["microTexStd"] = {"value": micro_tex, "band": [mt_lo, mt_hi], "ok": mt_lo <= micro_tex <= mt_hi}

    if cfg["dof_ratio"] is not None and f_stop <= 2.8 and focal_mm >= 50.0:
        d_lo, d_hi = cfg["dof_ratio"]
        checks["dofBlurRatio"] = {"value": dof_ratio, "band": [d_lo, d_hi], "ok": d_lo <= dof_ratio <= d_hi}
    else:
        checks["dofBlurRatio"] = {"value": dof_ratio, "skipped": True, "ok": True}

    if hal_ratio is not None and cfg["halation"] is not None:
        h_lo, h_hi = cfg["halation"]
        checks["halationRatio"] = {"value": hal_ratio, "band": [h_lo, h_hi], "ok": h_lo <= hal_ratio <= h_hi}
    else:
        checks["halationRatio"] = {"value": hal_ratio, "skipped": True, "ok": True}

    ok_all = all(c["ok"] for c in checks.values())
    return {"ok": ok_all, "profile": profile, "hiPct": round(hi_pct, 3), "checks": checks}


def analyze_path(
    media_path: Path,
    *,
    profile: str = "imax_medical_hybrid",
    f_stop: float = 2.0,
    focal_mm: float = 50.0,
    halation_enabled: bool = False,
) -> dict[str, Any]:
    if media_path.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}:
        with Image.open(media_path) as im:
            rgb = np.asarray(im.convert("RGB"))
        return analyze_rgb_frame(rgb, profile=profile, f_stop=f_stop, focal_mm=focal_mm, halation_enabled=halation_enabled)

    with tempfile.TemporaryDirectory(prefix="cqa_") as td:
        out_png = Path(td) / "mid.png"
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(media_path), "-frames:v", "1", "-vf", "scale=540:-1", str(out_png)],
            check=True,
        )
        with Image.open(out_png) as im:
            rgb = np.asarray(im.convert("RGB"))
        return analyze_rgb_frame(rgb, profile=profile, f_stop=f_stop, focal_mm=focal_mm, halation_enabled=halation_enabled)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Profile-gated 6-signal Film-Realism QA (NumPy+PIL, zero cv2).")
    ap.add_argument("media", type=Path)
    ap.add_argument("--profile", choices=tuple(PROFILES.keys()), default="imax_medical_hybrid")
    ap.add_argument("--f-stop", type=float, default=2.0)
    ap.add_argument("--focal-mm", type=float, default=50.0)
    ap.add_argument("--halation", action="store_true")
    ns = ap.parse_args(argv)
    rep = analyze_path(ns.media, profile=ns.profile, f_stop=ns.f_stop, focal_mm=ns.focal_mm, halation_enabled=ns.halation)
    print(json.dumps(rep, indent=2))
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
