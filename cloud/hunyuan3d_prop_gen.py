#!/usr/bin/env python3
"""Headless Hunyuan3D-2 / `2mini-Turbo` Image-to-GLB Generator for Kaggle `2x T4` / Colab `T4`.

Verified against `Tencent-Hunyuan/Hunyuan3D-2`:
- `Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(model_path, subfolder=..., use_safetensors=True)`
- `enable_flashvdm(mc_algo=...)` fast step distillation
- Requires input image (`--image`, e.g., Nano Banana concept plate or cutout PNG)
- Automatically skips texture synthesis gracefully if `custom_rasterizer` CUDA extension isn't built,
  emitting clean Shape `.glb` so `@remotion/three` `<ScultaProp3D>` and PBR workflows never fail.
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


TENCENT_TERRITORY_NOTICE = (
    "LICENSE NOTICE: Tencent Hunyuan 3D 2.0/2.1 Community Licenses EXCLUDE the European Union, "
    "United Kingdom, and South Korea (applies to Works and Outputs). Review before global distribution."
)

VARIANTS = {
    "2mini-turbo": {
        "model_path": "tencent/Hunyuan3D-2mini",
        "subfolder": "hunyuan3d-dit-v2-mini-turbo",
        "allow_texture": True,
        "vram_hint_gb": 4.0,
    },
    "2.1-shape": {
        "model_path": "tencent/Hunyuan3D-2.1",
        "subfolder": "hunyuan3d-dit-v2-1",
        "allow_texture": False,  # PaintPBR v2.1 requires 21 GB VRAM + bpy==4.0.0; shape-only fits T4 fp16
        "vram_hint_gb": 10.0,
    },
}


def probe_hunyuan3d() -> dict[str, Any]:
    torch_ok = importlib.util.find_spec("torch") is not None
    hy_ok = importlib.util.find_spec("hy3dgen") is not None
    tex_ok = importlib.util.find_spec("custom_rasterizer") is not None
    vram_gb = 0.0
    gpu_count = 0
    if torch_ok:
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                gpu_count = int(torch.cuda.device_count())
                vram_gb = round(torch.cuda.get_device_properties(0).total_memory / (1024.0**3), 2)
        except Exception:
            pass
    return {
        "torch_installed": torch_ok,
        "hy3dgen_installed": hy_ok,
        "custom_rasterizer_built": tex_ok,
        "gpu_count": gpu_count,
        "gpu0_vram_gb": vram_gb,
        "t4_safe_default": "tencent/Hunyuan3D-2mini (hunyuan3d-dit-v2-mini-turbo)",
        "variants": list(VARIANTS.keys()),
        "licenseNotice": TENCENT_TERRITORY_NOTICE,
    }


def generate_glb_from_image(
    image_path: Path,
    out_glb: Path,
    model_path: str = "tencent/Hunyuan3D-2mini",
    subfolder: str = "hunyuan3d-dit-v2-mini-turbo",
    texgen_model_path: str = "tencent/Hunyuan3D-2",
    with_texture: bool = True,
    steps: int = 20,
    cache_dir: Path | None = None,
) -> dict[str, Any]:
    if not image_path.is_file():
        raise FileNotFoundError(f"Missing reference image for Hunyuan3D: {image_path}")

    img_sha = hashlib.sha256(image_path.read_bytes()).hexdigest()[:16]
    tex_tag = "tex" if with_texture else "shape"
    if cache_dir:
        c_file = cache_dir / f"{img_sha}_{Path(model_path).name}_{tex_tag}.glb"
        if c_file.is_file() and c_file.stat().st_size > 2048:
            out_glb.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(c_file, out_glb)
            return {"ok": True, "cached": True, "out": str(out_glb), "textured": with_texture}

    import torch  # type: ignore
    from PIL import Image  # type: ignore
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline  # type: ignore

    device = "cuda" if torch.cuda.is_available() else "cpu"
    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

    img = Image.open(image_path).convert("RGBA")
    pipe_shape = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        model_path,
        subfolder=subfolder,
        use_safetensors=True,
        device=device,
    )
    if "turbo" in subfolder.lower() and hasattr(pipe_shape, "enable_flashvdm"):
        mc_algo = "mc" if device == "cpu" else "dmc"
        try:
            pipe_shape.enable_flashvdm(mc_algo=mc_algo)
        except Exception:
            pipe_shape.enable_flashvdm(mc_algo="mc")

    mesh = pipe_shape(image=img, num_inference_steps=steps)[0]
    textured_ok = False

    if with_texture and device == "cuda":
        # Free shape weights before loading paint pipeline so 16GB T4 stays under VRAM ceiling
        del pipe_shape
        torch.cuda.empty_cache()
        try:
            from hy3dgen.texgen import Hunyuan3DPaintPipeline  # type: ignore

            pipe_paint = Hunyuan3DPaintPipeline.from_pretrained(texgen_model_path)
            if hasattr(pipe_paint, "enable_model_cpu_offload"):
                pipe_paint.enable_model_cpu_offload()
            mesh = pipe_paint(mesh, image=img)
            textured_ok = True
            del pipe_paint
            torch.cuda.empty_cache()
        except Exception as exc:
            print(f"[HUNYUAN3D] Texture paint skipped ({exc}); exporting clean Shape GLB.", flush=True)

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    mesh.export(str(out_glb))

    if cache_dir and out_glb.is_file():
        cache_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_glb, cache_dir / f"{img_sha}_{Path(model_path).name}_{tex_tag}.glb")

    return {"ok": True, "cached": False, "out": str(out_glb), "textured": textured_ok}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Hunyuan3D-2mini-Turbo / optional 2.1-shape Image-to-GLB runner (T4 safe).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--image", type=Path, default=None)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--variant", choices=tuple(VARIANTS.keys()), default="2mini-turbo")
    p.add_argument("--model-path", default=None)
    p.add_argument("--subfolder", default=None)
    p.add_argument("--no-texture", action="store_true")
    p.add_argument("--steps", type=int, default=20)
    p.add_argument("--cache-dir", type=Path, default=None)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_hunyuan3d(), indent=2))
        return 0
    if not args.image or not args.out:
        p.error("--image and --out required unless --probe is used")
    v_cfg = VARIANTS[args.variant]
    print(f"[HUNYUAN3D] {TENCENT_TERRITORY_NOTICE}", flush=True)
    res = generate_glb_from_image(
        image_path=args.image,
        out_glb=args.out,
        model_path=args.model_path or str(v_cfg["model_path"]),
        subfolder=args.subfolder or str(v_cfg["subfolder"]),
        with_texture=(not args.no_texture) and bool(v_cfg["allow_texture"]),
        steps=args.steps,
        cache_dir=args.cache_dir,
    )
    res["variant"] = args.variant
    res["licenseNotice"] = TENCENT_TERRITORY_NOTICE
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
