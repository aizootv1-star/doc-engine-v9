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

ADVERTISER_SENSITIVE_MAP = {
    r"\bwar\b": "maritime corridor disruption",
    r"\bbombing\b": "infrastructure shock",
    r"\bmurder\b": "fatal incident",
    r"\bscam\b": "off-ledger arbitrage",
    r"\bsmuggling\b": "shadow logistics",
    r"\bmafia\b": "illicit syndicate",
}
SENSITIVE_REGEX = re.compile("|".join(ADVERTISER_SENSITIVE_MAP.keys()), re.I)

HIGH_CPM_FINANCE_TERMS = (
    "supply chain",
    "customs",
    "tariff",
    "crude",
    "freight",
    "insurance",
    "trade",
    "shipping",
    "oil",
    "dollar",
    "rupee",
    "billion",
    "crore",
    "market",
    "chokepoint",
    "economy",
    "export",
    "import",
)

SEBI_INDIA_MARKET_RE = re.compile(
    r"\b(?:sebi|nse|bse|nifty|sensex|share\s+price|stock\s+price|stock\s+tip|target\s+price|multibagger|ipo\s+listing)\b",
    re.I,
)
SEBI_LAG_DISCLAIMER_RE = re.compile(
    r"(?:30[\s-]*day|thirty[\s-]*day|lagged\s+data|delayed\s+data|educational\s+purposes?\s+only|not\s+(?:sebi[- ]registered|investment\s+advice))",
    re.I,
)


def sanitize_for_ypp(text: str) -> str:
    """Replace yellow-dollar documentary words with advertiser-safe high-CPM equivalents."""
    out = text
    for pat, repl in ADVERTISER_SENSITIVE_MAP.items():
        out = re.sub(pat, repl, out, flags=re.I)
    return out


def validate_ad_safety_detailed(
    episode: dict[str, Any], packaging: dict[str, Any] | None = None
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    text_blobs: list[tuple[str, str]] = [
        ("episode.title", str(episode.get("title", ""))),
    ]
    t_acc = 0.0
    for b in episode.get("beats", []):
        nar = str(b.get("narration", ""))
        text_blobs.append((f"beat.{b.get('id')}", nar))
        if t_acc <= 45.0:
            if m := SENSITIVE_REGEX.search(nar):
                warnings.append(
                    f"beat.{b.get('id')} (0-45s hook): yellow-dollar word '{m.group(0)}' — consider '{sanitize_for_ypp(m.group(0))}'"
                )
        t_acc += float(b.get("durationSec", 0.0))

    if packaging:
        for idx, v in enumerate(packaging.get("variants", [])):
            v_title = str(v.get("title", ""))
            v_thumb = str(v.get("thumbText", ""))
            text_blobs.append((f"packaging.variant[{idx}].title", v_title))
            text_blobs.append((f"packaging.variant[{idx}].thumbText", v_thumb))
            for field_name, val in (("title", v_title), ("thumbText", v_thumb)):
                if m := SENSITIVE_REGEX.search(val):
                    warnings.append(
                        f"packaging.variant[{idx}].{field_name}: sensitive trigger '{m.group(0)}'"
                    )

    for label, text in text_blobs:
        if m := RISK_REGEX.search(text):
            errors.append(f"{label}: high-risk YPP phrase '{m.group(0)}' detected")

    # High-CPM Finance/Business keyword density check on Title + Description
    meta_text = str(episode.get("title", "")).lower()
    if packaging:
        meta_text += " " + str(packaging.get("description", ""))[:240].lower()
    cpm_hits = sum(1 for term in HIGH_CPM_FINANCE_TERMS if term in meta_text)
    if cpm_hits < 2:
        warnings.append(
            f"Low high-CPM finance/supply-chain keyword density in Title+Description ({cpm_hits} < 2 recommended)."
        )

    # India SEBI May 2026 (eff. July 1, 2026) uniform 30-day educational market-price data lag check
    full_text = " ".join(txt for _, txt in text_blobs)
    niche_l = str(episode.get("niche") or episode.get("channel") or "").lower()
    if (niche_l in {"wealth", "business", "postmortem", "finance"} or SEBI_INDIA_MARKET_RE.search(full_text)) and SEBI_INDIA_MARKET_RE.search(full_text):
        if not SEBI_LAG_DISCLAIMER_RE.search(full_text):
            warnings.append(
                "SEBI_30DAY_LAG_CHECK: Script references Indian securities/market prices without a 30-day data-lag or 'educational only / not investment advice' disclosure (SEBI May 2026 circular, eff. July 1, 2026)."
            )

    if packaging and "midRollBreaksSec" in packaging:
        errors.extend(validate_midroll_breaks(episode, packaging["midRollBreaksSec"]))

    return errors, warnings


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
    errors, _ = validate_ad_safety_detailed(episode, packaging)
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
