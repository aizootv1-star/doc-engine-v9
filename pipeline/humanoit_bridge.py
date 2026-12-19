#!/usr/bin/env python3
"""Humanoit (`azakhary/humanoit`) GLB Character Bridge for `doc-engine-v9`.

Validates, inspects, and ingests rigged `.glb` exports produced by Humanoit
(`Export -> Animation rig` / `Portable · 4 weights` or `Rigged model`),
updating `assets/3d/catalog_v9.json` without duplicating files or bypassing EULAs.
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import sys
from pathlib import Path
from typing import Any

from asset_harvester_v9 import build_catalog
from v9_common import PROJECT_ROOT, atomic_write_json
from validate_glb import validate_glb

MODELS_DIR = PROJECT_ROOT / "assets" / "3d"
CATALOG_PATH = MODELS_DIR / "catalog_v9.json"


def _read_glb_doc(glb_path: Path) -> dict[str, Any]:
    raw = glb_path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        raise ValueError(f"Not a valid binary glTF 2.0 (.glb): {glb_path}")
    chunk_len, chunk_type = struct.unpack("<II", raw[12:20])
    if chunk_type != 0x4E4F534A:
        raise ValueError(f"First GLB chunk is not JSON in {glb_path}")
    return json.loads(raw[20 : 20 + chunk_len].decode("utf-8"))


def inspect_humanoit_glb(glb_path: Path) -> dict[str, Any]:
    """Validate geometry + extract skeleton bone count, animation clips & morph targets."""
    base = validate_glb(glb_path, min_triangles=100, require_normals=True, require_uvs=False)
    doc = _read_glb_doc(glb_path)

    skins = doc.get("skins") or []
    joint_count = sum(len(s.get("joints") or []) for s in skins if isinstance(s, dict))
    animations = [str(a.get("name") or f"clip_{i}") for i, a in enumerate(doc.get("animations") or [])]

    morph_target_count = 0
    for m in doc.get("meshes") or []:
        for p in m.get("primitives") or []:
            morph_target_count = max(morph_target_count, len(p.get("targets") or []))

    asset_extras = (doc.get("asset") or {}).get("extras") or {}
    copyright_txt = str((doc.get("asset") or {}).get("copyright") or "")
    has_ultrahuman_meta = any(
        "ultrahuman" in str(n.get("extras") or "").lower() or "humanoit" in copyright_txt.lower()
        for n in (doc.get("nodes") or [])
    )

    return {
        **base,
        "skins": len(skins),
        "jointCount": joint_count,
        "animations": animations,
        "morphTargetCount": morph_target_count,
        "humanoitDetected": has_ultrahuman_meta or joint_count >= 50,
        "assetExtras": asset_extras,
    }


def ingest_humanoit_glb(glb_path: Path, target_name: str | None = None) -> dict[str, Any]:
    """Verify & copy a Humanoit-exported `.glb` into `assets/3d/` and update `catalog_v9.json`."""
    info = inspect_humanoit_glb(glb_path)
    if not info.get("ok"):
        raise RuntimeError(f"Humanoit GLB failed validation: {info.get('issues')}")

    stem = (target_name or glb_path.stem).strip().replace(" ", "_")
    if not stem.endswith(".glb"):
        stem = f"{stem}.glb"
    dest = MODELS_DIR / stem
    dest.parent.mkdir(parents=True, exist_ok=True)
    if glb_path.resolve() != dest.resolve():
        shutil.copy2(glb_path, dest)

    catalog = build_catalog()
    rel = dest.relative_to(PROJECT_ROOT).as_posix()
    hum_list = list(catalog.get("humanoitCharacters") or [])
    if rel not in hum_list:
        hum_list.append(rel)
    catalog["humanoitCharacters"] = sorted(set(hum_list))
    atomic_write_json(CATALOG_PATH, catalog)

    return {"ok": True, "installed": rel, "inspection": info}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Humanoit Rigged GLB Inspector & Importer.")
    p.add_argument("--inspect", type=Path, help="Inspect an exported Humanoit .glb")
    p.add_argument("--ingest", type=Path, help="Validate & ingest a Humanoit .glb into assets/3d/")
    p.add_argument("--name", type=str, default=None, help="Target filename inside assets/3d/")
    args = p.parse_args(argv)

    if args.inspect:
        print(json.dumps(inspect_humanoit_glb(args.inspect), indent=2))
        return 0
    if args.ingest:
        print(json.dumps(ingest_humanoit_glb(args.ingest, target_name=args.name), indent=2))
        return 0

    p.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
