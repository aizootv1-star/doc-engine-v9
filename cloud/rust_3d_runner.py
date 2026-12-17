#!/usr/bin/env python3
"""Rust Zero-Bloat 3D Toolchain Wrapper (`sculta` / `hullyeah` / `bonedry` / `jolteon`).

Runs strictly headless on GitHub Actions x64 or Colab GPU without Blender:
  - `sculta`: Sculptural GLB hero props (standalone GPL-3.0 binary call only)
  - `hullyeah`: Hull/mechanical geometry helper
  - `bonedry`: Auto-rigged GLB skeletons (MIT)
  - `jolteon`: Vulkan wireframe / raster sprite preview (MIT)
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


TOOLS = ("sculta", "hullyeah", "bonedry", "jolteon")


def probe_rust_3d_tools() -> dict[str, bool]:
    return {tool: shutil.which(tool) is not None for tool in TOOLS}


def run_rust_tool(tool: str, args_list: list[str], out_path: Path | None = None) -> int:
    if tool not in TOOLS:
        raise ValueError(f"Unsupported Rust 3D tool '{tool}' (expected {TOOLS})")
    bin_path = shutil.which(tool)
    if not bin_path:
        raise FileNotFoundError(f"'{tool}' binary not installed on runner PATH")
    cmd = [bin_path, *args_list]
    subprocess.run(cmd, check=True)
    if out_path is not None and not out_path.exists():
        raise RuntimeError(f"{tool} completed without creating {out_path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Rust 3D Toolchain Probe & Runner (V9).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--tool", choices=TOOLS, default="sculta")
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("tool_args", nargs="*")
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_rust_3d_tools(), indent=2))
        return 0

    return run_rust_tool(args.tool, args.tool_args, out_path=args.out)


if __name__ == "__main__":
    sys.exit(main())
