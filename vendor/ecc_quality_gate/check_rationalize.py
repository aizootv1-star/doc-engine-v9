#!/usr/bin/env python3
"""On-demand anti-laziness & disk-space linter wrapping MIT `quality_gate.py`.

Does NOT install any Stop hook or touch ~/.claude/. Checks a Markdown/text
report for rationalization phrases ("skipping tests for now", "pre-existing
issue", etc.) and reports free disk space via `quality_gate.check_disk()`.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from quality_gate import RATIONALIZE, check_disk


def scan_text(text: str) -> list[dict[str, str]]:
    hits: list[dict[str, str]] = []
    for pattern in RATIONALIZE:
        for m in re.finditer(pattern, text, re.IGNORECASE):
            hits.append({"pattern": pattern, "match": m.group(0)[:120]})
    return hits


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Scan report/summary text for rationalization excuses & check free disk.")
    ap.add_argument("file", nargs="?", type=Path, help="Text/Markdown file to lint (omit to read stdin)")
    ap.add_argument("--min-gb", type=int, default=0, help="Fail if free home disk GB is below this threshold")
    ap.add_argument("--json", action="store_true")
    ns = ap.parse_args(argv)

    if ns.file is not None:
        text = ns.file.read_text(encoding="utf-8", errors="replace")
    else:
        text = sys.stdin.read()

    hits = scan_text(text)
    free_gb = check_disk()
    low_disk = bool(ns.min_gb > 0 and free_gb is not None and free_gb < ns.min_gb)
    ok = (not hits) and (not low_disk)

    payload = {"ok": ok, "hits": hits, "freeDiskGb": free_gb, "lowDisk": low_disk}
    if ns.json:
        print(json.dumps(payload, indent=2))
    else:
        print(f"ECC-LINT: {'PASS' if ok else 'FAIL'} | hits={len(hits)} | free_disk_gb={free_gb}")
        for h in hits:
            print(f"  - RATIONALIZE: {h['match']!r}")
        if low_disk:
            print(f"  - LOW_DISK: {free_gb} GB < {ns.min_gb} GB")
    return 0 if ok else 2


if __name__ == "__main__":
    raise SystemExit(main())
