#!/usr/bin/env python3
"""Closed-Loop Self-Learning Recorder (`pipeline/learn_v9.py`).

Inspired by MIT `hussi9/skill-router` (`learn.py` append-only override log) and
`vendor/ecc_quality_gate`: turns a mistake into BOTH a permanent `LESSONS_LEDGER`
guard AND an active global `BUG_HUNTER_RULES.json` rule so it can NEVER silently repeat.

Usage:
  python3 factory.py learn --history
  python3 factory.py learn --title "..." --root-cause "..." --fix "..." --pattern "..." --glob "src/scenes/**/*.tsx" [--regex] [--severity HIGH] [--dry-run]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

from v9_common import PROJECT_ROOT, atomic_write_json, load_json


def _next_lesson_id(lessons: list[dict[str, Any]]) -> str:
    nums = []
    for item in lessons:
        m = re.match(r"^L(\d+)$", str(item.get("id", "")))
        if m:
            nums.append(int(m.group(1)))
    return f"L{(max(nums) if nums else 0) + 1:03d}"


def _next_rule_id(rules: list[dict[str, Any]]) -> str:
    nums = []
    for item in rules:
        m = re.match(r"^BH-(\d+)$", str(item.get("id", "")))
        if m:
            nums.append(int(m.group(1)))
    return f"BH-{(max(nums) if nums else 0) + 1:03d}"


def record_learning(
    *,
    title: str,
    root_cause: str,
    fix: str,
    pattern: str,
    globs: list[str],
    severity: str = "HIGH",
    is_regex: bool = False,
    target: str = "",
    check_type: str = "code_ban",
    mode: str = "ban",
    repo_root: Path = PROJECT_ROOT,
    dry_run: bool = False,
    allow_existing_hits: bool = False,
) -> dict[str, Any]:
    ledger_p = repo_root / "config" / "LESSONS_LEDGER.json"
    rules_p = repo_root / "config" / "BUG_HUNTER_RULES.json"
    log_p = repo_root / "config" / "LEARNING_LOG.jsonl"

    ledger = load_json(ledger_p)
    rules_doc = load_json(rules_p)
    lessons = list(ledger.get("lessons") or [])
    rules = list(rules_doc.get("rules") or [])

    # Deduplicate exact pattern + glob combinations so rules stay lean & clean
    dup_rule = next(
        (r for r in rules if r.get("pattern") == pattern and list(r.get("globs") or []) == globs),
        None,
    )
    if dup_rule is not None:
        return {"status": "duplicate_skipped", "existingRuleId": dup_rule.get("id"), "lessonId": dup_rule.get("lessonId")}

    if is_regex:
        re.compile(pattern)  # validate regex before saving!

    lid = _next_lesson_id(lessons)
    rid = _next_rule_id(rules)
    today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    resolved_target = target or (globs[0].replace("**/", "") if globs else "src/scenes/GsapMotionStage.tsx")

    lesson_entry: dict[str, Any] = {
        "id": lid,
        "date": today,
        "severity": severity,
        "title": title,
        "rootCause": root_cause,
        "fix": fix,
        "checkType": check_type,
        "target": resolved_target,
    }
    if check_type == "code_ban":
        lesson_entry["bannedPattern"] = pattern
    elif check_type in {"code_note", "workflow_gate"}:
        lesson_entry["requiredPattern"] = pattern

    rule_entry: dict[str, Any] = {
        "id": rid,
        "lessonId": lid,
        "severity": severity,
        "globs": globs,
        "pattern": pattern,
        "isRegex": is_regex,
        "mode": mode,
        "exclude": [],
        "fixHint": fix,
    }
    # Stage #08 pre-write dry-run self-test prevents committing invalid/self-matching rules!
    import bug_hunter_v9 as _bh

    scan_rep = _bh.run_rule_scanner(repo_root, rules_override=[rule_entry], validate_lesson_ids=False)
    if not scan_rep["ok"] and not allow_existing_hits:
        # Ignore empty-glob only for isolated temp dirs lacking source trees on non-require bans
        has_real_tree = (repo_root / "src").is_dir() or (repo_root / "pipeline").is_dir()
        blockers = [
            f for f in scan_rep["findings"]
            if not (not has_real_tree and "EMPTY_GLOB_TARGET" in str(f.get("detail", "")))
        ]
        if blockers:
            sample = "; ".join(f"{f.get('file')}:{f.get('line')} {f.get('detail')}" for f in blockers[:3])
            raise ValueError(f"LEARN_DRY_RUN_REJECTED: rule {rid} fails against current tree ({sample})")

    log_entry = {
        "ts": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "lessonId": lid,
        "ruleId": rid,
        "severity": severity,
        "title": title,
        "pattern": pattern,
        "globs": globs,
    }

    if not dry_run:
        # Atomic crash-safe write order: LESSONS_LEDGER first, then BUG_HUNTER_RULES (prevents orphan lessonId!)
        lessons.append(lesson_entry)
        ledger["lessons"] = lessons
        atomic_write_json(ledger_p, ledger)

        rules.append(rule_entry)
        rules_doc["rules"] = rules
        atomic_write_json(rules_p, rules_doc)

        with log_p.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(log_entry, ensure_ascii=False) + "\n")

    return {"status": "dry_run" if dry_run else "recorded", "lessonId": lid, "ruleId": rid, "lesson": lesson_entry, "rule": rule_entry}


def show_history(repo_root: Path = PROJECT_ROOT) -> list[dict[str, Any]]:
    log_p = repo_root / "config" / "LEARNING_LOG.jsonl"
    if not log_p.is_file():
        return []
    out: list[dict[str, Any]] = []
    for ln in log_p.read_text(encoding="utf-8", errors="replace").splitlines():
        if ln.strip():
            out.append(json.loads(ln))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Closed-loop self-learning mistake -> rule recorder.")
    ap.add_argument("--history", action="store_true")
    ap.add_argument("--title", default="")
    ap.add_argument("--root-cause", default="")
    ap.add_argument("--fix", default="")
    ap.add_argument("--pattern", default="")
    ap.add_argument("--glob", action="append", default=[])
    ap.add_argument("--severity", default="HIGH", choices=["LOW", "MEDIUM", "HIGH", "CRITICAL", "BLOCKER"])
    ap.add_argument("--regex", action="store_true")
    ap.add_argument("--target", default="")
    ap.add_argument("--check-type", default="code_ban", choices=["code_ban", "code_note", "workflow_gate", "file_exists"])
    ap.add_argument("--mode", default="ban", choices=["ban", "require"])
    ap.add_argument("--dry-run", action="store_true")
    ns = ap.parse_args(argv)

    if ns.history:
        hist = show_history()
        print(f"LEARNING LOG ({len(hist)} entries):")
        for h in hist[-20:]:
            print(f"  [{h['ts']}] {h['lessonId']} / {h['ruleId']} ({h['severity']}): {h['title']} -> {h['pattern']!r}")
        return 0

    if not (ns.title and ns.root_cause and ns.fix and ns.pattern and ns.glob):
        ap.error("--title, --root-cause, --fix, --pattern, and at least one --glob are required (or pass --history)")

    res = record_learning(
        title=ns.title,
        root_cause=ns.root_cause,
        fix=ns.fix,
        pattern=ns.pattern,
        globs=ns.glob,
        severity=ns.severity,
        is_regex=ns.regex,
        target=ns.target,
        check_type=ns.check_type,
        mode=ns.mode,
        dry_run=ns.dry_run,
    )
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
