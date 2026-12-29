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


def _postprocess_depth(depth_01: np.ndarray, edge_fatten_size: int = 5) -> np.ndarray:
    """Gentle denoise + foreground edge-fattening (Depth-Anything-V2 / DepthFlow heuristic) to suppress halo seams."""
    img = Image.fromarray((np.clip(depth_01, 0.0, 1.0) * 255.0).astype(np.uint8), mode="L")
    img = img.filter(ImageFilter.GaussianBlur(radius=0.6))
    if edge_fatten_size >= 3 and edge_fatten_size % 2 == 1:
        img = img.filter(ImageFilter.MaxFilter(size=edge_fatten_size))
    return (np.asarray(img, dtype=np.float32) / 255.0).astype(np.float32)


def _resize_keep_aspect_mult14(rgb: np.ndarray, target_size: int = 518) -> tuple[np.ndarray, int, int]:
    """Depth-Anything-V2 reference preprocessing: keep_aspect_ratio=True, lower_bound, multiple of 14, BICUBIC."""
    h, w = rgb.shape[:2]
    scale = max(target_size / max(1, h), target_size / max(1, w))
    new_h = max(14, int(round((h * scale) / 14.0)) * 14)
    new_w = max(14, int(round((w * scale) / 14.0)) * 14)
    # Guard extreme aspect ratios against huge CPU ONNX tensors
    max_side = 896
    if max(new_h, new_w) > max_side:
        cap = max_side / max(new_h, new_w)
        new_h = max(14, int(np.floor((new_h * cap) / 14.0)) * 14)
        new_w = max(14, int(np.floor((new_w * cap) / 14.0)) * 14)
    resized = Image.fromarray(rgb).resize((new_w, new_h), Image.Resampling.BICUBIC)
    return np.asarray(resized, dtype=np.float32), new_w, new_h


def estimate_depth_map(
    rgb: np.ndarray,
    depth_onnx: Path | None = None,
    strict: bool = False,
) -> np.ndarray:
    """Run Depth Anything v2 Small ONNX (Apache-2.0) keeping native aspect ratio (mult-of-14, BICUBIC)."""
    if depth_onnx and depth_onnx.exists():
        try:
            import onnxruntime as ort  # type: ignore

            sess = ort.InferenceSession(str(depth_onnx), providers=["CPUExecutionProvider"])
            inp = sess.get_inputs()[0]
            shape = inp.shape
            # Honor fixed 518x518 ONNX exports cleanly with center-preserving letterbox padding; dynamic exports keep native aspect!
            fixed_h = shape[2] if len(shape) == 4 and isinstance(shape[2], int) else None
            fixed_w = shape[3] if len(shape) == 4 and isinstance(shape[3], int) else None
            orig_h, orig_w = rgb.shape[:2]

            if fixed_h and fixed_w:
                # Aspect-safe resize + replicate-edge pad into fixed tensor (never squishes 9:16 portrait!)
                scale = min(fixed_w / max(1, orig_w), fixed_h / max(1, orig_h))
                rw = max(1, min(fixed_w, int(round(orig_w * scale))))
                rh = max(1, min(fixed_h, int(round(orig_h * scale))))
                px = (fixed_w - rw) // 2
                py = (fixed_h - rh) // 2
                small = np.asarray(Image.fromarray(rgb).resize((rw, rh), Image.Resampling.BICUBIC), dtype=np.float32)
                canvas = np.pad(small, ((py, fixed_h - rh - py), (px, fixed_w - rw - px), (0, 0)), mode="edge")
                arr = (canvas / 255.0 - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
                tensor = np.transpose(arr, (2, 0, 1))[None, ...]
                pred = sess.run(None, {inp.name: tensor})[0].squeeze()
                pred = pred[py : py + rh, px : px + rw]
            else:
                arr_raw, _, _ = _resize_keep_aspect_mult14(rgb, target_size=518)
                arr = (arr_raw / 255.0 - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
                tensor = np.transpose(arr, (2, 0, 1))[None, ...]
                pred = sess.run(None, {inp.name: tensor})[0].squeeze()

            pred_min, pred_max = float(pred.min()), float(pred.max())
            norm = (pred - pred_min) / max(1e-6, pred_max - pred_min)
            depth_img = Image.fromarray((norm * 255.0).astype(np.uint8)).resize(
                (orig_w, orig_h), Image.Resampling.BICUBIC
            )
            return _postprocess_depth(np.asarray(depth_img, dtype=np.float32) / 255.0, edge_fatten_size=5)
        except ImportError as err:
            if strict:
                raise RuntimeError(
                    "onnxruntime is required for strict DA2S depth inference (zero silent fallback)."
                ) from err
    elif strict:
        raise RuntimeError(f"DA2S ONNX model missing at {depth_onnx} (zero silent fallback).")

    # Deterministic fallback proxy ONLY when strict=False (e.g. Termux unit test without onnxruntime)
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]) / 255.0
    yy, xx = np.mgrid[0 : rgb.shape[0], 0 : rgb.shape[1]]
    cy, cx = rgb.shape[0] * 0.5, rgb.shape[1] * 0.5
    radial = 1.0 - np.clip(np.hypot((xx - cx) / max(1, cx), (yy - cy) / max(1, cy)) * 0.65, 0.0, 1.0)
    return _postprocess_depth(np.clip(0.55 * radial + 0.45 * lum, 0.0, 1.0).astype(np.float32), edge_fatten_size=5)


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
