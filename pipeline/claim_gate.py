#!/usr/bin/env python3
"""Claim ledger & anti-hallucination gate (`QA-FAC-01`)."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import PLACEHOLDER_PATTERNS, load_json

CLAIM_TAG_RE = re.compile(r"\[CLAIM:([A-Za-z0-9_-]+)\]")
STAT_TEXT_RE = re.compile(r"(\d+(?:\.\d+)?\s*%|\$|₹|\b\d{4}\b|\bcrore\b|\blakh\b|\bbillion\b|\bmillion\b)", re.I)


def validate_claim_ledger(ledger: dict[str, Any], strict: bool = False) -> list[str]:
    errors: list[str] = []
    if strict and not bool(ledger.get("crossVerified", False)):
        errors.append("strict mode: ledger missing top-level 'crossVerified': true after second-pass web check")
    claims = ledger.get("claims")
    if not isinstance(claims, list) or not claims:
        return ["Claim ledger must contain a non-empty 'claims' list."]

    seen_ids: set[str] = set()
    for idx, claim in enumerate(claims):
        prefix = f"claim[{idx}]"
        cid = str(claim.get("id", "")).strip()
        if not cid:
            errors.append(f"{prefix}: missing non-empty 'id'")
            continue
        if cid in seen_ids:
            errors.append(f"{prefix}: duplicate claim id '{cid}'")
        seen_ids.add(cid)

        text = str(claim.get("text", "")).strip()
        if len(text) < 8:
            errors.append(f"{cid}: 'text' is too short or missing")
        lower_blob = f"{text} {claim.get('value', '')}".lower()
        for pat in PLACEHOLDER_PATTERNS:
            if pat in lower_blob:
                errors.append(f"{cid}: banned placeholder phrase detected ('{pat}')")

        conf = str(claim.get("confidence", "")).lower()
        if conf not in {"high", "medium", "low"}:
            errors.append(f"{cid}: invalid confidence '{conf}' (expected high|medium|low)")

        sources = claim.get("sources")
        if not isinstance(sources, list) or not sources:
            errors.append(f"{cid}: must cite >= 1 source")
            continue

        valid_sources = [
            s for s in sources
            if isinstance(s, dict) and str(s.get("title", "")).strip() and str(s.get("url", "")).startswith("http")
        ]
        if not valid_sources:
            errors.append(f"{cid}: sources must contain 'title' and valid http(s) 'url'")
        if strict:
            if any("example.org" in str(s.get("url", "")).lower() for s in valid_sources):
                errors.append(f"{cid}: strict mode rejects placeholder example.org URL")
            if not any(re.match(r"^\d{4}-\d{2}-\d{2}$", str(s.get("retrieved", ""))) for s in valid_sources):
                errors.append(f"{cid}: strict mode requires 'retrieved' ISO date (YYYY-MM-DD)")

        sensitive = bool(claim.get("sensitive", False))
        if sensitive and len(valid_sources) < 2:
            errors.append(f"{cid}: sensitive claim requires >= 2 independent sources (found {len(valid_sources)})")

    return errors


def validate_episode_claims(episode: dict[str, Any], ledger: dict[str, Any], strict: bool = False) -> list[str]:
    errors = validate_claim_ledger(ledger, strict=strict)
    valid_ids = {str(c.get("id", "")).strip() for c in ledger.get("claims", [])}
    low_conf_ids = {
        str(c.get("id", "")).strip()
        for c in ledger.get("claims", [])
        if str(c.get("confidence", "")).lower() == "low"
    }

    beats = episode.get("beats", [])
    for b_idx, beat in enumerate(beats):
        bid = beat.get("id", f"beat[{b_idx}]")
        claim_refs = list(beat.get("claimRefs") or [])
        text = str(beat.get("narration", ""))
        tags = CLAIM_TAG_RE.findall(text)
        all_refs = set(claim_refs) | set(tags)

        for ref in sorted(all_refs):
            if ref not in valid_ids:
                errors.append(f"{bid}: references unknown claim id '{ref}'")
            if ref in low_conf_ids and "reported" not in text.lower() and "estimated" not in text.lower() and "अनुमान" not in text:
                errors.append(f"{bid}: low-confidence claim '{ref}' requires hedged wording ('reported'/'estimated'/'अनुमान')")

        # Check hero stat cards or quantitative overlays aren't detached from claim ledger
        visual_data = beat.get("visualData") or {}
        headline = str(visual_data.get("statValue") or visual_data.get("headline") or "")
        for blob in (text, headline):
            lower = blob.lower()
            for pat in PLACEHOLDER_PATTERNS:
                if pat in lower:
                    errors.append(f"{bid}: banned placeholder phrase '{pat}' found in visual/narration")
        if headline and STAT_TEXT_RE.search(headline) and not all_refs:
            errors.append(f"{bid}: displays quantitative stat '{headline}' without a linked claimRef in claim_ledger.json")

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify claim_ledger.json and optional episode.v9.json citations.")
    parser.add_argument("--ledger", required=True, type=Path)
    parser.add_argument("--episode", type=Path, default=None)
    parser.add_argument("--strict", action="store_true", help="Enforce crossVerified=true, ISO retrieved dates, and non-example.org URLs.")
    args = parser.parse_args(argv)

    ledger = load_json(args.ledger)
    if args.episode:
        episode = load_json(args.episode)
        errors = validate_episode_claims(episode, ledger, strict=args.strict)
    else:
        errors = validate_claim_ledger(ledger, strict=args.strict)

    if errors:
        print("QA-FAC-01 FAIL:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"QA-FAC-01 PASS ({len(ledger.get('claims', []))} claims verified)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
