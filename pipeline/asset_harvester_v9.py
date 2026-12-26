#!/usr/bin/env python3
"""
On-Demand CC0 / MIT 3D Asset Harvester (`pipeline/asset_harvester_v9.py`).

Fills doc-engine-v9's 3D World Database automatically from zero-license public APIs:
  1. Poly Haven API (`https://api.polyhaven.com/files/<asset_id>`):
     - Studio & World `.hdr` environment maps (1K/2K)
     - Tileable 1K PBR material maps (`Diffuse`, `Rough`, `nor_gl`)
     - Modular 3D props (`.gltf` / `.glb`)
  2. ambientCG v2 JSON API (`https://ambientcg.com/api/v2/full_json`):
     - On-demand `1K-JPG` PBR material packs (`Color`, `Roughness`, `NormalGL`, `Metalness`)
  3. Rigged 3D Human GLBs (`soldier_rigged.glb`, `xbot_rigged.glb` MIT)
  4. Emits/updates `assets/3d/catalog_v9.json`.
"""
from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = PROJECT_ROOT / "assets" / "textures"
HDRI_DIR = TEX_DIR / "hdri"
MODELS_DIR = PROJECT_ROOT / "assets" / "3d"
CATALOG_PATH = MODELS_DIR / "catalog_v9.json"

CORE_HDRIS = (
    "studio_small_09",
    "photo_studio_loft_hall",
    "industrial_sunset_puresky",
    "empty_warehouse_01",
)

CORE_POLYHAVEN_PBR = (
    "wood_cabinet_worn_long",
    "metal_plate",
    "concrete_floor_worn_001",
)

RIGGED_HUMAN_GLBS = {
    "soldier_rigged.glb": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb",
    "xbot_rigged.glb": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb",
}


def _http_get_bytes(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "doc-engine-v9-harvester/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _http_get_json(url: str, timeout: int = 30) -> dict[str, Any]:
    return json.loads(_http_get_bytes(url, timeout=timeout).decode("utf-8"))


def download_file(url: str, dest: Path, force: bool = False) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 1024 and not force:
        return dest
    dest.write_bytes(_http_get_bytes(url))
    return dest


def fetch_polyhaven_hdri(slug: str, out_dir: Path = HDRI_DIR, res: str = "1k", force: bool = False) -> Path:
    meta = _http_get_json(f"https://api.polyhaven.com/files/{slug}")
    url = meta.get("hdri", {}).get(res, {}).get("hdr", {}).get("url")
    if not url:
        raise RuntimeError(f"Poly Haven HDRI '{slug}' missing {res}.hdr url")
    dest = out_dir / f"{slug}_{res}.hdr"
    return download_file(url, dest, force=force)


def fetch_polyhaven_pbr(slug: str, out_dir: Path = TEX_DIR, res: str = "1k", force: bool = False) -> dict[str, str]:
    meta = _http_get_json(f"https://api.polyhaven.com/files/{slug}")
    out_paths: dict[str, str] = {}
    for map_key, tag in (("Diffuse", "diff"), ("Rough", "rough"), ("nor_gl", "nor_gl")):
        url = meta.get(map_key, {}).get(res, {}).get("jpg", {}).get("url")
        if url:
            dest = out_dir / slug / f"{slug}_{tag}_{res}.jpg"
            download_file(url, dest, force=force)
            out_paths[tag] = dest.relative_to(PROJECT_ROOT).as_posix()
    return out_paths


def fetch_ambientcg_material(asset_id: str, out_dir: Path = TEX_DIR / "ambientcg", force: bool = False) -> dict[str, str]:
    """Fetch a 1K-JPG CC0 PBR material pack from ambientCG v2 API."""
    mat_dir = out_dir / asset_id
    mat_dir.mkdir(parents=True, exist_ok=True)
    existing = list(mat_dir.glob("*.jpg"))
    if existing and not force:
        return {p.stem: p.relative_to(PROJECT_ROOT).as_posix() for p in sorted(existing)}

    data = _http_get_json(f"https://ambientcg.com/api/v2/full_json?id={asset_id}&include=downloadData")
    assets = data.get("foundAssets") or []
    if not assets:
        raise RuntimeError(f"ambientCG asset '{asset_id}' not found")
    downloads = (
        assets[0]
        .get("downloadFolders", {})
        .get("default", {})
        .get("downloadFiletypeCategories", {})
        .get("zip", {})
        .get("downloads", [])
    )
    zip_url = None
    for d in downloads:
        if d.get("attribute") == "1K-JPG" and d.get("downloadLink"):
            zip_url = d["downloadLink"]
            break
    if not zip_url:
        raise RuntimeError(f"ambientCG asset '{asset_id}' missing 1K-JPG zip link")

    raw_zip = _http_get_bytes(zip_url)
    extracted: dict[str, str] = {}
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
        for member in zf.namelist():
            if member.lower().endswith(".jpg") and any(k in member for k in ("Color", "Roughness", "NormalGL", "Metalness")):
                fname = Path(member).name
                dest = mat_dir / fname
                dest.write_bytes(zf.read(member))
                extracted[dest.stem] = dest.relative_to(PROJECT_ROOT).as_posix()
    return extracted


def build_catalog() -> dict[str, Any]:
    hdris = sorted(p.relative_to(PROJECT_ROOT).as_posix() for p in TEX_DIR.rglob("*.hdr")) if TEX_DIR.exists() else []
    glbs = sorted(p.relative_to(PROJECT_ROOT).as_posix() for p in MODELS_DIR.glob("*.glb")) if MODELS_DIR.exists() else []
    pbr_sets: dict[str, list[str]] = {}
    if TEX_DIR.exists():
        for d in sorted(TEX_DIR.iterdir()):
            if d.is_dir() and d.name not in {"hdri", "ambientcg"}:
                files = sorted(f.relative_to(PROJECT_ROOT).as_posix() for f in d.glob("*.jpg"))
                if files:
                    pbr_sets[d.name] = files
        acg_dir = TEX_DIR / "ambientcg"
        if acg_dir.exists():
            for d in sorted(acg_dir.iterdir()):
                if d.is_dir():
                    files = sorted(f.relative_to(PROJECT_ROOT).as_posix() for f in d.glob("*.jpg"))
                    if files:
                        pbr_sets[f"ambientcg/{d.name}"] = files

    catalog = {
        "schemaVersion": "catalog.v9",
        "hdris": hdris,
        "riggedHumans": [g for g in glbs if "rigged" in g],
        "props3d": [g for g in glbs if "rigged" not in g],
        "pbrSets": pbr_sets,
    }
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    CATALOG_PATH.write_text(json.dumps(catalog, indent=2), encoding="utf-8")
    return catalog


def sync_core(force: bool = False) -> dict[str, Any]:
    for h in CORE_HDRIS:
        p = fetch_polyhaven_hdri(h, out_dir=HDRI_DIR, force=force)
        print(f"HDRI OK: {p.relative_to(PROJECT_ROOT)} ({p.stat().st_size} B)")

    for pbr in CORE_POLYHAVEN_PBR:
        maps = fetch_polyhaven_pbr(pbr, out_dir=TEX_DIR, force=force)
        print(f"PBR OK ({pbr}): {list(maps.keys())}")

    for fname, url in RIGGED_HUMAN_GLBS.items():
        dest = MODELS_DIR / fname
        download_file(url, dest, force=force)
        if dest.read_bytes()[:4] != b"glTF":
            raise RuntimeError(f"Invalid GLB magic in {dest}")
        print(f"HUMAN GLB OK: {dest.relative_to(PROJECT_ROOT)} ({dest.stat().st_size} B)")

    cat = build_catalog()
    print(f"CATALOG WRITTEN: {CATALOG_PATH.relative_to(PROJECT_ROOT)} (hdris={len(cat['hdris'])}, humans={len(cat['riggedHumans'])}, props={len(cat['props3d'])}, pbrSets={len(cat['pbrSets'])})")
    return cat


def fetch_3dtexel_assets(query: str, limit: int = 6, cc0_only: bool = True) -> dict[str, Any]:
    """3rd PBR/HDRI/3D model source via live-verified 3DTexel OpenAPI (filters non-CC0 licenses when cc0_only=True)."""
    import urllib.parse

    qs = urllib.parse.urlencode({"q": query, "limit": max(1, min(limit, 25))})
    raw = _http_get_json(f"https://3dtexel.com/wp-json/3dtexel-api/v1/assets/search?{qs}")
    items = list(raw.get("items") or [])
    if cc0_only:
        filtered = [it for it in items if "cc0" in str(it.get("license") or "").lower()]
    else:
        filtered = items
    return {
        "provider": "3dtexel",
        "query": query,
        "cc0Only": cc0_only,
        "totalMatches": int(raw.get("total") or len(items)),
        "returnedCount": len(filtered[:limit]),
        "skippedNonCc0": len(items) - len(filtered),
        "items": filtered[:limit],
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="CC0/MIT 3D Asset Harvester for doc-engine-v9.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--sync-core", action="store_true")
    p.add_argument("--polyhaven-hdri", default="")
    p.add_argument("--polyhaven-pbr", default="")
    p.add_argument("--ambientcg", default="")
    p.add_argument("--3dtexel", dest="texel_query", default="", help="Search 3DTexel CC0 PBR/HDRI/3D assets")
    p.add_argument("--include-3dtexel-license", action="store_true", help="Include items under custom 3DTexel License (review before commercial use)")
    p.add_argument("--force", action="store_true")
    args = p.parse_args(argv)

    if args.probe:
        cat = build_catalog()
        print(json.dumps(cat, indent=2))
        return 0

    if args.sync_core:
        sync_core(force=args.force)

    if args.polyhaven_hdri:
        p_out = fetch_polyhaven_hdri(args.polyhaven_hdri, force=args.force)
        print(json.dumps({"hdri": p_out.relative_to(PROJECT_ROOT).as_posix()}))

    if args.polyhaven_pbr:
        maps = fetch_polyhaven_pbr(args.polyhaven_pbr, force=args.force)
        print(json.dumps({"pbr": maps}))

    if args.ambientcg:
        maps = fetch_ambientcg_material(args.ambientcg, force=args.force)
        print(json.dumps({"ambientcg": maps}))

    if args.texel_query:
        res = fetch_3dtexel_assets(args.texel_query, cc0_only=not args.include_3dtexel_license)
        print(json.dumps(res, indent=2))

    if not (args.sync_core or args.polyhaven_hdri or args.polyhaven_pbr or args.ambientcg or args.texel_query):
        cat = build_catalog()
        print(json.dumps(cat, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
