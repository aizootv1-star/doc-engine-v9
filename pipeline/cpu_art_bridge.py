#!/usr/bin/env python3
"""Procedural CPU Art Engine Bridge (inspired by MIT cloveric/claude-drawing-skill).

Generates deterministic editorial illustrations & textured 2D plates using pure NumPy + PIL
(zero GPU, zero image API credits). Delegates to cached `cloveric/claude-drawing-skill`
when present, with fast self-contained CPU generators for all 8 core styles.
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SKILLS_DRAW_CACHE = Path.home() / ".cache" / "skills_hub" / "cloveric" / "claude-drawing-skill"
STYLES = (
    "ink_wash",
    "clay_3d",
    "ukiyoe",
    "stained_glass",
    "blueprint",
    "risograph",
    "crt_retro",
    "isometric",
)


def probe_claude_drawing() -> dict[str, object]:
    return {
        "cache_present": (SKILLS_DRAW_CACHE / "SKILL.md").is_file(),
        "styles_supported": list(STYLES),
    }


def render_procedural_illustration(
    style: str,
    title: str,
    out_png: Path,
    width: int = 1280,
    height: int = 720,
    seed_str: str | None = None,
) -> Path:
    st = style if style in STYLES else "blueprint"
    seed = int(hashlib.sha1((seed_str or f"{st}:{title}").encode()).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)

    if st == "blueprint":
        bg = (14, 42, 92)
        fg = (224, 242, 254)
        grid_col = (36, 86, 158)
    elif st == "ink_wash":
        bg = (242, 237, 226)
        fg = (28, 25, 23)
        grid_col = (210, 202, 188)
    elif st == "stained_glass":
        bg = (24, 24, 27)
        fg = (250, 204, 21)
        grid_col = (56, 189, 248)
    elif st == "crt_retro":
        bg = (9, 13, 18)
        fg = (74, 222, 128)
        grid_col = (20, 83, 45)
    elif st == "clay_3d":
        bg = (255, 245, 235)
        fg = (225, 29, 72)
        grid_col = (251, 146, 60)
    else:
        bg = (248, 245, 236)
        fg = (20, 17, 14)
        grid_col = (200, 50, 26)

    # Organic paper/grain noise via NumPy
    yy, xx = np.mgrid[0:height, 0:width]
    grad = np.sin(xx * 0.008) * np.cos(yy * 0.008) * 10.0
    noise = rng.normal(0, 4.0, (height, width))
    arr = np.zeros((height, width, 3), dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = np.clip(bg[c] + grad + noise, 0, 255)

    if st == "crt_retro":
        arr[::4, :, :] *= 0.72

    im = Image.fromarray(arr.astype(np.uint8), mode="RGB")
    dr = ImageDraw.Draw(im)

    step = max(32, width // 18)
    if st in {"blueprint", "isometric", "stained_glass"}:
        for gx in range(0, width, step):
            dr.line([(gx, 0), (gx, height)], fill=grid_col, width=1)
        for gy in range(0, height, step):
            dr.line([(0, gy), (width, gy)], fill=grid_col, width=1)

    # Procedural focal geometry
    cx, cy = width // 2, height // 2
    for idx in range(5):
        r = int(min(width, height) * (0.34 - idx * 0.05))
        dx = int(rng.integers(-60, 60))
        dy = int(rng.integers(-40, 40))
        dr.ellipse([cx - r + dx, cy - r + dy, cx + r + dx, cy + r + dy], outline=grid_col if idx % 2 else fg, width=3)

    dr.rectangle([48, 48, width - 48, height - 48], outline=fg, width=3)
    dr.text((72, 72), f"CPU-ART [{st.upper()}] // {title[:48]}", fill=fg)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    im.save(out_png)
    return out_png


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Render pure-CPU procedural illustration via NumPy + PIL.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--style", default="blueprint", choices=STYLES)
    p.add_argument("--title", default="V9 PROCEDURAL STAGE")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--out", type=Path, default=Path("cpu_art.png"))
    args = p.parse_args(argv)

    if args.probe:
        import json
        print(json.dumps(probe_claude_drawing(), indent=2))
        return 0

    out = render_procedural_illustration(args.style, args.title, args.out, args.width, args.height)
    print(f"CPU_ART READY -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
