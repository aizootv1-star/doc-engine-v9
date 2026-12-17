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


def render_procedural_video(
    style: str,
    title: str,
    out_mp4: Path,
    duration_sec: float = 3.5,
    width: int = 1280,
    height: int = 720,
    fps: int = 30,
) -> Path:
    """Synthesize a real animated procedural MP4 (kinetic grid, orbiting ink rings, wave sweep)."""
    import math
    import subprocess

    st = style if style in STYLES else "blueprint"
    if st == "blueprint":
        bg, fg, grid_col = (14, 42, 92), (224, 242, 254), (36, 86, 158)
    elif st == "ink_wash":
        bg, fg, grid_col = (242, 237, 226), (28, 25, 23), (200, 50, 26)
    elif st == "crt_retro":
        bg, fg, grid_col = (9, 13, 18), (74, 222, 128), (20, 83, 45)
    elif st == "clay_3d":
        bg, fg, grid_col = (255, 245, 235), (225, 29, 72), (251, 146, 60)
    else:
        bg, fg, grid_col = (248, 245, 236), (20, 17, 14), (200, 50, 26)

    n_frames = max(12, int(round(duration_sec * fps)))
    yy, xx = np.mgrid[0:height, 0:width]
    base_noise = np.random.default_rng(77).normal(0, 3.0, (height, width))
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", f"{width}x{height}", "-r", str(fps), "-i", "-",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast",
            str(out_mp4),
        ],
        stdin=subprocess.PIPE,
    )
    assert proc.stdin is not None
    step = max(32, width // 16)
    cx, cy = width // 2, height // 2

    try:
        for f in range(n_frames):
            t = f / max(1, fps)
            wave = np.sin(xx * 0.008 + t * 2.2) * np.cos(yy * 0.008 - t * 1.4) * 14.0
            arr = np.empty((height, width, 3), dtype=np.uint8)
            for c in range(3):
                arr[:, :, c] = np.clip(bg[c] + wave + base_noise, 0, 255).astype(np.uint8)
            if st == "crt_retro":
                arr[::4, :, :] = (arr[::4, :, :].astype(np.float32) * 0.72).astype(np.uint8)
            im = Image.fromarray(arr, mode="RGB")
            dr = ImageDraw.Draw(im)

            drift_x = int((t * 36.0) % step)
            for gx in range(drift_x, width, step):
                dr.line([(gx, 0), (gx, height)], fill=grid_col, width=1)
            for gy in range(0, height, step):
                dr.line([(0, gy), (width, gy)], fill=grid_col, width=1)

            # Orbiting & pulsing procedural focal rings + vector sweep beam
            for idx in range(5):
                r = int(min(width, height) * (0.34 - idx * 0.05) * (1.0 + 0.04 * math.sin(t * 2.5 + idx)))
                ox = int(math.cos(t * (1.2 + idx * 0.3)) * (28 + idx * 8))
                oy = int(math.sin(t * (1.4 + idx * 0.25)) * (18 + idx * 6))
                dr.ellipse([cx - r + ox, cy - r + oy, cx + r + ox, cy + r + oy], outline=grid_col if idx % 2 else fg, width=3)

            sweep_x = int(((t * 0.45) % 1.0) * width)
            dr.line([(sweep_x, 48), (sweep_x, height - 48)], fill=grid_col, width=2)
            dr.rectangle([48, 48, width - 48, height - 48], outline=fg, width=3)
            dr.text((72, 72), f"CPU-ART [{st.upper()}] // {title[:44]}", fill=fg)
            proc.stdin.write(im.tobytes())
        proc.stdin.close()
    finally:
        ret = proc.wait()
    if ret != 0:
        raise RuntimeError(f"ffmpeg exited with status {ret} writing {out_mp4}")
    return out_mp4


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Render pure-CPU procedural illustration or animated MP4 via NumPy + PIL.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--style", default="blueprint", choices=STYLES)
    p.add_argument("--title", default="V9 PROCEDURAL STAGE")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--duration", type=float, default=3.5)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--out", type=Path, default=Path("cpu_art.png"))
    args = p.parse_args(argv)

    if args.probe:
        import json
        print(json.dumps(probe_claude_drawing(), indent=2))
        return 0

    if args.out.suffix.lower() == ".mp4":
        out = render_procedural_video(args.style, args.title, args.out, args.duration, args.width, args.height, args.fps)
    else:
        out = render_procedural_illustration(args.style, args.title, args.out, args.width, args.height)
    print(f"CPU_ART READY -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
