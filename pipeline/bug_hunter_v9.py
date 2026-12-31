#!/usr/bin/env python3
"""Closed-Loop Static Bug Hunter (`pipeline/bug_hunter_v9.py`).

Unifies 3 fast pre-render defect-catching layers in a single CLI & GATE-09 hook:
  1. Dynamic Living Rules (`config/BUG_HUNTER_RULES.json` — auto-expanded by `factory.py learn`)
  2. Python Bug Hunter (`ruff check --select F,E9,B033,B904` when installed)
  3. TypeScript/React/Hooks Bug Hunter (`./node_modules/.bin/oxlint -D correctness src/` when installed)

Usage:
  python3 pipeline/bug_hunter_v9.py [--strict] [--json] [--skip-oxlint] [--skip-ruff]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from v9_common import CONFIG_DIR, PROJECT_ROOT, load_json

RULES_PATH = CONFIG_DIR / "BUG_HUNTER_RULES.json"


def _expand_globs(repo_root: Path, globs: list[str], excludes: list[str]) -> list[Path]:
    matched: dict[Path, None] = {}
    excluded_set: set[Path] = set()
    for pat in excludes:
        for p in repo_root.glob(pat):
            excluded_set.add(p.resolve())
    for pat in globs:
        for p in repo_root.glob(pat):
            rp = p.resolve()
            if p.is_file() and rp not in excluded_set:
                matched[p] = None
    return sorted(matched.keys())


def run_rule_scanner(
    repo_root: Path = PROJECT_ROOT,
    *,
    rules_override: list[dict[str, Any]] | None = None,
    validate_lesson_ids: bool = True,
) -> dict[str, Any]:
    rules_file = repo_root / "config" / "BUG_HUNTER_RULES.json"
    if rules_override is None and not rules_file.is_file():
        return {"ok": False, "rulesChecked": 0, "findings": [{"id": "RULES", "severity": "BLOCKER", "detail": "Missing BUG_HUNTER_RULES.json"}]}
    rules = list(rules_override) if rules_override is not None else list(load_json(rules_file).get("rules") or [])
    valid_lesson_ids: set[str] | None = None
    ledger_file = repo_root / "config" / "LESSONS_LEDGER.json"
    if validate_lesson_ids and ledger_file.is_file():
        valid_lesson_ids = {str(item.get("id", "")) for item in (load_json(ledger_file).get("lessons") or []) if item.get("id")}
    findings: list[dict[str, Any]] = []
    files_scanned: set[Path] = set()

    for rule in rules:
        rid = str(rule.get("id", "?"))
        lid = str(rule.get("lessonId", ""))
        if valid_lesson_ids is not None and lid and lid not in valid_lesson_ids:
            findings.append({
                "id": rid,
                "lessonId": lid,
                "severity": "BLOCKER",
                "file": "config/LESSONS_LEDGER.json",
                "line": 0,
                "detail": f"ORPHAN_LESSON_ID: {rid} references missing lesson '{lid}'",
                "fixHint": "Add the matching lesson to config/LESSONS_LEDGER.json before activating this rule.",
            })
        mode = str(rule.get("mode", "ban"))
        pattern = str(rule.get("pattern", ""))
        is_regex = bool(rule.get("isRegex", False))
        globs = list(rule.get("globs") or [])
        excludes = list(rule.get("exclude") or [])
        targets = _expand_globs(repo_root, globs, excludes)
        try:
            compiled = re.compile(pattern) if is_regex else None
        except re.error as exc:
            findings.append({"id": rid, "severity": "BLOCKER", "file": ",".join(globs), "line": 0, "detail": f"INVALID_REGEX: {exc}", "fixHint": rule.get("fixHint", "")})
            continue

        if mode == "require":
            if not targets:
                findings.append({"id": rid, "severity": "BLOCKER", "file": ",".join(globs), "line": 0, "detail": f"EMPTY_GLOB_TARGET: Missing required target for {pattern!r}", "fixHint": rule.get("fixHint", "")})
                continue
            hit_any = False
            for fp in targets:
                files_scanned.add(fp)
                txt = fp.read_text(encoding="utf-8", errors="replace")
                if (compiled.search(txt) if compiled else pattern in txt):
                    hit_any = True
                    break
            if not hit_any:
                findings.append({"id": rid, "severity": rule.get("severity", "HIGH"), "file": ",".join(globs), "line": 0, "detail": f"Required pattern missing: {pattern!r}", "fixHint": rule.get("fixHint", "")})
            continue

        # Default mode = "ban" (skip comment-only lines & explicit `bug-hunter-ignore:` annotations)
        skip_comments = bool(rule.get("skipComments", True))
        for fp in targets:
            files_scanned.add(fp)
            txt = fp.read_text(encoding="utf-8", errors="replace")
            for lineno, line in enumerate(txt.splitlines(), start=1):
                stripped = line.strip()
                if "bug-hunter-ignore:" in stripped:
                    continue
                if skip_comments and stripped.startswith(("//", "/*", "*", "#")):
                    continue
                hit = bool(compiled.search(line)) if compiled else (pattern in line)
                if hit:
                    rel = fp.relative_to(repo_root).as_posix()
                    findings.append({
                        "id": rid,
                        "lessonId": rule.get("lessonId", ""),
                        "severity": rule.get("severity", "HIGH"),
                        "file": rel,
                        "line": lineno,
                        "detail": line.strip()[:120],
                        "fixHint": rule.get("fixHint", ""),
                    })

    return {"ok": len(findings) == 0, "rulesChecked": len(rules), "filesScanned": len(files_scanned), "findings": findings}


def run_ruff(repo_root: Path = PROJECT_ROOT) -> dict[str, Any]:
    ruff_bin = shutil.which("ruff")
    if not ruff_bin:
        return {"ok": True, "status": "SKIP_MISSING", "errors": 0, "output": "ruff not installed"}
    res = subprocess.run(
        [ruff_bin, "check", "--select", "F,E9,B033,B904", "factory.py", "pipeline", "cloud"],
        cwd=str(repo_root),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    return {
        "ok": res.returncode == 0,
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "output": (res.stdout + res.stderr).strip(),
    }


def run_oxlint(repo_root: Path = PROJECT_ROOT) -> dict[str, Any]:
    local_bin = repo_root / "node_modules" / ".bin" / "oxlint"
    ox_bin = str(local_bin) if local_bin.is_file() else shutil.which("oxlint")
    if not ox_bin:
        return {"ok": True, "status": "SKIP_MISSING", "output": "oxlint not installed"}
    cloud_mjs = sorted(p.relative_to(repo_root).as_posix() for p in (repo_root / "cloud").glob("*.mjs")) if (repo_root / "cloud").is_dir() else []
    res = subprocess.run(
        [ox_bin, "-c", str(repo_root / ".oxlintrc.json"), "src", *cloud_mjs],
        cwd=str(repo_root),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    return {
        "ok": res.returncode == 0,
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "output": (res.stdout + res.stderr).strip(),
    }


def run_bug_hunt(
    repo_root: Path = PROJECT_ROOT,
    include_ruff: bool = True,
    include_oxlint: bool = True,
) -> dict[str, Any]:
    rules = run_rule_scanner(repo_root)
    ruff = run_ruff(repo_root) if include_ruff else {"ok": True, "status": "SKIP", "output": ""}
    ox = run_oxlint(repo_root) if include_oxlint else {"ok": True, "status": "SKIP", "output": ""}
    ok = bool(rules["ok"]) and bool(ruff["ok"]) and bool(ox["ok"])
    return {
        "schemaVersion": "bug_hunter.v1",
        "ok": ok,
        "rules": rules,
        "ruff": ruff,
        "oxlint": ox,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Closed-loop static bug hunter (rules + ruff + oxlint).")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--skip-ruff", action="store_true")
    ap.add_argument("--skip-oxlint", action="store_true")
    ns = ap.parse_args(argv)

    rep = run_bug_hunt(include_ruff=not ns.skip_ruff, include_oxlint=not ns.skip_oxlint)
    if ns.json:
        print(json.dumps(rep, indent=2))
    else:
        r = rep["rules"]
        print(f"[{'PASS' if r['ok'] else 'FAIL'}] RULES: {r['rulesChecked']} rules across {r['filesScanned']} file(s), findings={len(r['findings'])}")
        for f in r["findings"][:20]:
            print(f"  - {f['id']} ({f['severity']}) {f['file']}:{f['line']} -> {f['detail']} | FIX: {f['fixHint']}")
        print(f"[{'PASS' if rep['ruff']['ok'] else 'FAIL'}] RUFF ({rep['ruff']['status']})")
        if not rep["ruff"]["ok"]:
            print(rep["ruff"]["output"][:2000])
        print(f"[{'PASS' if rep['oxlint']['ok'] else 'FAIL'}] OXLINT ({rep['oxlint']['status']})")
        if not rep["oxlint"]["ok"]:
            print(rep["oxlint"]["output"][:2000])
        print(f"BUG HUNTER OVERALL: {'PASS' if rep['ok'] else 'FAIL'}")
    return 0 if rep["ok"] else (2 if ns.strict else 1)


if __name__ == "__main__":
    raise SystemExit(main())
