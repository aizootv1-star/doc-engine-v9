#!/usr/bin/env python3
"""YouTube 2026 Packaging Generator (3 A/B/C Watch-Time-Share variants + Valet-safe Mid-Rolls)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

from ad_safety_gate import validate_midroll_breaks
from v9_common import atomic_write_json, load_json


def _fmt_ts(sec: float) -> str:
    total = max(0, int(round(sec)))
    m, s = divmod(total, 60)
    h, m = divmod(m, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def select_valet_safe_midrolls(
    episode: dict[str, Any],
    min_intro_sec: float = 90.0,
    min_spacing_sec: float = 120.0,
    min_pause_ms: int = 500,
) -> list[float]:
    """Select chapter-end boundaries with >=500ms pause, outside intro/outro & tension spikes."""
    beats = episode.get("beats", [])
    total_dur = sum(float(b.get("durationSec", 0.0)) for b in beats)
    if total_dur < min_intro_sec + 60.0:
        return []

    candidates: list[float] = []
    cursor = 0.0
    last_selected = -9999.0
    for b in beats:
        dur = float(b.get("durationSec", 0.0))
        cursor += dur
        if cursor < min_intro_sec or cursor > (total_dur - 45.0):
            continue
        if (cursor - last_selected) < min_spacing_sec:
            continue
        pause_ms = int(b.get("voPauseAfterMs", 0))
        is_reset = bool(b.get("chapterReset", False))
        is_tension = bool(b.get("tensionPeak", False))
        if (pause_ms >= min_pause_ms or is_reset) and not is_tension:
            candidates.append(round(cursor, 2))
            last_selected = cursor
    return candidates


def build_packaging(episode: dict[str, Any], ledger: dict[str, Any] | None = None) -> dict[str, Any]:
    title = str(episode.get("title", "Documentary Investigation")).strip()
    niche = str(episode.get("niche", "geopolitics"))
    beats = episode.get("beats", [])

    # Extract top verified stat & chapter markers cleanly
    top_stat = ""
    if ledger and ledger.get("claims"):
        top_stat = str(ledger["claims"][0].get("value", "")).split("/")[0].strip()
    short_title = title[:54]

    chapters: list[dict[str, str]] = [{"time": "00:00", "label": "Cold Open"}]
    cursor = 0.0
    for b in beats:
        dur = float(b.get("durationSec", 0.0))
        if b.get("chapterTitle"):
            chapters.append({"time": _fmt_ts(cursor), "label": str(b["chapterTitle"])})
        cursor += dur

    # 3 distinct A/B/C Test & Compare angles optimizing Watch Time Share (3-element thumbnail rule)
    variants: list[dict[str, Any]] = [
        {
            "id": "A_MYSTERY",
            "angle": "Investigative Curiosity Gap",
            "title": short_title,
            "thumbMode": "paper_dossier",
            "thumbText": (top_stat or "HIDDEN TRUTH")[:18],
            "elements": ["host_shocked_or_intense_cutout", "map_or_evidence_prop", "vermilion_stamp_text"],
            "maxSizeBytes": 2_000_000,
        },
        {
            "id": "B_STAKES",
            "angle": "Personal Consequence & Numbers",
            "title": f"{title[:40]}: Why It Matters Now"[:56],
            "thumbMode": "carbon_split",
            "thumbText": "AB KYA HOGA?" if niche == "geopolitics" else "THE REAL COST",
            "elements": ["dark_carbon_half", "tabular_stat_badge", "hero_cutout"],
            "maxSizeBytes": 2_000_000,
        },
        {
            "id": "C_CONTRAST",
            "angle": "Illusion vs Reality Split",
            "title": f"Inside The {title[:44]}"[:56],
            "thumbMode": "diagonal_guillotine",
            "thumbText": "EXPOSED",
            "elements": ["mineral_vs_carbon_split", "single_subject_cutout", "minimal_2_word_hook"],
            "maxSizeBytes": 2_000_000,
        },
    ]

    midrolls = select_valet_safe_midrolls(episode)
    valet_errors = validate_midroll_breaks(episode, midrolls)
    if valet_errors:
        raise RuntimeError("Generated mid-roll breaks failed Valet validation: " + "; ".join(valet_errors))

    sources_block: list[str] = []
    if ledger:
        for c in ledger.get("claims", [])[:8]:
            for s in (c.get("sources") or [])[:1]:
                sources_block.append(f"- [{c.get('id')}] {s.get('title')}: {s.get('url')}")

    chapter_lines = "\n".join(f"{c['time']} {c['label']}" for c in chapters)
    description = (
        f"{title} — Primary-source visual investigation & data breakdown.\n\n"
        f"CHAPTERS:\n{chapter_lines}\n\n"
        f"VERIFIED SOURCES:\n" + ("\n".join(sources_block) if sources_block else "- Primary public archives cited on screen.")
    )

    return {
        "schemaVersion": "v9.0",
        "episodeSlug": episode.get("slug"),
        "testAndCompareGoal": "WatchTimeShare",
        "variants": variants,
        "chapters": chapters,
        "midRollBreaksSec": midrolls,
        "valetSafetyStatus": "PASS_HYBRID_AUTO_MANUAL",
        "description": description,
        "pinnedComment": "Which piece of evidence surprised you most? Let us know below.",
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build packaging.json with 2026 Test&Compare & Valet-safe Mid-Rolls.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)

    ep = load_json(args.episode)
    ledger_path = args.ledger or (args.episode.parent / "claim_ledger.json")
    ledger = load_json(ledger_path) if ledger_path.exists() else None
    out_path = args.out or (args.episode.parent / "packaging.json")

    pkg = build_packaging(ep, ledger)
    atomic_write_json(out_path, pkg)
    print(f"Wrote {out_path} ({len(pkg['variants'])} variants, {len(pkg['midRollBreaksSec'])} mid-roll breaks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
