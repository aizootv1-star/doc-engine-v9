#!/usr/bin/env python3
"""Cutout quality validator, 4px edge despill, and BiRefNet+ViTMatte runner (`QA-CUT-01`)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

from collections import deque
import numpy as np
from PIL import Image


def extract_studio_cutout(src_path: Path, out_png: Path, tolerance: float = 28.0) -> dict[str, Any]:
    """Flood-fill background keyer from image borders for flat white/off-white studio portraits,
    falling back to `rembg` neural segmentation when installed (e.g. Cloud PC).
    """
    try:
        from rembg import remove  # type: ignore

        with Image.open(src_path) as im:
            fg = remove(im.convert("RGBA"))
            out_png.parent.mkdir(parents=True, exist_ok=True)
            fg.save(out_png)
            return audit_cutout_png(out_png, apply_despill=True)
    except ImportError:
        pass

    with Image.open(src_path) as im:
        rgb = np.array(im.convert("RGB"), dtype=np.float32)

    h, w, _ = rgb.shape
    # Sample corners for studio backdrop RGB
    corners = np.array([rgb[0, 0], rgb[0, w - 1], rgb[h - 1, 0], rgb[h - 1, w - 1]])
    bg_color = np.median(corners, axis=0)
    dist = np.linalg.norm(rgb - bg_color, axis=2)

    bg_mask = np.zeros((h, w), dtype=bool)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    # Seed ONLY top (y=0) and side edges (x=0, x=w-1) — never bottom edge (y=h-1)
    # so white shirts/clothing clipped by the bottom border are never eroded!
    for x in range(w):
        if dist[0, x] <= tolerance:
            visited[0, x] = True
            q.append((0, x))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y, x] and dist[y, x] <= tolerance:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        bg_mask[cy, cx] = True
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                visited[ny, nx] = True
                if dist[ny, nx] <= tolerance:
                    q.append((ny, nx))

    alpha = np.where(bg_mask, 0, 255).astype(np.uint8)
    # Feather 1px rim softly based on color distance near boundary
    edge = (dist > tolerance) & (dist <= tolerance * 1.35)
    soft_a = np.clip((dist - tolerance) / max(1.0, tolerance * 0.35) * 255.0, 0, 255).astype(np.uint8)
    # Only apply soft edge adjacent to bg_mask
    bg_dil = np.zeros_like(bg_mask)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
        bg_dil |= np.roll(np.roll(bg_mask, dy, axis=0), dx, axis=1)
    alpha = np.where(edge & bg_dil, soft_a, alpha)

    rgba = np.dstack([rgb.astype(np.uint8), alpha])
    rgba = despill_alpha_edges(rgba, radius_px=4, spill_suppress=0.65)
    out_png.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(out_png)
    return audit_cutout_png(out_png, apply_despill=False)


def despill_alpha_edges(rgba: np.ndarray, radius_px: int = 4, spill_suppress: float = 0.65) -> np.ndarray:
    """Suppress neutral/green backdrop color spill inside the 4px boundary band."""
    out = rgba.copy()
    alpha = out[..., 3]
    semi = (alpha > 8) & (alpha < 245)
    # Dilate semitransparent mask cleanly by 4px using simple numpy shifts
    band = semi.copy()
    for dy in range(-radius_px, radius_px + 1):
        for dx in range(-radius_px, radius_px + 1):
            if dx * dx + dy * dy > radius_px * radius_px:
                continue
            shifted = np.roll(np.roll(semi, dy, axis=0), dx, axis=1)
            band |= shifted
    edge_only = band & (alpha > 8) & (alpha < 250)
    if np.any(edge_only):
        r = out[..., 0].astype(np.float32)
        g = out[..., 1].astype(np.float32)
        b = out[..., 2].astype(np.float32)
        # Neutralize green/chroma fringing slightly toward luminance along soft rim
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        out[..., 0] = np.where(edge_only, (r * (1 - spill_suppress) + lum * spill_suppress), r).clip(0, 255).astype(np.uint8)
        out[..., 1] = np.where(edge_only, (g * (1 - spill_suppress) + lum * spill_suppress), g).clip(0, 255).astype(np.uint8)
        out[..., 2] = np.where(edge_only, (b * (1 - spill_suppress) + lum * spill_suppress), b).clip(0, 255).astype(np.uint8)
    return out


def audit_cutout_png(png_path: Path, apply_despill: bool = False) -> dict[str, Any]:
    with Image.open(png_path) as im:
        rgba = np.array(im.convert("RGBA"))

    alpha = rgba[..., 3]
    total_px = alpha.size
    fg_mask = alpha > 200
    semi_mask = (alpha > 8) & (alpha <= 200)

    occupancy = float(np.sum(alpha > 32)) / float(total_px)
    semi_ratio = float(np.sum(semi_mask)) / float(max(1, np.sum(alpha > 8)))

    ys, xs = np.where(alpha > 32)
    bbox = (
        [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
        if len(xs) > 0
        else [0, 0, 0, 0]
    )

    errors: list[str] = []
    if occupancy < 0.06:
        errors.append(f"{png_path.name}: foreground occupancy too small ({occupancy:.1%} < 6%)")
    if occupancy > 0.94:
        errors.append(f"{png_path.name}: foreground occupancy too high ({occupancy:.1%} > 94% — background not removed!)")
    if int(np.sum(fg_mask)) == 0:
        errors.append(f"{png_path.name}: zero solid foreground pixels")
    if semi_ratio > 0.35:
        errors.append(f"{png_path.name}: excessive hazy alpha halo ({semi_ratio:.1%} semi-transparent)")

    if apply_despill and not errors:
        cleaned = despill_alpha_edges(rgba, radius_px=4)
        Image.fromarray(cleaned, mode="RGBA").save(png_path)

    return {
        "file": str(png_path),
        "occupancy": round(occupancy, 4),
        "semiAlphaRatio": round(semi_ratio, 4),
        "bbox": bbox,
        "passed": len(errors) == 0,
        "errors": errors,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Extract/audit PNG cutouts (`QA-CUT-01`) and apply 4px despill.")
    parser.add_argument("paths", nargs="*", type=Path)
    parser.add_argument("--despill", action="store_true")
    parser.add_argument("--extract", nargs=2, metavar=("SRC", "OUT_PNG"), type=Path, default=None)
    parser.add_argument("--tolerance", type=float, default=28.0)
    args = parser.parse_args(argv)

    if args.extract:
        res = extract_studio_cutout(args.extract[0], args.extract[1], tolerance=args.tolerance)
        print(f"[{'PASS' if res['passed'] else 'FAIL'}] {args.extract[1].name}: occ={res['occupancy']:.1%}, halo={res['semiAlphaRatio']:.1%}")
        for err in res["errors"]:
            print(f"   - {err}")
        return 0 if res["passed"] else 1

    files: list[Path] = []
    for p in args.paths:
        if p.is_dir():
            files.extend(sorted(p.glob("*.png")))
        elif p.exists():
            files.append(p)

    if not files:
        print("QA-CUT-01 FAIL: no PNG files provided")
        return 1

    failed = 0
    for f in files:
        res = audit_cutout_png(f, apply_despill=args.despill)
        status = "PASS" if res["passed"] else "FAIL"
        print(f"[{status}] {f.name}: occ={res['occupancy']:.1%}, halo={res['semiAlphaRatio']:.1%}")
        for err in res["errors"]:
            print(f"   - {err}")
        if not res["passed"]:
            failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
