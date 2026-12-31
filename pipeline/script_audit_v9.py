#!/usr/bin/env python3
"""Stage #01 — Unified 10-Axis Script, Hook, Chekhov & TTS Hygiene Auditor (stdlib-only).

Reuses `hinglish_hookscore.py` (Unicode/Devanagari-safe + inline 21 hook formulas) and
`vendor/first_reader/scripts/{signals, skim}.py` (zero duplicated NLP logic, zero heavy deps).

Accepts:
  - Raw `.txt` / `.md` scripts
  - `episode.v9.json`
  - `plan/brain_handoff.v1.json`

Usage:
  python3 factory.py script-audit <file> [--mode shorts|long] [--target-sec N] [--strict] [--fix-tts] [--json]
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
FIRST_READER_DIR = ROOT_DIR / "vendor" / "first_reader" / "scripts"

for _p in (str(PIPELINE_DIR), str(FIRST_READER_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import hinglish_hookscore as hh  # type: ignore  # noqa: E402
import signals as fr_signals  # type: ignore  # noqa: E402
import skim as fr_skim  # type: ignore  # noqa: E402

# Disjoint acronym tables for Gemini 3.8 Flash TTS (`Enceladus`) pronunciation control.
INITIALISMS: tuple[str, ...] = (
    "ICU", "ECG", "EEG", "MRI", "CT", "UPI", "RBI", "GST", "PAN", "EMI", "KYC",
    "GDP", "CPI", "IMF", "CEO", "CTO", "CFO", "COO", "GPU", "CPU", "NPU", "TPU",
    "API", "SDK", "CLI", "URL", "DNS", "SSL", "TLS", "HTTP", "HTTPS", "TCP", "IP",
    "RGB", "HDR", "FPS", "LUT", "SSS", "PBR", "SDF", "VFX", "SFX", "BGM", "TTS",
    "ASR", "CTC", "LLM", "VLM", "USB", "RAM", "ROM", "SSD", "OTP", "SMS", "ATM",
    "PDF", "PNG", "JPG", "MP4", "WAV", "AAC", "BPM", "LUFS", "AI", "ML", "AR", "VR",
)

WORD_ACRONYMS: frozenset[str] = frozenset({
    "SEBI", "NASA", "ISRO", "NATO", "OPEC", "CUDA", "JSON", "HTML", "YAML", "SQL",
    "SIM", "PIN", "NIFTY", "SENSEX", "VRAM", "BIOS", "LASER", "RADAR", "SCUBA",
    "ASEAN", "BRICS", "UNESCO", "UNICEF", "WHO", "SARS", "AIDS", "FEMA", "CERN",
})

# Target speaking paces (words per second) measured for crisp Hindi/Hinglish/English doc narration.
WPS_TARGETS: dict[str, float] = {
    "hi": 2.35,
    "devanagari": 2.35,
    "hinglish": 2.55,
    "en": 2.75,
    "english": 2.75,
}

BANNED_OPENING_PATTERNS: tuple[str, ...] = (
    r"\bhey\s+guys\b",
    r"\bwelcome\s+back\b",
    r"\bhello\s+(?:everyone|friends|dosto)\b",
    r"\bnamaskar\s+dosto\b",
    r"\baaj\s+ki\s+(?:is\s+)?video\s+mein\b",
    r"\btoh\s+dosto\s+shuru\s+karte\b",
    r"\bchaliye\s+dekhte\s+hain\b",
    r"\bin\s+this\s+video\b",
    r"\bdon'?t\s+forget\s+to\s+(?:like|subscribe)\b",
    r"\bsubscribe\s+before\s+we\s+start\b",
    r"नमस्कार\s+दोस्तों",
    r"आज\s+की\s+(?:इस\s+)?वीडियो\s+में",
    r"स्वागत\s+है",
)

CAUSAL_PATTERNS: tuple[str, ...] = (
    r"\b(?:lekin|magar|parantu|isliye|islie|kyunki|kyonki|halanki|jabki|balki|varn[aa]|warna)\b",
    r"\b(?:but|however|therefore|because|yet|instead|unless|otherwise|so\s+that|which\s+means)\b",
    r"(?:लेकिन|मगर|परंतु|इसलिए|क्योंकि|हालांकि|जबकि|बल्कि|वरना|नहीं\s+तो)",
)

ADDITIVE_PATTERNS: tuple[str, ...] = (
    r"\b(?:aur\s+phir|uske\s+baad|iske\s+baad|fir\s+uske|and\s+then|after\s+that|next\s+up|also)\b",
    r"(?:और\s+फिर|उसके\s+बाद|इसके\s+बाद|फिर\s+उसने)",
)

OPEN_LOOP_PATTERNS: tuple[str, ...] = (
    r"\?",
    r"\b(?:lekin\s+catch|asli\s+sach|yahan\s+game|ruko|peeche|andar|raaz|kyun|kaise|kya\s+hoga|ab\s+dekh)\b",
    r"\b(?:but\s+here'?s|until|before\s+you|secret|hidden|why|how|watch\s+what|turns?\s+out)\b",
    r"(?:लेकिन\s+कैच|असली\s+सच|रुको|अंदर|पीछे|राज़|क्यों|कैसे|आगे\s+क्या)",
)

CHEKHOV_PLANT_RE = re.compile(r"\[CHEKHOV_PLANT(?::([A-Za-z0-9_-]+))?\]", re.I)
CHEKHOV_PAYOFF_RE = re.compile(r"\[CHEKHOV_PAYOFF(?::([A-Za-z0-9_-]+))?\]", re.I)
RAW_MARKER_RE = re.compile(
    r"\[(?:CLAIM|ACT|BGM_DROP_MS|CHEKHOV_PLANT|CHEKHOV_PAYOFF|HOOK|HOOK_IN_MEDIAS_RES|"
    r"HUMAN_ANCHOR|ANCHOR|SYSTEMIC_MYTH|MYTH|MICRO_PAYOFF|REHOOK|REHOOK_BUT|"
    r"CALM_BEFORE_STORM|CALM|FALSE_RESOLUTION|FALSE_RES|CLIMAX|ECHO_OUTRO|ECHO|SILENCE)[^\]]*\]",
    re.I,
)
RAW_TTS_SYMBOL_RE = re.compile(r"(?:₹|\$|€|%|\[(?:CLAIM|ACT|CHEKHOV_|BGM_DROP_MS)|\*\*|__|`)")
INITIALISM_RE = re.compile(r"\b(" + "|".join(re.escape(x) for x in sorted(INITIALISMS, key=len, reverse=True)) + r")\b")
UNIT_EXPAND_EN: tuple[tuple[str, str], ...] = (
    (r"(\d+(?:\.\d+)?)\s*kHz\b", r"\1 kilohertz"),
    (r"(\d+(?:\.\d+)?)\s*MHz\b", r"\1 megahertz"),
    (r"(\d+(?:\.\d+)?)\s*GHz\b", r"\1 gigahertz"),
    (r"(\d+(?:\.\d+)?)\s*Hz\b", r"\1 hertz"),
    (r"(\d+(?:\.\d+)?)\s*mm\b", r"\1 millimeter"),
    (r"(\d+(?:\.\d+)?)\s*cm\b", r"\1 centimeter"),
    (r"(\d+(?:\.\d+)?)\s*km\b", r"\1 kilometer"),
    (r"(\d+(?:\.\d+)?)\s*ms\b", r"\1 millisecond"),
)


def _has_devanagari(text: str) -> bool:
    return bool(re.search(r"[\u0900-\u097F]", text))


def _clamp100(val: float) -> int:
    return max(0, min(100, int(round(val))))


def normalize_tts_spoken_text(text: str, lang: str = "hinglish") -> str:
    """Clean display/script text into `Enceladus`-safe `ttsSpokenText`."""
    out = RAW_MARKER_RE.sub(" ", text)
    out = out.replace("**", "").replace("__", "").replace("`", "")
    is_deva = lang in {"hi", "devanagari"} or (lang == "hinglish" and _has_devanagari(out))
    rupee_word = " रुपये " if is_deva else " rupaye "
    pct_word = " प्रतिशत " if is_deva else " percent "

    out = re.sub(r"₹\s*(\d[\d,.\u0966-\u096F]*)", rf"\1{rupee_word}", out)
    out = out.replace("₹", rupee_word)
    out = re.sub(r"\$\s*(\d[\d,.]*)", r"\1 dollar ", out)
    out = out.replace("$", " dollar ")
    out = re.sub(r"€\s*(\d[\d,.]*)", r"\1 euro ", out)
    out = out.replace("€", " euro ")
    out = re.sub(r"(\d[\d,.\u0966-\u096F]*)\s*%", rf"\1{pct_word}", out)
    out = out.replace("%", pct_word)
    out = out.replace("×", " guna ")

    for pat, repl in UNIT_EXPAND_EN:
        out = re.sub(pat, repl, out)

    def _space_init(m: re.Match[str]) -> str:
        tok = m.group(1)
        if tok in WORD_ACRONYMS:
            return tok
        return " ".join(list(tok))

    out = INITIALISM_RE.sub(_space_init, out)
    out = re.sub(r"\s{2,}", " ", out)
    out = re.sub(r"\s+([,.!?।॥—–:])", r"\1", out)
    return out.strip()


def check_tts_hygiene(spoken_text: str, display_text: str | None = None) -> dict[str, Any]:
    """Detect raw symbols, editorial tags, markdown, or unspaced initialisms inside TTS text."""
    raw_symbols = sorted(set(RAW_TTS_SYMBOL_RE.findall(spoken_text)))
    unspaced: list[str] = []
    for m in INITIALISM_RE.finditer(spoken_text):
        tok = m.group(1)
        if tok not in WORD_ACRONYMS:
            unspaced.append(tok)
    unspaced = sorted(set(unspaced))

    hard_issues: list[str] = []
    soft_issues: list[str] = []
    if raw_symbols:
        hard_issues.append(f"raw_tts_tokens:{','.join(raw_symbols[:8])}")
    if unspaced:
        soft_issues.append(f"unspaced_initialisms:{','.join(unspaced[:8])}")
    if display_text and RAW_MARKER_RE.search(display_text):
        soft_issues.append("editorial_tags_in_display_text")

    score = _clamp100(100 - len(raw_symbols) * 28 - len(unspaced) * 7)
    return {
        "score": score,
        "rawSymbols": raw_symbols,
        "unspacedInitialisms": unspaced,
        "hardIssues": hard_issues,
        "softIssues": soft_issues,
        "normalizedPreview": normalize_tts_spoken_text(spoken_text)[:220],
    }


def validate_chekhov_balance(items: list[Any]) -> dict[str, Any]:
    """Verify every `[CHEKHOV_PLANT]` has a matching or later `[CHEKHOV_PAYOFF]`."""
    plants: list[tuple[int, str]] = []
    payoffs: list[tuple[int, str]] = []
    for idx, item in enumerate(items):
        if isinstance(item, dict):
            kind = str(item.get("storyBeatType") or "").upper()
            text = str(item.get("narration") or item.get("spokenLine") or "")
            key = str(item.get("chekhovId") or item.get("bridgeObject") or "")
            if kind == "CHEKHOV_PLANT":
                plants.append((idx, key or f"__anon_{len(plants) + 1}"))
            elif kind == "CHEKHOV_PAYOFF":
                payoffs.append((idx, key or f"__anon_{len(payoffs) + 1}"))
        else:
            text = str(item)
        for m in CHEKHOV_PLANT_RE.finditer(text):
            plants.append((idx, m.group(1) or f"__anon_{len(plants) + 1}"))
        for m in CHEKHOV_PAYOFF_RE.finditer(text):
            payoffs.append((idx, m.group(1) or f"__anon_{len(payoffs) + 1}"))

    unpaid: list[str] = []
    out_of_order: list[str] = []
    matched_payoffs: set[int] = set()

    # Track explicit named tags separately from anonymous FIFO pairing.
    named_plants = [(i, k) for i, k in plants if not k.startswith("__anon_")]
    named_payoffs = [(i, k) for i, k in payoffs if not k.startswith("__anon_")]
    anon_plants = [i for i, k in plants if k.startswith("__anon_")]
    anon_payoffs = [i for i, k in payoffs if k.startswith("__anon_")]

    for pi, pk in named_plants:
        found = next(((j, yi, yk) for j, (yi, yk) in enumerate(named_payoffs) if yk == pk and j not in matched_payoffs), None)
        if found is None:
            unpaid.append(pk)
        else:
            j, yi, _ = found
            matched_payoffs.add(j)
            if yi < pi:
                out_of_order.append(pk)

    orphan_payoffs = [yk for j, (_, yk) in enumerate(named_payoffs) if j not in matched_payoffs]

    if len(anon_plants) > len(anon_payoffs):
        unpaid.extend([f"anon#{i}" for i in anon_plants[len(anon_payoffs):]])
    elif len(anon_payoffs) > len(anon_plants):
        orphan_payoffs.extend([f"anon#{i}" for i in anon_payoffs[len(anon_plants):]])

    for pi, yi in zip(anon_plants, anon_payoffs):
        if yi < pi:
            out_of_order.append(f"anon@{pi}->{yi}")

    balanced = not unpaid and not orphan_payoffs and not out_of_order
    score = 100 if balanced else _clamp100(100 - len(unpaid) * 35 - len(orphan_payoffs) * 20 - len(out_of_order) * 30)
    return {
        "balanced": balanced,
        "plantCount": len(plants),
        "payoffCount": len(payoffs),
        "unpaidPlants": unpaid,
        "orphanPayoffs": orphan_payoffs,
        "outOfOrder": out_of_order,
        "score": score,
    }


def measure_causal_vs_additive(text: str) -> dict[str, Any]:
    """Measure But/Therefore causal progression vs flat And-Then listing."""
    causal_hits = sum(len(re.findall(p, text, re.I)) for p in CAUSAL_PATTERNS)
    additive_hits = sum(len(re.findall(p, text, re.I)) for p in ADDITIVE_PATTERNS)
    denom = causal_hits + additive_hits
    ratio = round(causal_hits / max(1, denom), 3) if denom else 0.5
    if denom == 0:
        score = 62
    else:
        score = _clamp100(45 + ratio * 55 - max(0, additive_hits - causal_hits) * 6)
    return {
        "causalHits": causal_hits,
        "additiveHits": additive_hits,
        "causalRatio": ratio,
        "score": score,
    }


def first_reader_metrics(text: str, lang: str = "hinglish") -> dict[str, Any]:
    """Reuse `vendor/first_reader/scripts/{signals, skim}.py` directly (zero duplication)."""
    fr_lang = "en" if lang in {"en", "english"} else lang
    sents = fr_signals.sentences(text, lang=fr_lang)
    lens = [len(s.split()) for s in sents] or [0]
    mean_len = statistics.mean(lens) if lens else 0.0
    sd_len = statistics.pstdev(lens) if len(lens) > 1 else 0.0
    burstiness = round(sd_len / max(mean_len, 1.0), 2)
    total_w = max(1, sum(lens))
    nums = re.findall(r"(?<![\w$])[\w$]*\d[\w.,:%$-]*", text)
    nouns = fr_signals.proper_nouns(text)
    hedged = [s for s in sents if re.search(fr_signals.HEDGES, s, re.I)]
    certain = [s for s in sents if re.search(fr_signals.CERTAINTY, s, re.I)]
    admissions = [s for s in sents if re.search(fr_signals.ADMISSION, s, re.I)]
    portable = [
        s for s in sents
        if not re.search(r"\d", s)
        and not re.search(fr_signals.FIRST_PERSON, s)
        and not any(n in s for n in set(nouns))
    ]
    paras = fr_skim.paragraphs(text)
    scanner_opening = fr_skim.first_sentence(paras[0], lang=fr_lang) if paras else ""
    return {
        "sentences": len(sents),
        "words": total_w,
        "meanSentenceWords": round(mean_len, 1),
        "burstiness": burstiness,
        "numbersPer100w": round(len(nums) * 100 / total_w, 2),
        "namedEntities": len(nouns),
        "hedgedShare": round(len(hedged) / max(1, len(sents)), 2),
        "epistemicShare": round(len(set(hedged) | set(certain)) / max(1, len(sents)), 2),
        "admissions": len(admissions),
        "portableShare": round(len(portable) / max(1, len(sents)), 2),
        "scannerOpening": scanner_opening[:160],
    }


def _detect_lang(text: str) -> str:
    mix = hh.detect_script_mix(text)
    if mix["language"] == "devanagari":
        return "hi"
    if mix["language"] in {"hinglish_mixed", "roman_hinglish"}:
        return "hinglish"
    return "en"


def audit_script(
    lines: list[str] | str,
    *,
    mode: str = "shorts",
    target_sec: float | None = None,
    lang: str = "auto",
    display_texts: list[str] | None = None,
    beats: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run the 10-axis Script, Hook, Chekhov & TTS Hygiene audit."""
    if isinstance(lines, str):
        raw_lines = [ln.strip() for ln in re.split(r"\n+|(?<=[.!?।॥])\s+", lines.strip()) if ln.strip()]
        full_text = lines.strip()
    else:
        raw_lines = [str(ln).strip() for ln in lines if str(ln).strip()]
        full_text = " ".join(raw_lines).strip()

    if not raw_lines or not full_text:
        return {
            "ok": False,
            "verdict": "FAIL",
            "mode": mode,
            "score100": 0,
            "blockers": ["empty_script"],
            "warnings": [],
            "axes": {},
        }

    eff_lang = _detect_lang(full_text) if lang == "auto" else lang.lower()
    clean_full = RAW_MARKER_RE.sub(" ", full_text)
    clean_first = RAW_MARKER_RE.sub(" ", raw_lines[0]).strip()
    clean_last = RAW_MARKER_RE.sub(" ", raw_lines[-1]).strip()

    # 1. Hook score (first line / first 20 words, using inline 21-formula hinglish_hookscore)
    hook_res = hh.score_hook(" ".join(clean_first.split()[:24]))
    hook_score = int(hook_res["verdict"])

    # Banned slop greeting in Beat 0 = HARD blocker
    blockers: list[str] = []
    warnings: list[str] = []
    first_low = clean_first.lower()
    greeting_hits = [pat for pat in BANNED_OPENING_PATTERNS if re.search(pat, first_low, re.I)]
    if greeting_hits:
        blockers.append("banned_opening_greeting_or_slop")
    if hook_score < 60:
        warnings.append(f"weak_hook_score:{hook_score}<60(weakest={hook_res.get('weakest')})")

    # 2. Causal flow (But/Therefore vs And Then)
    causal = measure_causal_vs_additive(clean_full)
    if causal["additiveHits"] > causal["causalHits"] + 1:
        warnings.append("flat_and_then_progression")

    # 3. Chekhov plant/payoff balance (supports structured beats OR inline tags)
    chekhov = validate_chekhov_balance(beats if beats is not None else raw_lines)
    if chekhov["unpaidPlants"]:
        blockers.append(f"unpaid_chekhov_plant:{','.join(chekhov['unpaidPlants'])}")
    if chekhov["outOfOrder"]:
        blockers.append(f"chekhov_payoff_before_plant:{','.join(chekhov['outOfOrder'])}")
    if chekhov["orphanPayoffs"]:
        warnings.append(f"orphan_chekhov_payoff:{','.join(chekhov['orphanPayoffs'])}")

    # 4. Zeigarnik open-loop relay (opening + mid-body re-hooks)
    loop_hits = sum(len(re.findall(p, clean_full, re.I)) for p in OPEN_LOOP_PATTERNS)
    target_loops = 2 if mode == "shorts" else max(4, int((target_sec or 300) / 75))
    open_loop_score = _clamp100(min(100, 40 + (loop_hits / max(1, target_loops)) * 60))

    # 5. WPS pacing drift
    fr = first_reader_metrics(clean_full, lang=eff_lang)
    words = fr["words"]
    target_wps = WPS_TARGETS.get(eff_lang, 2.55)
    est_sec = round(words / target_wps, 2)
    if target_sec and target_sec > 0:
        actual_wps = words / target_sec
        drift_pct = round(abs(actual_wps - target_wps) / target_wps * 100, 1)
        wps_score = _clamp100(100 - max(0.0, drift_pct - 10.0) * 1.8)
        if drift_pct > 25.0:
            warnings.append(f"wps_drift:{actual_wps:.2f}_vs_{target_wps:.2f}_({drift_pct}%)")
    else:
        actual_wps = target_wps
        drift_pct = 0.0
        wps_score = 90 if words >= 8 else 65

    # 6. Sentence rhythm / burstiness (via vendor/first_reader)
    burst = fr["burstiness"]
    if 0.25 <= burst <= 0.85:
        rhythm_score = 92
    elif fr["sentences"] < 3:
        rhythm_score = 72
    else:
        rhythm_score = _clamp100(70 - abs(burst - 0.5) * 40)
    if fr["portableShare"] >= 0.75 and fr["sentences"] >= 4:
        warnings.append(f"high_portable_sentences:{fr['portableShare']}")

    # 7. Hinglish/language mix hygiene
    mix = hh.detect_script_mix(clean_full)
    if eff_lang == "hinglish":
        deva_r = mix["devanagari_ratio"]
        mix_score = 92 if (deva_r == 0.0 or 0.45 <= deva_r <= 0.85) else 76
    else:
        mix_score = 88

    # 8. Climax/twist placement (sweet spot ~65–90% of script)
    twist_idxs = [
        i for i, ln in enumerate(raw_lines)
        if re.search(r"(\[CHEKHOV_PAYOFF|\[CLIMAX|\basli\s+sach\b|\bgame\s+palat\b|\bparadox\b|\bturns?\s+out\b|असली\s+सच)", ln, re.I)
    ]
    if twist_idxs:
        twist_pos = (twist_idxs[-1] + 1) / max(1, len(raw_lines))
        twist_score = 95 if 0.55 <= twist_pos <= 0.95 else 72
    else:
        twist_pos = None
        twist_score = 68

    # 9. Loop-back close (shared keyword stem between opening & close, or echoing CTA-free finish)
    open_stems = {w.lower() for w in re.findall(r"[A-Za-z\u0900-\u097F]{4,}", clean_first) if w.lower() not in hh.STOP_WORDS}
    close_stems = {w.lower() for w in re.findall(r"[A-Za-z\u0900-\u097F]{4,}", clean_last) if w.lower() not in hh.STOP_WORDS}
    shared_loop = sorted(open_stems & close_stems)
    loop_score = 95 if shared_loop else (75 if mode == "long" else 68)

    # 10. TTS pronunciation & symbol hygiene
    disp_joined = " ".join(display_texts) if display_texts else None
    tts_res = check_tts_hygiene(full_text, display_text=disp_joined)
    for hi in tts_res["hardIssues"]:
        blockers.append(f"tts_hygiene:{hi}")
    for si in tts_res["softIssues"]:
        warnings.append(f"tts_hygiene:{si}")

    axes = {
        "hook": hook_score,
        "causalFlow": causal["score"],
        "chekhovBalance": chekhov["score"],
        "openLoopRelay": open_loop_score,
        "wpsPacing": wps_score,
        "sentenceRhythm": rhythm_score,
        "languageMix": mix_score,
        "climaxTwistPos": twist_score,
        "loopClose": loop_score,
        "ttsHygiene": tts_res["score"],
    }
    weights = {
        "hook": 0.18,
        "causalFlow": 0.12,
        "chekhovBalance": 0.10,
        "openLoopRelay": 0.10,
        "wpsPacing": 0.10,
        "sentenceRhythm": 0.09,
        "languageMix": 0.06,
        "climaxTwistPos": 0.07,
        "loopClose": 0.06,
        "ttsHygiene": 0.12,
    }
    score_100 = _clamp100(sum(axes[k] * weights[k] for k in weights))
    verdict = "FAIL" if blockers else ("PASS" if score_100 >= 75 else "WARN")

    return {
        "ok": not blockers,
        "verdict": verdict,
        "mode": mode,
        "language": eff_lang,
        "score100": score_100,
        "hookScore": hook_score,
        "hookFormulasMatched": hook_res.get("formulas_matched", []),
        "axes": axes,
        "causal": causal,
        "chekhov": chekhov,
        "pacing": {
            "words": words,
            "targetWps": target_wps,
            "actualWps": round(actual_wps, 2),
            "estimatedSec": est_sec,
            "targetSec": target_sec,
            "driftPct": drift_pct,
        },
        "twistPosRatio": round(twist_pos, 3) if twist_pos is not None else None,
        "loopSharedStems": shared_loop[:8],
        "tts": tts_res,
        "firstReader": fr,
        "blockers": blockers,
        "warnings": warnings,
    }


def audit_handoff(doc: dict[str, Any]) -> dict[str, Any]:
    """Audit a `brain_handoff.v1.json` document before burning Cloud/TTS quota."""
    brief = doc.get("brief") or {}
    mp = doc.get("mindPlan") or {}
    worlds = list(mp.get("worlds") or [])
    spoken_lines = [str(w.get("ttsSpokenText") or w.get("spokenLine") or "") for w in worlds]
    display_lines = [str(w.get("displayText") or w.get("spokenLine") or "") for w in worlds]
    target_sec = float(brief.get("targetSec") or 30.0)
    aspect = str(brief.get("aspect") or "9:16")
    mode = "shorts" if (aspect == "9:16" or target_sec <= 90.0) else "long"
    lang = str(brief.get("lang") or "auto")
    return audit_script(
        spoken_lines,
        mode=mode,
        target_sec=target_sec,
        lang=lang,
        display_texts=display_lines,
        beats=worlds,
    )


def _load_target(path: Path) -> tuple[list[str], str, float | None, list[dict[str, Any]] | None, list[str] | None]:
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        obj = json.loads(raw)
        if "mindPlan" in obj and "brief" in obj:
            worlds = list((obj.get("mindPlan") or {}).get("worlds") or [])
            brief = obj.get("brief") or {}
            tsec = float(brief.get("targetSec") or 0) or None
            mode = "shorts" if (brief.get("aspect") == "9:16" or (tsec or 0) <= 90) else "long"
            return (
                [str(w.get("ttsSpokenText") or w.get("spokenLine") or "") for w in worlds],
                mode,
                tsec,
                worlds,
                [str(w.get("displayText") or w.get("spokenLine") or "") for w in worlds],
            )
        if "beats" in obj:
            beats = list(obj.get("beats") or [])
            tsec = sum(float(b.get("durationSec") or 0) for b in beats) or None
            mode = "shorts" if (tsec or 0) <= 90 else "long"
            return (
                [str(b.get("ttsSpokenText") or b.get("narration") or "") for b in beats],
                mode,
                tsec,
                beats,
                [str(b.get("narration") or "") for b in beats],
            )
    lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    return lines, "shorts", None, None, None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Stage #01 10-axis Script, Hook, Chekhov & TTS Hygiene Auditor.")
    ap.add_argument("target", type=Path, help="Path to .txt/.md script, episode.v9.json, or brain_handoff.v1.json")
    ap.add_argument("--mode", choices=["auto", "shorts", "long"], default="auto")
    ap.add_argument("--target-sec", type=float, default=None)
    ap.add_argument("--lang", choices=["auto", "hi", "hinglish", "en"], default="auto")
    ap.add_argument("--strict", action="store_true", help="Fail if hookScore < 60 or overall score100 < 65.")
    ap.add_argument("--fix-tts", action="store_true", help="Print normalized Enceladus-safe ttsSpokenText.")
    ap.add_argument("--json", action="store_true")
    ns = ap.parse_args(argv)

    if not ns.target.is_file():
        print(f"ERROR: Missing {ns.target}", file=sys.stderr)
        return 2

    lines, inferred_mode, inferred_sec, beats, display_texts = _load_target(ns.target)
    mode = inferred_mode if ns.mode == "auto" else ns.mode
    tsec = ns.target_sec if ns.target_sec is not None else inferred_sec

    if ns.fix_tts:
        eff_lang = _detect_lang(" ".join(lines)) if ns.lang == "auto" else ns.lang
        for ln in lines:
            print(normalize_tts_spoken_text(ln, lang=eff_lang))
        return 0

    res = audit_script(lines, mode=mode, target_sec=tsec, lang=ns.lang, display_texts=display_texts, beats=beats)
    if ns.strict and (res["hookScore"] < 60 or res["score100"] < 65):
        res["ok"] = False
        res["verdict"] = "FAIL"
        res["blockers"].append("strict_script_quality_threshold")

    if ns.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(f"SCRIPT AUDIT: {res['verdict']} | score={res['score100']}/100 | hook={res['hookScore']}/100 | mode={res['mode']} | lang={res['language']}")
        print("  axes:", json.dumps(res["axes"], ensure_ascii=False))
        if res["blockers"]:
            print("  BLOCKERS:", res["blockers"])
        if res["warnings"]:
            print("  WARNINGS:", res["warnings"])
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
