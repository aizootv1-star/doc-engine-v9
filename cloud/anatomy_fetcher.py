#!/usr/bin/env python3
"""Anatomical 3D GLB Asset Fetcher (Primary: codepawl-ct TotalSegmentator v2.0.1 CC BY 4.0).

Downloads verified real hospital CT-scan 3D human anatomy `.glb` assets ONLY into cache / cloud
working dirs (never bloats local git `main`).
- Primary default `codepawl-ct` provides commercially cleared CC BY 4.0 TotalSegmentator v2.0.1
  meshes (`engine/*.glb` uncompressed tier — zero Meshopt WASM overhead!).
- Secondary `hubmap-mit` attempts BodyParts3D/HuBMAP sparse-checkout (note: jsDelivr
  `@nirmitee/human-body@0.2.0` fallback returned HTTP 404 on 2026-12-30).
- Optional `human-organ3d` is explicitly flagged as having NO root LICENSE file (non-default).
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
# Verified HTTP 200 on 2026-12-31 (note: brain-female/v1.3/assets/3d-vh-f-brain.glb returned 404 and is excluded!)
HUMANATLAS_HRA_URLS: dict[str, str] = {
    "3d-vh-f-united.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.5/assets/3d-vh-f-united.glb",
    "3d-vh-m-heart.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb",
    "3d-vh-f-heart.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/heart-female/v1.3/assets/3d-vh-f-heart.glb",
    "3d-vh-f-lung.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/lung-female/v1.3/assets/3d-vh-f-lung.glb",
    "3d-vh-m-kidney-l.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/kidney-male-left/v1.3/assets/3d-vh-m-kidney-l.glb",
}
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

# Verified patient-space alignment notes for `codepawl/ct-anatomy-glb` (s0690)
CT_ALIGNMENT_NOTES = {
    "source": "TotalSegmentator v2.0.1 (Wasserthal et al., CC BY 4.0) via codepawl/ct-anatomy-glb",
    "preferredTier": "engine/*.glb (uncompressed glTF, exts: [], zero Meshopt WASM needed)",
    "groundingNote": "Each GLB grounds its own min_y/min_z to 0.0 independently; apply vertical offset when stacking aorta/ribcage over heart.",
    "s0690HeartPreset": {
        "heartFile": "s0690_heart_engine.glb",
        "aortaFile": "s0690_aorta_engine.glb",
        "ribcageFile": "s0690_ribcage_engine.glb",
        "aortaOffsetInHeartRawMetersYUp": [0.010, -0.320, 0.012],
        "hideFragmentaryNodes": [
            "iliac",
            "femoral",
            "subclavian",
            "carotid",
            "inferior_vena",
            "brachiocephalic_vein",
            "pulmonary",
        ],
    },
    "attribution": "illustration · TotalSegmentator CT (CC BY 4.0) — Not for clinical diagnosis.",
}


def probe_anatomy_cache(cache_dir: Path = DEFAULT_CACHE) -> dict[str, object]:
    ct_dir = cache_dir / "codepawl-ct"
    hra_dir = cache_dir / "humanatlas-hra"
    hubmap_dir = cache_dir / "human-body"
    organ_dir = cache_dir / "Human-Organ3D"
    ct_files = sorted(p.name for p in ct_dir.glob("*.glb")) if ct_dir.is_dir() else []
    hra_files = sorted(p.name for p in hra_dir.glob("*.glb")) if hra_dir.is_dir() else []
    return {
        "primary_source": "codepawl-ct",
        "codepawl_ct_ready": len(ct_files) > 0,
        "codepawl_ct_files": ct_files,
        "humanatlas_hra_ready": len(hra_files) > 0,
        "humanatlas_hra_files": hra_files,
        "humanatlas_hra_available": sorted(HUMANATLAS_HRA_URLS.keys()),
        "hubmap_mit_ready": hubmap_dir.is_dir() and any(hubmap_dir.rglob("*.glb")),
        "human_organ3d_ready": organ_dir.is_dir() and any(organ_dir.glob("*.glb")),
        "cache_dir": str(cache_dir),
        "alignment": CT_ALIGNMENT_NOTES,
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

    if source == "humanatlas-hra":
        dest = out_dir / "humanatlas-hra"
        dest.mkdir(parents=True, exist_ok=True)
        fetched = 0
        for fname, url in HUMANATLAS_HRA_URLS.items():
            target = dest / fname
            if target.is_file() and target.stat().st_size > 1024:
                fetched += 1
                continue
            urllib.request.urlretrieve(url, target)
            if target.is_file() and target.stat().st_size > 1024:
                fetched += 1
        print(
            f"[ANATOMY] Downloaded {fetched}/{len(HUMANATLAS_HRA_URLS)} HumanAtlas HRA GLBs -> {dest}\n"
            "ATTRIBUTION (CC BY 4.0): BodyParts3D, © The Database Center for Life Science licensed under "
            "CC Attribution 4.0 International; HuBMAP Human Reference Atlas (cdn.humanatlas.io)."
        )
        return dest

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
                raise RuntimeError(
                    "Failed to fetch HuBMAP GLB via git or jsDelivr @nirmitee/human-body@0.2.0 (HTTP 404 observed 2026-12-30). "
                    "Use primary `--source codepawl-ct` instead."
                )
            print(f"[ANATOMY] Downloaded {n} GLBs via jsDelivr @nirmitee/human-body@0.2.0 fallback.")
        print("ATTRIBUTION (CC BY 4.0): BodyParts3D (DBCLS) & HuBMAP Human Reference Atlas.")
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
            "Do NOT use for commercial monetization; use primary `--source codepawl-ct` (CC BY 4.0)."
        )
        return dest

    raise ValueError(f"Unknown anatomy source: {source}")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Cloud/Cache Anatomical 3D GLB Fetcher (CC BY 4.0 codepawl-ct primary).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--source", choices=("codepawl-ct", "humanatlas-hra", "hubmap-mit", "human-organ3d"), default="codepawl-ct")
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
