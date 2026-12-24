#!/usr/bin/env python3
"""Pure PIL + NumPy Documentary Exhibit Scanner (`build-your-own-x` Document Scanner pattern).

No `cv2` required (Termux-native!). Converts raw screenshots, receipts, reports, or
newspaper clippings into crisp documentary exhibit plates ready for Remotion stages:
  - Optional exact 4-corner perspective warp (solved via numpy SVD homography)
  - Automatic low-variance margin trim
  - Local contrast / paper normalization (clean mineral paper `#F6F1E6` or matte noir `#111215`)
  - Deterministic seeded paper grain + subtle vignette + optional 2px `#14110E` litho border
  - Outputs SHA-256 verification metadata JSON alongside `--out`

Usage:
  python3 pipeline/doc_scanner_v9.py --input raw.png --out exhibit.png --style mineral
  python3 pipeline/doc_scanner_v9.py --input receipt.jpg --out plate.png --style noir --corners "10,20,390,15,400,600,5,595"
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageOps


def _compute_homography(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """Solve 3x3 homography mapping dst -> src (for PIL PERSPECTIVE coeff)."""
    A = []
    for (x, y), (u, v) in zip(dst, src):
        A.append([-x, -y, -1, 0, 0, 0, x * u, y * u, u])
        A.append([0, 0, 0, -x, -y, -1, x * v, y * v, v])
    _, _, vt = np.linalg.svd(np.asarray(A, dtype=np.float64))
    H = vt[-1].reshape(3, 3)
    return H / (H[2, 2] if abs(H[2, 2]) > 1e-12 else 1.0)


def perspective_dewarp(img: Image.Image, corners: list[tuple[float, float]]) -> Image.Image:
    """Dewarp 4 clockwise corners (TL, TR, BR, BL) to a flat rectangle."""
    if len(corners) != 4:
        raise ValueError("corners must have exactly 4 (x, y) points: TL, TR, BR, BL")
    tl, tr, br, bl = [np.asarray(p, dtype=np.float64) for p in corners]
    w = int(round(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl))))
    h = int(round(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr))))
    w = max(64, w)
    h = max(64, h)
    src = np.asarray([tl, tr, br, bl], dtype=np.float64)
    dst = np.asarray([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float64)
    H = _compute_homography(src, dst)
    coeffs = tuple(H.flatten()[:8].tolist())
    return img.transform((w, h), Image.Transform.PERSPECTIVE, coeffs, Image.Resampling.BICUBIC)


def auto_trim_borders(img: Image.Image, pad: int = 8, std_thresh: float = 4.0) -> Image.Image:
    arr = np.asarray(img.convert("L"), dtype=np.float32)
    row_std = arr.std(axis=1)
    col_std = arr.std(axis=0)
    rows = np.where(row_std > std_thresh)[0]
    cols = np.where(col_std > std_thresh)[0]
    if rows.size < 16 or cols.size < 16:
        return img
    y0 = max(0, int(rows[0]) - pad)
    y1 = min(arr.shape[0], int(rows[-1]) + 1 + pad)
    x0 = max(0, int(cols[0]) - pad)
    x1 = min(arr.shape[1], int(cols[-1]) + 1 + pad)
    if (x1 - x0) < img.width * 0.2 or (y1 - y0) < img.height * 0.2:
        return img
    return img.crop((x0, y0, x1, y1))


def scan_exhibit(
    input_path: Path,
    out_path: Path,
    style: str = "mineral",
    corners: list[tuple[float, float]] | None = None,
    border_px: int = 2,
    grain: float = 3.5,
    seed: int = 42,
    contrast_cutoff: float = 1.5,
) -> dict[str, Any]:
    if not input_path.is_file():
        raise FileNotFoundError(f"Input not found: {input_path}")

    img = Image.open(input_path).convert("RGB")
    if corners:
        img = perspective_dewarp(img, corners)
    else:
        img = auto_trim_borders(img)

    # Subtle auto-contrast while keeping color fidelity
    img = ImageOps.autocontrast(img, cutoff=contrast_cutoff)
    arr = np.asarray(img, dtype=np.float32)
    h, w, _ = arr.shape

    if style == "mineral":
        # Warm archival mineral paper tint (#F6F1E6 bias on highlights)
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 0.99 + 4.0, 0, 255)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.97 + 2.0, 0, 255)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.92, 0, 255)
        border_rgb = (20, 17, 14)
        vig_strength = 0.14
    elif style == "noir":
        # High-contrast matte jet-carbon exhibit
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        lum_norm = np.clip((lum - 28.0) * 1.18, 0, 255)
        # Preserve accent warmth lightly (30% chroma)
        arr = arr * 0.30 + lum_norm[:, :, None] * 0.70
        arr = np.clip(arr * 0.94, 0, 255)
        border_rgb = (200, 50, 26)
        vig_strength = 0.28
    elif style == "clean":
        border_rgb = (20, 17, 14)
        vig_strength = 0.08
    else:
        raise ValueError(f"Unknown style '{style}'. Valid: mineral, noir, clean")

    # Deterministic vignette
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx / max(1, w - 1)) * 2.0 - 1.0
    ny = (yy / max(1, h - 1)) * 2.0 - 1.0
    rad = np.clip((nx * nx + ny * ny) * 0.5, 0.0, 1.0)
    arr *= (1.0 - vig_strength * rad)[:, :, None]

    # Deterministic seeded grain
    if grain > 0:
        rng = np.random.default_rng(seed)
        noise = rng.normal(0.0, grain, size=(h, w, 1)).astype(np.float32)
        arr = np.clip(arr + noise, 0, 255)

    out_img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    if border_px > 0:
        draw = ImageDraw.Draw(out_img)
        for i in range(border_px):
            draw.rectangle([i, i, w - 1 - i, h - 1 - i], outline=border_rgb)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_img.save(out_path, optimize=True)
    digest = hashlib.sha256(out_path.read_bytes()).hexdigest()

    return {
        "ok": True,
        "input": str(input_path),
        "output": str(out_path),
        "style": style,
        "size": [w, h],
        "bytes": out_path.stat().st_size,
        "sha256": digest,
        "dewarped": bool(corners),
    }


def _parse_corners(raw: str) -> list[tuple[float, float]]:
    vals = [float(v.strip()) for v in raw.split(",")]
    if len(vals) != 8:
        raise ValueError("--corners requires 8 comma-separated numbers: x1,y1,x2,y2,x3,y3,x4,y4")
    return [(vals[0], vals[1]), (vals[2], vals[3]), (vals[4], vals[5]), (vals[6], vals[7])]


def main() -> int:
    ap = argparse.ArgumentParser(description="Pure PIL+NumPy documentary exhibit scanner")
    ap.add_argument("--input", required=True, help="Source image path")
    ap.add_argument("--out", required=True, help="Output PNG/JPG path")
    ap.add_argument("--style", choices=["mineral", "noir", "clean"], default="mineral")
    ap.add_argument("--corners", help="Optional 4 corners TL,TR,BR,BL as x1,y1,x2,y2,x3,y3,x4,y4")
    ap.add_argument("--border", type=int, default=2)
    ap.add_argument("--grain", type=float, default=3.5)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    corners = _parse_corners(args.corners) if args.corners else None
    res = scan_exhibit(
        Path(args.input),
        Path(args.out),
        style=args.style,
        corners=corners,
        border_px=args.border,
        grain=args.grain,
        seed=args.seed,
    )
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
