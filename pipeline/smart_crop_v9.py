#!/usr/bin/env python3
"""Pure PIL + NumPy Smart Reframing / Salience Crop Anchor (`Visual Recognition` pattern).

Replaces blind `16:9 -> 9:16` center crops by locating the strongest visual focal region
using:
  1. Sobel gradient edge energy (subjects, text, architecture, cables, hands)
  2. Local luminance contrast
  3. Mild warm skin-tone prior (keeps human speakers inside frame)
  4. Gentle rule-of-thirds / center bias (avoids flickering edge noise)

Works on images AND videos (extracts a sample frame into `$TMPDIR` via `ffmpeg`).

Usage:
  python3 pipeline/smart_crop_v9.py --input clip.mp4 --target-aspect 9:16 --json
  python3 pipeline/smart_crop_v9.py --input photo.jpg --target-aspect 9:16 --save-preview crop.jpg
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"}


def _parse_aspect(spec: str) -> float:
    if ":" in spec:
        a, b = spec.split(":", 1)
        return float(a) / float(b)
    return float(spec)


def _extract_video_frame(video_path: Path, timestamp_s: float = 0.5) -> Path:
    tmp_root = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
    out_jpg = tmp_root / f"smartcrop_{video_path.stem}.jpg"
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-ss", f"{timestamp_s:.2f}",
        "-i", str(video_path),
        "-frames:v", "1",
        str(out_jpg),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0 or not out_jpg.is_file():
        raise RuntimeError(f"ffmpeg frame extract failed: {proc.stderr.strip()}")
    return out_jpg


def compute_salience_map(img: Image.Image, max_side: int = 320) -> np.ndarray:
    """Return normalized 2D salience map in [0, 1]."""
    scale = min(1.0, max_side / max(img.width, img.height))
    sw = max(32, int(round(img.width * scale)))
    sh = max(32, int(round(img.height * scale)))
    small = img.convert("RGB").resize((sw, sh), Image.Resampling.BILINEAR)
    rgb = np.asarray(small, dtype=np.float32)

    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Sobel edge energy (pure numpy, zero cv2)
    p = np.pad(lum, 1, mode="edge")
    gx = (
        -p[:-2, :-2] + p[:-2, 2:]
        - 2 * p[1:-1, :-2] + 2 * p[1:-1, 2:]
        - p[2:, :-2] + p[2:, 2:]
    )
    gy = (
        -p[:-2, :-2] - 2 * p[:-2, 1:-1] - p[:-2, 2:]
        + p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]
    )
    edge = np.hypot(gx, gy)
    edge /= (edge.max() + 1e-6)

    # Local chroma / saturation salience
    cmax = rgb.max(axis=2)
    cmin = rgb.min(axis=2)
    sat = (cmax - cmin) / (cmax + 1e-6)

    # Mild warm skin-tone prior (YCbCr heuristic)
    cb = 128.0 - 0.168736 * rgb[:, :, 0] - 0.331264 * rgb[:, :, 1] + 0.5 * rgb[:, :, 2]
    cr = 128.0 + 0.5 * rgb[:, :, 0] - 0.418688 * rgb[:, :, 1] - 0.081312 * rgb[:, :, 2]
    skin = ((cb >= 77) & (cb <= 127) & (cr >= 133) & (cr <= 173) & (lum >= 55)).astype(np.float32)

    # Gentle center Gaussian bias (keeps clean frames centered)
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    nx = (xx / max(1, sw - 1)) - 0.5
    ny = (yy / max(1, sh - 1)) - 0.45  # slight upper-third preference for heads/subjects
    center_bias = np.exp(-((nx * nx) / 0.32 + (ny * ny) / 0.36))

    sal = 0.58 * edge + 0.18 * sat + 0.14 * skin + 0.10 * center_bias
    sal /= (sal.max() + 1e-6)
    return sal


def smart_crop_plan(
    input_path: Path,
    target_aspect: float = 9.0 / 16.0,
    timestamp_s: float = 0.5,
    save_preview: Path | None = None,
) -> dict[str, Any]:
    if not input_path.is_file():
        raise FileNotFoundError(f"Input not found: {input_path}")

    cleanup_tmp: Path | None = None
    src_img_path = input_path
    if input_path.suffix.lower() in VIDEO_EXTS:
        src_img_path = _extract_video_frame(input_path, timestamp_s=timestamp_s)
        cleanup_tmp = src_img_path

    try:
        img = Image.open(src_img_path).convert("RGB")
        W, H = img.size
        src_aspect = W / max(1, H)
        sal = compute_salience_map(img)
        sh, sw = sal.shape

        if src_aspect > target_aspect:
            # Horizontal slide window (e.g., 16:9 -> 9:16)
            crop_h = H
            crop_w = int(round(H * target_aspect))
            win_w = max(1, int(round(sw * (crop_w / W))))
            col_energy = sal.sum(axis=0)
            csum = np.concatenate([[0.0], np.cumsum(col_energy)])
            scores = csum[win_w:] - csum[:-win_w]
            best_x_s = int(np.argmax(scores))
            x0 = int(round((best_x_s / max(1, sw)) * W))
            x0 = max(0, min(W - crop_w, x0))
            y0 = 0
            total_e = float(col_energy.sum()) + 1e-6
            best_e = float(scores[best_x_s])
        else:
            # Vertical slide window (e.g., 9:16 -> 16:9)
            crop_w = W
            crop_h = int(round(W / target_aspect))
            win_h = max(1, int(round(sh * (crop_h / H))))
            row_energy = sal.sum(axis=1)
            csum = np.concatenate([[0.0], np.cumsum(row_energy)])
            scores = csum[win_h:] - csum[:-win_h]
            best_y_s = int(np.argmax(scores))
            y0 = int(round((best_y_s / max(1, sh)) * H))
            y0 = max(0, min(H - crop_h, y0))
            x0 = 0
            total_e = float(row_energy.sum()) + 1e-6
            best_e = float(scores[best_y_s])

        cx_frac = (x0 + crop_w * 0.5) / W
        cy_frac = (y0 + crop_h * 0.5) / H
        confidence = round(min(1.0, best_e / total_e), 4)

        if save_preview is not None:
            save_preview.parent.mkdir(parents=True, exist_ok=True)
            img.crop((x0, y0, x0 + crop_w, y0 + crop_h)).save(save_preview, quality=92)

        return {
            "ok": True,
            "input": str(input_path),
            "source_size": [W, H],
            "target_aspect": round(target_aspect, 4),
            "crop_box": {"x": x0, "y": y0, "w": crop_w, "h": crop_h},
            "focal_anchor": {"x_frac": round(cx_frac, 4), "y_frac": round(cy_frac, 4)},
            "object_position_css": f"{round(cx_frac * 100, 1)}% {round(cy_frac * 100, 1)}%",
            "confidence": confidence,
            "ffmpeg_crop_filter": f"crop={crop_w}:{crop_h}:{x0}:{y0}",
        }
    finally:
        if cleanup_tmp and cleanup_tmp.exists():
            cleanup_tmp.unlink(missing_ok=True)


def main() -> int:
    ap = argparse.ArgumentParser(description="Smart salience reframing anchor detector (PIL+NumPy)")
    ap.add_argument("--input", required=True, help="Image or video file path")
    ap.add_argument("--target-aspect", default="9:16", help="Target aspect e.g. 9:16, 16:9, 4:3")
    ap.add_argument("--timestamp", type=float, default=0.5, help="Sample timestamp (seconds) for videos")
    ap.add_argument("--save-preview", help="Optional path to save cropped preview image")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    res = smart_crop_plan(
        Path(args.input),
        target_aspect=_parse_aspect(args.target_aspect),
        timestamp_s=args.timestamp,
        save_preview=Path(args.save_preview) if args.save_preview else None,
    )
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
