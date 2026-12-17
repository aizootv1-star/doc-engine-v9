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
    import math
    from PIL import Image, ImageDraw

    n_frames = max(12, int(round(dur_sec * fps)))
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
    step = max(40, width // 18)
    pad = int(min(width, height) * 0.10)
    cy = int(height * 0.60)
    try:
        for f in range(n_frames):
            t = f / max(1, fps)
            prog = min(1.0, (f + 1) / max(12, int(fps * 1.4)))
            im = Image.new("RGB", (width, height), "#111215")
            dr = ImageDraw.Draw(im)
            for gx in range(0, width, step):
                dr.line([(gx, 0), (gx, height)], fill="#1E293B", width=1)
            for gy in range(0, height, step):
                dr.line([(0, gy), (width, gy)], fill="#1E293B", width=1)

            # Frame + axis lines
            dr.rectangle([pad, pad, width - pad, height - pad], outline="#38BDF8", width=3)
            dr.line([(pad + 30, cy), (width - pad - 30, cy)], fill="#475569", width=2)

            # Animated progressive sine/harmonic curve
            span = max(40, (width - 2 * pad - 80))
            pts = []
            max_i = max(2, int(48 * prog))
            for i in range(max_i + 1):
                u = i / 48.0
                px = pad + 40 + int(u * span)
                py = cy - int(math.sin(u * 4.0 * math.pi + t * 3.0) * math.exp(-u * 0.6) * (height * 0.18))
                pts.append((px, py))
            if len(pts) >= 2:
                dr.line(pts, fill="#38BDF8", width=4)
                lx, ly = pts[-1]
                dr.ellipse([lx - 8, ly - 8, lx + 8, ly + 8], fill="#FACC15", outline="#FBF8F0", width=2)

            dr.text((pad + 36, pad + 32), f"MANIM // {title[:48]}", fill="#38BDF8")
            dr.text((pad + 36, pad + 72), equation[:64], fill="#FBF8F0")
            proc.stdin.write(im.tobytes())
        proc.stdin.close()
    finally:
        ret = proc.wait()
    if ret != 0:
        raise RuntimeError(f"ffmpeg failed writing {out_mp4} (code {ret})")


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
