#!/usr/bin/env python3
"""Claim ledger & anti-hallucination gate (`QA-FAC-01`, Stage #02 v2)."""

from __future__ import annotations

import argparse
import ast
import datetime as dt
from fractions import Fraction
import re
import sys
import urllib.parse
from pathlib import Path
from typing import Any

from v9_common import PLACEHOLDER_PATTERNS, load_json

CLAIM_TAG_RE = re.compile(r"\[CLAIM:([A-Za-z0-9_-]+)\]")
# Unicode-safe quantitative detector: ASCII 0-9 + Devanagari ०-९ (\u0966-\u096F) + Hindi/EN magnitudes & units.
STAT_TEXT_RE = re.compile(
    r"(?:[\d\u0966-\u096F]+(?:[.,][\d\u0966-\u096F]+)?\s*(?:%|प्रतिशत|करोड़|लाख|अरब|हज़ार|हजार|crore|lakh|billion|million|trillion|km|mm|nm|mg|bpm|lufs)"
    r"|[₹$€]\s*[\d\u0966-\u096F]"
    r"|\b(?:19|20)\d{2}\b"
    r"|\b(?:crore|lakh|billion|million|trillion)\b"
    r"|(?:करोड़|लाख|अरब|प्रतिशत))",
    re.I,
)
_STRICT_NUM_RE = re.compile(r"^-?(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?%?$")

_TWO_PART_SUFFIXES = frozenset({
    "gov.in", "nic.in", "co.in", "org.in", "ac.in", "net.in", "res.in",
    "co.uk", "gov.uk", "ac.uk", "org.uk", "com.au", "gov.au", "co.jp",
})

PRIMARY_REGULATOR_DOMAINS = frozenset({
    "sebi.gov.in", "rbi.org.in", "mca.gov.in", "sec.gov", "federalreserve.gov",
    "who.int", "nih.gov", "cdc.gov", "icmr.gov.in", "pubmed.ncbi.nlm.nih.gov",
    "ncbi.nlm.nih.gov", "worldbank.org", "imf.org",
})

MEDICAL_AUTHORITY_DOMAINS = frozenset({
    "pubmed.ncbi.nlm.nih.gov", "ncbi.nlm.nih.gov", "who.int", "cdc.gov", "nih.gov",
    "icmr.gov.in", "doi.org", "openalex.org", "nature.com", "thelancet.com",
    "nejm.org", "bmj.com", "cochranelibrary.com", "jamanetwork.com",
})

CLAIM_CATEGORY_TTL_DAYS: dict[str, int] = {
    "live_market_fx_news": 7,
    "regulatory_legal_filing": 180,
    "macro_economy_stats": 365,
    "evergreen_science_anatomy": 1825,
    "indian_security_price": 365,
}

MEDICAL_BANNED_CLAIMS_RE = re.compile(
    r"(?:guaranteed\s+cure|verified\s+health\s+source|cures?\s+cancer|100%\s+cure|"
    r"कैंसर\s+का\s+पक्का\s+इलाज|पक्का\s+इलाज|सत्यापित\s+स्वास्थ्य\s+स्रोत)",
    re.I,
)


def _registrable_domain(url: str) -> str:
    """Extract normalized registrable domain from an HTTP(S) URL (stdlib only)."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
        host = (parsed.hostname or "").lower().rstrip(".")
    except Exception:
        return ""
    for prefix in ("www.", "m.", "en."):
        if host.startswith(prefix):
            host = host[len(prefix):]
    if not host:
        return ""
    parts = host.split(".")
    if len(parts) >= 3 and ".".join(parts[-2:]) in _TWO_PART_SUFFIXES:
        return ".".join(parts[-3:])
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return host


def _host_matches_set(url: str, domain_set: frozenset[str]) -> bool:
    try:
        host = (urllib.parse.urlparse(url.strip()).hostname or "").lower().rstrip(".")
    except Exception:
        return False
    return any(host == d or host.endswith(f".{d}") for d in domain_set)


def _parse_iso_date(raw: Any) -> dt.date | None:
    s = str(raw or "").strip()[:10]
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return None
    try:
        return dt.date.fromisoformat(s)
    except ValueError:
        return None


def _parse_claim_fraction(raw: Any, unit: str = "") -> Fraction:
    """Exact Fraction parser (zero float rounding drift; ported from Apache-2.0 financial_claim_verifier, L064)."""
    s = str(raw).strip().replace("−", "-")
    if len(s) > 40 or not _STRICT_NUM_RE.fullmatch(s):
        raise ValueError(f"unsupported numeric claim value '{s}'")
    is_pct = s.endswith("%")
    if unit == "%" and not is_pct:
        return Fraction(s.replace(",", "")) / 100
    val = Fraction(s.removesuffix("%").replace(",", ""))
    return val / 100 if is_pct else val


def _eval_fraction_ast(node: ast.AST, env: dict[str, Fraction]) -> Fraction:
    """Strict AST-only exact Fraction evaluator (zero eval/exec)."""
    if isinstance(node, ast.Expression):
        return _eval_fraction_ast(node.body, env)
    if isinstance(node, ast.Name):
        if node.id not in env:
            raise KeyError(f"unknown formula input '{node.id}'")
        return env[node.id]
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return Fraction(str(node.value))
    if isinstance(node, ast.UnaryOp):
        v = _eval_fraction_ast(node.operand, env)
        if isinstance(node.op, ast.UAdd):
            return v
        if isinstance(node.op, ast.USub):
            return -v
        raise ValueError(f"unsupported unary op {type(node.op).__name__}")
    if isinstance(node, ast.BinOp):
        left = _eval_fraction_ast(node.left, env)
        right = _eval_fraction_ast(node.right, env)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            if right == 0:
                raise ZeroDivisionError("division by zero in derived claim formula")
            return left / right
        raise ValueError(f"unsupported binary op {type(node.op).__name__}")
    raise ValueError(f"unsupported AST node {type(node).__name__}")


def verify_derived_claim(claim: dict[str, Any], claims_by_id: dict[str, dict[str, Any]]) -> list[str]:
    """Zero-tolerance exact Fraction proof check for optional `claim['derived']` arithmetic claims."""
    spec = claim.get("derived")
    if spec is None:
        return []
    cid = str(claim.get("id", "?"))
    if not isinstance(spec, dict):
        return [f"{cid}: 'derived' must be an object"]
    formula = str(spec.get("formula", "")).strip()
    inputs = spec.get("inputs")
    unit = str(spec.get("unit", "")).strip()
    result_raw = spec.get("result")
    if not formula or not isinstance(inputs, dict) or not inputs or result_raw is None:
        return [f"{cid}: 'derived' requires non-empty formula, inputs dict, and result"]
    env: dict[str, Fraction] = {}
    for role, ref_id in inputs.items():
        src = claims_by_id.get(str(ref_id))
        if src is None:
            return [f"{cid}: MISSING_INPUT_CLAIM '{ref_id}' for role '{role}'"]
        val_raw = src.get("numericValue", src.get("value"))
        if val_raw is None:
            return [f"{cid}: MISSING_NUMERIC_VALUE on input claim '{ref_id}'"]
        try:
            env[str(role)] = _parse_claim_fraction(val_raw, str(src.get("unit", "")).strip())
        except ValueError as exc:
            return [f"{cid}: UNREADABLE_INPUT '{ref_id}': {exc}"]
    try:
        tree = ast.parse(formula, mode="eval")
        computed = _eval_fraction_ast(tree, env)
        scale = Fraction(100) if unit in {"%", "pp"} else Fraction(1)
        expected = computed * scale
        proposed = Fraction(str(result_raw).strip().removesuffix("%").replace(",", ""))
    except Exception as exc:
        return [f"{cid}: DERIVED_FORMULA_ERROR: {exc}"]
    tol_raw = spec.get("tolerance", "0")
    try:
        tol = Fraction(str(tol_raw))
    except ValueError:
        return [f"{cid}: INVALID_TOLERANCE '{tol_raw}'"]
    if abs(proposed - expected) > tol:
        return [f"{cid}: DERIVED_RESULT_MISMATCH (proposed={float(proposed):g}{unit}, exact={float(expected):g}{unit})"]
    return []


def validate_claim_ledger(
    ledger: dict[str, Any],
    strict: bool = False,
    *,
    as_of: dt.date | None = None,
    niche: str = "",
) -> list[str]:
    errors: list[str] = []
    ref_date = as_of or dt.datetime.now(dt.timezone.utc).date()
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
        if MEDICAL_BANNED_CLAIMS_RE.search(text):
            errors.append(f"{cid}: prohibited medical claim phrase detected")

        conf = str(claim.get("confidence", "")).lower()
        if conf not in {"high", "medium", "low"}:
            errors.append(f"{cid}: invalid confidence '{conf}' (expected high|medium|low)")

        cat = str(claim.get("claimCategory") or "evergreen_science_anatomy").strip()
        # SEBI May 8, 2026 circular (eff. July 1, 2026): uniform 30-day lag for Indian security educational price data.
        if cat == "indian_security_price":
            pdate = _parse_iso_date(claim.get("priceDate"))
            if pdate is None:
                errors.append(f"{cid}: SEBI_30DAY_LAG_VIOLATION: indian_security_price missing valid ISO 'priceDate'")
            else:
                lag_days = (ref_date - pdate).days
                if lag_days < 30:
                    errors.append(f"{cid}: SEBI_30DAY_LAG_VIOLATION: priceDate {pdate} is only {lag_days}d old (< 30d required)")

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
            continue

        if strict:
            if any("example.org" in str(s.get("url", "")).lower() for s in valid_sources):
                errors.append(f"{cid}: strict mode rejects placeholder example.org URL")
            parsed_dates = [_parse_iso_date(s.get("retrieved")) for s in valid_sources]
            good_dates = [d for d in parsed_dates if d is not None]
            if not good_dates:
                errors.append(f"{cid}: strict mode requires 'retrieved' ISO date (YYYY-MM-DD)")
            elif cat in CLAIM_CATEGORY_TTL_DAYS:
                ttl = CLAIM_CATEGORY_TTL_DAYS[cat]
                newest = max(good_dates)
                age_days = (ref_date - newest).days
                if age_days > ttl:
                    errors.append(f"{cid}: stale source for category '{cat}' ({age_days}d > {ttl}d TTL)")

            is_numeric_or_sens = bool(claim.get("sensitive", False)) or bool(STAT_TEXT_RE.search(f"{text} {claim.get('value', '')}"))
            ev_quote = str(claim.get("evidenceQuote") or "").strip()
            if is_numeric_or_sens and "evidenceQuote" in claim and len(ev_quote) < 12:
                errors.append(f"{cid}: strict mode 'evidenceQuote' too short (< 12 chars)")

            is_med = str(claim.get("domain") or "").lower() == "medical" or niche.lower() == "medical_zach_3d"
            if is_med and not any(_host_matches_set(str(s.get("url", "")), MEDICAL_AUTHORITY_DOMAINS) for s in valid_sources):
                errors.append(f"{cid}: medical YMYL strict mode requires >= 1 peer-reviewed or public-health authority source")

        sensitive = bool(claim.get("sensitive", False))
        if sensitive:
            reg_domains = {d for d in (_registrable_domain(str(s.get("url", ""))) for s in valid_sources) if d}
            has_primary = any(_host_matches_set(str(s.get("url", "")), PRIMARY_REGULATOR_DOMAINS) for s in valid_sources)
            if len(valid_sources) < 2:
                errors.append(f"{cid}: sensitive claim requires >= 2 independent sources (found {len(valid_sources)})")
            elif len(reg_domains) < 2 and not has_primary:
                errors.append(
                    f"{cid}: sensitive claim sources share the same registrable domain ({sorted(reg_domains)}) — need >= 2 independent domains or a primary regulator/peer-review domain"
                )

    claims_by_id = {str(c.get("id", "")).strip(): c for c in claims if str(c.get("id", "")).strip()}
    for claim in claims:
        errors.extend(verify_derived_claim(claim, claims_by_id))

    return errors


def validate_episode_claims(
    episode: dict[str, Any],
    ledger: dict[str, Any],
    strict: bool = False,
    *,
    as_of: dt.date | None = None,
) -> list[str]:
    niche = str(episode.get("niche") or episode.get("channel") or "")
    errors = validate_claim_ledger(ledger, strict=strict, as_of=as_of, niche=niche)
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
        if text and STAT_TEXT_RE.search(text) and strict and not all_refs:
            errors.append(f"{bid}: strict mode detected uncited quantitative claim in narration '{text[:60]}'")

    return errors


def summarize_ledger(ledger: dict[str, Any], ledger_path: Path | None = None, as_of: dt.date | None = None, niche: str = "") -> dict[str, Any]:
    """Build compact `researchSummary` block for `brain_handoff.v1.json`."""
    import hashlib

    claims = list(ledger.get("claims") or [])
    domains = sorted({
        d
        for c in claims
        for s in (c.get("sources") or [])
        if isinstance(s, dict) and (d := _registrable_domain(str(s.get("url", ""))))
    })
    errs = validate_claim_ledger(ledger, strict=False, as_of=as_of, niche=niche)
    sebi_fail = any("SEBI_30DAY_LAG_VIOLATION" in e for e in errs)
    sha = hashlib.sha256(ledger_path.read_bytes()).hexdigest() if (ledger_path and ledger_path.is_file()) else ""
    return {
        "ledgerPath": ledger_path.name if ledger_path else "claim_ledger.json",
        "ledgerSha256": sha,
        "totalClaims": len(claims),
        "crossVerifiedCount": sum(1 for c in claims if c.get("crossVerified", ledger.get("crossVerified", False))),
        "distinctDomains": len(domains),
        "medicalYmyl": any(str(c.get("domain") or "").lower() == "medical" for c in claims) or niche.lower() == "medical_zach_3d",
        "sebiFinanceCheck": "FAIL" if sebi_fail else "PASS",
        "claimGateStatus": "FAIL" if errs else "PASS",
        "errors": errs[:10],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify claim_ledger.json and optional episode.v9.json citations.")
    parser.add_argument("--ledger", required=True, type=Path)
    parser.add_argument("--episode", type=Path, default=None)
    parser.add_argument("--strict", action="store_true", help="Enforce crossVerified=true, ISO dates, TTLs, medical authority & non-example.org URLs.")
    parser.add_argument("--as-of", default=None, help="Override reference ISO date (YYYY-MM-DD) for deterministic TTL/SEBI checks.")
    args = parser.parse_args(argv)

    as_of = _parse_iso_date(args.as_of) if args.as_of else None
    if args.as_of and as_of is None:
        print(f"ERROR: Invalid --as-of date '{args.as_of}' (expected YYYY-MM-DD)", file=sys.stderr)
        return 2

    ledger = load_json(args.ledger)
    if args.episode:
        episode = load_json(args.episode)
        errors = validate_episode_claims(episode, ledger, strict=args.strict, as_of=as_of)
    else:
        errors = validate_claim_ledger(ledger, strict=args.strict, as_of=as_of)

    if errors:
        print("QA-FAC-01 FAIL:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"QA-FAC-01 PASS ({len(ledger.get('claims', []))} claims verified)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
