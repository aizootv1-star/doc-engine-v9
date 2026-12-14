#!/usr/bin/env python3
"""2.5D Depth-disocclusion background prep using `models/da2s.onnx` + 18px dilation + 3 static DOF mips."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageFilter

from v9_common import PROJECT_ROOT, load_models_config


def estimate_depth_map(rgb: np.ndarray, depth_onnx: Path | None = None) -> np.ndarray:
    """Run Depth Anything v2 ONNX if onnxruntime + model exist; else deterministic luminance+radial depth proxy."""
    if depth_onnx and depth_onnx.exists():
        try:
            import onnxruntime as ort  # type: ignore

            sess = ort.InferenceSession(str(depth_onnx), providers=["CPUExecutionProvider"])
            inp = sess.get_inputs()[0]
            h_in, w_in = 518, 518
            resized = Image.fromarray(rgb).resize((w_in, h_in), Image.Resampling.BILINEAR)
            arr = (np.asarray(resized, dtype=np.float32) / 255.0 - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
            tensor = np.transpose(arr, (2, 0, 1))[None, ...]
            pred = sess.run(None, {inp.name: tensor})[0].squeeze()
            pred_min, pred_max = float(pred.min()), float(pred.max())
            norm = (pred - pred_min) / max(1e-6, pred_max - pred_min)
            depth_img = Image.fromarray((norm * 255.0).astype(np.uint8)).resize(
                (rgb.shape[1], rgb.shape[0]), Image.Resampling.BILINEAR
            )
            return np.asarray(depth_img, dtype=np.float32) / 255.0
        except ImportError:
            pass

    # Deterministic fallback proxy when onnxruntime is unavailable offline (e.g. Termux unit test)
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    yy, xx = np.mgrid[0 : rgb.shape[0], 0 : rgb.shape[1]]
    cy, cx = rgb.shape[0] * 0.5, rgb.shape[1] * 0.5
    radial = 1.0 - np.clip(np.hypot((xx - cx) / max(1, cx), (yy - cy) / max(1, cy)) * 0.65, 0.0, 1.0)
    return np.clip(0.55 * radial + 0.45 * lum, 0.0, 1.0).astype(np.float32)


def compute_disocclusion_mask(depth_01: np.ndarray, grad_thresh: float = 0.14, dilation_px: int = 18) -> np.ndarray:
    """Detect `|∇Z| > 0.14` depth cliffs and dilate by `18px` for clean parallax inpainting."""
    gy, gx = np.gradient(depth_01)
    grad_mag = np.hypot(gx, gy)
    mask = grad_mag > grad_thresh
    if dilation_px > 0 and np.any(mask):
        m_img = Image.fromarray((mask.astype(np.uint8) * 255), mode="L")
        k = max(3, dilation_px * 2 + 1)
        dilated = m_img.filter(ImageFilter.MaxFilter(size=k))
        mask = np.asarray(dilated) > 127
    return mask


def prepare_depth_layers(
    image_path: Path,
    out_dir: Path,
    grad_thresh: float | None = None,
    dilation_px: int | None = None,
) -> dict[str, Any]:
    cfg = load_models_config().get("depth_and_matting", {})
    depth_onnx = PROJECT_ROOT / str(cfg.get("depth_onnx", "models/da2s.onnx"))
    g_thr = float(grad_thresh if grad_thresh is not None else cfg.get("disocclusion_grad_threshold", 0.14))
    dil_px = int(dilation_px if dilation_px is not None else cfg.get("inpaint_dilation_px", 18))

    out_dir.mkdir(parents=True, exist_ok=True)
    stem = image_path.stem
    with Image.open(image_path) as im:
        rgb_img = im.convert("RGB")
        rgb = np.asarray(rgb_img)

    depth = estimate_depth_map(rgb, depth_onnx=depth_onnx)
    mask = compute_disocclusion_mask(depth, grad_thresh=g_thr, dilation_px=dil_px)

    depth_path = out_dir / f"{stem}_depth.png"
    mask_path = out_dir / f"{stem}_disocc_mask.png"
    bg_inpainted_path = out_dir / f"{stem}_inpainted.jpg"
    far_mip_path = out_dir / f"{stem}_dof_far.jpg"
    mid_mip_path = out_dir / f"{stem}_dof_mid.jpg"
    sharp_path = out_dir / f"{stem}_dof_sharp.jpg"

    Image.fromarray((depth * 255.0).clip(0, 255).astype(np.uint8), mode="L").save(depth_path)
    Image.fromarray((mask.astype(np.uint8) * 255), mode="L").save(mask_path)

    # Disocclusion inpainting (OpenCV Telea/LaMa when present, else blurred halo fill over mask)
    try:
        import cv2  # type: ignore

        inpainted = cv2.inpaint(rgb, (mask.astype(np.uint8) * 255), 5, cv2.INPAINT_TELEA)
        Image.fromarray(inpainted).save(bg_inpainted_path, quality=92)
    except ImportError:
        blurred = np.asarray(rgb_img.filter(ImageFilter.GaussianBlur(radius=14.0)))
        filled = np.where(mask[..., None], blurred, rgb)
        Image.fromarray(filled).save(bg_inpainted_path, quality=92)

    # Static pre-blurred DOF mips so Chromium NEVER runs per-frame blur shaders!
    rgb_img.save(sharp_path, quality=92)
    rgb_img.filter(ImageFilter.GaussianBlur(radius=3.5)).save(mid_mip_path, quality=90)
    rgb_img.filter(ImageFilter.GaussianBlur(radius=9.0)).save(far_mip_path, quality=88)

    return {
        "source": str(image_path),
        "depthMap": str(depth_path),
        "disocclusionMask": str(mask_path),
        "inpaintedBg": str(bg_inpainted_path),
        "disocclusionCoverage": round(float(np.mean(mask)), 4),
        "mips": {
            "sharp": str(sharp_path),
            "mid": str(mid_mip_path),
            "far": str(far_mip_path),
        },
    }


def main(argv: list[str] | None = None) -> int:
    import json

    parser = argparse.ArgumentParser(description="Generate depth maps, disocclusion masks, and static DOF mips.")
    parser.add_argument("image", type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    args = parser.parse_args(argv)

    res = prepare_depth_layers(args.image, args.out_dir)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
