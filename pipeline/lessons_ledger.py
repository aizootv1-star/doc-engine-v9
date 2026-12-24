#!/usr/bin/env python3
"""Persistent Anti-Amnesia Lessons Ledger Checker (`pipeline/lessons_ledger.py`).

Reads `config/LESSONS_LEDGER.json` and executes EVERY machine-checked regression guard
so mistakes learned in past chats can NEVER silently return in any future session.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from v9_common import CONFIG_DIR, PROJECT_ROOT, load_json

LEDGER_PATH = CONFIG_DIR / "LESSONS_LEDGER.json"


def run_lessons_checks(repo_root: Path = PROJECT_ROOT) -> dict[str, Any]:
    ledger_file = repo_root / "config" / "LESSONS_LEDGER.json"
    if not ledger_file.is_file():
        return {"ok": False, "passed": 0, "failed": 1, "results": [{"id": "LEDGER", "pass": False, "detail": "Missing LESSONS_LEDGER.json"}]}

    data = load_json(ledger_file)
    results: list[dict[str, Any]] = []
    for item in data.get("lessons") or []:
        lid = item["id"]
        ctype = item.get("checkType", "")
        target = repo_root / str(item.get("target", ""))
        ok = True
        detail = "ok"

        try:
            if ctype == "code_ban":
                if target.is_file():
                    txt = target.read_text(encoding="utf-8", errors="replace")
                    if item["bannedPattern"] in txt:
                        ok = False
                        detail = f"Banned pattern returned in {item['target']}: {item['bannedPattern']!r}"
                else:
                    detail = f"target absent ({item['target']})"
            elif ctype == "code_note":
                if not target.is_file():
                    ok = False
                    detail = f"Missing target {item['target']}"
                else:
                    txt = target.read_text(encoding="utf-8", errors="replace")
                    if item["requiredPattern"] not in txt:
                        ok = False
                        detail = f"Required pattern missing in {item['target']}: {item['requiredPattern']!r}"
            elif ctype == "file_exists":
                ok = target.is_file()
                detail = "ok" if ok else f"Missing file: {item['target']}"
            elif ctype == "dir_exists":
                ok = target.is_dir()
                detail = "ok" if ok else f"Missing dir: {item['target']}"
            elif ctype == "workflow_gate":
                if not target.is_file():
                    ok = False
                    detail = f"Missing workflow: {item['target']}"
                else:
                    txt = target.read_text(encoding="utf-8", errors="replace")
                    if item["requiredPattern"] not in txt:
                        ok = False
                        detail = f"Workflow missing required gate '{item['requiredPattern']}'"
            elif ctype == "equirect_scan":
                if target.is_file():
                    sys.path.insert(0, str(repo_root / "pipeline"))
                    import img2threejs_bridge as i2t  # type: ignore

                    res = i2t.check_equirectangular_texture(target)
                    ok = bool(res.get("ok"))
                    detail = "ok" if ok else "; ".join(res.get("issues") or ["invalid equirectangular map"])
                else:
                    detail = f"asset absent ({item['target']})"
            elif ctype == "catalog_min":
                if not target.is_file():
                    ok = False
                    detail = f"Missing catalog: {item['target']} (run python3 factory.py index)"
                else:
                    cat = load_json(target)
                    counts = cat.get("countsByEngine") or {}
                    errs = [
                        f"{eng}={counts.get(eng, 0)}<{mn}"
                        for eng, mn in (item.get("minCounts") or {}).items()
                        if counts.get(eng, 0) < mn
                    ]
                    ok = len(errs) == 0
                    detail = "ok" if ok else f"Catalog below floor: {', '.join(errs)}"
            elif ctype == "three_pin":
                pkg = load_json(target)
                pin = (pkg.get("dependencies") or {}).get("three", "")
                ok = pin == "0.187.0"
                detail = f"three={pin}" if ok else f"Expected exact pin '0.187.0', got {pin!r}"
            else:
                detail = f"unknown checkType {ctype}"
        except Exception as exc:
            ok = False
            detail = f"Exception: {exc}"

        results.append({
            "id": lid,
            "severity": item.get("severity", "INFO"),
            "title": item.get("title", ""),
            "pass": ok,
            "detail": detail,
        })

    passed = sum(1 for r in results if r["pass"])
    failed = len(results) - passed
    return {"ok": failed == 0, "total": len(results), "passed": passed, "failed": failed, "results": results}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Verify all persistent anti-amnesia lessons.")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--strict", action="store_true")
    ns = ap.parse_args(argv)

    rep = run_lessons_checks()
    if ns.json:
        print(json.dumps(rep, indent=2, ensure_ascii=False))
    else:
        for r in rep["results"]:
            flag = "PASS" if r["pass"] else "FAIL"
            print(f"[{flag}] {r['id']} ({r['severity']}): {r['title']} -> {r['detail']}")
        print(f"LESSONS LEDGER: {rep['passed']}/{rep['total']} PASS")
    return 0 if rep["ok"] else (2 if ns.strict else 1)


if __name__ == "__main__":
    raise SystemExit(main())
