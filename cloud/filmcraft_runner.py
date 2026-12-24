#!/usr/bin/env python3
"""Cloud-Only Headless FilmCraft v0.21.1 (Rust NLE Editor CLI) Wrapper.

Apache-2.0 / MIT `storytold/filmcraft` ships glibc Linux x86_64/aarch64 tarballs
and runs strictly on Linux Cloud (`github_cpu` / Colab / desktop), NOT bare Android
Termux (Bionic libc).

Matches verified real `filmcraft-cli` commands from `apps/filmcraft-cli/src/main.rs`:
  - exec <id> [key=value | '<json>']
  - run <script.jsonl> [--keep-going]
  - export <out> [--preset name] [--format f] [--scale K] [--start S --end S] [--gpu-rendering auto|off]
  - render --seconds S --out f.png [--scale K]
  - mcp [--headless]

NOTE: FilmCraft is early alpha; use alongside rock-solid FFmpeg 9.1 / Remotion spine.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


def probe_filmcraft() -> dict[str, Any]:
    cli = shutil.which("filmcraft-cli")
    ver = ""
    if cli:
        try:
            r = subprocess.run([cli, "--version"], capture_output=True, text=True, timeout=5)
            ver = (r.stdout or r.stderr).strip()
        except Exception:
            ver = "unknown"
    return {
        "available": cli is not None,
        "bin": cli or "",
        "version": ver,
        "alpha_warning": "FilmCraft is early alpha; keep FFmpeg 9.1 / mux_limiter_v9.sh as primary export spine.",
    }


def _require_cli() -> str:
    cli = shutil.which("filmcraft-cli")
    if not cli:
        raise FileNotFoundError(
            "filmcraft-cli not installed (use glibc Linux x86_64/aarch64 Cloud/Colab release tarball, not bare Termux)."
        )
    return cli


def build_export_cmd(
    project_path: Path,
    out_path: Path,
    preset: str | None = None,
    fmt: str | None = None,
    scale: float | None = None,
    start_s: float | None = None,
    end_s: float | None = None,
    gpu_rendering: str = "auto",
) -> list[str]:
    if gpu_rendering not in ("auto", "off"):
        raise ValueError("gpu_rendering must be 'auto' or 'off'")
    cmd = ["filmcraft-cli", "--project", str(project_path), "export", str(out_path)]
    if preset:
        cmd += ["--preset", preset]
    if fmt:
        cmd += ["--format", fmt]
    if scale is not None:
        cmd += ["--scale", str(scale)]
    if start_s is not None:
        cmd += ["--start", str(start_s)]
    if end_s is not None:
        cmd += ["--end", str(end_s)]
    cmd += ["--gpu-rendering", gpu_rendering]
    return cmd


def build_run_jsonl_cmd(
    project_path: Path,
    script_jsonl: Path,
    save: bool = True,
    keep_going: bool = False,
) -> list[str]:
    cmd = ["filmcraft-cli", "--project", str(project_path), "run", str(script_jsonl)]
    if keep_going:
        cmd.append("--keep-going")
    if save:
        cmd.append("--save")
    return cmd


def build_render_frame_cmd(
    project_path: Path,
    seconds: float,
    out_png: Path,
    scale: float = 1.0,
) -> list[str]:
    return [
        "filmcraft-cli", "--project", str(project_path),
        "render", "--seconds", str(seconds), "--out", str(out_png), "--scale", str(scale),
    ]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="FilmCraft v0.21.1 Rust NLE Probe/Runner.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--project", type=Path, default=None)
    p.add_argument("--script", type=Path, default=None, help="Batch JSONL command script")
    p.add_argument("--export", type=Path, default=None)
    p.add_argument("--preset", default=None)
    p.add_argument("--format", default=None)
    p.add_argument("--scale", type=float, default=None)
    p.add_argument("--start", type=float, default=None)
    p.add_argument("--end", type=float, default=None)
    p.add_argument("--gpu-rendering", choices=["auto", "off"], default="auto")
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_filmcraft(), indent=2))
        return 0

    cli = _require_cli()
    if not args.project:
        raise ValueError("--project required")
    if args.script:
        cmd = build_run_jsonl_cmd(args.project, args.script)
    elif args.export:
        args.export.parent.mkdir(parents=True, exist_ok=True)
        cmd = build_export_cmd(
            args.project, args.export, preset=args.preset, fmt=args.format,
            scale=args.scale, start_s=args.start, end_s=args.end, gpu_rendering=args.gpu_rendering,
        )
    else:
        raise ValueError("Provide --script or --export")
    cmd[0] = cli
    subprocess.run(cmd, check=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
