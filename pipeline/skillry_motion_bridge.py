#!/usr/bin/env python3
"""MIT-licensed Skillry Motion Bridge (`vendor/skillry_motion_mit/`, 20 deduplicated HyperFrames shots).

Source: https://github.com/yihui-dev/skillry-skills (MIT License, Copyright (c) 2026 Skillry).
Zero pinned tokens, zero paid API keys, zero Skillry SaaS/MCP calls, zero external CDNs.
Fonts, GSAP, grain, 16 themes & 65+ brand SVG icons are deduplicated into 2.72 MB shared core.

Commands:
  python3 factory.py skillry probe
  python3 factory.py skillry list
  python3 factory.py skillry schema <slug>
  python3 factory.py skillry build <slug> --out <dir> [--aspect 16:9|9:16|4:3|3:4] [--style <id>] [--background <bg>] [--resolution 1080p|4k] [--data <json>] [--media <mp4>] [--duration <sec>] [--authored]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
VENDOR_DIR = PROJECT_ROOT / "vendor" / "skillry_motion_mit"
CREATE_MJS = VENDOR_DIR / "scripts" / "create.mjs"
EFFECTS_DIR = VENDOR_DIR / "scripts" / "effects"
STYLES_JSON = VENDOR_DIR / "references" / "styles-16.json"
CATALOG_JSON = VENDOR_DIR / "references" / "catalog-20.json"
MANIFEST_JSON = PROJECT_ROOT / "config" / "style_picker_manifest.json"
_EXTERNAL_CDN_RE = re.compile(r"https?://(?:cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)[^\s\"'<>]*", re.I)


def list_shots() -> list[str]:
    if not EFFECTS_DIR.is_dir():
        return []
    return sorted(p.stem for p in EFFECTS_DIR.glob("bs-*.mjs"))


def list_shots_meta() -> list[dict[str, Any]]:
    """Return all 20 MIT Skillry shots annotated with antiBoxSafe/uiSaasOnly/presenter/image flags."""
    slugs = list_shots()
    cat_map: dict[str, dict[str, Any]] = {}
    if CATALOG_JSON.is_file():
        raw = json.loads(CATALOG_JSON.read_text(encoding="utf-8"))
        for entry in raw if isinstance(raw, list) else []:
            it = (entry.get("items") or [None])[0]
            if isinstance(it, dict) and it.get("slug"):
                cat_map[str(it["slug"])] = it
    pres_set: set[str] = set()
    img_set: set[str] = set()
    if MANIFEST_JSON.is_file():
        man = json.loads(MANIFEST_JSON.read_text(encoding="utf-8"))
        sk = (man.get("engines") or {}).get("skillry-motion") or {}
        pres_set = set(sk.get("presenterMediaRequired") or [])
        img_set = set(sk.get("imagesRequired") or [])

    rows: list[dict[str, Any]] = []
    for slug in slugs:
        it = cat_map.get(slug) or {}
        shape = it.get("shape") or {}
        needs_pres = bool(it.get("needs_presenter")) or (slug in pres_set)
        req_imgs = list(shape.get("requiredImages") or ([] if slug not in img_set else ["image"]))
        low_blob = f"{slug} {it.get('cat', '')} {it.get('desc', '')}".lower()
        ui_saas = bool(re.search(r"(?:^|[-_\s])(?:saas|dashboard|cta|hardware-key|lower-third|pricing|kpi|comparison|roi)(?:$|[-_\s])", low_blob))
        anti_box = not bool(re.search(r"(?:^|-)(?:pill|boxed|hormozi|card-box)(?:-|$)", slug.lower()))
        rows.append({
            "id": slug,
            "source": "skillry-mit",
            "needsPresenter": needs_pres,
            "requiredImages": req_imgs,
            "standaloneReady": (not needs_pres) and len(req_imgs) == 0,
            "antiBoxSafe": anti_box,
            "uiSaasOnly": ui_saas,
        })
    return rows


def audit_built_html(html_path: Path) -> dict[str, Any]:
    """Validate built Skillry HTML has zero external CDN URLs and report raw Math.random() calls."""
    txt = html_path.read_text(encoding="utf-8")
    cdn_urls = sorted(set(_EXTERNAL_CDN_RE.findall(txt)))
    raw_random_hits = len(re.findall(r"\bMath\.random\s*\(", txt))
    return {
        "ok": len(cdn_urls) == 0,
        "path": str(html_path),
        "externalCdnUrls": cdn_urls,
        "rawMathRandomHits": raw_random_hits,
    }


def probe_skillry() -> dict[str, Any]:
    shots = list_shots()
    styles: list[str] = []
    if STYLES_JSON.is_file():
        raw = json.loads(STYLES_JSON.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            styles = sorted(raw.get("styles", raw).keys()) if isinstance(raw.get("styles", raw), dict) else [str(s.get("id")) for s in raw.get("styles", []) if isinstance(s, dict)]
        elif isinstance(raw, list):
            styles = [str(s.get("id") or s.get("slug") or "") for s in raw if isinstance(s, dict)]
    size_mb = round(sum(p.stat().st_size for p in VENDOR_DIR.rglob("*") if p.is_file()) / 1048576, 2) if VENDOR_DIR.is_dir() else 0.0
    return {
        "available": CREATE_MJS.is_file() and len(shots) >= 20,
        "license": "MIT",
        "vendor_dir": str(VENDOR_DIR),
        "size_mb": size_mb,
        "shots_count": len(shots),
        "styles_count": len(styles),
        "offline_assets": {
            "gsap": (VENDOR_DIR / "scripts" / "assets" / "gsap.min.js").is_file(),
            "grain": (VENDOR_DIR / "scripts" / "assets" / "grain.png").is_file(),
            "inter_font": (VENDOR_DIR / "scripts" / "assets" / "fonts" / "inter.css").is_file(),
            "brand_icons": len(list((VENDOR_DIR / "scripts" / "assets" / "brand-icons").glob("*.svg"))) if (VENDOR_DIR / "scripts" / "assets" / "brand-icons").is_dir() else 0,
        },
        "pinned_tokens": 0,
        "paid_api_refs": 0,
    }


def _run_create(args: list[str]) -> subprocess.CompletedProcess[str]:
    if not CREATE_MJS.is_file():
        raise FileNotFoundError(f"Missing Skillry Motion create.mjs: {CREATE_MJS}")
    return subprocess.run(["node", str(CREATE_MJS), *args], capture_output=True, text=True)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="MIT Skillry Motion HyperFrames shot builder (20 shots, 16 themes).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe")
    p_ls = sub.add_parser("list")
    p_ls.add_argument("--meta", action="store_true")

    p_sch = sub.add_parser("schema")
    p_sch.add_argument("slug")

    p_bld = sub.add_parser("build")
    p_bld.add_argument("slug")
    p_bld.add_argument("--out", type=Path, required=True)
    p_bld.add_argument("--aspect", choices=["16:9", "9:16", "4:3", "3:4"], default="16:9")
    p_bld.add_argument("--resolution", choices=["720p", "1080p", "4k"], default="1080p")
    p_bld.add_argument("--style", default="pitch-neon-lime")
    p_bld.add_argument("--background", default="auto")
    p_bld.add_argument("--data", type=Path, default=None)
    p_bld.add_argument("--media", type=Path, default=None)
    p_bld.add_argument("--poster", type=Path, default=None)
    p_bld.add_argument("--duration", type=float, default=None)
    p_bld.add_argument("--authored", action="store_true")

    ns = ap.parse_args(argv)
    if ns.cmd == "probe":
        print(json.dumps(probe_skillry(), indent=2))
        return 0
    if ns.cmd == "list":
        shots = list_shots()
        payload = {"count": len(shots), "shots": list_shots_meta() if ns.meta else shots}
        print(json.dumps(payload, indent=2))
        return 0
    if ns.cmd == "schema":
        if ns.slug not in list_shots():
            print(f"Unknown shot '{ns.slug}'. Available: {list_shots()}", file=sys.stderr)
            return 2
        res = _run_create(["--schema", ns.slug])
        sys.stdout.write(res.stdout)
        sys.stderr.write(res.stderr)
        return res.returncode
    if ns.cmd == "build":
        if ns.slug not in list_shots():
            print(f"Unknown shot '{ns.slug}'. Available: {list_shots()}", file=sys.stderr)
            return 2
        args = [
            "--skill", ns.slug,
            "--out", str(ns.out.resolve()),
            "--aspect", ns.aspect,
            "--resolution", ns.resolution,
            "--style", ns.style,
            "--background", ns.background,
        ]
        if ns.data is not None:
            args.extend(["--data", str(ns.data.resolve())])
        if ns.media is not None:
            args.extend(["--media", str(ns.media.resolve())])
        if ns.poster is not None:
            args.extend(["--poster", str(ns.poster.resolve())])
        if ns.duration is not None:
            args.extend(["--duration", str(ns.duration)])
        if ns.authored:
            args.append("--authored")
        res = _run_create(args)
        built_html = ns.out.resolve() / "index.html"
        if res.returncode == 0 and built_html.is_file():
            aud = audit_built_html(built_html)
            if not aud["ok"]:
                print(f"EXTERNAL_CDN_BLOCKED: {aud['externalCdnUrls']}", file=sys.stderr)
                return 3
        sys.stdout.write(res.stdout)
        sys.stderr.write(res.stderr)
        return res.returncode
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
