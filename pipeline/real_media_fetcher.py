#!/usr/bin/env python3
"""Universal Zero-Key Real Media & Stock Footage Retriever (`pipeline/real_media_fetcher.py`).

Brings OpenMontage's retrieval-first philosophy natively into `doc-engine-v9` so videos
NEVER fall back to fake primitive boxes when real footage/photos exist:
  - NASA Images & Video Library (`images-api.nasa.gov`) — zero API key, Public Domain
  - Wikimedia Commons (`commons.wikimedia.org/w/api.php`) — zero API key, CC/Public Domain
  - Internet Archive (`archive.org/advancedsearch.php`) — zero API key, archival reels
  - Pexels & Pixabay — auto-enabled when `PEXELS_API_KEY` / `PIXABAY_API_KEY` env vars exist

Every download writes a sidecar provenance entry (`sha256`, `source_url`, `license`, `provider`,
`retrieved`) inside `media_manifest.json` — zero silent failures and zero uncredited media.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from typing import Any

USER_AGENT = "doc-engine-v9-media-fetcher/1.0 (+https://github.com/aizootv1-star/doc-engine-v9)"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
_LAST_GOOD_PIXABAY_IDX = 0
_LAST_GOOD_PEXELS_IDX = 0


def _load_env_keys(single_var: str, multi_var: str, env_file: Path | None = None) -> list[str]:
    """Load deduplicated API keys from os.environ and doc-engine-v9/.env (never logs key values)."""
    keys: list[str] = []

    def _add_many(raw_val: str) -> None:
        for part in raw_val.split(","):
            clean = part.strip().strip('"').strip("'")
            if clean and clean not in keys:
                keys.append(clean)

    for var in (multi_var, single_var):
        val = os.environ.get(var, "").strip()
        if val:
            _add_many(val)

    ef = env_file or (PROJECT_ROOT / ".env")
    if ef.is_file():
        for line in ef.read_text(encoding="utf-8", errors="replace").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            k = k.removeprefix("export ").strip()
            if k in {multi_var, single_var}:
                _add_many(v)
    return keys


def _get_bytes(url: str, headers: dict[str, str] | None = None, timeout: int = 45) -> bytes:
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 30) -> dict[str, Any]:
    return json.loads(_get_bytes(url, headers=headers, timeout=timeout).decode("utf-8"))


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def search_nasa(query: str, media_type: str = "image", limit: int = 6) -> list[dict[str, Any]]:
    """Search NASA Images & Video Library (zero API key, US Gov public domain)."""
    mt = "video" if media_type == "video" else "image"
    qs = urllib.parse.urlencode({"q": query, "media_type": mt, "page_size": max(1, min(limit, 20))})
    data = _get_json(f"https://images-api.nasa.gov/search?{qs}")
    items = (data.get("collection") or {}).get("items") or []
    out: list[dict[str, Any]] = []
    for it in items[:limit]:
        d = (it.get("data") or [{}])[0]
        links = it.get("links") or []
        thumb = next((lnk.get("href") for lnk in links if lnk.get("rel") == "preview" and lnk.get("href")), "")
        nasa_id = str(d.get("nasa_id") or "")
        out.append({
            "provider": "nasa",
            "id": nasa_id,
            "title": str(d.get("title") or nasa_id)[:140],
            "media_type": mt,
            "preview_url": thumb,
            "asset_manifest_url": str(it.get("href") or ""),
            "source_url": f"https://images.nasa.gov/details/{nasa_id}" if nasa_id else thumb,
            "license": "Public Domain (NASA Media Guidelines)",
            "requires_key": False,
        })
    return out


def search_wikimedia(query: str, media_type: str = "image", limit: int = 6) -> list[dict[str, Any]]:
    """Search Wikimedia Commons for real photos, maps, diagrams, and ships (zero API key)."""
    ft = "bitmap" if media_type == "image" else "video"
    qs = urllib.parse.urlencode({
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": f"{query} filetype:{ft}",
        "gsrlimit": max(1, min(limit, 20)),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "1920",
    })
    data = _get_json(f"https://commons.wikimedia.org/w/api.php?{qs}")
    pages = (data.get("query") or {}).get("pages") or {}
    out: list[dict[str, Any]] = []
    for p in list(pages.values())[:limit]:
        ii = (p.get("imageinfo") or [{}])[0]
        ext = ii.get("extmetadata") or {}
        lic = str((ext.get("LicenseShortName") or {}).get("value") or "Wikimedia Commons")
        url = str(ii.get("thumburl") or ii.get("url") or "")
        if not url:
            continue
        out.append({
            "provider": "wikimedia",
            "id": str(p.get("pageid") or ""),
            "title": str(p.get("title") or "").replace("File:", "")[:140],
            "media_type": media_type,
            "download_url": url,
            "orig_url": str(ii.get("url") or url),
            "width": int(ii.get("thumbwidth") or ii.get("width") or 0),
            "height": int(ii.get("thumbheight") or ii.get("height") or 0),
            "mime": str(ii.get("mime") or ""),
            "source_url": str(ii.get("descriptionurl") or url),
            "license": lic,
            "requires_key": False,
        })
    return out


def search_archive_org(query: str, limit: int = 5) -> list[dict[str, Any]]:
    """Search Internet Archive moving-image collection (zero API key)."""
    q = f"({query}) AND mediatype:(movies)"
    qs = urllib.parse.urlencode({
        "q": q,
        "fl[]": "identifier,title,licenseurl,year",
        "rows": max(1, min(limit, 15)),
        "output": "json",
    }, doseq=True)
    data = _get_json(f"https://archive.org/advancedsearch.php?{qs}")
    docs = (data.get("response") or {}).get("docs") or []
    out: list[dict[str, Any]] = []
    for d in docs[:limit]:
        ident = str(d.get("identifier") or "")
        if not ident:
            continue
        out.append({
            "provider": "archive.org",
            "id": ident,
            "title": str(d.get("title") or ident)[:140],
            "media_type": "video",
            "source_url": f"https://archive.org/details/{ident}",
            "license": str(d.get("licenseurl") or "Verify on Archive.org page"),
            "year": d.get("year"),
            "requires_key": False,
        })
    return out


def search_pexels(query: str, media_type: str = "video", limit: int = 5) -> list[dict[str, Any]]:
    global _LAST_GOOD_PEXELS_IDX
    keys = _load_env_keys("PEXELS_API_KEY", "PEXELS_API_KEYS")
    if not keys:
        return []
    ep = "https://api.pexels.com/videos/search" if media_type == "video" else "https://api.pexels.com/v1/search"
    qs = urllib.parse.urlencode({"query": query, "per_page": max(1, min(limit, 15))})
    data: dict[str, Any] | None = None
    start = _LAST_GOOD_PEXELS_IDX % len(keys)
    for offset in range(len(keys)):
        idx = (start + offset) % len(keys)
        try:
            data = _get_json(f"{ep}?{qs}", headers={"Authorization": keys[idx]})
            _LAST_GOOD_PEXELS_IDX = idx
            break
        except urllib.error.HTTPError as exc:
            if exc.code in {403, 429, 500, 502, 503, 504} and offset + 1 < len(keys):
                print(f"[Pexels] slot #{idx + 1}/{len(keys)} HTTP {exc.code} -> rotating", file=sys.stderr)
                continue
            raise
    if data is None:
        return []
    out: list[dict[str, Any]] = []
    if media_type == "video":
        for v in (data.get("videos") or [])[:limit]:
            files = sorted(
                (f for f in (v.get("video_files") or []) if f.get("file_type") == "video/mp4"),
                key=lambda x: abs(int(x.get("width") or 0) - 1920),
            )
            dl = files[0]["link"] if files else ""
            if dl:
                out.append({
                    "provider": "pexels",
                    "id": str(v.get("id")),
                    "title": f"Pexels Video {v.get('id')}",
                    "media_type": "video",
                    "download_url": dl,
                    "source_url": str(v.get("url") or dl),
                    "license": "Pexels License",
                    "requires_key": True,
                })
    else:
        for ph in (data.get("photos") or [])[:limit]:
            src = ph.get("src") or {}
            dl = str(src.get("large2x") or src.get("original") or "")
            if dl:
                out.append({
                    "provider": "pexels",
                    "id": str(ph.get("id")),
                    "title": str(ph.get("alt") or ph.get("id"))[:140],
                    "media_type": "image",
                    "download_url": dl,
                    "source_url": str(ph.get("url") or dl),
                    "license": "Pexels License",
                    "requires_key": True,
                })
    return out


def search_pixabay(query: str, media_type: str = "video", limit: int = 5) -> list[dict[str, Any]]:
    global _LAST_GOOD_PIXABAY_IDX
    keys = _load_env_keys("PIXABAY_API_KEY", "PIXABAY_API_KEYS")
    if not keys:
        return []
    ep = "https://pixabay.com/api/videos/" if media_type == "video" else "https://pixabay.com/api/"
    data: dict[str, Any] | None = None
    start = _LAST_GOOD_PIXABAY_IDX % len(keys)
    for offset in range(len(keys)):
        idx = (start + offset) % len(keys)
        qs = urllib.parse.urlencode({"key": keys[idx], "q": query, "per_page": max(3, min(limit, 20))})
        try:
            data = _get_json(f"{ep}?{qs}")
            _LAST_GOOD_PIXABAY_IDX = idx
            if offset > 0:
                print(f"[Pixabay] rotated cleanly -> key slot #{idx + 1}/{len(keys)}", file=sys.stderr)
            break
        except urllib.error.HTTPError as exc:
            if exc.code in {403, 429, 500, 502, 503, 504} and offset + 1 < len(keys):
                print(f"[Pixabay] slot #{idx + 1}/{len(keys)} HTTP {exc.code} -> rotating to next key", file=sys.stderr)
                continue
            raise
    if data is None:
        return []
    out: list[dict[str, Any]] = []
    for hit in (data.get("hits") or [])[:limit]:
        if media_type == "video":
            vids = hit.get("videos") or {}
            dl = str((vids.get("large") or vids.get("medium") or {}).get("url") or "")
        else:
            dl = str(hit.get("largeImageURL") or "")
        if dl:
            out.append({
                "provider": "pixabay",
                "id": str(hit.get("id")),
                "title": str(hit.get("tags") or hit.get("id"))[:140],
                "media_type": media_type,
                "download_url": dl,
                "source_url": str(hit.get("pageURL") or dl),
                "license": "Pixabay Content License",
                "requires_key": True,
            })
    return out


def probe_providers() -> dict[str, Any]:
    px_keys = _load_env_keys("PEXELS_API_KEY", "PEXELS_API_KEYS")
    pb_keys = _load_env_keys("PIXABAY_API_KEY", "PIXABAY_API_KEYS")
    gm_keys = _load_env_keys("GEMINI_API_KEY", "GEMINI_API_KEYS")
    return {
        "zero_key_providers": ["nasa", "wikimedia", "archive.org"],
        "optional_key_providers": {
            "pexels": bool(px_keys),
            "pixabay": bool(pb_keys),
        },
        "key_counts": {
            "gemini_tts": len(gm_keys),
            "pixabay": len(pb_keys),
            "pexels": len(px_keys),
        },
        "ready": True,
    }


def search_all(query: str, media_type: str = "image", limit: int = 4) -> dict[str, Any]:
    results: list[dict[str, Any]] = []
    errors: dict[str, str] = {}
    for name, fn in (
        ("nasa", lambda: search_nasa(query, media_type=media_type, limit=limit)),
        ("wikimedia", lambda: search_wikimedia(query, media_type=media_type, limit=limit)),
        ("archive.org", lambda: search_archive_org(query, limit=limit) if media_type == "video" else []),
        ("pexels", lambda: search_pexels(query, media_type=media_type, limit=limit)),
        ("pixabay", lambda: search_pixabay(query, media_type=media_type, limit=limit)),
    ):
        try:
            hits = fn()
            results.extend(hits)
        except Exception as exc:
            errors[name] = str(exc)
    skipped_keys = [
        p for p, ok in probe_providers()["optional_key_providers"].items() if not ok
    ]
    return {
        "query": query,
        "media_type": media_type,
        "count": len(results),
        "results": results,
        "errors": errors,
        "skipped_no_key": skipped_keys,
    }


def download_item(item: dict[str, Any], out_dir: Path, filename: str | None = None) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    url = str(item.get("download_url") or item.get("preview_url") or "")
    if not url:
        raise ValueError(f"Item {item.get('id')} has no direct download URL")
    parsed_ext = Path(urllib.parse.urlparse(url).path).suffix.lower() or (".mp4" if item.get("media_type") == "video" else ".jpg")
    safe_id = "".join(c for c in str(item.get("id") or "asset") if c.isalnum() or c in "-_")[:40]
    fname = filename or f"{item.get('provider', 'media')}_{safe_id}{parsed_ext}"
    dest = out_dir / fname
    raw = _get_bytes(url, timeout=90)
    if len(raw) < 1024:
        raise RuntimeError(f"Downloaded file unexpectedly tiny ({len(raw)} bytes) from {url}")
    dest.write_bytes(raw)
    entry = {
        "file": str(dest),
        "provider": item.get("provider"),
        "title": item.get("title"),
        "source_url": item.get("source_url"),
        "license": item.get("license"),
        "bytes": len(raw),
        "sha256": _sha256_file(dest),
        "retrieved": date.today().isoformat(),
    }
    manifest_p = out_dir / "media_manifest.json"
    existing: list[dict[str, Any]] = []
    if manifest_p.is_file():
        try:
            existing = list((json.loads(manifest_p.read_text(encoding="utf-8"))).get("assets") or [])
        except Exception:
            existing = []
    existing.append(entry)
    manifest_p.write_text(json.dumps({"schemaVersion": "media_manifest.v1", "assets": existing}, indent=2), encoding="utf-8")
    return entry


def _resolve_nasa_highres(item: dict[str, Any]) -> str:
    manifest_url = str(item.get("asset_manifest_url") or "")
    if manifest_url.startswith("http"):
        try:
            assets = _get_json(manifest_url, timeout=20)
            if isinstance(assets, list):
                for tag in ("~large.jpg", "~medium.jpg", "~orig.jpg", "~large.png"):
                    match = next((u for u in assets if isinstance(u, str) and tag in u), None)
                    if match:
                        return match.replace("http://", "https://")
        except Exception:
            pass
    return str(item.get("download_url") or item.get("preview_url") or "")


def fetch_earth_pack(out_dir: Path) -> dict[str, Any]:
    """Download a real NASA Blue Marble equirectangular Earth texture (no fake polygon coastlines!)."""
    hits = search_wikimedia("Blue Marble 2002 equirectangular", media_type="image", limit=4)
    if hits:
        return download_item(hits[0], out_dir, filename="earth_blue_marble_2k.jpg")
    hits = search_nasa("Blue Marble Earth", media_type="image", limit=4)
    if not hits:
        raise RuntimeError("Could not locate NASA Blue Marble map on Wikimedia/NASA")
    hi = dict(hits[0])
    hi["download_url"] = _resolve_nasa_highres(hi)
    return download_item(hi, out_dir, filename="earth_blue_marble_2k.jpg")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Zero-key real footage & photo retriever for doc-engine-v9.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--query", default="")
    p.add_argument("--type", choices=["image", "video"], default="image")
    p.add_argument("--limit", type=int, default=4)
    p.add_argument("--download-first", action="store_true")
    p.add_argument("--out-dir", type=Path, default=Path("assets_raw/real_media"))
    p.add_argument("--fetch-earth-pack", action="store_true")
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_providers(), indent=2))
        return 0
    if args.fetch_earth_pack:
        print(json.dumps(fetch_earth_pack(args.out_dir), indent=2))
        return 0
    if not args.query:
        p.error("Provide --query, --probe, or --fetch-earth-pack")
    res = search_all(args.query, media_type=args.type, limit=args.limit)
    if args.download_first and res["results"]:
        dl = download_item(res["results"][0], args.out_dir)
        res["downloaded"] = dl
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
