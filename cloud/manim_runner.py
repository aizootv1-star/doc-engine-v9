#!/usr/bin/env python3
"""Manim Community Edition CPU Beat Runner (GitHub Actions x64 & Colab).

Generates clean formula/graph/matrix explainer animations for beats tagged
`render_engine="manim-ce"`. Uses installed `manim` CLI when available, and falls
back to deterministic PIL + FFmpeg diagram rendering if Manim is not installed locally.
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def has_manim() -> bool:
    return shutil.which("manim") is not None


def _build_manim_script(title: str, equation: str, dur_sec: float) -> str:
    safe_title = title.replace('"', "'")[:64]
    safe_eq = equation.replace('"', "'")[:80]
    run_t = max(0.8, round(dur_sec - 0.6, 2))
    return f'''from manim import *

class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = Text("{safe_title}", color="#38BDF8", font_size=40).to_edge(UP)
        box = RoundedRectangle(corner_radius=0.18, width=10.5, height=3.2, color="#FBF8F0", stroke_width=3)
        eq = Text("{safe_eq}", color="#FBF8F0", font_size=46)
        self.play(Write(hdr), Create(box), run_time=0.6)
        self.play(FadeIn(eq, scale=1.08), run_time={min(1.5, run_t):.2f})
        self.wait({max(0.2, dur_sec - 1.6):.2f})
'''


def _fallback_diagram_mp4(title: str, equation: str, out_mp4: Path, dur_sec: float, width: int, height: int, fps: int) -> None:
    from PIL import Image, ImageDraw
    with tempfile.TemporaryDirectory(prefix="v9_manim_fb_") as td:
        img_path = Path(td) / "frame.png"
        im = Image.new("RGB", (width, height), "#111215")
        dr = ImageDraw.Draw(im)
        # Subtle grid + clean formula card
        step = max(40, width // 20)
        for gx in range(0, width, step):
            dr.line([(gx, 0), (gx, height)], fill="#1E293B", width=1)
        for gy in range(0, height, step):
            dr.line([(0, gy), (width, gy)], fill="#1E293B", width=1)
        pad = int(min(width, height) * 0.12)
        dr.rectangle([pad, pad, width - pad, height - pad], outline="#38BDF8", width=4)
        dr.text((pad + 40, pad + 40), f"MANIM // {title[:48]}", fill="#38BDF8")
        dr.text((pad + 40, height // 2 - 20), equation[:64], fill="#FBF8F0")
        im.save(img_path)

        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-loop",
                "1",
                "-i",
                str(img_path),
                "-t",
                f"{dur_sec:.3f}",
                "-vf",
                f"scale={width}:{height},zoompan=z='min(zoom+0.0012,1.12)':d={max(1, int(dur_sec * fps))}:s={width}x{height}:fps={fps},format=yuv420p",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-r",
                str(fps),
                str(out_mp4),
            ],
            check=True,
        )


def render_manim_beat(
    beat_id: str,
    title: str,
    equation: str,
    out_mp4: Path,
    dur_sec: float = 3.5,
    width: int = 1920,
    height: int = 1080,
    fps: int = 30,
) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    if has_manim():
        with tempfile.TemporaryDirectory(prefix=f"manim_{beat_id}_") as td:
            td_p = Path(td)
            py_file = td_p / "scene.py"
            py_file.write_text(_build_manim_script(title, equation, dur_sec), encoding="utf-8")
            media_dir = td_p / "media"
            cmd = [
                "manim",
                "render",
                "-qh" if height >= 1080 else "-qm",
                "--resolution",
                f"{width},{height}",
                "--fps",
                str(fps),
                "--media_dir",
                str(media_dir),
                str(py_file),
                "V9MathBeat",
            ]
            subprocess.run(cmd, check=True)
            mp4s = list(media_dir.rglob("*.mp4"))
            if mp4s:
                shutil.copy2(mp4s[0], out_mp4)
                return out_mp4

    _fallback_diagram_mp4(title, equation, out_mp4, dur_sec, width, height, fps)
    return out_mp4


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Render Manim CE math/physics beat clip.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--beat-id", default="b001")
    p.add_argument("--title", default="MATH ENGINE")
    p.add_argument("--equation", default="E = h * c / lambda")
    p.add_argument("--duration", type=float, default=3.5)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--out", type=Path, default=Path("manim_out.mp4"))
    args = p.parse_args(argv)

    if args.probe:
        print(f"manim_cli={has_manim()}")
        return 0

    out = render_manim_beat(
        beat_id=args.beat_id,
        title=args.title,
        equation=args.equation,
        out_mp4=args.out,
        dur_sec=args.duration,
        width=args.width,
        height=args.height,
        fps=args.fps,
    )
    digest = hashlib.sha256(out.read_bytes()).hexdigest()[:12]
    print(f"MANIM READY -> {out} ({digest})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
