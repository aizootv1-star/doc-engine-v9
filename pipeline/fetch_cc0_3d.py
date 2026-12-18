#!/usr/bin/env python3
"""
Fetches verified CC0 / MIT 3D & PBR assets into `assets/textures/` and `assets/3d/`:
  - Poly Haven CC0 Studio HDRI (`studio_small_09_1k.hdr`)
  - Poly Haven CC0 1K PBR sets (`wood_cabinet_worn_long`, `metal_plate`, `concrete_floor_worn_001`)
  - MIT / CC0 Rigged 3D Human GLBs (`Soldier.glb`, `Xbot.glb` from mrdoob/three.js)

Zero extra pip packages required (uses stdlib urllib.request + json).
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = PROJECT_ROOT / "assets" / "textures"
MODELS_DIR = PROJECT_ROOT / "assets" / "3d"

POLYHAVEN_HDRIS = {
    "studio_small_09_1k.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr",
}

POLYHAVEN_PBR_SETS = (
    "wood_cabinet_worn_long",
    "metal_plate",
    "concrete_floor_worn_001",
)

RIGGED_HUMAN_GLBS = {
    "soldier_rigged.glb": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb",
    "xbot_rigged.glb": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb",
}


def download_file(url: str, dest: Path, force: bool = False) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 1024 and not force:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": "doc-engine-v9-cc0-fetcher/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    dest.write_bytes(data)
    return dest


def fetch_polyhaven_pbr(slug: str, out_dir: Path, force: bool = False) -> list[Path]:
    api_url = f"https://api.polyhaven.com/files/{slug}"
    req = urllib.request.Request(api_url, headers={"User-Agent": "doc-engine-v9-cc0-fetcher/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        meta = json.loads(resp.read().decode("utf-8"))

    saved: list[Path] = []
    for map_key, file_tag in (("Diffuse", "diff"), ("Rough", "rough"), ("nor_gl", "nor_gl")):
        url = meta.get(map_key, {}).get("1k", {}).get("jpg", {}).get("url")
        if url:
            out = out_dir / slug / f"{slug}_{file_tag}_1k.jpg"
            download_file(url, out, force=force)
            saved.append(out)
    return saved


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Fetch CC0 Poly Haven HDRI/PBR + MIT rigged GLBs.")
    p.add_argument("--force", action="store_true")
    args = p.parse_args(argv)

    for fname, url in POLYHAVEN_HDRIS.items():
        out = download_file(url, TEX_DIR / fname, force=args.force)
        print(f"HDRI READY: {out} ({out.stat().st_size} bytes)")

    for slug in POLYHAVEN_PBR_SETS:
        files = fetch_polyhaven_pbr(slug, TEX_DIR, force=args.force)
        print(f"PBR SET READY ({slug}): {[f.name for f in files]}")

    for fname, url in RIGGED_HUMAN_GLBS.items():
        out = download_file(url, MODELS_DIR / fname, force=args.force)
        head = out.read_bytes()[:4]
        if head != b"glTF":
            raise RuntimeError(f"Invalid GLB header in {out}: {head!r}")
        print(f"RIGGED GLB READY: {out} ({out.stat().st_size} bytes)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
