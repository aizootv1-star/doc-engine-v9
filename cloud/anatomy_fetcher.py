#!/usr/bin/env python3
"""Anatomical 3D GLB Asset Fetcher (MIT @nirmitee/human-body CC BY 4.0 + optional Human-Organ3D).

Downloads verified 3D human anatomy `.glb` assets ONLY into cache / cloud working dirs
(never bloats local git `main`). Default source `hubmap-mit` provides commercially safe
BodyParts3D & HuBMAP CC BY 4.0 meshes; falls back to jsDelivr CDN `@nirmitee/human-body@0.2.0`
if git sparse-checkout yields zero `.glb` files.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

DEFAULT_CACHE = Path.home() / ".cache" / "anatomy_glb"
HUMAN_ORGAN3D_FILES = ("heart.glb", "lung.glb", "liver.glb", "kidney.glb", "stomach.glb", "divide_within_-_medical.glb")
JSDELIVR_HUBMAP_BASE = "https://cdn.jsdelivr.net/npm/@nirmitee/human-body@0.2.0/assets"
JSDELIVR_HUBMAP_FILES = (
    "male/skeleton.glb",
    "male/skin.glb",
    "male/muscles.glb",
    "male/organs.glb",
    "male/arteries.glb",
    "male/veins.glb",
    "female/skeleton.glb",
)


def probe_anatomy_cache(cache_dir: Path = DEFAULT_CACHE) -> dict[str, object]:
    hubmap_dir = cache_dir / "human-body"
    organ_dir = cache_dir / "Human-Organ3D"
    return {
        "hubmap_mit_ready": hubmap_dir.is_dir() and any(hubmap_dir.rglob("*.glb")),
        "human_organ3d_ready": organ_dir.is_dir() and any(organ_dir.glob("*.glb")),
        "cache_dir": str(cache_dir),
    }


def _download_jsdelivr_fallback(dest: Path) -> int:
    fetched = 0
    for rel in JSDELIVR_HUBMAP_FILES:
        target = dest / "assets" / rel
        if target.is_file() and target.stat().st_size > 1024:
            fetched += 1
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        url = f"{JSDELIVR_HUBMAP_BASE}/{rel}"
        try:
            urllib.request.urlretrieve(url, target)
            if target.is_file() and target.stat().st_size > 1024:
                fetched += 1
        except Exception as exc:
            print(f"[ANATOMY] jsDelivr fetch skipped for {rel}: {exc}", file=sys.stderr)
    return fetched


def fetch_anatomy_source(source: str, out_dir: Path = DEFAULT_CACHE) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    if source == "hubmap-mit":
        dest = out_dir / "human-body"
        if not (dest / ".git").is_dir():
            try:
                subprocess.run(
                    [
                        "git",
                        "clone",
                        "--depth=1",
                        "--filter=blob:limit=25m",
                        "--no-checkout",
                        "https://github.com/Nirmitee-tech/human-autonomy.git",
                        str(dest),
                    ],
                    check=True,
                )
                subprocess.run(["git", "-C", str(dest), "sparse-checkout", "init", "--cone"], check=True)
                subprocess.run(["git", "-C", str(dest), "sparse-checkout", "set", "packages/human-body/assets", "packages/human-body/ATTRIBUTION.md"], check=True)
                subprocess.run(["git", "-C", str(dest), "checkout"], check=True)
            except Exception as exc:
                print(f"[ANATOMY] git sparse-checkout failed ({exc}); trying jsDelivr fallback", file=sys.stderr)
        if not any(dest.rglob("*.glb")):
            n = _download_jsdelivr_fallback(dest)
            if n == 0:
                raise RuntimeError("Failed to fetch any CC BY 4.0 anatomy GLB via git or jsDelivr @nirmitee/human-body@0.2.0")
            print(f"[ANATOMY] Downloaded {n} GLBs via jsDelivr @nirmitee/human-body@0.2.0 fallback.")
        print("ATTRIBUTION (CC BY 4.0): BodyParts3D (DBCLS) & HuBMAP Human Reference Atlas.")
        return dest

    if source == "codepawl-ct":
        dest = out_dir / "codepawl-ct"
        dest.mkdir(parents=True, exist_ok=True)
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
        from asset_harvester_v9 import fetch_codepawl_glb, search_codepawl_glbs  # type: ignore

        found = search_codepawl_glbs("ct-anatomy-glb", query="", limit=30)
        for item in found.get("items") or []:
            fetch_codepawl_glb("ct-anatomy-glb", item["repoPath"], out_dir=out_dir)
        print("ATTRIBUTION (CC BY 4.0): TotalSegmentator v2.0.1 (Wasserthal et al.) via codepawl/ct-anatomy-glb. Not for clinical diagnosis.")
        return dest

    if source == "human-organ3d":
        dest = out_dir / "Human-Organ3D"
        if not (dest / ".git").is_dir():
            subprocess.run(
                ["git", "clone", "--depth=1", "https://github.com/yihalem123/Human-Organ3D.git", str(dest)],
                check=True,
            )
        print(
            "NOTICE: yihalem123/Human-Organ3D has no root LICENSE file and contains Sketchfab-tagged GLBs. "
            "Verify rights before commercial monetization; prefer `--source hubmap-mit` for cleared CC BY 4.0 meshes."
        )
        return dest

    raise ValueError(f"Unknown anatomy source: {source}")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Cloud/Cache Anatomical 3D GLB Fetcher.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--source", choices=("hubmap-mit", "codepawl-ct", "human-organ3d"), default="hubmap-mit")
    p.add_argument("--out-dir", type=Path, default=DEFAULT_CACHE)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_anatomy_cache(args.out_dir), indent=2))
        return 0

    dest = fetch_anatomy_source(args.source, out_dir=args.out_dir)
    print(f"ANATOMY GLB CACHE -> {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
