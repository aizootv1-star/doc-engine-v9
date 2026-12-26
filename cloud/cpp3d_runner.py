#!/usr/bin/env python3
"""Headless C++20 3D Styles Runner (`petergpt/cpp-3d-styles`, Pure CPU — Zero GPU Quota).

Queries the lightweight 2 MiB SQLite index (`styles.py`), extracts any of the 630 recipes
(or compiles custom standalone C++20 `.cpp` ray/optics generators), renders via `c++ -std=c++20 -O3 -pthread`,
and outputs a Remotion-ready H.264 MP4 clip cropped/scaled to exact beat dimensions & duration.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any


def resolve_cpp3d_root(override: Path | None = None) -> Path | None:
    if override and override.exists():
        return override
    env_root = os.environ.get("CPP3D_ROOT", "").strip()
    if env_root and Path(env_root).exists():
        return Path(env_root)
    default = Path.home() / ".cache" / "petergpt" / "cpp-3d-styles"
    return default if default.exists() else None


def find_styles_py(repo_root: Path) -> Path | None:
    cand = repo_root / "skills" / "code-to-video-cpp" / "scripts" / "styles.py"
    if cand.is_file():
        return cand
    alt = repo_root / "styles.py"
    return alt if alt.is_file() else None


def probe_cpp3d(repo_root: Path | None = None) -> dict[str, Any]:
    root = resolve_cpp3d_root(repo_root)
    compiler = shutil.which("c++") or shutil.which("clang++") or shutil.which("g++")
    ffmpeg = shutil.which("ffmpeg")
    styles_py = find_styles_py(root) if root else None
    sqlite_ok = bool(root and (root / "skills" / "code-to-video-cpp" / "library" / "index.sqlite").is_file())
    available = bool(root and compiler and ffmpeg and styles_py and sqlite_ok)
    reason = "ready" if available else "missing " + ", ".join(
        k
        for k, ok in (
            ("repo_cache", bool(root)),
            ("c++20_compiler", bool(compiler)),
            ("ffmpeg", bool(ffmpeg)),
            ("styles.py", bool(styles_py)),
            ("index.sqlite", sqlite_ok),
        )
        if not ok
    )
    return {
        "available": available,
        "repo_root": str(root) if root else None,
        "compiler": compiler,
        "ffmpeg": ffmpeg,
        "sqlite_index": sqlite_ok,
        "reason": reason,
    }


def search_cpp3d_styles(query: str, repo_root: Path | None = None) -> list[dict[str, str]]:
    """Query the 2 MiB SQLite index cleanly (~0 context bloat) and return matching style IDs."""
    root = resolve_cpp3d_root(repo_root)
    if not root:
        return []
    styles_py = find_styles_py(root)
    if not styles_py:
        return []
    res = subprocess.run(
        ["python3", str(styles_py), "find", query],
        cwd=str(root),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    matches: list[dict[str, str]] = []
    for ln in res.stdout.splitlines():
        m = re.match(r"^#(\d+)\s+(.+)$", ln.strip())
        if m:
            matches.append({"id": m.group(1), "summary": m.group(2)})
    return matches


def _probe_duration(src_mp4: Path) -> float:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src_mp4)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        return float(res.stdout.strip())
    except ValueError:
        return 0.0


def _conform_clip(src_mp4: Path, out_mp4: Path, width: int, height: int, fps: int, seconds: float) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    src_dur = _probe_duration(src_mp4)
    if src_dur > 0 and src_dur + 0.6 < seconds:
        raise RuntimeError(
            f"cpp-3d clip duration {src_dur:.2f}s is shorter than requested {seconds:.2f}s (refusing silent -stream_loop -1)"
        )
    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},fps={fps},format=yuv420p"
    )
    if src_dur > 0 and src_dur < seconds:
        vf += f",tpad=stop_mode=clone:stop_duration={seconds - src_dur + 0.05:.3f}"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(src_mp4),
            "-t",
            f"{seconds:.3f}",
            "-vf",
            vf,
            "-an",
            "-c:v",
            "libx264",
            "-crf",
            "14",
            "-preset",
            "fast",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ],
        check=True,
    )


def render_cpp3d_shot(
    out_mp4: Path,
    style_id: str | None = None,
    cpp_file: Path | None = None,
    seconds: float = 4.5,
    fps: int = 30,
    width: int = 1920,
    height: int = 1080,
    repo_root: Path | None = None,
    cache_dir: Path | None = None,
) -> dict[str, Any]:
    """Build & render a C++20 3D style study (`style_id`) or standalone PPM-piping `.cpp` into MP4."""
    probe = probe_cpp3d(repo_root)
    if not probe["available"]:
        raise RuntimeError(f"cpp-3d-styles runner unavailable: {probe['reason']}")
    root = Path(probe["repo_root"])
    compiler = str(probe["compiler"])
    styles_py = find_styles_py(root)
    assert styles_py is not None

    sig_src = json.dumps(
        {
            "style_id": style_id or "",
            "cpp": cpp_file.read_text(encoding="utf-8", errors="ignore") if (cpp_file and cpp_file.exists()) else "",
            "seconds": round(seconds, 2),
            "fps": fps,
            "width": width,
            "height": height,
        },
        sort_keys=True,
    )
    sig = hashlib.sha256(sig_src.encode("utf-8")).hexdigest()[:16]
    if cache_dir:
        cached = cache_dir / "cpp3d_shots" / f"cpp3d_{sig}.mp4"
        if cached.is_file() and cached.stat().st_size > 4096:
            out_mp4.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(cached, out_mp4)
            return {"ok": True, "cached": True, "out": str(out_mp4)}

    with tempfile.TemporaryDirectory(prefix="v9_cpp3d_") as td:
        tdir = Path(td)
        raw_mp4 = tdir / "raw_cpp3d.mp4"
        sid = str(style_id or "503").lstrip("#")
        if (cpp_file is None or not cpp_file.is_file()) and style_id:
            ex_cand = root / "examples" / sid / "main.cpp"
            if ex_cand.is_file():
                cpp_file = ex_cand
        if cpp_file and cpp_file.is_file():
            bin_path = tdir / "shot_bin"
            hdr_dir = Path(__file__).resolve().parent / "headers"
            subprocess.run([compiler, "-std=c++20", "-O3", "-march=native", "-pthread", f"-I{hdr_dir}", str(cpp_file), "-o", str(bin_path)], check=True)
            render_w = width if width % 16 == 0 else ((width // 16) + 1) * 16
            p_cpp = subprocess.Popen([str(bin_path), "all", str(render_w)], stdout=subprocess.PIPE)
            p_ff = subprocess.Popen(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-f",
                    "image2pipe",
                    "-framerate",
                    str(fps),
                    "-i",
                    "-",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-crf",
                    "14",
                    str(raw_mp4),
                ],
                stdin=p_cpp.stdout,
            )
            if p_cpp.stdout:
                p_cpp.stdout.close()
            rc_ff = p_ff.wait()
            rc_cpp = p_cpp.wait()
            if rc_cpp != 0 or rc_ff != 0:
                raise RuntimeError(f"Custom C++20 render failed (cpp={rc_cpp}, ffmpeg={rc_ff})")
        else:
            study_dir = tdir / f"study_{sid}"
            subprocess.run(["python3", str(styles_py), "extract", sid, str(study_dir)], cwd=str(root), check=True)
            subprocess.run(["bash", "run.sh"], cwd=str(study_dir), check=True)
            clips = sorted((study_dir / "clips").glob("*.mp4")) if (study_dir / "clips").exists() else []
            if not clips:
                clips = sorted(study_dir.rglob("*.mp4"))
            if not clips:
                raise FileNotFoundError(f"cpp-3d-styles extract '#{sid}' produced no MP4 clip")
            raw_mp4 = clips[0]

        _conform_clip(raw_mp4, out_mp4, width=width, height=height, fps=fps, seconds=seconds)

    if cache_dir and out_mp4.is_file():
        c_dir = cache_dir / "cpp3d_shots"
        c_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_mp4, c_dir / f"cpp3d_{sig}.mp4")

    return {"ok": True, "cached": False, "out": str(out_mp4)}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Pure-CPU C++20 3D style shot runner (petergpt/cpp-3d-styles).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--find", default=None, help="Search the 630-style SQLite catalog.")
    p.add_argument("--style-id", default=None, help="Numeric cpp-3d-styles ID (e.g. 503).")
    p.add_argument("--cpp-file", type=Path, default=None, help="Custom C++20 PPM-piping source file.")
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--seconds", type=float, default=4.5)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--repo-root", type=Path, default=None)
    p.add_argument("--cache-dir", type=Path, default=None)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_cpp3d(args.repo_root), indent=2))
        return 0
    if args.find:
        print(json.dumps(search_cpp3d_styles(args.find, args.repo_root), indent=2))
        return 0
    if args.out:
        res = render_cpp3d_shot(
            out_mp4=args.out,
            style_id=args.style_id,
            cpp_file=args.cpp_file,
            seconds=args.seconds,
            fps=args.fps,
            width=args.width,
            height=args.height,
            repo_root=args.repo_root,
            cache_dir=args.cache_dir,
        )
        print(json.dumps(res))
        return 0
    p.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
