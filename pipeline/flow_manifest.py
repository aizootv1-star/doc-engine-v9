#!/usr/bin/env python3
"""Ingest Flow / Nano Banana visual assets into an episode workspace cleanly."""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path
from typing import Any

from cutout_gate import audit_cutout_png
from v9_common import atomic_write_json, load_json


def ingest_assets(src_dir: Path, episode_json: Path, apply_despill: bool = False) -> dict[str, Any]:
    ep_dir = episode_json.parent
    raw_dest = ep_dir / "assets_raw"
    cutout_dest = ep_dir / "assets_cutout"
    raw_dest.mkdir(parents=True, exist_ok=True)
    cutout_dest.mkdir(parents=True, exist_ok=True)

    manifest_entries: list[dict[str, Any]] = []
    for p in sorted(src_dir.iterdir()):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext == ".png" and ("cutout" in p.stem.lower() or "host" in p.stem.lower()):
            target = cutout_dest / p.name
            shutil.copy2(p, target)
            audit = audit_cutout_png(target, apply_despill=apply_despill)
            manifest_entries.append({"kind": "cutout", "file": str(target), "audit": audit})
        elif ext in {".png", ".jpg", ".jpeg", ".webp"}:
            target = raw_dest / p.name
            shutil.copy2(p, target)
            manifest_entries.append({"kind": "plate_asset", "file": str(target)})

    manifest = {
        "episode": load_json(episode_json).get("slug"),
        "assetCount": len(manifest_entries),
        "assets": manifest_entries,
    }
    atomic_write_json(ep_dir / "asset_manifest.json", manifest)
    return manifest


def main(argv: list[str] | None = None) -> int:
    import json

    parser = argparse.ArgumentParser(description="Ingest generated visual assets into V9 episode directory.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_ing = sub.add_parser("ingest")
    p_ing.add_argument("src_dir", type=Path)
    p_ing.add_argument("--episode", required=True, type=Path)
    p_ing.add_argument("--despill", action="store_true")
    args = parser.parse_args(argv)

    res = ingest_assets(args.src_dir, args.episode, apply_despill=args.despill)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
