#!/usr/bin/env python3
"""Commercial-Safe MapAnything (`Apache 2.0`) Multi-Photo Scene-to-GLB Builder.

Verified against `facebookresearch/map-anything/scripts/demo_images_only_inference.py`:
- Uses `facebook/map-anything-apache` (Apache 2.0 license, commercial safe — never CC-BY-NC default)
- Auto-selects `amp_dtype='fp16'` on Turing Tesla T4 (`compute capability < 8.0`) and `'bf16'` on Ampere+
- Runs `memory_efficient_inference=True, minibatch_size=1` and exports `predictions_to_glb(..., as_mesh=True)`
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any


def probe_mapanything() -> dict[str, Any]:
    torch_ok = importlib.util.find_spec("torch") is not None
    ma_ok = importlib.util.find_spec("mapanything") is not None
    amp_dtype = "fp16"
    device = "cpu"
    if torch_ok:
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                device = "cuda"
                major, _ = torch.cuda.get_device_capability(0)
                amp_dtype = "bf16" if major >= 8 else "fp16"
        except Exception:
            pass
    return {
        "torch_installed": torch_ok,
        "mapanything_installed": ma_ok,
        "device": device,
        "recommended_amp_dtype": amp_dtype,
        "commercial_model": "facebook/map-anything-apache",
    }


def _hash_image_folder(folder: Path) -> str:
    imgs = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"})
    h = hashlib.sha256()
    for p in imgs:
        h.update(p.name.encode("utf-8"))
        h.update(p.read_bytes())
    return h.hexdigest()[:16]


def reconstruct_scene_glb(
    image_folder: Path,
    out_glb: Path,
    model_id: str = "facebook/map-anything-apache",
    cache_dir: Path | None = None,
) -> dict[str, Any]:
    if not image_folder.is_dir():
        raise FileNotFoundError(f"Missing image folder: {image_folder}")
    imgs = sorted(p for p in image_folder.iterdir() if p.is_file() and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"})
    if not imgs:
        raise FileNotFoundError(f"No images found inside {image_folder}")

    sig = _hash_image_folder(image_folder)
    if cache_dir:
        cached = cache_dir / f"ma_{sig}.glb"
        if cached.is_file() and cached.stat().st_size > 4096:
            out_glb.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(cached, out_glb)
            return {"ok": True, "cached": True, "views": len(imgs), "out": str(out_glb)}

    import numpy as np  # type: ignore
    import torch  # type: ignore
    from mapanything.models import MapAnything  # type: ignore
    from mapanything.utils.geometry import depthmap_to_world_frame  # type: ignore
    from mapanything.utils.image import load_images  # type: ignore
    from mapanything.utils.viz import predictions_to_glb  # type: ignore

    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    amp_dtype = "fp16"
    if device == "cuda":
        major, _ = torch.cuda.get_device_capability(0)
        amp_dtype = "bf16" if major >= 8 else "fp16"

    model = MapAnything.from_pretrained(model_id).to(device)
    views = load_images(str(image_folder))
    outputs = model.infer(
        views,
        memory_efficient_inference=True,
        minibatch_size=1,
        use_amp=(device == "cuda"),
        amp_dtype=amp_dtype,
        apply_mask=True,
        mask_edges=True,
        apply_confidence_mask=False,
    )

    world_points_list: list[Any] = []
    images_list: list[Any] = []
    masks_list: list[Any] = []

    for pred in outputs:
        depthmap_t = pred["depth_z"][0].squeeze(-1)
        intrinsics_t = pred["intrinsics"][0]
        pose_t = pred["camera_poses"][0]
        pts3d_computed, valid_mask = depthmap_to_world_frame(depthmap_t, intrinsics_t, pose_t)
        mask = pred["mask"][0].squeeze(-1).cpu().numpy().astype(bool)
        mask = mask & valid_mask.cpu().numpy()
        world_points_list.append(pts3d_computed.cpu().numpy())
        images_list.append(pred["img_no_norm"][0].cpu().numpy())
        masks_list.append(mask)

    predictions = {
        "world_points": np.stack(world_points_list, axis=0),
        "images": np.stack(images_list, axis=0),
        "final_masks": np.stack(masks_list, axis=0),
    }
    scene_3d = predictions_to_glb(predictions, as_mesh=True)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    scene_3d.export(str(out_glb))

    if cache_dir and out_glb.is_file():
        cache_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_glb, cache_dir / f"ma_{sig}.glb")

    return {"ok": True, "cached": False, "views": len(imgs), "amp_dtype": amp_dtype, "out": str(out_glb)}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Apache 2.0 MapAnything scene reconstruction to GLB.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--image-folder", type=Path, default=None)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--model-id", default="facebook/map-anything-apache")
    p.add_argument("--cache-dir", type=Path, default=None)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_mapanything(), indent=2))
        return 0
    if not args.image_folder or not args.out:
        p.error("--image-folder and --out required unless --probe is used")
    res = reconstruct_scene_glb(args.image_folder, args.out, model_id=args.model_id, cache_dir=args.cache_dir)
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
