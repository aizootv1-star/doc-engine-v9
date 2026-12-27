#!/usr/bin/env python3
"""Claim ledger & anti-hallucination gate (`QA-FAC-01`)."""

from __future__ import annotations

import argparse
import ast
from fractions import Fraction
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import PLACEHOLDER_PATTERNS, load_json

CLAIM_TAG_RE = re.compile(r"\[CLAIM:([A-Za-z0-9_-]+)\]")
STAT_TEXT_RE = re.compile(r"(\d+(?:\.\d+)?\s*%|\$|₹|\b\d{4}\b|\bcrore\b|\blakh\b|\bbillion\b|\bmillion\b)", re.I)
_STRICT_NUM_RE = re.compile(r"^-?(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?%?$")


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

    claims_by_id = {str(c.get("id", "")).strip(): c for c in claims if str(c.get("id", "")).strip()}
    for claim in claims:
        errors.extend(verify_derived_claim(claim, claims_by_id))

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
