#!/usr/bin/env python3
"""Ingest Flow / Nano Banana still visual plates into an episode workspace cleanly (Stage #05 / L114).

Strict images-only lock (`aiVideoAllowed=false`), SHA-256 hashing, C2PA marker detection
(for YouTube May 2026 `containsSyntheticMedia`), and automatic `CREDITS.md` generation.
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import sys
from pathlib import Path
from typing import Any

from PIL import Image

from cutout_gate import audit_cutout_png
from v9_common import atomic_write_json, load_json

ALLOWED_IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp"})
FORBIDDEN_VIDEO_EXTS = frozenset({".mp4", ".mov", ".webm", ".mkv", ".avi", ".gif", ".m4v"})


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def _detect_c2pa_markers(path: Path) -> bool:
    """Pure-stdlib scan of header/tail chunks (up to 256 KB each) for C2PA/JUMBF markers."""
    size = path.stat().st_size
    with path.open("rb") as f:
        head = f.read(min(262144, size))
        tail = b""
        if size > 262144:
            f.seek(max(0, size - 262144))
            tail = f.read(262144)
    blob = (head + tail).lower()
    return any(tok in blob for tok in (b"c2pa", b"jumb", b"c2ma"))


def _write_credits_md(ep_dir: Path, assets: list[dict[str, Any]]) -> Path:
    lines = ["# Asset Attributions & Credits", ""]
    seen: set[str] = set()
    for a in assets:
        if a.get("creditRequired") and a.get("creditLine"):
            cl = str(a["creditLine"]).strip()
            if cl and cl not in seen:
                seen.add(cl)
                lines.append(f"- {cl}")
    if not seen:
        lines.append("- No external CC-BY attribution sidecars required for this batch.")
    out_p = ep_dir / "CREDITS.md"
    out_p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_p


def ingest_assets(
    src_dir: Path,
    episode_json: Path,
    apply_despill: bool = False,
    *,
    min_plate_side: int = 720,
    allow_prop_cutout: bool = False,
) -> dict[str, Any]:
    ep_dir = episode_json.parent
    raw_dest = ep_dir / "assets_raw"
    cutout_dest = ep_dir / "assets_cutout"
    raw_dest.mkdir(parents=True, exist_ok=True)
    cutout_dest.mkdir(parents=True, exist_ok=True)

    manifest_entries: list[dict[str, Any]] = []
    has_c2pa = False
    for p in sorted(src_dir.iterdir()):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext in FORBIDDEN_VIDEO_EXTS:
            raise RuntimeError(
                f"POLICY_VIOLATION_AI_VIDEO_FORBIDDEN: '{p.name}' rejected — flow_manifest accepts still plates ONLY (aiVideoAllowed=false)."
            )
        if ext not in ALLOWED_IMAGE_EXTS:
            continue

        is_cutout = ext == ".png" and ("cutout" in p.stem.lower() or "host" in p.stem.lower())
        target = (cutout_dest if is_cutout else raw_dest) / p.name
        shutil.copy2(p, target)
        with Image.open(target) as im:
            w, h = im.size
        c2pa = _detect_c2pa_markers(target)
        has_c2pa = has_c2pa or c2pa
        sha = _sha256_file(target)

        if is_cutout:
            audit = audit_cutout_png(target, apply_despill=apply_despill, min_side_px=256 if allow_prop_cutout else 128)
            manifest_entries.append({
                "kind": "cutout",
                "file": str(target),
                "width": w,
                "height": h,
                "sha256": sha,
                "commercialSafe": True,
                "hasC2paCredentials": c2pa,
                "audit": audit,
            })
        else:
            if min(w, h) < (256 if allow_prop_cutout else min_plate_side):
                raise RuntimeError(f"PLATE_TOO_SMALL: '{p.name}' is {w}x{h} (< {min_plate_side}px min side)")
            manifest_entries.append({
                "kind": "plate_asset",
                "file": str(target),
                "width": w,
                "height": h,
                "sha256": sha,
                "commercialSafe": True,
                "hasC2paCredentials": c2pa,
            })

    ep_obj = load_json(episode_json)
    manifest = {
        "schemaVersion": "asset_manifest.v1",
        "episode": ep_obj.get("slug"),
        "aiVideoAllowed": False,
        "containsC2paMedia": has_c2pa,
        "assetCount": len(manifest_entries),
        "assets": manifest_entries,
    }
    atomic_write_json(ep_dir / "asset_manifest.json", manifest)
    _write_credits_md(ep_dir, manifest_entries)
    return manifest


def main(argv: list[str] | None = None) -> int:
    import json

    parser = argparse.ArgumentParser(description="Ingest generated still visual plates into V9 episode directory.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_ing = sub.add_parser("ingest")
    p_ing.add_argument("src_dir", type=Path)
    p_ing.add_argument("--episode", required=True, type=Path)
    p_ing.add_argument("--despill", action="store_true")
    p_ing.add_argument("--allow-prop-cutout", action="store_true")
    args = parser.parse_args(argv)

    res = ingest_assets(args.src_dir, args.episode, apply_despill=args.despill, allow_prop_cutout=args.allow_prop_cutout)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
