#!/usr/bin/env python3
"""YPP advertiser safety & 2026 Mid-Roll Valet Safety validator (`QA-SAFE-01`)."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import load_json

# Patterns that commonly trigger limited ads / yellow icon if unframed in titles/hooks
HIGH_RISK_WORDS = (
    r"\bkill yourself\b",
    r"\bsuicide method\b",
    r"\bbehead(?:ed|ing)\b",
    r"\bchild abuse\b",
    r"\bpornograph\w*\b",
    r"\bterrorist tutorial\b",
)

RISK_REGEX = re.compile("|".join(HIGH_RISK_WORDS), re.I)


def validate_midroll_breaks(
    episode: dict[str, Any],
    breakpoints_sec: list[float],
    min_intro_sec: float = 90.0,
    min_spacing_sec: float = 120.0,
    min_pause_ms: int = 500,
) -> list[str]:
    """Validate 2026 YouTube Mid-Roll 'Valet System' non-interruptive rules."""
    errors: list[str] = []
    if not breakpoints_sec:
        return errors

    beats = episode.get("beats", [])
    cursor = 0.0
    beat_windows: list[tuple[float, float, dict[str, Any]]] = []
    for b in beats:
        dur = float(b.get("durationSec", 0.0))
        beat_windows.append((cursor, cursor + dur, b))
        cursor += dur

    total_dur = cursor
    sorted_bp = sorted(float(t) for t in breakpoints_sec)

    for idx, bp in enumerate(sorted_bp):
        if bp < min_intro_sec:
            errors.append(f"Mid-roll @{bp:.2f}s violates >= {min_intro_sec}s intro protection.")
        if total_dur > 0 and bp > total_dur - 45.0:
            errors.append(f"Mid-roll @{bp:.2f}s too close to outro (<45s remaining).")
        if idx > 0 and (bp - sorted_bp[idx - 1]) < min_spacing_sec:
            errors.append(
                f"Mid-roll @{bp:.2f}s too close to previous break @{sorted_bp[idx - 1]:.2f}s (<{min_spacing_sec}s)."
            )

        # Find nearest beat end within +-1.25s; break must land on a >=500ms breath/chapter reset
        matched = False
        for _, b_end, b in beat_windows:
            if abs(bp - b_end) <= 1.25:
                matched = True
                pause_ms = int(b.get("voPauseAfterMs", 0))
                is_chapter_end = bool(b.get("chapterReset", False))
                if pause_ms < min_pause_ms and not is_chapter_end:
                    errors.append(
                        f"Mid-roll @{bp:.2f}s near beat '{b.get('id')}' has pause {pause_ms}ms < {min_pause_ms}ms and is not a chapterReset (Valet Interruptive risk)."
                    )
                if b.get("tensionPeak", False):
                    errors.append(
                        f"Mid-roll @{bp:.2f}s lands on tensionPeak beat '{b.get('id')}' (Valet Interruptive risk)."
                    )
                break
        if beat_windows and not matched:
            errors.append(f"Mid-roll @{bp:.2f}s does not align cleanly with any beat/chapter boundary.")

    return errors


def validate_ad_safety(episode: dict[str, Any], packaging: dict[str, Any] | None = None) -> list[str]:
    errors: list[str] = []
    text_blobs: list[tuple[str, str]] = [
        ("episode.title", str(episode.get("title", ""))),
    ]
    for b in episode.get("beats", []):
        text_blobs.append((f"beat.{b.get('id')}", str(b.get("narration", ""))))
    if packaging:
        for idx, v in enumerate(packaging.get("variants", [])):
            text_blobs.append((f"packaging.variant[{idx}].title", str(v.get("title", ""))))
            text_blobs.append((f"packaging.variant[{idx}].thumbText", str(v.get("thumbText", ""))))

    for label, text in text_blobs:
        if m := RISK_REGEX.search(text):
            errors.append(f"{label}: high-risk YPP phrase '{m.group(0)}' detected")

    if packaging and "midRollBreaksSec" in packaging:
        errors.extend(validate_midroll_breaks(episode, packaging["midRollBreaksSec"]))

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate YPP safety and 2026 Mid-Roll Valet rules.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--packaging", type=Path, default=None)
    args = parser.parse_args(argv)

    episode = load_json(args.episode)
    packaging = load_json(args.packaging) if args.packaging and args.packaging.exists() else None
    errors = validate_ad_safety(episode, packaging)
    if errors:
        print("QA-SAFE-01 FAIL:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print("QA-SAFE-01 PASS (YPP & Mid-Roll Valet safe)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
