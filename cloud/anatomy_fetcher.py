#!/usr/bin/env python3
"""Anatomical 3D GLB Asset Fetcher (Primary: codepawl-ct TotalSegmentator v2.0.1 CC BY 4.0).

Downloads verified real hospital CT-scan 3D human anatomy `.glb` assets ONLY into cache / cloud
working dirs (never bloats local git `main`).
- Primary default `codepawl-ct` provides commercially cleared CC BY 4.0 TotalSegmentator v2.0.1
  meshes (`engine/*.glb` uncompressed tier — zero Meshopt WASM overhead!).
- Secondary `humanatlas-hra` downloads HTTP-200 verified CC BY 4.0 BodyParts3D / HuBMAP HRA GLBs.
- Deprecated HTTP-404 `hubmap-mit` and unlicensed `human-organ3d` are hard-blocked (Stage #05 / L114).
"""

from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_CACHE = Path.home() / ".cache" / "anatomy_glb"
# Verified HTTP 200 on 2026-12-31 (note: brain-female/v1.3/assets/3d-vh-f-brain.glb returned 404 and is excluded!)
HUMANATLAS_HRA_URLS: dict[str, str] = {
    "3d-vh-f-united.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/united-female/v1.5/assets/3d-vh-f-united.glb",
    "3d-vh-m-heart.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb",
    "3d-vh-f-heart.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/heart-female/v1.3/assets/3d-vh-f-heart.glb",
    "3d-vh-f-lung.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/lung-female/v1.3/assets/3d-vh-f-lung.glb",
    "3d-vh-m-kidney-l.glb": "https://cdn.humanatlas.io/digital-objects/ref-organ/kidney-male-left/v1.3/assets/3d-vh-m-kidney-l.glb",
}
ALLOWED_ANATOMY_HOSTS = frozenset({
    "cdn.humanatlas.io",
    "huggingface.co",
    "cdn-lfs.hf.co",
    "cdn-lfs-us-1.hf.co",
})
_RETRYABLE_HTTP = frozenset({429, 500, 502, 503, 504})

# Verified patient-space alignment notes for `codepawl/ct-anatomy-glb` (s0690)
CT_ALIGNMENT_NOTES = {
    "source": "TotalSegmentator v2.0.1 (Wasserthal et al., CC BY 4.0) via codepawl/ct-anatomy-glb",
    "preferredTier": "engine/*.glb (uncompressed glTF, exts: [], zero Meshopt WASM needed)",
    "groundingNote": "Each GLB grounds its own min_y/min_z to 0.0 independently; apply vertical offset when stacking aorta/ribcage over heart.",
    "s0690HeartPreset": {
        "heartFile": "ct-anatomy-glb/s0690_heart.glb",
        "aortaFile": "ct-anatomy-glb/s0690_aorta_and_veins.glb",
        "ribcageFile": "ct-anatomy-glb/s0690_ribcage.glb",
        "heroHeartPreferredHra": "humanatlas-hra/3d-vh-m-heart.glb",
        "legacyEngineAliases": {
            "heart": "s0690_heart_engine.glb",
            "aorta": "s0690_aorta_engine.glb",
            "ribcage": "s0690_ribcage_engine.glb",
        },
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


def _assert_safe_anatomy_url(url: str, *, resolve_dns: bool = True) -> None:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme.lower() != "https":
        raise ValueError(f"SSRF_BLOCKED: non-https anatomy URL '{url}'")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not any(host == ah or host.endswith(f".{ah}") for ah in ALLOWED_ANATOMY_HOSTS):
        raise ValueError(f"SSRF_BLOCKED: host '{host}' not in anatomy allowlist")
    if resolve_dns:
        try:
            for info in socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM):
                ip = ipaddress.ip_address(info[4][0])
                if not ip.is_global:
                    raise ValueError(f"SSRF_BLOCKED: host '{host}' resolved to non-global IP '{ip}'")
        except socket.gaierror:
            pass


def _safe_download_glb(url: str, target: Path, *, timeout: int = 60, max_attempts: int = 3) -> str:
    """Download GLB atomically with SSRF guard, retry/backoff, GLB validation & SHA-256."""
    _assert_safe_anatomy_url(url)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target.with_suffix(target.suffix + ".tmp")
    headers = {"User-Agent": "doc-engine-v9-anatomy-fetcher/2.0"}
    data = b""
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
            break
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
    if not data:
        raise RuntimeError(f"Empty GLB download from {url}: {last_exc}")
    tmp_path.write_bytes(data)
    os.replace(tmp_path, target)

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
    from validate_glb import validate_glb  # type: ignore

    val = validate_glb(target)
    if not val.get("ok"):
        target.unlink(missing_ok=True)
        raise RuntimeError(f"Downloaded anatomy GLB failed validate_glb: {val.get('issues')}")
    return hashlib.sha256(data).hexdigest()


def _write_license_sidecar(target: Path, *, source_url: str, credit_line: str, sha256: str) -> None:
    sidecar = target.with_suffix(".license.json")
    sidecar.write_text(
        json.dumps(
            {
                "license": "CC-BY-4.0",
                "commercialSafe": True,
                "notForClinicalDiagnosis": True,
                "sourceUrl": source_url,
                "creditLine": credit_line,
                "sha256": sha256,
                "retrievedUtc": datetime.now(timezone.utc).isoformat(),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )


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
        "deprecated_sources_blocked": ["hubmap-mit", "human-organ3d"],
        "cache_dir": str(cache_dir),
        "alignment": CT_ALIGNMENT_NOTES,
    }


def fetch_anatomy_source(source: str, out_dir: Path = DEFAULT_CACHE) -> Path:
    if source == "hubmap-mit":
        raise ValueError(
            "Deprecated anatomy source 'hubmap-mit' blocked (jsDelivr @nirmitee/human-body@0.2.0 returned HTTP 404). "
            "Use 'codepawl-ct' or 'humanatlas-hra' (CC BY 4.0)."
        )
    if source == "human-organ3d":
        raise ValueError(
            "Unlicensed anatomy source 'human-organ3d' blocked (no root LICENSE, Sketchfab-tagged GLBs). "
            "Use 'codepawl-ct' or 'humanatlas-hra' (CC BY 4.0)."
        )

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
        credit = (
            "BodyParts3D, © The Database Center for Life Science licensed under "
            "CC Attribution 4.0 International; HuBMAP Human Reference Atlas (cdn.humanatlas.io)."
        )
        fetched = 0
        for fname, url in HUMANATLAS_HRA_URLS.items():
            target = dest / fname
            if target.is_file() and target.stat().st_size > 1024:
                fetched += 1
                continue
            sha = _safe_download_glb(url, target)
            _write_license_sidecar(target, source_url=url, credit_line=credit, sha256=sha)
            fetched += 1
        print(f"[ANATOMY] Downloaded {fetched}/{len(HUMANATLAS_HRA_URLS)} HumanAtlas HRA GLBs -> {dest}\nATTRIBUTION (CC BY 4.0): {credit}")
        return dest

    raise ValueError(f"Unknown anatomy source: {source}")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Cloud/Cache Anatomical 3D GLB Fetcher (CC BY 4.0 codepawl-ct primary).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--source", choices=("codepawl-ct", "humanatlas-hra"), default="codepawl-ct")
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
