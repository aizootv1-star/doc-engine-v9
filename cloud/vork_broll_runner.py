#!/usr/bin/env python3
"""Optional `voyager-so/vork` v0.9.2 GPU 3D/VFX Runner & Vulkan Preflight for Kaggle & Colab T4.

Downloads & caches `vork-0.9.2-linux-x64.tar.xz` (no Rust compile needed on x86-64 Linux),
verifies NVIDIA Vulkan ray-query ICD support (`--probe`), runs `vork check` + `vork ask`
screen-bounds audit, and renders `std/final` or `std/path` MP4/MOV B-roll plates.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

VORK_VERSION = "0.9.2"
VORK_RELEASE_URL = (
    f"https://github.com/voyager-so/vork/releases/download/v{VORK_VERSION}/"
    f"vork-{VORK_VERSION}-linux-x64.tar.xz"
)


def find_vork_binary(cache_root: Path) -> Path | None:
    on_path = shutil.which("vork")
    if on_path:
        return Path(on_path)
    for cand in (
        cache_root / "vork" / "bin" / "vork",
        cache_root / "vork" / "vork",
        Path.home() / ".local" / "bin" / "vork",
    ):
        if cand.is_file() and os.access(cand, os.X_OK):
            return cand
    return None


def ensure_vork_installed(cache_root: Path) -> Path:
    existing = find_vork_binary(cache_root)
    if existing:
        return existing
    if platform.system().lower() != "linux" or platform.machine().lower() not in ("x86_64", "amd64"):
        raise RuntimeError(f"vork prebuilt binary requires Linux x86_64 (got {platform.system()} {platform.machine()})")

    install_dir = cache_root / "vork"
    install_dir.mkdir(parents=True, exist_ok=True)
    archive = cache_root / f"vork-{VORK_VERSION}-linux-x64.tar.xz"
    if not archive.exists():
        print(f"[VORK] Downloading {VORK_RELEASE_URL} -> {archive}", flush=True)
        urllib.request.urlretrieve(VORK_RELEASE_URL, archive)
    subprocess.run(["tar", "-xJf", str(archive), "-C", str(install_dir), "--strip-components=1"], check=True)
    found = find_vork_binary(cache_root)
    if not found:
        # Handle archives that extract bin directly or nested
        for p in install_dir.rglob("vork"):
            if p.is_file() and os.access(p, os.X_OK):
                return p
        raise FileNotFoundError(f"vork binary not found after extracting to {install_dir}")
    return found


def probe_vork_vulkan(cache_root: Path, install_if_missing: bool = False) -> dict[str, Any]:
    """Check whether Linux x86_64 host has NVIDIA Vulkan ICD + working `vork setup --skip-warmup`."""
    icd_candidates = [
        Path("/usr/share/vulkan/icd.d/nvidia_icd.json"),
        Path("/etc/vulkan/icd.d/nvidia_icd.json"),
        Path("/usr/share/vulkan/icd.d/nvidia_icd.x86_64.json"),
    ]
    icd_found = [str(p) for p in icd_candidates if p.exists()]
    vork_bin = find_vork_binary(cache_root)
    if not vork_bin and install_if_missing:
        try:
            vork_bin = ensure_vork_installed(cache_root)
        except Exception as exc:
            return {"available": False, "icd": icd_found, "reason": f"install failed: {exc}"}

    if not vork_bin:
        return {"available": False, "icd": icd_found, "reason": "vork binary not installed"}
    if not icd_found:
        return {"available": False, "icd": [], "vork": str(vork_bin), "reason": "NVIDIA Vulkan ICD missing in container"}

    res = subprocess.run(
        [str(vork_bin), "setup", "--skip-warmup"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if res.returncode != 0:
        return {
            "available": False,
            "icd": icd_found,
            "vork": str(vork_bin),
            "reason": (res.stderr or res.stdout).strip()[-400:],
        }
    return {"available": True, "icd": icd_found, "vork": str(vork_bin), "setup_out": res.stdout.strip()[-300:]}


def build_default_hero_scene(seconds: float = 4.0, fps: int = 30, width: int = 1920, height: int = 1080) -> dict[str, Any]:
    """Generate a deterministic `vork` v2 spectral-glass + metallic monolith hero scene."""
    return {
        "version": 2,
        "render": {
            "resolution": [width, height],
            "fps": fps,
            "duration": seconds,
            "camera": "CAM_Hero",
        },
        "geometry": {
            "floor": {"std": "grid", "width": 24, "depth": 24, "subdivisions_x": 2, "subdivisions_z": 2},
            "monolith": {"std": "box", "width": 1.1, "height": 2.2, "depth": 0.45, "bevel": 0.03},
            "prism": {"std": "torus", "major_radius": 0.65, "minor_radius": 0.14},
        },
        "materials": {
            "MAT_Stage": {"base_color": [0.05, 0.055, 0.07], "specular_roughness": 0.35},
            "MAT_Alloy": {"base_color": [0.85, 0.56, 0.18], "base_metalness": 0.92, "specular_roughness": 0.22},
            "MAT_Glass": {
                "base_color": [0.95, 0.98, 1.0],
                "transmission_weight": 0.95,
                "transmission_depth": 0.4,
                "transmission_color": [0.75, 0.92, 1.0],
                "specular_roughness": 0.04,
            },
        },
        "nodes": [
            {"name": "SM_Floor", "type": "mesh", "geometry": "floor", "materials": ["MAT_Stage"]},
            {"name": "SM_Monolith", "type": "mesh", "geometry": "monolith", "materials": ["MAT_Alloy"], "translation": [0, 1.1, 0]},
            {"name": "SM_Prism", "type": "mesh", "geometry": "prism", "materials": ["MAT_Glass"], "translation": [0, 1.35, 0.45]},
            {"name": "LGT_Key", "type": "light", "light_type": "area", "energy": 320, "color": [1.0, 0.92, 0.80], "translation": [3.5, 4.0, 3.8]},
            {"name": "LGT_Rim", "type": "light", "light_type": "area", "energy": 260, "color": [0.35, 0.80, 1.0], "translation": [-3.6, 2.8, -3.2]},
            {"name": "CAM_Hero", "type": "camera", "lens": 38, "translation": [2.8, 1.8, 4.2]},
        ],
        "animation": [
            {
                "tracks": [
                    {
                        "path": ["nodes", "CAM_Hero", "translation"],
                        "interpolation": "CUBICSPLINE",
                        "keys": [[0.0, [2.8, 1.8, 4.2]], [seconds, [1.8, 2.1, 3.6]]],
                    },
                    {
                        "path": ["nodes", "SM_Prism", "rotation"],
                        "keys": [[0.0, [0, 0, 0, 1]], [seconds, [0, 0.7071, 0, 0.7071]]],
                    },
                ]
            }
        ],
    }


def render_vork_scene(
    scene_json: Path,
    out_media: Path,
    cache_root: Path,
    profile: str = "std/final",
    samples: int = 8,
) -> dict[str, Any]:
    vork_bin = ensure_vork_installed(cache_root)
    subprocess.run([str(vork_bin), "check", str(scene_json)], check=True)
    # Ask screen bounds of first hero mesh node in scene (`vork ask` guardrail — never hardcode SM_Monolith)
    hero_node = "SM_Monolith"
    try:
        sc_data = json.loads(scene_json.read_text(encoding="utf-8"))
        nodes = sc_data.get("nodes") or []
        first_mesh = next((n.get("name") for n in nodes if isinstance(n, dict) and n.get("type") == "mesh" and n.get("name")), None)
        if first_mesh:
            hero_node = str(first_mesh)
    except Exception:
        pass
    ask_q = json.dumps([{"node": hero_node, "read": "screen", "at": 0.0}])
    ask_res = subprocess.run([str(vork_bin), "ask", str(scene_json), "-"], input=ask_q, text=True, capture_output=True)
    out_media.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            str(vork_bin),
            "render",
            str(scene_json),
            "--out",
            str(out_media),
            "--profile",
            profile,
            "--set",
            f"samples={samples}",
            "--set",
            "denoise=true",
        ],
        check=True,
    )
    return {
        "out": str(out_media),
        "profile": profile,
        "ask_monolith": ask_res.stdout.strip() if ask_res.returncode == 0 else ask_res.stderr.strip(),
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Run vork v0.9.2 Vulkan probe or 3D/VFX B-Roll render.")
    p.add_argument("--probe", action="store_true", help="Probe Linux x64 NVIDIA Vulkan ICD + vork readiness.")
    p.add_argument("--install", action="store_true", help="Allow downloading vork-0.9.2-linux-x64.tar.xz if missing.")
    p.add_argument("--cache-dir", type=Path, default=Path(os.environ.get("V9_CACHE_DIR", "/tmp/v9_cache")))
    p.add_argument("--scene", type=Path, default=None, help="Existing vork scene.json (optional).")
    p.add_argument("--out", type=Path, default=None, help="Output .mp4 or .mov path.")
    p.add_argument("--profile", default="std/final", choices=["std/previs", "std/final", "std/path"])
    p.add_argument("--samples", type=int, default=8)
    args = p.parse_args(argv)

    if args.probe:
        info = probe_vork_vulkan(args.cache_dir, install_if_missing=args.install)
        print(json.dumps(info, indent=2))
        return 0 if info["available"] else 1

    if not args.out:
        raise SystemExit("Pass --probe or --out <file.mp4>")

    scene_path = args.scene
    if not scene_path:
        scene_path = args.out.parent / "vork_hero_scene.json"
        scene_path.parent.mkdir(parents=True, exist_ok=True)
        scene_path.write_text(json.dumps(build_default_hero_scene(), indent=2), encoding="utf-8")

    res = render_vork_scene(scene_path, args.out, args.cache_dir, profile=args.profile, samples=args.samples)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
