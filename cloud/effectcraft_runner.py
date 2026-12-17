#!/usr/bin/env python3
"""Cloud-Only Headless EffectCraft (Rust After Effects CLI) Wrapper.

Apache-2.0 `storytold/effectcraft` requires Rust 2024 edition / Linux x64, so it runs
strictly on Cloud x64 (`github_cpu` or Colab), never compiled locally on ARM64 Termux.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


def probe_effectcraft() -> dict[str, object]:
    cli = shutil.which("effectcraft-cli")
    return {"available": cli is not None, "bin": cli or ""}


def render_effectcraft_comp(project_json: Path, comp_name: str, out_mp4: Path) -> Path:
    cli = shutil.which("effectcraft-cli")
    if not cli:
        raise FileNotFoundError("effectcraft-cli is not installed on this runner (install on Linux x64 cloud only).")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([cli, "render", "--project", str(project_json), "--comp", comp_name, "--out", str(out_mp4)], check=True)
    return out_mp4


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="EffectCraft Rust Compositor Probe/Runner.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--project", type=Path, default=None)
    p.add_argument("--comp", default="Main")
    p.add_argument("--out", type=Path, default=Path("effectcraft.mp4"))
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_effectcraft(), indent=2))
        return 0

    if not args.project:
        raise ValueError("--project required")
    render_effectcraft_comp(args.project, args.comp, args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
