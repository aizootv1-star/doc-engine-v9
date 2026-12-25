#!/usr/bin/env python3
"""Manim Community Edition CPU Beat Runner (GitHub Actions x64 & Colab).

Generates crisp 3Blue1Brown-style animated math/science/finance scenes for beats tagged
`render_engine="manim-ce"` using **5 zero-LaTeX templates** (no 4 GB `texlive` CI bloat!):
  - equation     : animated formula reveal with highlight underline & sub-caption
  - curve        : `Axes` + live plotted wave/growth curve + moving dot & ValueTracker
  - bar_chart    : animated growing comparison bars with crisp value labels
  - flow_diagram : multi-node signal pipeline with curved arrows & traveling data pulse
  - number_line  : zoomable scale/timeline marker with labeled ticks

Uses installed `manim` CLI on Cloud/Colab; uses deterministic PIL + FFmpeg diagram
renderer when running without `manim` locally (clearly logged as fallback preview).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SCENE_TYPES = ("equation", "curve", "bar_chart", "flow_diagram", "number_line")


def has_manim() -> bool:
    return shutil.which("manim") is not None


def _esc(s: str, limit: int = 72) -> str:
    return str(s).replace("\\", "\\\\").replace('"', "'").replace("\n", " ")[:limit]


def _wrap_text(s: str, width: int) -> str:
    import textwrap

    return "\\n".join(textwrap.wrap(s, width=width, break_long_words=True) or [s])


def _build_manim_script(
    title: str,
    equation: str,
    dur_sec: float,
    scene_type: str = "equation",
    data: dict[str, Any] | None = None,
    width: int = 1920,
    height: int = 1080,
) -> str:
    data = data or {}
    st = scene_type if scene_type in SCENE_TYPES else "equation"
    is_portrait = int(height) > int(width)
    frame_w = 9.0 if is_portrait else 14.222
    frame_h = 16.0 if is_portrait else 8.0
    safe_w = 7.4 if is_portrait else 12.2
    safe_h = 10.6 if is_portrait else 5.2
    t_str = _esc(title, 64)
    eq_raw = _esc(equation, 96)
    eq_wrapped = _wrap_text(eq_raw, 20) if (is_portrait and len(eq_raw) > 20) else eq_raw
    hold = max(0.3, round(dur_sec - 2.0, 2))
    preamble = (
        f"config.frame_width = {frame_w}\n"
        f"config.frame_height = {frame_h}\n"
        "def _fit(mob, max_w, max_h=None):\n"
        "    if mob.width > max_w:\n"
        "        mob.scale_to_fit_width(max_w)\n"
        "    if max_h is not None and mob.height > max_h:\n"
        "        mob.scale_to_fit_height(max_h)\n"
        "    return mob\n"
    )
    top_buff = 1.6 if is_portrait else 0.5
    bot_buff = 2.9 if is_portrait else 0.4

    if st == "curve":
        amp = float(data.get("amp", 1.8))
        freq = float(data.get("freq", 1.4))
        decay = float(data.get("decay", 0.18))
        x_label = _esc(data.get("x_label", "Time (s)"), 24)
        y_label = _esc(data.get("y_label", "Signal"), 24)
        ax_w = safe_w - 0.6
        ax_h = 5.4 if is_portrait else 4.2
        return f'''from manim import *
import numpy as np

{preamble}
class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = _fit(Text("{t_str}", color="#38BDF8", font_size=38), {safe_w}).to_edge(UP, buff={top_buff})
        ax = Axes(x_range=[0, 8, 1], y_range=[-2.5, 2.5, 1], x_length={ax_w:.2f}, y_length={ax_h:.2f},
                  axis_config={{"color": "#94A3B8"}}).shift(DOWN * 0.2)
        labels = ax.get_axis_labels(Text("{x_label}", font_size=22, color="#CBD5E1"),
                                    Text("{y_label}", font_size=22, color="#CBD5E1"))
        tracker = ValueTracker(0.05)
        fn = lambda x: {amp} * np.sin({freq} * x) * np.exp(-{decay} * x)
        curve = always_redraw(lambda: ax.plot(fn, x_range=[0, tracker.get_value()], color="#38BDF8", stroke_width=5))
        dot = always_redraw(lambda: Dot(ax.c2p(tracker.get_value(), fn(tracker.get_value())), color="#FACC15", radius=0.11))
        cap = _fit(Text("{eq_wrapped}", color="#FBF8F0", font_size=28), {safe_w}).to_edge(DOWN, buff={bot_buff})
        self.play(Write(hdr), Create(ax), FadeIn(labels), run_time=0.7)
        self.add(curve, dot)
        self.play(tracker.animate.set_value(8.0), run_time={max(1.0, round(dur_sec - 1.3, 2))}, rate_func=smooth)
        self.play(FadeIn(cap, shift=UP * 0.2), run_time=0.4)
        self.wait(0.3)
'''

    if st == "bar_chart":
        bars = data.get("bars") or [("A", 35), ("B", 68), ("C", 96)]
        labels_py = repr([_esc(b[0], 14) for b in bars[:6]])
        vals_py = repr([float(b[1]) for b in bars[:6]])
        unit = _esc(data.get("unit", ""), 8)
        chart_w = safe_w - 0.5
        chart_h = 5.8 if is_portrait else 4.4
        return f'''from manim import *

{preamble}
class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = _fit(Text("{t_str}", color="#38BDF8", font_size=38), {safe_w}).to_edge(UP, buff={top_buff})
        chart = BarChart(values={vals_py}, bar_names={labels_py},
                         y_range=[0, max(100, max({vals_py}) * 1.2)],
                         y_length={chart_h:.2f}, x_length={chart_w:.2f},
                         bar_colors=["#38BDF8", "#FACC15", "#C8321A", "#22C55E", "#A78BFA", "#FB923C"]).shift(DOWN * 0.25)
        lbls = chart.get_bar_labels(font_size=24, color="#FBF8F0")
        cap = _fit(Text("{eq_wrapped} {unit}".strip(), color="#CBD5E1", font_size=26), {safe_w}).to_edge(DOWN, buff={bot_buff})
        self.play(Write(hdr), Create(chart.axes), run_time=0.6)
        self.play(LaggedStart(*[GrowFromEdge(b, DOWN) for b in chart.bars], lag_ratio=0.18), run_time=1.2)
        self.play(FadeIn(lbls), FadeIn(cap), run_time=0.45)
        self.wait({hold})
'''

    if st == "flow_diagram":
        nodes = data.get("nodes") or ["QR Scan", "PSP App", "NPCI Switch", "Bank HSM"]
        nodes_py = repr([_esc(n, 16) for n in nodes[:5]])
        arrange_dir = "DOWN" if is_portrait else "RIGHT"
        box_w_u = 4.6 if is_portrait else 2.2
        box_h_u = 1.15 if is_portrait else 1.2
        buff_u = 0.55 if is_portrait else 0.72
        arrow_pair = "boxes[i].get_bottom(), boxes[i + 1].get_top()" if is_portrait else "boxes[i].get_right(), boxes[i + 1].get_left()"
        return f'''from manim import *

{preamble}
class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = _fit(Text("{t_str}", color="#38BDF8", font_size=38), {safe_w}).to_edge(UP, buff={top_buff})
        names = {nodes_py}
        boxes = VGroup()
        for i, name in enumerate(names):
            r = RoundedRectangle(corner_radius=0.15, width={box_w_u}, height={box_h_u},
                                 color="#38BDF8" if i < len(names) - 1 else "#22C55E",
                                 fill_color="#1E293B", fill_opacity=0.92, stroke_width=3)
            txt = _fit(Text(name, font_size=24, color="#FBF8F0"), {box_w_u - 0.35:.2f})
            boxes.add(VGroup(r, txt))
        boxes.arrange({arrange_dir}, buff={buff_u})
        _fit(boxes, {safe_w}, {safe_h - 1.6:.2f}).move_to(ORIGIN)
        arrows = VGroup(*[Arrow({arrow_pair}, buff=0.08, color="#FACC15", stroke_width=4)
                          for i in range(len(boxes) - 1)])
        pulse = Dot(color="#FACC15", radius=0.14).move_to(boxes[0].get_center())
        cap = _fit(Text("{eq_wrapped}", color="#CBD5E1", font_size=26), {safe_w}).to_edge(DOWN, buff={bot_buff})
        self.play(Write(hdr), LaggedStart(*[FadeIn(b, shift=UP * 0.25) for b in boxes], lag_ratio=0.14), run_time=1.0)
        self.play(Create(arrows), FadeIn(cap), run_time=0.6)
        for i in range(len(boxes) - 1):
            self.play(pulse.animate.move_to(boxes[i + 1].get_center()), run_time=0.45)
        self.wait({max(0.25, round(dur_sec - 2.6, 2))})
'''

    if st == "number_line":
        start_v = float(data.get("start", 0))
        end_v = float(data.get("end", 100))
        target_v = float(data.get("target", 75))
        step_v = max(1.0, (end_v - start_v) / 5.0)
        nl_len = safe_w - 0.6
        return f'''from manim import *

{preamble}
class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = _fit(Text("{t_str}", color="#38BDF8", font_size=38), {safe_w}).to_edge(UP, buff={top_buff})
        nl = NumberLine(x_range=[{start_v}, {end_v}, {step_v}], length={nl_len:.2f},
                        color="#CBD5E1", include_numbers=True, font_size=24).shift(DOWN * 0.15)
        tracker = ValueTracker({start_v})
        ptr = always_redraw(lambda: Triangle(color="#C8321A", fill_opacity=1).scale(0.28).rotate(PI).next_to(nl.n2p(tracker.get_value()), UP, buff=0.18))
        val_txt = always_redraw(lambda: Text(f"{{tracker.get_value():.1f}}", color="#FACC15", font_size=36).next_to(ptr, UP, buff=0.2))
        cap = _fit(Text("{eq_wrapped}", color="#FBF8F0", font_size=28), {safe_w}).to_edge(DOWN, buff={bot_buff})
        self.play(Write(hdr), Create(nl), FadeIn(cap), run_time=0.7)
        self.add(ptr, val_txt)
        self.play(tracker.animate.set_value({target_v}), run_time={max(0.9, round(dur_sec - 1.3, 2))}, rate_func=smooth)
        self.wait(0.35)
'''

    # Default: upgraded orientation-aware `equation` reveal with padded box & auto-fit text
    run_t = max(0.8, round(dur_sec - 0.8, 2))
    box_w = safe_w
    box_h = 4.6 if is_portrait else 3.2
    bar_half = (box_w - 1.4) * 0.5
    return f'''from manim import *

{preamble}
class V9MathBeat(Scene):
    def construct(self):
        self.camera.background_color = "#111215"
        hdr = _fit(Text("{t_str}", color="#38BDF8", font_size=40), {safe_w}).to_edge(UP, buff={top_buff})
        eq = _fit(Text("{eq_wrapped}", color="#FBF8F0", font_size=44, line_spacing=1.25), {box_w - 1.0:.2f}, {box_h - 1.3:.2f})
        box = RoundedRectangle(corner_radius=0.22, width={box_w:.2f}, height=max({box_h:.2f}, eq.height + 1.4), color="#38BDF8",
                               fill_color="#0F172A", fill_opacity=0.88, stroke_width=4)
        bar = Line(LEFT * {bar_half:.2f}, RIGHT * {bar_half:.2f}, color="#FACC15", stroke_width=5).next_to(eq, DOWN, buff=0.35)
        self.play(Write(hdr), Create(box), run_time=0.65)
        self.play(FadeIn(eq, scale=1.06), Create(bar), run_time={min(1.4, run_t):.2f})
        self.wait({max(0.2, round(dur_sec - 1.7, 2))})
'''


def _fallback_diagram_mp4(
    title: str,
    equation: str,
    out_mp4: Path,
    dur_sec: float,
    width: int,
    height: int,
    fps: int,
    scene_type: str = "equation",
    data: dict[str, Any] | None = None,
) -> None:
    from PIL import Image, ImageDraw

    data = data or {}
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
    cy = int(height * 0.58)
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

            dr.rectangle([pad, pad, width - pad, height - pad], outline="#38BDF8", width=3)

            if scene_type == "bar_chart":
                bars = data.get("bars") or [("A", 35), ("B", 68), ("C", 96)]
                max_v = max(1.0, max(float(v) for _, v in bars))
                inner_w = width - 2 * pad - 120
                bw = max(24, inner_w // max(1, len(bars) * 2))
                base_y = height - pad - 70
                for idx, (lbl, val) in enumerate(bars[:6]):
                    bh = int(((float(val) / max_v) * (height * 0.42)) * prog)
                    bx = pad + 60 + idx * (inner_w // max(1, len(bars)))
                    col = ["#38BDF8", "#FACC15", "#C8321A", "#22C55E"][idx % 4]
                    dr.rectangle([bx, base_y - bh, bx + bw, base_y], fill=col, outline="#FBF8F0", width=2)
                    dr.text((bx, base_y + 10), str(lbl)[:10], fill="#CBD5E1")
            elif scene_type == "flow_diagram":
                nodes = data.get("nodes") or ["QR", "PSP", "NPCI", "HSM"]
                inner_w = width - 2 * pad - 100
                gap = inner_w // max(1, len(nodes))
                box_w = max(54, int(gap * 0.72))
                box_h = max(48, int(height * 0.12))
                for idx, lbl in enumerate(nodes[:5]):
                    bx = pad + 50 + idx * gap
                    dr.rectangle([bx, cy - box_h // 2, bx + box_w, cy + box_h // 2], fill="#1E293B", outline="#38BDF8", width=3)
                    dr.text((bx + 10, cy - 8), str(lbl)[:10], fill="#FBF8F0")
                    if idx < len(nodes) - 1:
                        dr.line([(bx + box_w, cy), (bx + gap, cy)], fill="#FACC15", width=3)
                px = pad + 50 + int(prog * (len(nodes) - 1) * gap)
                dr.ellipse([px - 9, cy - 9, px + 9, cy + 9], fill="#FACC15")
            else:
                dr.line([(pad + 30, cy), (width - pad - 30, cy)], fill="#475569", width=2)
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

            dr.text((pad + 36, pad + 32), f"MANIM [{scene_type.upper()}] // {title[:42]}", fill="#38BDF8")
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
    scene_type: str = "equation",
    data: dict[str, Any] | None = None,
) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    if has_manim():
        with tempfile.TemporaryDirectory(prefix=f"manim_{beat_id}_") as td:
            td_p = Path(td)
            py_file = td_p / "scene.py"
            py_file.write_text(
                _build_manim_script(title, equation, dur_sec, scene_type=scene_type, data=data, width=width, height=height),
                encoding="utf-8",
            )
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

    print(f"[manim_runner] PREVIEW FALLBACK (manim CLI absent): scene_type={scene_type}", file=sys.stderr)
    _fallback_diagram_mp4(title, equation, out_mp4, dur_sec, width, height, fps, scene_type=scene_type, data=data)
    return out_mp4


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Render Manim CE math/physics/chart beat clip.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--beat-id", default="b001")
    p.add_argument("--title", default="MATH ENGINE")
    p.add_argument("--equation", default="E = h * c / lambda")
    p.add_argument("--scene-type", choices=SCENE_TYPES, default="equation")
    p.add_argument("--data-json", default="", help="Optional JSON payload for curve/bar_chart/flow_diagram/number_line")
    p.add_argument("--duration", type=float, default=3.5)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--out", type=Path, default=Path("manim_out.mp4"))
    args = p.parse_args(argv)

    if args.probe:
        print(f"manim_cli={has_manim()} templates={','.join(SCENE_TYPES)}")
        return 0

    data = json.loads(args.data_json) if args.data_json.strip() else None
    out = render_manim_beat(
        beat_id=args.beat_id,
        title=args.title,
        equation=args.equation,
        out_mp4=args.out,
        dur_sec=args.duration,
        width=args.width,
        height=args.height,
        fps=args.fps,
        scene_type=args.scene_type,
        data=data,
    )
    digest = hashlib.sha256(out.read_bytes()).hexdigest()[:12]
    print(f"MANIM READY -> {out} ({digest}, template={args.scene_type})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
