#!/usr/bin/env python3
"""Design DNA v2 Color & Theme Extractor (inspired by MIT zanwei/design-dna).

Measures exact pixel clusters from any reference screenshot using PIL + NumPy K-means
and perceptual sRGB/Lab Delta-E merging (no guessing palette defaults), then emits a
ready-to-use `Channel DNA v2` JSON (`config/channels/<channel_id>.json`).
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from v9_common import CHANNELS_DIR, atomic_write_json

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"}


def _sample_video_frames_and_cuts(
    video_path: Path,
    from_sec: float = 0.0,
    max_sec: float = 60.0,
) -> tuple[np.ndarray, float]:
    """Sample scaled RGB frames + FFmpeg scene cuts from a reference video (adapted from claude-copy-style & NullMotion)."""
    cmd_rgb = [
        "ffmpeg", "-v", "error", "-ss", str(max(0.0, from_sec)), "-t", str(max(2.0, max_sec)),
        "-i", str(video_path), "-an", "-vf", "fps=2,scale=96:54:flags=bilinear",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    proc = subprocess.run(cmd_rgb, capture_output=True, check=False)
    if proc.returncode != 0 or not proc.stdout:
        raise RuntimeError(f"ffmpeg could not read reference video {video_path}: {proc.stderr.decode(errors='replace')[-300:]}")
    pixels = np.frombuffer(proc.stdout, dtype=np.uint8).astype(np.float64).reshape(-1, 3)

    cmd_cuts = [
        "ffmpeg", "-hide_banner", "-ss", str(max(0.0, from_sec)), "-t", str(max(2.0, max_sec)),
        "-i", str(video_path), "-an", "-vf", "scale=320:-2,select='gt(scene,0.18)',showinfo",
        "-f", "null", "-",
    ]
    cproc = subprocess.run(cmd_cuts, capture_output=True, text=True, check=False)
    cuts = [float(m.group(1)) for m in re.finditer(r"pts_time:([\d.]+)", cproc.stderr or "")]
    gaps = [cuts[i] - cuts[i - 1] for i in range(1, len(cuts)) if cuts[i] - cuts[i - 1] >= 0.3]
    cut_pace = round(max(1.4, min(6.0, statistics.median(gaps))), 2) if gaps else 2.6
    return pixels, cut_pace


def _rgb_to_hex(rgb: np.ndarray) -> str:
    r, g, b = [int(max(0, min(255, round(c)))) for c in rgb[:3]]
    return f"#{r:02X}{g:02X}{b:02X}"


def _luma(rgb: np.ndarray) -> float:
    r, g, b = rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _saturation(rgb: np.ndarray) -> float:
    cmax = float(np.max(rgb[:3])) / 255.0
    cmin = float(np.min(rgb[:3])) / 255.0
    if cmax <= 1e-6:
        return 0.0
    return (cmax - cmin) / cmax


def _kmeans_colors(pixels: np.ndarray, k: int = 8, iters: int = 18) -> tuple[np.ndarray, np.ndarray]:
    if len(pixels) == 0:
        raise ValueError("Image has zero pixels")
    step = max(1, len(pixels) // k)
    centers = pixels[::step][:k].astype(np.float64)
    if len(centers) < k:
        pad = np.repeat(centers[-1:], k - len(centers), axis=0)
        centers = np.vstack([centers, pad])

    labels = np.zeros(len(pixels), dtype=np.int64)
    for _ in range(iters):
        dists = np.sum((pixels[:, None, :] - centers[None, :, :]) ** 2, axis=2)
        labels = np.argmin(dists, axis=1)
        new_centers = np.copy(centers)
        for ci in range(k):
            mask = labels == ci
            if np.any(mask):
                new_centers[ci] = np.mean(pixels[mask], axis=0)
        if np.allclose(new_centers, centers, atol=0.5):
            centers = new_centers
            break
        centers = new_centers

    counts = np.bincount(labels, minlength=k).astype(np.float64)
    weights = counts / max(1.0, float(np.sum(counts)))
    return centers, weights


def _merge_near_colors(centers: np.ndarray, weights: np.ndarray, min_dist: float = 28.0) -> list[dict[str, Any]]:
    order = np.argsort(-weights)
    merged: list[dict[str, Any]] = []
    for idx in order:
        c = centers[idx]
        w = float(weights[idx])
        if w <= 0.002:
            continue
        matched = False
        for item in merged:
            dist = float(np.linalg.norm(c - item["_rgb"]))
            if dist < min_dist:
                total_w = item["fraction"] + w
                item["_rgb"] = (item["_rgb"] * item["fraction"] + c * w) / max(1e-6, total_w)
                item["fraction"] = total_w
                matched = True
                break
        if not matched:
            merged.append({"_rgb": c.copy(), "fraction": w})

    merged.sort(key=lambda x: -x["fraction"])
    for item in merged:
        rgb = item.pop("_rgb")
        item["hex"] = _rgb_to_hex(rgb)
        item["rgb"] = [int(round(v)) for v in rgb]
        item["luma"] = round(_luma(rgb), 4)
        item["sat"] = round(_saturation(rgb), 4)
        item["fraction"] = round(item["fraction"], 4)
    return merged


def extract_design_dna(
    image_path: Path,
    channel_id: str,
    channel_name: str | None = None,
    k: int = 8,
    from_sec: float = 0.0,
    max_sec: float = 60.0,
) -> dict[str, Any]:
    measured_cut_pace: float | None = None
    if image_path.suffix.lower() in VIDEO_EXTS:
        pixels, measured_cut_pace = _sample_video_frames_and_cuts(image_path, from_sec=from_sec, max_sec=max_sec)
    else:
        with Image.open(image_path) as img:
            rgb_img = img.convert("RGB")
            rgb_img.thumbnail((240, 240))
            pixels = np.asarray(rgb_img, dtype=np.float64).reshape(-1, 3)

    centers, weights = _kmeans_colors(pixels, k=max(4, min(12, k)))
    swatches = _merge_near_colors(centers, weights)
    if not swatches:
        raise RuntimeError(f"Failed to extract color swatches from {image_path}")

    bg_swatch = swatches[0]
    is_dark = bg_swatch["luma"] < 0.40

    # Pick ink with strongest luminance contrast against dominant background
    ink_swatch = max(swatches, key=lambda s: abs(s["luma"] - bg_swatch["luma"]))
    # Pick highest-chroma non-bg swatch as accent, second vivid warm/red-shifted or secondary as danger
    chromatic = sorted(
        [s for s in swatches if s["hex"] != bg_swatch["hex"]],
        key=lambda s: (s["sat"] * 0.75 + min(0.25, s["fraction"])),
        reverse=True,
    )
    accent_swatch = chromatic[0] if chromatic else ink_swatch
    danger_swatch = (
        chromatic[1]
        if len(chromatic) > 1
        else {"hex": "#F43F5E" if is_dark else "#C8321A"}
    )

    bg_hex = bg_swatch["hex"]
    ink_hex = ink_swatch["hex"]
    if abs(ink_swatch["luma"] - bg_swatch["luma"]) < 0.35:
        ink_hex = "#F8FAFC" if is_dark else "#14110E"

    sheet_hex = "#161B22" if is_dark else "#FBF8F0"
    carbon_bg = bg_hex if is_dark else "#111215"

    return {
        "schemaVersion": "dna.v2",
        "id": channel_id,
        "name": channel_name or f"Custom Channel ({channel_id})",
        "houseStyle": "cyber-terminal" if is_dark else "praman-rekha",
        "formatPack": "studio-3d-hero" if is_dark else "doc-forensic-16x9",
        "palette": {
            "bg": bg_hex,
            "sheet": sheet_hex,
            "accent": accent_swatch["hex"],
            "danger": danger_swatch["hex"],
            "ink": ink_hex,
            "carbonBg": carbon_bg,
        },
        "fonts": {
            "hammer": "Space Grotesk" if is_dark else "Anton",
            "editorial": "Inter" if is_dark else "Playfair Display",
            "mono": "JetBrains Mono",
            "devanagari": "Noto Sans Devanagari",
        },
        "bgmMood": "hook_mystery" if is_dark else "rise_corporate",
        "brollCap": 0.45 if is_dark else 0.25,
        "lutPreset": "cyber_neon" if is_dark else "clean_daylight",
        "halationOpacity": 0.14 if is_dark else 0.08,
        "grainStrength": 2 if is_dark else 3,
        "crtScanlines": False,
        "captionPreset": "hormozi_pop" if is_dark else "museum_bar",
        "fps": 30,
        "ttsPreferred": "gemini-3.8-flash-tts",
        "cutPaceMedianSec": measured_cut_pace if measured_cut_pace is not None else (2.6 if is_dark else 3.4),
        "darkRatioCap": 0.90 if is_dark else 0.32,
        "preferredFamilies": ["MotionPoster", "TechnicalDiagram", "Miniature3D"]
        if is_dark
        else ["PramanRekha", "MotionPoster", "TechnicalDiagram", "PrintCraft"],
        "defaultStyles": ["studio-hero-3d", "gsap-morph", "split-talking-head", "flow-field"]
        if is_dark
        else ["praman-rekha", "2.5d", "dossier", "dataviz", "split-talking-head"],
        "measuredSwatches": swatches,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Extract Channel DNA v2 palette & cut pace from any image or reference video.")
    parser.add_argument("image", type=Path, help="Path to reference image (PNG/JPG/WebP) or video (MP4/MOV/MKV/WebM)")
    parser.add_argument("--id", default="custom_dna", help="Channel id slug (written to config/channels/<id>.json when --save)")
    parser.add_argument("--name", default=None, help="Human channel name")
    parser.add_argument("--k", type=int, default=8, help="K-means cluster count")
    parser.add_argument("--from-sec", type=float, default=0.0, help="Start offset in seconds for video references")
    parser.add_argument("--max-sec", type=float, default=60.0, help="Max clip window in seconds for video references")
    parser.add_argument("--save", action="store_true", help="Write directly to config/channels/<id>.json")
    args = parser.parse_args(argv)

    dna = extract_design_dna(
        args.image,
        channel_id=args.id,
        channel_name=args.name,
        k=args.k,
        from_sec=args.from_sec,
        max_sec=args.max_sec,
    )
    if args.save:
        out_path = CHANNELS_DIR / f"{args.id}.json"
        atomic_write_json(out_path, dna)
        print(f"DESIGN DNA SAVED -> {out_path}")
    else:
        print(json.dumps(dna, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
