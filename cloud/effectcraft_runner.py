#!/usr/bin/env python3
"""Cloud-Only Headless EffectCraft v0.27.0 (Rust After Effects CLI) Wrapper.

Apache-2.0 / MIT `storytold/effectcraft` ships glibc Linux x86_64/aarch64 tarballs
and runs strictly on Linux Cloud (`github_cpu` / Colab / desktop), NOT bare Android
Termux (Bionic libc).

Matches verified real `effectcraft-cli` commands from `apps/effectcraft-cli/src/main.rs`:
  - info / commands / exec / run / props / get / set [--expression E]
  - render-frame [--comp C] [--time S | --frame N] [--out F.png]
  - render [--comp C] --out FILE [--format F] [--start S] [--end S] [--fps N] [--allow-missing]
  - render --template T.ectemplate [--values V.json] --out FILE
  - mcp

NOTE: EffectCraft docs/gaps.md self-rates ~91% feature breadth / ~45% real-work readiness (alpha).
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

SUPPORTED_FORMATS = (
    "h264", "hevc", "av1", "prores", "webm",
    "png", "jpeg", "tiff", "exr", "tga", "gif", "wav", "aiff",
)


def probe_effectcraft() -> dict[str, Any]:
    cli = shutil.which("effectcraft-cli")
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
        "alpha_warning": "EffectCraft is alpha (~91% feature breadth, ~45% real-work ready per docs/gaps.md).",
    }


def _require_cli() -> str:
    cli = shutil.which("effectcraft-cli")
    if not cli:
        raise FileNotFoundError(
            "effectcraft-cli not installed (use glibc Linux x86_64/aarch64 Cloud/Colab release tarball, not bare Termux)."
        )
    return cli


def build_render_cmd(
    out_path: Path,
    project_json: Path | None = None,
    comp_name: str = "-",
    fmt: str = "h264",
    start_s: float | None = None,
    end_s: float | None = None,
    fps: float | None = None,
    template_path: Path | None = None,
    values_json: Path | None = None,
    gpu: bool = False,
    allow_missing: bool = False,
) -> list[str]:
    if fmt not in SUPPORTED_FORMATS:
        raise ValueError(f"Unsupported EffectCraft format '{fmt}'. Valid: {SUPPORTED_FORMATS}")
    cmd = ["effectcraft-cli", "render"]
    if template_path:
        cmd += ["--template", str(template_path)]
        if values_json:
            cmd += ["--values", str(values_json)]
    else:
        if not project_json:
            raise ValueError("Provide either project_json or template_path")
        cmd += ["--project", str(project_json), "--comp", comp_name]
    cmd += ["--out", str(out_path), "--format", fmt]
    if start_s is not None:
        cmd += ["--start", str(start_s)]
    if end_s is not None:
        cmd += ["--end", str(end_s)]
    if fps is not None:
        cmd += ["--fps", str(fps)]
    if gpu:
        cmd.append("--gpu")
    if allow_missing:
        cmd.append("--allow-missing")
    cmd.append("--json")
    return cmd


def render_effectcraft_comp(
    project_json: Path,
    comp_name: str,
    out_mp4: Path,
    fmt: str = "h264",
    start_s: float | None = None,
    end_s: float | None = None,
    fps: float | None = None,
    gpu: bool = False,
) -> Path:
    cli = _require_cli()
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = build_render_cmd(
        out_path=out_mp4, project_json=project_json, comp_name=comp_name,
        fmt=fmt, start_s=start_s, end_s=end_s, fps=fps, gpu=gpu,
    )
    cmd[0] = cli
    subprocess.run(cmd, check=True)
    return out_mp4


def render_effectcraft_template(
    template_path: Path,
    out_path: Path,
    values_json: Path | None = None,
    fmt: str = "h264",
) -> Path:
    cli = _require_cli()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = build_render_cmd(
        out_path=out_path, template_path=template_path, values_json=values_json, fmt=fmt,
    )
    cmd[0] = cli
    subprocess.run(cmd, check=True)
    return out_path


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="EffectCraft v0.27.0 Rust Compositor Probe/Runner.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--project", type=Path, default=None)
    p.add_argument("--template", type=Path, default=None)
    p.add_argument("--values", type=Path, default=None)
    p.add_argument("--comp", default="-")
    p.add_argument("--format", default="h264", choices=SUPPORTED_FORMATS)
    p.add_argument("--start", type=float, default=None)
    p.add_argument("--end", type=float, default=None)
    p.add_argument("--fps", type=float, default=None)
    p.add_argument("--gpu", action="store_true")
    p.add_argument("--out", type=Path, default=Path("effectcraft.mp4"))
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_effectcraft(), indent=2))
        return 0

    if args.template:
        out = render_effectcraft_template(args.template, args.out, args.values, fmt=args.format)
    elif args.project:
        out = render_effectcraft_comp(
            args.project, args.comp, args.out, fmt=args.format,
            start_s=args.start, end_s=args.end, fps=args.fps, gpu=args.gpu,
        )
    else:
        raise ValueError("Provide --probe, --project, or --template")
    print(f"EFFECTCRAFT READY -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
