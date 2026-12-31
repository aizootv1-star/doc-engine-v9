#!/usr/bin/env python3
"""YPP advertiser safety, Medical YMYL, SEBI 30-day & 2026 Mid-Roll Valet validator (`QA-SAFE-01`)."""

from __future__ import annotations

import argparse
import datetime as dt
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
    r"आत्महत्या\s+का\s+तरीका",
    r"खुद\s+को\s+मार",
)

RISK_REGEX = re.compile("|".join(HIGH_RISK_WORDS), re.I)

# YouTube 2026 3-bucket Medical Misinformation (Prevention, Treatment, Denial) — hard errors.
MEDICAL_MISINFO_PATTERNS: tuple[str, ...] = (
    r"\bcures?\s+cancer\b",
    r"\bguaranteed\s+cure\b",
    r"\binstead\s+of\s+chemotherapy\b",
    r"\bstop\s+taking\s+(?:your\s+)?(?:prescribed\s+)?medication\b",
    r"\bmiracle\s+mineral\s+solution\b",
    r"\bblack\s+salve\b",
    r"\bturpentine\s+cure\b",
    r"\bvaccines?\s+cause\s+autism\b",
    r"\bverified\s+health\s+source\b",
    r"कैंसर\s+का\s+पक्का\s+इलाज",
    r"पक्का\s+इलाज",
    r"कीमोथेरेपी\s+की\s+जगह",
    r"दवा\s+बंद\s+कर\s+दें",
    r"टीके\s+से\s+ऑटिज़्म",
    r"लहसुन\s+से\s+कैंसर",
)
MEDICAL_MISINFO_REGEX = re.compile("|".join(MEDICAL_MISINFO_PATTERNS), re.I)

MEDICAL_TERM_RE = re.compile(
    r"\b(?:heart|artery|vein|cancer|vaccine|diabetes|drug|dosage|surgery|organ|disease|therapy|clinical|patient|blood\s+pressure|cholesterol)\b"
    r"|(?:दिल|हृदय|धमनी|कैंसर|टीका|मधुमेह|दवा|इलाज|सर्जरी|बीमारी)",
    re.I,
)
MEDICAL_DISCLAIMER_RE = re.compile(
    r"(?:not\s+(?:a\s+)?(?:medical|clinical)\s+advice|educational\s+purposes?\s+only|"
    r"not\s+for\s+clinical\s+diagnosis|consult\s+(?:a\s+)?(?:doctor|physician|clinician)|"
    r"शैक्षिक\s+जानकारी|चिकित्सा\s+सलाह\s+नहीं)",
    re.I,
)

ADVERTISER_SENSITIVE_MAP = {
    r"\bwar\b": "maritime corridor disruption",
    r"\bbombing\b": "infrastructure shock",
    r"\bmurder\b": "fatal incident",
    r"\bscam\b": "off-ledger arbitrage",
    r"\bsmuggling\b": "shadow logistics",
    r"\bmafia\b": "illicit syndicate",
    r"युद्ध": "समुद्री गलियारा तनाव",
    r"बमबारी": "बुनियादी ढांचा झटका",
    r"हत्या": "घातक घटना",
    r"आत्महत्या": "गंभीर मानसिक स्वास्थ्य संकट",
    r"घोटाला": "लेखा-जोखा अनियमितता",
    r"तस्करी": "अवैध लॉजिस्टिक्स",
    r"माफिया": "गैर-कानूनी सिंडिकेट",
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


def _parse_iso(raw: Any) -> dt.date | None:
    s = str(raw or "").strip()[:10]
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return None
    try:
        return dt.date.fromisoformat(s)
    except ValueError:
        return None


def validate_ad_safety_detailed(
    episode: dict[str, Any],
    packaging: dict[str, Any] | None = None,
    *,
    ledger: dict[str, Any] | None = None,
    require_medical_disclaimer: bool | None = None,
    as_of: dt.date | None = None,
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    ref_date = as_of or dt.datetime.now(dt.timezone.utc).date()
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
        if m_med := MEDICAL_MISINFO_REGEX.search(text):
            errors.append(f"{label}: medical misinformation / prohibited health claim '{m_med.group(0)}' detected")

    # High-CPM Finance/Business keyword density check on Title + Description
    meta_text = str(episode.get("title", "")).lower()
    if packaging:
        meta_text += " " + str(packaging.get("description", ""))[:240].lower()
    cpm_hits = sum(1 for term in HIGH_CPM_FINANCE_TERMS if term in meta_text)
    if cpm_hits < 2:
        warnings.append(
            f"Low high-CPM finance/supply-chain keyword density in Title+Description ({cpm_hits} < 2 recommended)."
        )

    full_text = " ".join(txt for _, txt in text_blobs)
    disc_blob = " ".join([
        full_text,
        str(episode.get("disclaimer") or ""),
        " ".join(str(x) for x in (episode.get("disclaimers") or [])),
        str((packaging or {}).get("description") or ""),
    ])
    niche_l = str(episode.get("niche") or episode.get("channel") or "").lower()

    # Medical YMYL educational disclaimer gate
    med_hits = len(MEDICAL_TERM_RE.findall(full_text))
    is_medical = niche_l == "medical_zach_3d" or med_hits >= 2
    if is_medical and not MEDICAL_DISCLAIMER_RE.search(disc_blob):
        enforce_med = (packaging is not None) if require_medical_disclaimer is None else require_medical_disclaimer
        msg = "MEDICAL_YMYL_DISCLAIMER: Medical/health content missing non-clinical educational disclaimer (e.g. 'educational purposes only / not medical advice / शैक्षिक जानकारी')."
        if enforce_med:
            errors.append(msg)
        else:
            warnings.append(msg)

    # India SEBI May 8, 2026 circular (eff. July 1, 2026): uniform 30-day lag for educational market-price data
    if (niche_l in {"wealth", "business", "postmortem", "finance"} or SEBI_INDIA_MARKET_RE.search(full_text)) and SEBI_INDIA_MARKET_RE.search(full_text):
        if not SEBI_LAG_DISCLAIMER_RE.search(disc_blob):
            warnings.append(
                "SEBI_30DAY_LAG_CHECK: Script references Indian securities/market prices without a 30-day data-lag or 'educational only / not investment advice' disclosure (SEBI May 2026 circular, eff. July 1, 2026)."
            )

    if ledger:
        for claim in ledger.get("claims") or []:
            if str(claim.get("claimCategory") or "").strip() == "indian_security_price":
                pdate = _parse_iso(claim.get("priceDate"))
                cid = str(claim.get("id") or "?")
                if pdate is None:
                    errors.append(f"{cid}: SEBI_30DAY_LAG_VIOLATION: indian_security_price missing valid ISO 'priceDate'")
                elif (ref_date - pdate).days < 30:
                    errors.append(f"{cid}: SEBI_30DAY_LAG_VIOLATION: priceDate {pdate} is {(ref_date - pdate).days}d old (< 30d lag required)")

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


def validate_ad_safety(
    episode: dict[str, Any],
    packaging: dict[str, Any] | None = None,
    *,
    ledger: dict[str, Any] | None = None,
    require_medical_disclaimer: bool | None = None,
    as_of: dt.date | None = None,
) -> list[str]:
    errors, _ = validate_ad_safety_detailed(
        episode,
        packaging,
        ledger=ledger,
        require_medical_disclaimer=require_medical_disclaimer,
        as_of=as_of,
    )
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate YPP safety, Medical YMYL, SEBI 30-day & Mid-Roll Valet rules.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--packaging", type=Path, default=None)
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--show-warnings", action="store_true")
    parser.add_argument("--require-medical-disclaimer", action="store_true")
    parser.add_argument("--as-of", default=None)
    args = parser.parse_args(argv)

    episode = load_json(args.episode)
    packaging = load_json(args.packaging) if args.packaging and args.packaging.exists() else None
    ledger = load_json(args.ledger) if args.ledger and args.ledger.exists() else None
    as_of = _parse_iso(args.as_of) if args.as_of else None
    errors, warnings = validate_ad_safety_detailed(
        episode,
        packaging,
        ledger=ledger,
        require_medical_disclaimer=True if args.require_medical_disclaimer else None,
        as_of=as_of,
    )
    if args.show_warnings and warnings:
        print("QA-SAFE-01 WARNINGS:")
        for w in warnings:
            print(f"  ! {w}")
    if errors:
        print("QA-SAFE-01 FAIL:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print("QA-SAFE-01 PASS (YPP, Medical YMYL, SEBI 30d & Mid-Roll Valet safe)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
