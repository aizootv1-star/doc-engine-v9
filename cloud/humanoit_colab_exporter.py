#!/usr/bin/env python3
"""Colab Linux x86_64 Humanoit Runner (`azakhary/humanoit`).

Provides a repeatable setup & status probe on Colab/Linux x86_64 (where glibc >= 2.27
and Node 22+ satisfy Humanoit's requirements, unlike Termux Android Bionic).
Respects Humanoit's licensing rules: NEVER bypasses Unreal Engine EULA downloads;
runs `test:public`, `packages:check`, and Playwright headless export when a local
authorized Humanoit pack is mounted via `HUMANOIT_EPIC_ROOT` or `~/Humanoit`.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

HUMANOIT_REPO = "https://github.com/azakhary/humanoit.git"
DEFAULT_COLAB_DIR = Path("/content/humanoit")


def probe_humanoit_env(repo_dir: Path = DEFAULT_COLAB_DIR) -> dict[str, Any]:
    has_repo = (repo_dir / "package.json").is_file()
    has_nm = (repo_dir / "node_modules").is_dir()
    pack_root = os.environ.get("HUMANOIT_EPIC_ROOT") or str(Path.home() / "Humanoit")
    pack_ready = False
    pack_log = ""
    if has_repo and has_nm:
        proc = subprocess.run(
            ["npm", "run", "packages:check"],
            check=False,
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
        )
        pack_ready = proc.returncode == 0
        pack_log = (proc.stdout + proc.stderr).strip()[:600]
    return {
        "repoPresent": has_repo,
        "depsInstalled": has_nm,
        "packRoot": pack_root,
        "characterPackReady": pack_ready,
        "packCheckSummary": pack_log,
    }


def ensure_humanoit_checkout(repo_dir: Path = DEFAULT_COLAB_DIR) -> None:
    if not (repo_dir / "package.json").is_file():
        subprocess.run(["git", "clone", "--depth=1", HUMANOIT_REPO, str(repo_dir)], check=True)
    if not (repo_dir / "node_modules").is_dir():
        subprocess.run(["npm", "ci", "--ignore-scripts"], cwd=str(repo_dir), check=True)


def run_public_verification(repo_dir: Path = DEFAULT_COLAB_DIR) -> dict[str, Any]:
    ensure_humanoit_checkout(repo_dir)
    proc = subprocess.run(
        ["npm", "run", "test:public"],
        check=False,
        cwd=str(repo_dir),
        capture_output=True,
        text=True,
    )
    return {
        "ok": proc.returncode == 0,
        "exitCode": proc.returncode,
        "tail": "\n".join((proc.stdout + proc.stderr).splitlines()[-20:]),
    }


def run_headless_export(repo_dir: Path = DEFAULT_COLAB_DIR, profile: str = "asian", res: int = 1024) -> dict[str, Any]:
    """Run Humanoit Playwright GLB export ONLY when authorized character packs are present."""
    status = probe_humanoit_env(repo_dir)
    if not status["characterPackReady"]:
        return {
            "ok": False,
            "reason": (
                "Character packs missing in ~/Humanoit or HUMANOIT_EPIC_ROOT. "
                "Humanoit UE 5.9 base character requires interactive user terms review & Download "
                "or importing an authorized local pack (`npm run packages:import <pack>`)."
            ),
            "status": status,
        }
    env = {**os.environ, "PROFILES": profile, "RES": str(res)}
    proc = subprocess.run(["npm", "run", "test:export"], check=False, cwd=str(repo_dir), env=env, capture_output=True, text=True)
    return {
        "ok": proc.returncode == 0,
        "exitCode": proc.returncode,
        "exportDir": str(repo_dir / "output" / "qa" / "export"),
        "tail": "\n".join((proc.stdout + proc.stderr).splitlines()[-20:]),
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Colab Linux x86_64 Humanoit Bridge.")
    p.add_argument("--dir", type=Path, default=DEFAULT_COLAB_DIR)
    p.add_argument("--probe", action="store_true")
    p.add_argument("--test-public", action="store_true")
    p.add_argument("--export-glb", action="store_true")
    p.add_argument("--profile", default="asian")
    p.add_argument("--res", type=int, default=1024)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_humanoit_env(args.dir), indent=2))
        return 0
    if args.test_public:
        res = run_public_verification(args.dir)
        print(json.dumps(res, indent=2))
        return 0 if res["ok"] else 1
    if args.export_glb:
        res = run_headless_export(args.dir, profile=args.profile, res=args.res)
        print(json.dumps(res, indent=2))
        return 0 if res["ok"] else 1

    p.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
