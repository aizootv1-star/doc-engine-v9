#!/usr/bin/env python3
"""Poly Haven CC0 HDRI & PBR Texture Bridge (`api.polyhaven.com`, Zero Key, CC0 Public Domain).

Downloads and caches lightweight 1k/2k HDRIs & PBR map sets (`Diffuse`, `Rough`, `nor_gl`) into
`CACHE_DIR/polyhaven` so Headless Blender Cycles (`cloud/blender_broll_builder.py`) renders real
studio IBL lighting and micro-detailed PBR surfaces with zero API costs and zero GPU VRAM overhead.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "DocEngineV9/1.0 (https://github.com/aizootv1-star/doc-engine-v9)"
API_BASE = "https://api.polyhaven.com"

# Verified live Poly Haven CC0 asset slugs (tested against api.polyhaven.com)
PRESET_POLYHAVEN_PACKS: dict[str, dict[str, str]] = {
    "daylight": {
        "hdri": "studio_small_09",
        "hdri_res": "2k",
        "floor_tex": "brushed_concrete_2",
        "tex_res": "1k",
    },
    "noir": {
        "hdri": "blue_photo_studio",
        "hdri_res": "2k",
        "floor_tex": "anti_slip_concrete",
        "tex_res": "1k",
    },
    "amber": {
        "hdri": "brown_photostudio_02",
        "hdri_res": "2k",
        "floor_tex": "blue_metal_plate",
        "tex_res": "1k",
    },
}


def _http_get_json(url: str, timeout: float = 20.0) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _download_file(url: str, dest: Path, expected_md5: str | None = None, timeout: float = 60.0) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 1024:
        if not expected_md5:
            return dest
        h = hashlib.md5(dest.read_bytes()).hexdigest()
        if h.lower() == expected_md5.lower():
            return dest

    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        tmp.write_bytes(resp.read())
    if expected_md5:
        actual = hashlib.md5(tmp.read_bytes()).hexdigest()
        if actual.lower() != expected_md5.lower():
            tmp.unlink(missing_ok=True)
            raise RuntimeError(f"MD5 mismatch for {dest.name}: expected {expected_md5}, got {actual}")
    tmp.replace(dest)
    return dest


def _pick_res_entry(bucket: dict[str, Any], preferred_res: str, preferred_exts: tuple[str, ...]) -> tuple[str, str, dict[str, Any]] | None:
    if not isinstance(bucket, dict):
        return None
    res_order = [preferred_res] + [r for r in ("1k", "2k", "4k") if r != preferred_res]
    for res in res_order:
        formats = bucket.get(res)
        if not isinstance(formats, dict):
            continue
        for ext in preferred_exts:
            entry = formats.get(ext)
            if isinstance(entry, dict) and entry.get("url"):
                return res, ext, entry
    return None


def search_polyhaven(kind: str = "hdris", query: str = "", limit: int = 12) -> list[dict[str, Any]]:
    data = _http_get_json(f"{API_BASE}/assets?t={kind}")
    q = query.strip().lower()
    hits: list[dict[str, Any]] = []
    for slug, meta in data.items():
        if not isinstance(meta, dict):
            continue
        blob = f"{slug} {meta.get('name', '')} {' '.join(meta.get('tags', []))}".lower()
        if q and q not in blob:
            continue
        hits.append({"slug": slug, "name": meta.get("name", slug), "tags": meta.get("tags", [])[:6]})
        if len(hits) >= limit:
            break
    return hits


def ensure_hdri(slug: str, cache_dir: Path, res: str = "2k") -> Path | None:
    hdr_dir = cache_dir / "hdris"
    for ext in ("hdr", "exr"):
        cand = hdr_dir / f"{slug}_{res}.{ext}"
        if cand.is_file() and cand.stat().st_size > 1024:
            return cand
    try:
        files_json = _http_get_json(f"{API_BASE}/files/{slug}")
        picked = _pick_res_entry(files_json.get("hdri", {}), res, ("hdr", "exr"))
        if not picked:
            return None
        actual_res, ext, entry = picked
        out = hdr_dir / f"{slug}_{actual_res}.{ext}"
        return _download_file(entry["url"], out, expected_md5=entry.get("md5"))
    except Exception:
        return None


def ensure_pbr_texture(slug: str, cache_dir: Path, res: str = "1k") -> dict[str, Path]:
    tex_dir = cache_dir / "textures" / slug
    maps: dict[str, Path] = {}
    channel_keys = (("diffuse", "Diffuse"), ("roughness", "Rough"), ("normal", "nor_gl"))
    cached_ok = True
    for role, key in channel_keys:
        found = next((p for p in tex_dir.glob(f"{slug}_{key}_{res}.*") if p.is_file() and p.stat().st_size > 512), None)
        if found:
            maps[role] = found
        elif role == "diffuse":
            cached_ok = False
    if cached_ok and "diffuse" in maps:
        return maps

    try:
        files_json = _http_get_json(f"{API_BASE}/files/{slug}")
        for role, key in channel_keys:
            picked = _pick_res_entry(files_json.get(key, {}), res, ("jpg", "png"))
            if not picked:
                continue
            actual_res, ext, entry = picked
            out = tex_dir / f"{slug}_{key}_{actual_res}.{ext}"
            maps[role] = _download_file(entry["url"], out, expected_md5=entry.get("md5"))
    except Exception:
        pass
    return maps


def resolve_preset_assets(preset: str, cache_dir: Path, allow_download: bool = True) -> dict[str, Any]:
    """Return local cached paths (downloading on demand if `allow_download`) for a Blender preset."""
    pack = PRESET_POLYHAVEN_PACKS.get(preset, PRESET_POLYHAVEN_PACKS["noir"])
    hdri_slug = pack["hdri"]
    hdri_res = pack["hdri_res"]
    tex_slug = pack["floor_tex"]
    tex_res = pack["tex_res"]

    if allow_download:
        hdri_path = ensure_hdri(hdri_slug, cache_dir, res=hdri_res)
        tex_maps = ensure_pbr_texture(tex_slug, cache_dir, res=tex_res)
    else:
        hdr_sub = cache_dir / "hdris"
        hdri_path = (
            next((p for p in hdr_sub.glob(f"{hdri_slug}_*") if p.is_file() and p.stat().st_size > 1024), None)
            if hdr_sub.is_dir()
            else None
        )
        tex_dir = cache_dir / "textures" / tex_slug
        tex_maps = {}
        if tex_dir.is_dir():
            for role, key in (("diffuse", "Diffuse"), ("roughness", "Rough"), ("normal", "nor_gl")):
                hit = next((p for p in tex_dir.glob(f"{tex_slug}_{key}_*") if p.is_file() and p.stat().st_size > 512), None)
                if hit:
                    tex_maps[role] = hit

    return {
        "preset": preset,
        "hdri_slug": hdri_slug,
        "hdri_path": str(hdri_path) if hdri_path else None,
        "floor_tex_slug": tex_slug,
        "floor_maps": {k: str(v) for k, v in tex_maps.items()},
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Poly Haven CC0 HDRI & PBR texture cache helper.")
    p.add_argument("--cache-dir", type=Path, default=Path.home() / ".cache" / "doc-engine-v9" / "polyhaven")
    p.add_argument("--preset", default=None, choices=["daylight", "noir", "amber", "all"])
    p.add_argument("--search", default=None, choices=["hdris", "textures", "models"])
    p.add_argument("--query", default="")
    args = p.parse_args(argv)

    if args.search:
        print(json.dumps(search_polyhaven(args.search, args.query), indent=2))
        return 0
    if args.preset == "all":
        res = {k: resolve_preset_assets(k, args.cache_dir, allow_download=True) for k in PRESET_POLYHAVEN_PACKS}
        print(json.dumps(res, indent=2))
        return 0
    if args.preset:
        print(json.dumps(resolve_preset_assets(args.preset, args.cache_dir, allow_download=True), indent=2))
        return 0
    p.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
