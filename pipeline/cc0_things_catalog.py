#!/usr/bin/env python3
"""Searchable Index CLI for the 447 Local CC0 1.0 GLB Models + Natural Earth `land.json` (`L090`).

Zero Git bloat: raw `.glb` binaries (41 MB) and `land.json` (3 MB) live in gitignored
`assets/3d/cc0_things/` and `assets/world/`, while lightweight `config/CC0_THINGS_CATALOG.json`
is version-tracked so any agent can search instantly.
"""

from __future__ import annotations

import argparse
import json
from typing import Any

from v9_common import CONFIG_DIR, PROJECT_ROOT, load_json

CATALOG_PATH = CONFIG_DIR / "CC0_THINGS_CATALOG.json"


def search_cc0_things(query: str = "", category: str = "", limit: int = 20) -> list[dict[str, Any]]:
    data = load_json(CATALOG_PATH)
    q = query.strip().lower()
    cat = category.strip().lower()
    hits: list[dict[str, Any]] = []
    for item in data.get("models") or []:
        if cat and item.get("category", "").lower() != cat:
            continue
        if q and q not in item.get("id", "").lower() and q not in item.get("relPath", "").lower():
            continue
        exists_local = (PROJECT_ROOT / item["relPath"]).is_file()
        hits.append({**item, "localPresent": exists_local})
        if len(hits) >= limit:
            break
    return hits


def stats_cc0_things() -> dict[str, Any]:
    data = load_json(CATALOG_PATH)
    local_count = sum(1 for m in (data.get("models") or []) if (PROJECT_ROOT / m["relPath"]).is_file())
    world_local = sum(1 for w in (data.get("worldAssets") or []) if (PROJECT_ROOT / w["relPath"]).is_file())
    return {
        "license": data.get("license"),
        "indexedGlbCount": data.get("totalGlbCount", 0),
        "localPresentCount": local_count,
        "categories": data.get("countsByCategory", {}),
        "worldAssetsIndexed": len(data.get("worldAssets") or []),
        "worldAssetsLocal": world_local,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Search/inspect 447 CC0 1.0 local GLB props + Natural Earth vector map.")
    sub = ap.add_subparsers(dest="cmd", required=False)
    sub.add_parser("stats")
    p_s = sub.add_parser("search")
    p_s.add_argument("query", nargs="?", default="")
    p_s.add_argument("--category", default="")
    p_s.add_argument("--limit", type=int, default=20)
    ns = ap.parse_args(argv)
    if ns.cmd == "search":
        print(json.dumps(search_cc0_things(ns.query, category=ns.category, limit=ns.limit), indent=2))
        return 0
    print(json.dumps(stats_cc0_things(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
