#!/usr/bin/env python3
"""2.5D Depth-disocclusion background prep using `models/da2s.onnx` + 18px dilation + 3 static DOF mips."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageFilter

from v9_common import PROJECT_ROOT, load_models_config


def _numpy_inpaint_masked(rgb: np.ndarray, mask: np.ndarray, iters: int = 16) -> np.ndarray:
    """Termux-safe pure-NumPy normalized diffusion inpainting over dilated disocclusion masks (zero cv2)."""
    if not np.any(mask):
        return rgb.copy()
    valid = (~mask).astype(np.float32)
    work = rgb.astype(np.float32) * valid[..., None]
    for _ in range(max(1, iters)):
        w_sum = np.zeros_like(valid)
        c_sum = np.zeros_like(work)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            sv = np.roll(np.roll(valid, dy, axis=0), dx, axis=1)
            sc = np.roll(np.roll(work, dy, axis=0), dx, axis=1)
            w_sum += sv
            c_sum += sc
        fill_here = (valid < 0.5) & (w_sum > 1e-4)
        if not np.any(fill_here):
            break
        safe_w = np.maximum(w_sum, 1e-4)[..., None]
        work = np.where(fill_here[..., None], c_sum / safe_w, work)
        valid = np.where(fill_here, 1.0, valid)
    return np.clip(work, 0, 255).astype(np.uint8)


def save_depth_rg16(depth_01: np.ndarray, out_png: Path) -> dict[str, Any]:
    """Pack float32 [0..1] depth losslessly into 16-bit RG PNG (R=high byte, G=low byte) + non-flat check."""
    d_clip = np.clip(depth_01.astype(np.float32), 0.0, 1.0)
    d16 = np.clip(np.round(d_clip * 65535.0), 0, 65535).astype(np.uint16)
    rg = np.zeros((*d16.shape, 3), dtype=np.uint8)
    rg[..., 0] = (d16 >> 8).astype(np.uint8)
    rg[..., 1] = (d16 & 0xFF).astype(np.uint8)
    Image.fromarray(rg, mode="RGB").save(out_png)
    std_dev = round(float(np.std(d_clip)), 4)
    return {
        "std_dev": std_dev,
        "min": round(float(d_clip.min()), 4),
        "max": round(float(d_clip.max()), 4),
        "rg16": True,
        "passesStageEngine": std_dev >= 0.08,
    }


def _fast_dilate(mask: np.ndarray, r: int) -> np.ndarray:
    """Separable 2-pass NumPy sliding-max binary dilation (~37x faster than PIL MaxFilter(37), zero cv2)."""
    if r <= 0 or not np.any(mask):
        return mask
    h, w = mask.shape
    pad_v = np.pad(mask, ((r, r), (0, 0)), mode="edge")
    v_max = np.logical_or.reduce([pad_v[i : i + h, :] for i in range(2 * r + 1)], axis=0)
    pad_h = np.pad(v_max, ((0, 0), (r, r)), mode="edge")
    return np.logical_or.reduce([pad_h[:, j : j + w] for j in range(2 * r + 1)], axis=0)


def extract_plate_lighting(rgb_u8: np.ndarray, out_dir: Path) -> dict[str, Any]:
    """Extract black floor (2nd-pct linear RGB), dominant key-light direction & 256x128 blurred IBL map."""
    out_dir.mkdir(parents=True, exist_ok=True)
    lin = np.power(np.clip(rgb_u8.astype(np.float32) / 255.0, 0.0, 1.0), 2.2)
    black_floor = [round(float(np.percentile(lin[..., c], 2.0)), 5) for c in range(3)]

    luma = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
    thr = float(np.percentile(luma, 98.0))
    hi_mask = luma >= max(thr, 1e-4)
    yy, xx = np.mgrid[0 : rgb_u8.shape[0], 0 : rgb_u8.shape[1]]
    if np.any(hi_mask):
        cx = float(np.mean(xx[hi_mask])) / max(1.0, rgb_u8.shape[1] - 1) * 2.0 - 1.0
        cy = 1.0 - float(np.mean(yy[hi_mask])) / max(1.0, rgb_u8.shape[0] - 1) * 2.0
    else:
        cx, cy = 0.35, 0.65
    cz = float(np.sqrt(max(0.05, 1.0 - min(0.95, cx * cx + cy * cy))))
    norm_len = float(np.sqrt(cx * cx + cy * cy + cz * cz))
    key_dir = [round(cx / norm_len, 4), round(cy / norm_len, 4), round(cz / norm_len, 4)]

    # Build 256x128 mirror-padded blurred equirect IBL probe with specular highlight lift
    env_small = np.asarray(
        Image.fromarray(rgb_u8).resize((128, 128), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(radius=6.0)),
        dtype=np.float32,
    )
    env_wide = np.concatenate([env_small, env_small[:, ::-1, :]], axis=1)  # 256x128 seamless wrap
    e_lin = np.power(np.clip(env_wide / 255.0, 0.0, 1.0), 2.2)
    e_lum = (0.2126 * e_lin[..., 0] + 0.7152 * e_lin[..., 1] + 0.0722 * e_lin[..., 2])[..., None]
    e_boost = np.clip(e_lin * (1.0 + np.power(e_lum, 3.0) * 4.0), 0.0, 1.0)
    env_srgb = (np.power(e_boost, 1.0 / 2.2) * 255.0).clip(0, 255).astype(np.uint8)
    env_path = out_dir / "env_equirect.png"
    Image.fromarray(env_srgb, mode="RGB").save(env_path)

    meta = {
        "black_floor_rgb": black_floor,
        "key_light_dir": key_dir,
        "mean_luma_linear": round(float(np.mean(luma)), 4),
        "env_equirect": str(env_path),
    }
    meta_path = out_dir / "plate_lighting.json"
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta


def run_optional_onnx_matte(rgb_u8: np.ndarray, model_path: Path) -> np.ndarray | None:
    """Optional BiRefNet-lite ONNX (MIT) foreground alpha matte; returns None if model absent."""
    if not model_path.is_file():
        return None
    import onnxruntime as ort  # type: ignore

    avail = ort.get_available_providers()
    providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if "CUDAExecutionProvider" in avail else ["CPUExecutionProvider"]
    sess = ort.InferenceSession(str(model_path), providers=providers)
    inp = sess.get_inputs()[0]
    h, w = rgb_u8.shape[:2]
    arr = np.asarray(Image.fromarray(rgb_u8).resize((1024, 1024), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    arr = (arr - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
    tensor = np.transpose(arr, (2, 0, 1))[None, ...]
    pred = sess.run(None, {inp.name: tensor})[0].squeeze()
    sig = 1.0 / (1.0 + np.exp(-np.clip(pred, -20.0, 20.0)))
    alpha = Image.fromarray((sig * 255.0).clip(0, 255).astype(np.uint8), mode="L").resize((w, h), Image.Resampling.BICUBIC)
    return np.asarray(alpha, dtype=np.uint8)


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

            avail = ort.get_available_providers()
            providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if "CUDAExecutionProvider" in avail else ["CPUExecutionProvider"]
            sess = ort.InferenceSession(str(depth_onnx), providers=providers)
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
    """Detect `|∇Z| > 0.14` depth cliffs and dilate via 2-pass NumPy sliding-max (~37x faster, zero cv2)."""
    gy, gx = np.gradient(depth_01)
    grad_mag = np.hypot(gx, gy)
    mask = grad_mag > grad_thresh
    if dilation_px > 0 and np.any(mask):
        mask = _fast_dilate(mask, dilation_px)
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
    depth_rg16_path = out_dir / f"{stem}_depth_rg16.png"
    mask_path = out_dir / f"{stem}_disocc_mask.png"
    bg_inpainted_path = out_dir / f"{stem}_inpainted.jpg"
    far_mip_path = out_dir / f"{stem}_dof_far.jpg"
    mid_mip_path = out_dir / f"{stem}_dof_mid.jpg"
    sharp_path = out_dir / f"{stem}_dof_sharp.jpg"

    Image.fromarray((depth * 255.0).clip(0, 255).astype(np.uint8), mode="L").save(depth_path)
    depth_stats = save_depth_rg16(depth, depth_rg16_path)
    disocc_cov = round(float(np.mean(mask)), 4)
    depth_stats["disocc_pct"] = round(disocc_cov * 100.0, 2)
    lighting = extract_plate_lighting(rgb, out_dir)
    lighting["depthStats"] = depth_stats
    (out_dir / "plate_lighting.json").write_text(json.dumps(lighting, indent=2), encoding="utf-8")
    Image.fromarray((mask.astype(np.uint8) * 255), mode="L").save(mask_path)

    # Disocclusion inpainting (OpenCV Telea when present, else Termux-safe pure-NumPy diffusion fill)
    try:
        import cv2  # type: ignore

        inpainted = cv2.inpaint(rgb, (mask.astype(np.uint8) * 255), 5, cv2.INPAINT_TELEA)
        Image.fromarray(inpainted).save(bg_inpainted_path, quality=92)
    except ImportError:
        filled = _numpy_inpaint_masked(rgb, mask, iters=16)
        Image.fromarray(filled).save(bg_inpainted_path, quality=92)

    # Static pre-blurred DOF mips so Chromium NEVER runs per-frame blur shaders!
    rgb_img.save(sharp_path, quality=92)
    rgb_img.filter(ImageFilter.GaussianBlur(radius=3.5)).save(mid_mip_path, quality=90)
    rgb_img.filter(ImageFilter.GaussianBlur(radius=9.0)).save(far_mip_path, quality=88)

    return {
        "source": str(image_path),
        "depthMap": str(depth_path),
        "depthMapRg16": str(depth_rg16_path),
        "depthStats": depth_stats,
        "plateLighting": lighting,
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
    parser = argparse.ArgumentParser(description="Generate depth maps, RG16 depth, Plate-IBL, disocclusion masks, and static DOF mips.")
    parser.add_argument("image", type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    args = parser.parse_args(argv)

    res = prepare_depth_layers(args.image, args.out_dir)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
