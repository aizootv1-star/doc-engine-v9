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
import hashlib
import io
import ipaddress
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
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


ALLOWED_ASSET_HOSTS: frozenset[str] = frozenset({
    "api.polyhaven.com",
    "dl.polyhaven.org",
    "polyhaven.com",
    "ambientcg.com",
    "3dtexel.com",
    "huggingface.co",
    "hf.co",
    "cdn.humanatlas.io",
    "raw.githubusercontent.com",
    "nasa.gov",
    "wikimedia.org",
    "archive.org",
    "pexels.com",
    "pixabay.com",
})
_RETRYABLE_HTTP = frozenset({429, 500, 502, 503, 504})


def _assert_safe_url(url: str, *, resolve_dns: bool = True) -> None:
    """SSRF guard: HTTPS-only, allowlisted asset host, block non-global/private/loopback IPs."""
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme.lower() != "https":
        raise ValueError(f"SSRF_BLOCKED: non-https scheme '{parsed.scheme}' in {url}")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host:
        raise ValueError(f"SSRF_BLOCKED: missing hostname in {url}")
    try:
        ip_lit = ipaddress.ip_address(host)
        if not ip_lit.is_global:
            raise ValueError(f"SSRF_BLOCKED: non-global IP literal '{host}'")
    except ValueError as exc:
        if "SSRF_BLOCKED" in str(exc):
            raise
    if not any(host == ah or host.endswith(f".{ah}") for ah in ALLOWED_ASSET_HOSTS):
        raise ValueError(f"SSRF_BLOCKED: host '{host}' not in asset allowlist")
    if resolve_dns:
        try:
            for info in socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM):
                ip = ipaddress.ip_address(info[4][0])
                if not ip.is_global:
                    raise ValueError(f"SSRF_BLOCKED: host '{host}' resolved to non-global IP '{ip}'")
        except socket.gaierror:
            pass


def _http_get_bytes(url: str, timeout: int = 60, *, max_attempts: int = 3) -> bytes:
    _assert_safe_url(url)
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        req = urllib.request.Request(url, headers={"User-Agent": "doc-engine-v9-harvester/2.0"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code not in _RETRYABLE_HTTP or attempt == max_attempts - 1:
                raise
            ra = exc.headers.get("Retry-After") if exc.headers else None
            delay = min(15.0, float(ra)) if (ra and ra.isdigit()) else min(15.0, float(2 ** attempt))
            time.sleep(delay)
        except Exception as exc:
            last_exc = exc
            if attempt == max_attempts - 1:
                raise
            time.sleep(min(4.0, float(2 ** attempt)))
    raise RuntimeError(f"Asset download failed after {max_attempts} attempts: {last_exc}")


def _http_get_json(url: str, timeout: int = 30) -> dict[str, Any]:
    return json.loads(_http_get_bytes(url, timeout=timeout).decode("utf-8"))


def download_file(url: str, dest: Path, force: bool = False) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 1024 and not force:
        return dest
    payload = _http_get_bytes(url)
    tmp_p = dest.with_suffix(dest.suffix + ".tmp")
    tmp_p.write_bytes(payload)
    os.replace(tmp_p, dest)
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


CODEPAWL_CATALOG_PATH = PROJECT_ROOT / "config" / "CODEPAWL_GLB_CATALOG.json"


def load_codepawl_registry() -> dict[str, Any]:
    if not CODEPAWL_CATALOG_PATH.is_file():
        return {"datasets": {}}
    return json.loads(CODEPAWL_CATALOG_PATH.read_text(encoding="utf-8"))


def suggest_codepawl_datasets(
    text: str,
    visual_module: str = "",
    domain: str = "",
    max_items: int = 3,
    allow_trademark_caution: bool = False,
) -> list[str]:
    """Zero-network deterministic recommender mapping beat narration/module -> legal codepawl HF GLB datasets."""
    import re as _re

    reg = load_codepawl_registry()
    datasets = reg.get("datasets") or {}
    toks = {t for t in _re.findall(r"[a-z0-9]{3,}", f"{text} {domain.replace('_', ' ')}".lower())}
    scored: list[tuple[int, str]] = []
    for ds_id, meta in datasets.items():
        if not meta.get("defaultAllowed") and not (allow_trademark_caution and meta.get("commercialSafe")):
            continue
        if int(meta.get("glbCount") or 0) <= 0:
            continue
        score = 0
        for tag in meta.get("domainTags") or []:
            if tag.lower() in toks:
                score += 2
        if visual_module and visual_module in (meta.get("moduleMatches") or []):
            score += 1
        if score >= 2:
            scored.append((score, ds_id))
    scored.sort(key=lambda pair: (-pair[0], pair[1]))
    return [ds for _sc, ds in scored[:max_items]]


def _assert_codepawl_allowed(dataset: str, allow_trademark_caution: bool = False) -> dict[str, Any]:
    reg = load_codepawl_registry()
    meta = (reg.get("datasets") or {}).get(dataset)
    if not meta:
        raise ValueError(f"Unknown codepawl dataset '{dataset}' (not in config/CODEPAWL_GLB_CATALOG.json)")
    if not meta.get("commercialSafe"):
        raise ValueError(f"Dataset '{dataset}' blocked ({meta.get('license')}): {meta.get('blockedReason') or 'non-commercial/share-alike'}")
    if not meta.get("defaultAllowed") and not allow_trademark_caution:
        raise ValueError(f"Dataset '{dataset}' requires --include-trademark-caution: {meta.get('blockedReason') or 'review required'}")
    if int(meta.get("glbCount") or 0) <= 0:
        raise ValueError(f"Dataset '{dataset}' contains zero GLB files")
    return meta


def search_codepawl_glbs(
    dataset: str,
    query: str = "",
    limit: int = 12,
    allow_trademark_caution: bool = False,
) -> dict[str, Any]:
    """List/search GLB paths inside a single `codepawl/<dataset>` HF repo (zero `pyarrow` needed!)."""
    meta = _assert_codepawl_allowed(dataset, allow_trademark_caution=allow_trademark_caution)
    q_low = query.strip().lower()
    terms = [t for t in q_low.split() if t]
    repo_id = f"codepawl/{dataset}"

    siblings: list[str] = []
    try:
        from huggingface_hub import HfApi  # type: ignore

        info = HfApi().dataset_info(repo_id, files_metadata=False)
        siblings = [s.rfilename for s in (info.siblings or [])]
    except Exception:
        data = _http_get_json(f"https://huggingface.co/api/datasets/{repo_id}?blobs=false")
        siblings = [str(s.get("rfilename") or "") for s in (data.get("siblings") or [])]

    preferred_order = ("engine/", "objects/", "mobile/", "lods/")
    matches: list[tuple[int, str]] = []
    for rf in siblings:
        low = rf.lower()
        if not low.endswith(".glb"):
            continue
        if "ktx2" in low:
            # doc-engine-v9 has no KTX2Loader wired; skip objects_ktx2/ tier cleanly.
            continue
        if terms and not all(t in low for t in terms):
            continue
        prio = next((i for i, pref in enumerate(preferred_order) if low.startswith(pref)), len(preferred_order))
        matches.append((prio, rf))
    matches.sort(key=lambda pair: (pair[0], pair[1]))
    picked = [rf for _p, rf in matches[: max(1, min(limit, 50))]]
    return {
        "provider": "huggingface_codepawl",
        "dataset": dataset,
        "repoId": repo_id,
        "license": meta.get("license"),
        "creditLine": meta.get("creditLine"),
        "trademarkCaution": bool(meta.get("trademarkCaution")),
        "query": query,
        "matchedCount": len(matches),
        "items": [
            {
                "repoPath": rf,
                "url": f"https://huggingface.co/datasets/{repo_id}/resolve/main/{rf}",
                "tier": rf.split("/", 1)[0] if "/" in rf else "root",
            }
            for rf in picked
        ],
    }


def fetch_codepawl_glb(
    dataset: str,
    repo_path: str,
    out_dir: Path = MODELS_DIR / "codepawl",
    allow_trademark_caution: bool = False,
    force: bool = False,
) -> dict[str, Any]:
    """Download one GLB from `codepawl/<dataset>` + write `.attribution.json` sidecar + validate GLB."""
    import urllib.parse

    meta = _assert_codepawl_allowed(dataset, allow_trademark_caution=allow_trademark_caution)
    norm_path = repo_path.strip().lstrip("/")
    if ".." in Path(norm_path).parts or not norm_path.lower().endswith(".glb"):
        raise ValueError(f"Refusing invalid GLB repo_path: {repo_path!r}")
    if "ktx2" in norm_path.lower():
        raise ValueError("Refusing KTX2 GLB tier (KTX2Loader not wired in doc-engine-v9); pick engine/ or objects/ tier.")

    repo_id = f"codepawl/{dataset}"
    url = f"https://huggingface.co/datasets/{repo_id}/resolve/main/{urllib.parse.quote(norm_path, safe='/')}"
    dest = out_dir / dataset / Path(norm_path).name
    download_file(url, dest, force=force)

    sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
    from validate_glb import validate_glb  # type: ignore

    val = validate_glb(dest)
    if not val.get("ok"):
        dest.unlink(missing_ok=True)
        raise RuntimeError(f"Downloaded GLB failed validation: {val.get('issues')}")

    sha256_hex = hashlib.sha256(dest.read_bytes()).hexdigest()
    attr_path = dest.with_suffix(".attribution.json")
    attr_payload = {
        "source": f"https://huggingface.co/datasets/{repo_id}",
        "sourceUrl": url,
        "repoId": repo_id,
        "repoPath": norm_path,
        "license": meta.get("license"),
        "commercialSafe": bool(meta.get("commercialSafe", True)),
        "creditRequired": bool(meta.get("creditRequired")),
        "creditLine": meta.get("creditLine"),
        "trademarkCaution": bool(meta.get("trademarkCaution")),
        "licenseNote": meta.get("licenseNote", ""),
        "requiresMeshopt": bool(val.get("requiresMeshopt")),
        "triangles": val.get("triangles"),
        "sha256": sha256_hex,
        "retrievedUtc": datetime.now(timezone.utc).isoformat(),
    }
    attr_path.write_text(json.dumps(attr_payload, indent=2) + "\n", encoding="utf-8")
    credit_path = dest.with_suffix(".credit.json")
    credit_path.write_text(json.dumps({
        "dataset": dataset,
        "license": meta.get("license"),
        "creditLine": meta.get("creditLine"),
        "commercialSafe": bool(meta.get("commercialSafe", True)),
        "sha256": sha256_hex,
        "sourceUrl": url,
        "retrievedUtc": attr_payload["retrievedUtc"],
    }, indent=2) + "\n", encoding="utf-8")
    return {"ok": True, "path": str(dest), "attribution": str(attr_path), "credit": str(credit_path), "validation": val, **attr_payload}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="CC0/MIT/CC-BY 3D Asset Harvester for doc-engine-v9.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--sync-core", action="store_true")
    p.add_argument("--polyhaven-hdri", default="")
    p.add_argument("--polyhaven-pbr", default="")
    p.add_argument("--ambientcg", default="")
    p.add_argument("--3dtexel", dest="texel_query", default="", help="Search 3DTexel CC0 PBR/HDRI/3D assets")
    p.add_argument("--include-3dtexel-license", action="store_true", help="Include items under custom 3DTexel License (review before commercial use)")
    p.add_argument("--codepawl-list", action="store_true", help="List curated huggingface.co/codepawl GLB datasets & license policy")
    p.add_argument("--codepawl-search", nargs=2, metavar=("DATASET", "QUERY"), default=None, help="Search GLBs in codepawl/<DATASET> via HF Hub API")
    p.add_argument("--codepawl-fetch", nargs=2, metavar=("DATASET", "REPO_PATH"), default=None, help="Download & validate 1 GLB + write attribution sidecar")
    p.add_argument("--codepawl-out", type=Path, default=MODELS_DIR / "codepawl")
    p.add_argument("--include-trademark-caution", action="store_true", help="Opt-in for trademark-caution retail/mixed HF datasets")
    p.add_argument("--limit", type=int, default=12)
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

    if args.codepawl_list:
        reg = load_codepawl_registry()
        summary = {
            ds: {
                "license": m.get("license"),
                "glbCount": m.get("glbCount"),
                "defaultAllowed": bool(m.get("defaultAllowed")),
                "creditRequired": bool(m.get("creditRequired")),
                "trademarkCaution": bool(m.get("trademarkCaution")),
                "blockedReason": m.get("blockedReason", ""),
            }
            for ds, m in (reg.get("datasets") or {}).items()
        }
        print(json.dumps({"totalDatasets": len(summary), "datasets": summary}, indent=2))

    if args.codepawl_search:
        ds, q = args.codepawl_search
        print(json.dumps(search_codepawl_glbs(ds, q, limit=args.limit, allow_trademark_caution=args.include_trademark_caution), indent=2))

    if args.codepawl_fetch:
        ds, rp = args.codepawl_fetch
        print(json.dumps(fetch_codepawl_glb(ds, rp, out_dir=args.codepawl_out, allow_trademark_caution=args.include_trademark_caution, force=args.force), indent=2))

    if not (
        args.sync_core
        or args.polyhaven_hdri
        or args.polyhaven_pbr
        or args.ambientcg
        or args.texel_query
        or args.codepawl_list
        or args.codepawl_search
        or args.codepawl_fetch
    ):
        cat = build_catalog()
        print(json.dumps(cat, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
