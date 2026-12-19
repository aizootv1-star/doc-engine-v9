#!/usr/bin/env python3
"""Pre-Render 5-Still Headless Visual Critic Gate (PIL + NumPy).

Checks sampled composition PNG stills (e.g. 0%, 25%, 50%, 75%, 95%) BEFORE spinning
up up-to-20 parallel Remotion render shards. Fails fast on blatant black frames,
empty single-color voids, or corrupted/tiny PNG outputs.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


def evaluate_still_png(
    img_path: Path,
    min_mean_luma: float = 6.0,
    max_blank_luma: float = 250.0,
    min_std: float = 3.5,
    min_bytes: int = 2048,
) -> dict[str, Any]:
    if not img_path.is_file():
        return {"ok": False, "path": str(img_path), "reason": "missing_file"}
    size_b = img_path.stat().st_size
    if size_b < min_bytes:
        return {"ok": False, "path": str(img_path), "sizeBytes": size_b, "reason": f"tiny_png_{size_b}B"}

    try:
        with Image.open(img_path) as im:
            rgb = np.asarray(im.convert("RGB"), dtype=np.float32)
    except Exception as exc:
        return {"ok": False, "path": str(img_path), "sizeBytes": size_b, "reason": f"corrupt_png: {exc}"}

    luma = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
    mean_luma = float(np.mean(luma))
    std_luma = float(np.std(luma))
    dark_frac = float(np.mean(luma < 8.0))

    issues: list[str] = []
    if mean_luma < min_mean_luma:
        issues.append(f"near_black_frame (mean_luma={mean_luma:.1f})")
    if std_luma < min_std:
        issues.append(f"flat_blank_frame (std={std_luma:.2f})")
    if mean_luma > max_blank_luma and std_luma < 8.0:
        issues.append(f"blown_white_void (mean_luma={mean_luma:.1f})")
    if dark_frac > 0.96:
        issues.append(f"excessive_black_coverage ({dark_frac * 100:.1f}%)")

    return {
        "ok": len(issues) == 0,
        "path": str(img_path),
        "sizeBytes": size_b,
        "meanLuma": round(mean_luma, 2),
        "stdLuma": round(std_luma, 2),
        "darkFraction": round(dark_frac, 4),
        "issues": issues,
    }


def evaluate_stills_batch(paths: list[Path]) -> dict[str, Any]:
    if not paths:
        return {"ok": False, "checked": 0, "failed": 0, "issues": ["no_stills_provided"], "frames": []}
    results = [evaluate_still_png(p) for p in paths]
    failed = [r for r in results if not r["ok"]]
    return {
        "ok": len(failed) == 0,
        "checked": len(results),
        "failed": len(failed),
        "frames": results,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Validate 5 sampled pre-render PNG stills before sharded cloud render.")
    ap.add_argument("stills", nargs="*", type=Path, help="PNG paths to inspect")
    ap.add_argument("--dir", type=Path, default=None, help="Directory containing *.png stills")
    args = ap.parse_args(argv)

    targets: list[Path] = list(args.stills)
    if args.dir is not None and args.dir.is_dir():
        targets.extend(sorted(args.dir.glob("*.png")))
    seen_paths: set[Path] = set()
    unique_targets: list[Path] = []
    for t in targets:
        rt = t.resolve()
        if rt not in seen_paths:
            seen_paths.add(rt)
            unique_targets.append(t)
    rep = evaluate_stills_batch(unique_targets)
    print(json.dumps(rep, indent=2))
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
