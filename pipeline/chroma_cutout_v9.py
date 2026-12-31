#!/usr/bin/env python3
"""Studio-grade chroma-key alpha cutout + green-spill suppression + tight autocrop (PIL + numpy only)."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def chroma_key_green_to_rgba(
    src_path: Path,
    dst_path: Path,
    *,
    crop_pad_px: int = 10,
    max_side: int = 1100,
) -> dict[str, int | str]:
    img = Image.open(src_path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Sample border median as exact generated backdrop color (handles slight off-#00FF00 drift!)
    border = np.concatenate([
        arr[:8, :, :].reshape(-1, 3),
        arr[-8:, :, :].reshape(-1, 3),
        arr[:, :8, :].reshape(-1, 3),
        arr[:, -8:, :].reshape(-1, 3),
    ], axis=0)
    bg_r, bg_g, bg_b = np.median(border, axis=0)

    # Detect green dominance vs max(r,b) AND Euclidean distance to measured border green
    green_excess = g - np.maximum(r, b)
    dist_bg = np.sqrt((r - bg_r) ** 2 + (g - bg_g) ** 2 + (b - bg_b) ** 2)

    # Soft alpha ramp: pure green -> 0, edge zone -> smooth transition, foreground -> 1
    alpha_bg = np.clip((dist_bg - 0.14) / 0.20, 0.0, 1.0)
    alpha_dom = np.clip(1.0 - (green_excess - 0.04) / 0.16, 0.0, 1.0)
    alpha = np.minimum(alpha_bg, alpha_dom)

    # Gentle morphological erode + feather on alpha mask to kill 1px chroma fringe
    mask_u8 = (alpha * 255.0).astype(np.uint8)
    mask_img = Image.fromarray(mask_u8, mode="L")
    mask_img = mask_img.filter(ImageFilter.MinFilter(3))
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(radius=0.8))
    alpha_clean = np.asarray(mask_img, dtype=np.float32) / 255.0

    # Zero out faint background specks (< 0.08)
    alpha_clean = np.where(alpha_clean < 0.08, 0.0, alpha_clean)

    # Despill: clamp green to slightly above avg(r, b) so chrome/skin edges never tint neon green!
    g_despill = np.minimum(g, np.maximum(r, b) * 0.96 + 0.04 * np.minimum(r, b))
    # Stronger despill where semi-transparent or green-excessive
    spill_w = np.clip(green_excess / 0.18, 0.0, 1.0) * 0.92 + (1.0 - alpha_clean) * 0.5
    spill_w = np.clip(spill_w, 0.0, 1.0)
    g_out = g * (1.0 - spill_w) + g_despill * spill_w

    rgba = np.stack([
        np.clip(r * 255.0, 0, 255),
        np.clip(g_out * 255.0, 0, 255),
        np.clip(b * 255.0, 0, 255),
        np.clip(alpha_clean * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)

    from cutout_gate import push_interior_rgb_to_edges  # type: ignore

    rgba = push_interior_rgb_to_edges(rgba, radius=4)
    out_img = Image.fromarray(rgba, mode="RGBA")

    # Tight autocrop with safe padding so Remotion transformOrigin matches visual center!
    ys, xs = np.where(alpha_clean > 0.20)
    if len(xs) > 10 and len(ys) > 10:
        h, w = alpha_clean.shape
        x0 = max(0, int(xs.min()) - crop_pad_px)
        y0 = max(0, int(ys.min()) - crop_pad_px)
        x1 = min(w, int(xs.max()) + crop_pad_px + 1)
        y1 = min(h, int(ys.max()) + crop_pad_px + 1)
        out_img = out_img.crop((x0, y0, x1, y1))

    if max(out_img.size) > max_side:
        scale = max_side / max(out_img.size)
        out_img = out_img.resize(
            (max(1, int(round(out_img.width * scale))), max(1, int(round(out_img.height * scale)))),
            Image.Resampling.LANCZOS,
        )

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    out_img.save(dst_path, optimize=True)
    final_a = np.asarray(out_img)[:, :, 3]
    fys, fxs = np.where(final_a > 32)
    bbox_norm = (
        [round(float(fxs.min()) / out_img.width, 4), round(float(fys.min()) / out_img.height, 4), round(float(fxs.max()) / out_img.width, 4), round(float(fys.max()) / out_img.height, 4)]
        if len(fxs) > 0 else [0.0, 0.0, 0.0, 0.0]
    )
    return {
        "src": str(src_path),
        "dst": str(dst_path),
        "w": out_img.width,
        "h": out_img.height,
        "opaque_pct": int(round(100.0 * (final_a > 180).mean())),
        "subjectBboxNorm": bbox_norm,
        "edgeDefringed": True,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src", type=Path)
    ap.add_argument("dst", type=Path)
    ap.add_argument("--pad", type=int, default=10)
    ap.add_argument("--max-side", type=int, default=1100)
    args = ap.parse_args()
    res = chroma_key_green_to_rgba(args.src, args.dst, crop_pad_px=args.pad, max_side=args.max_side)
    print(res)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
