#!/usr/bin/env python3
"""YouTube SEO, Thumbnail & MeiGen Blueprint Bridge (`pipeline/youtube_seo_bridge.py`).

Wires the vendored `vendor/youtube_auto/` tools (originally isolated inside `~/extensions/youtube-automation`)
directly into `doc-engine-v9` packaging (`package_youtube_v9.py` + `ThumbnailStudioV9.tsx`):
  - `probe`: verify vendored scripts & MeiGen blueprint taxonomy
  - `analyze-thumb <image>`: calls `vendor/youtube_auto/scripts/analyze_thumbnail.py`
  - `blueprint <seed>`: generates deterministic MeiGen compositional blueprint specs from taxonomy
  - `audit-seo --title ... --tags ...`: checks CTR/RPM/keyword/length hygiene
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

from v9_common import PROJECT_ROOT

VENDOR_YT = PROJECT_ROOT / "vendor" / "youtube_auto"
SCRIPTS_DIR = VENDOR_YT / "scripts"
TAXONOMY_PATH = VENDOR_YT / "data" / "meigen-blueprint-taxonomy.json"


def probe_youtube_seo() -> dict[str, Any]:
    scripts = sorted(p.name for p in SCRIPTS_DIR.glob("*.py")) if SCRIPTS_DIR.is_dir() else []
    tax_keys: list[str] = []
    if TAXONOMY_PATH.is_file():
        try:
            tax = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
            tax_keys = list(tax.keys())[:10] if isinstance(tax, dict) else [f"list:{len(tax)}"]
        except Exception:
            tax_keys = ["unreadable"]
    return {
        "available": len(scripts) > 0,
        "vendorDir": str(VENDOR_YT),
        "scripts": scripts,
        "hasMeiGenTaxonomy": TAXONOMY_PATH.is_file(),
        "taxonomyTopKeys": tax_keys,
    }


def pick_meigen_blueprint(seed_int: int = 1) -> dict[str, Any]:
    if not TAXONOMY_PATH.is_file():
        raise FileNotFoundError(f"Missing MeiGen taxonomy at {TAXONOMY_PATH}")
    tax = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    if not isinstance(tax, dict):
        return {"seed": seed_int, "raw": str(tax)[:200]}
    chosen: dict[str, Any] = {"seed": seed_int}
    idx = abs(int(seed_int))
    for k, vals in tax.items():
        if isinstance(vals, list) and vals:
            chosen[k] = vals[idx % len(vals)]
            idx = (idx * 37 + 13) % 1000003
    return chosen


def audit_seo_metadata(title: str, tags: list[str], description: str = "", thumb_text: str = "") -> dict[str, Any]:
    issues: list[str] = []
    warnings: list[str] = []
    t = title.strip()
    if len(t) < 20:
        issues.append(f"Title too short ({len(t)} chars; target 38-65)")
    elif len(t) > 100:
        issues.append(f"Title exceeds YouTube 100-char hard limit ({len(t)} chars)")
    elif len(t) > 70:
        warnings.append(f"Title may truncate on mobile ({len(t)} chars; target <= 65)")
    if any(bad in t for bad in ("<", ">", "|")):
        issues.append("Title contains forbidden YouTube characters (<, >, or |)")
    if not any(ch in t for ch in ("?", "!", ":", "—", "|")) and not any(ch.isdigit() for ch in t):
        warnings.append("Title lacks curiosity punctuation or concrete number hook")
    tags_total_chars = sum(len(x) for x in tags) + max(0, len(tags) - 1)
    if tags_total_chars > 460:
        issues.append(f"Tags exceed YouTube ~460-char ceiling ({tags_total_chars} chars)")
    if len(tags) < 5:
        warnings.append(f"Only {len(tags)} tags (target 8-15 focused tags)")
    if description and len(description.strip()) < 100:
        warnings.append("Description < 100 chars (add chapter timestamps + primary sources)")
    elif description and len(description) > 5000:
        issues.append(f"Description exceeds YouTube 5000-char limit ({len(description)} chars)")

    overlap_ratio = 0.0
    if thumb_text.strip():
        import re as _re

        stop = {"the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "is", "are", "how", "why"}
        tw = _re.findall(r"[\w\u0900-\u097F]+", thumb_text.lower())
        if len(tw) > 4:
            warnings.append(f"thumbText has {len(tw)} words (target <= 4 for mobile CTR)")
        t_set = {w for w in _re.findall(r"[\w\u0900-\u097F]+", t.lower()) if len(w) > 1 and w not in stop}
        th_set = {w for w in tw if len(w) > 1 and w not in stop}
        if t_set and th_set:
            overlap_ratio = round(len(t_set & th_set) / float(len(th_set)), 3)
            if overlap_ratio > 0.35:
                warnings.append(f"thumbText duplicates {overlap_ratio * 100:.0f}% of title words (CTR trap; keep <= 35%)")

    return {
        "ok": len(issues) == 0,
        "titleLen": len(t),
        "tagCount": len(tags),
        "tagsChars": tags_total_chars,
        "titleThumbOverlap": overlap_ratio,
        "issues": issues,
        "warnings": warnings,
    }


def analyze_thumbnail(image_path: Path) -> int:
    script = SCRIPTS_DIR / "analyze_thumbnail.py"
    if not script.is_file():
        raise FileNotFoundError(f"Missing {script}")
    return subprocess.run([sys.executable, str(script), str(image_path)]).returncode


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Bridge to vendored YouTube SEO + MeiGen blueprint tools")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe")
    p_bp = sub.add_parser("blueprint")
    p_bp.add_argument("--seed", type=int, default=42)
    p_seo = sub.add_parser("audit-seo")
    p_seo.add_argument("--title", required=True)
    p_seo.add_argument("--tags", default="")
    p_seo.add_argument("--description", default="")
    p_seo.add_argument("--thumb", default="", help="Optional thumbnail overlay text for anti-duplication CTR check.")
    p_th = sub.add_parser("analyze-thumb")
    p_th.add_argument("image", type=Path)

    ns = ap.parse_args(argv)
    if ns.cmd == "probe":
        print(json.dumps(probe_youtube_seo(), indent=2))
        return 0
    if ns.cmd == "blueprint":
        print(json.dumps(pick_meigen_blueprint(ns.seed), indent=2, ensure_ascii=False))
        return 0
    if ns.cmd == "audit-seo":
        tags = [x.strip() for x in ns.tags.split(",") if x.strip()]
        res = audit_seo_metadata(ns.title, tags, ns.description, thumb_text=ns.thumb)
        print(json.dumps(res, indent=2))
        return 0 if res["ok"] else 2
    if ns.cmd == "analyze-thumb":
        return analyze_thumbnail(ns.image)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
