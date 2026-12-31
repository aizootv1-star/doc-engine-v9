#!/usr/bin/env python3
"""Hinglish/Devanagari/English Hook & Title Evaluator (`LLM Evaluation Harness` pattern).

Fixes the ASCII-only regex bug in `youtube-agent-skill/skills/yt-script/hookscore.py`
and `title.py` where Devanagari words (`\u0900-\u097F`) were silently dropped.

Reads banned AI-slop phrases directly from `config/voice.md` (when present) and loads
the 21 proven hook formulas from `~/.cache/skills_hub/Jakeschincariol/youtube-agent-skill/`.

Usage:
  python3 pipeline/hinglish_hookscore.py --hook "99% internet 17mm cable se chalta hai" --json
  python3 pipeline/hinglish_hookscore.py --hook "क्या आपको पता है 99% इंटरनेट समुद्र के नीचे है?" --json
  python3 pipeline/hinglish_hookscore.py --title "Why 99% of Internet Hides Under Sea" --thumb "17mm WIRE" --json
  python3 pipeline/hinglish_hookscore.py --hooks-file hooks.txt --json
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
VOICE_MD = ROOT_DIR / "config" / "voice.md"
HOOKS_JSON = (
    Path.home()
    / ".cache"
    / "skills_hub"
    / "Jakeschincariol"
    / "youtube-agent-skill"
    / "skills"
    / "yt-script"
    / "hooks.json"
)

# Unicode-safe token matcher: Latin + digits + currency/percent + full Devanagari block (with matras/nukta).
TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F'%$.₹]+")
NUMBER_RE = re.compile(r"(?:₹|\$)?\d[\d,.\u0966-\u096F]*(?:\s?(?:%|x|X|mm|cm|m|km|s|sec|ms|min|hr|gb|tb|cr|crore|lakh|billion|million|करोड़|लाख))?", re.IGNORECASE)

DESKTOP_CUT = 60
MOBILE_CUT = 40
HARD_LIMIT = 100

DEFAULT_BANNED = {
    "unlock", "game-changer", "game changer", "dive in", "deep dive",
    "let's get into it", "in this video", "hey guys", "welcome back",
    "mind-blowing", "mindblowing", "insane", "crazy", "revolutionary",
    "ultimate", "secret trick", "nobody tells you this",
    "aaj ki is video mein", "toh dosto shuru karte hain", "chaliye dekhte hain",
    "namaskar dosto",
}

VAGUE_WORDS = {
    "amazing", "incredible", "insane", "crazy", "huge", "massive", "ultimate",
    "best", "powerful", "secret", "revolutionary", "mindblowing", "epic",
    "perfect", "complete", "everything", "awesome", "shocking",
    "अद्भुत", "कमाल", "जबरदस्त", "बड़ा", "खतरनाक", "सीक्रेट", "गजब",
}

FILLER_WORDS = {
    "basically", "actually", "literally", "just", "really", "very", "so",
    "kind", "sort", "like", "guys", "hey", "welcome", "today", "video",
    "subscribe", "channel", "dosto", "bhai", "yaar", "matlab", "toh", "aur",
    "दोस्तो", "दोस्तों", "आज", "वीडियो", "चैनल", "सब्सक्राइब",
}

STOP_WORDS = {
    "the", "a", "an", "of", "for", "to", "in", "on", "and", "or", "is", "are",
    "with", "your", "you", "my", "i", "this", "that", "it", "how", "what", "why",
    "ka", "ki", "ke", "ko", "se", "me", "mein", "par", "hai", "hain", "kya", "kyun",
    "kaise", "aur", "ya", "ye", "yeh", "wo", "woh", "ek", "nahi",
    "का", "की", "के", "को", "से", "में", "पर", "है", "हैं", "क्या", "क्यों",
    "कैसे", "और", "या", "ये", "यह", "वो", "वह", "एक", "नहीं",
}

ADDRESS_TERMS = {
    "you", "your", "you're", "yourself", "yours",
    "tum", "tumhara", "tumhari", "tumhare", "aap", "aapka", "aapki", "aapke",
    "tera", "teri", "tere", "tu", "tujhe", "apna", "apni", "apne", "hamara", "humara",
    "तुम", "तुम्हारा", "तुम्हारी", "तुम्हारे", "आप", "आपका", "आपकी", "आपके",
    "तेरा", "तेरी", "अपना", "अपनी", "अपने", "हमारा", "हमारी", "तुम्हें", "आपको",
}

STAKES_TERMS = {
    "lose", "lost", "cost", "costs", "bill", "money", "rupee", "rupees", "die", "dies",
    "dead", "fail", "failed", "crash", "break", "broken", "ban", "banned", "risk",
    "danger", "trap", "scam", "fraud", "waste", "wasted", "stop", "never", "wrong",
    "mistake", "cut", "freeze", "slow", "leak", "loss", "hack", "steal", "timeout",
    "paisa", "paise", "rupaya", "rupaye", "kharcha", "nuksan", "galti", "mar", "ruk",
    "band", "atke", "atka", "kat", "khatra", "chori", "jhoot", "sach", "खतरा", "नुकसान", "पैसा", "पैसे", "रुपये", "रुपया", "गलती", "बंद", "मर", "रुक",
    "अटक", "चोरी", "झूठ", "सच", "बिल", "खर्चा", "धोखा", "बर्बाद", "खो", "फेल",
}

CURIOSITY_MARKERS = {
    "why", "how", "secret", "hidden", "truth", "actually", "nobody", "only", "except",
    "before", "until", "without", "never", "but", "instead", "behind", "inside",
    "really", "what", "which",
    "kyun", "kyu", "kaise", "kya", "asli", "sach", "chhupa", "chupa", "andar", "peeche",
    "piche", "bina", "sirf", "lekin", "magar", "par", "nahi", "kisko", "kaun", "tab",
    "क्यों", "कैसे", "क्या", "असली", "सच", "छुपा", "अंदर", "पीछे", "बिना", "सिर्फ",
    "लेकिन", "मगर", "नहीं", "कौन", "किसको", "कब", "जब", "रुको",
}

# Multilingual regex patterns aligned to the 21 hook IDs from youtube-agent-skill.
MULTILINGUAL_FORMULA_PATTERNS: dict[str, list[str]] = {
    "the-statistic": [
        r"\d+(\.\d+)?\s?%", r"\d+\s*(crore|lakh|billion|million|karod|करोड़|लाख)",
        r"\d+\s+(out of|in|mein se|में से)\s+\d+",
    ],
    "the-mistake": [
        r"\b(mistake|wrong|galti|galat|stop doing|mat karo)\b", r"(गलती|गलत|मत करो|बंद करो)",
    ],
    "contrarian-flip": [
        r"\b(not|never|myth|lie|jhoot|nahi nikalta|nahi hota|asli sach|actually)\b",
        r"(झूठ|नहीं होता|नहीं निकलता|असली सच|उल्टा)",
    ],
    "the-reveal": [
        r"\b(inside|behind|under|hidden|andar|peeche|piche|neeche|chhupa|chupa)\b",
        r"(अंदर|पीछे|नीचे|छुपा|राज़|देखो)",
    ],
    "the-clock": [
        r"\d+\s*(s|sec|second|seconds|min|minute|minutes|hr|hour|days?|din|सेकंड|मिनट|दिन|घंटे)",
    ],
    "the-question": [
        r"\?$", r"^(why|how|what|kyun|kyu|kaise|kya)\b", r"^(क्यों|कैसे|क्या)\s",
    ],
    "the-warning": [
        r"\b(warning|danger|risk|lose|cost|khatra|nuksan|dhyan|ruko|bill)\b",
        r"(खतरा|नुकसान|रुको|चेतावनी|बर्बाद)",
    ],
    "the-receipt": [
        r"\b(proof|receipt|data|report|csv|screen|dekho|bill)\b", r"(सबूत|रसीद|रिपोर्ट|बिल|देखो)",
    ],
    "the-list": [
        r"^\s*\d+\s+(reasons|ways|things|steps|mistakes|facts|kaaran|tarike|galtiyan|चीजें|कारण|तरीके)",
    ],
    "the-direct-address": [
        r"^\s*(if you|your|you|agar tum|agar aap|tumhara|aapka|tum|aap)\b",
        r"^\s*(अगर तुम|अगर आप|तुम|आप|तुम्हारा|आपका)",
    ],
}


def load_banned_from_voice_md(path: Path = VOICE_MD) -> set[str]:
    banned = set(DEFAULT_BANNED)
    if not path.is_file():
        return banned
    text = path.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"##\s+Words I never use\s*(.*?)(?:\n##\s|\Z)", text, re.S | re.I)
    if not m:
        return banned
    for ln in m.group(1).splitlines():
        s = ln.strip()
        if s.startswith("- "):
            item = s[2:].strip().strip("`\"'").lower()
            if item:
                banned.add(item)
    return banned


# Inline canonical 21 YouTube hook formulas (CI-portable fallback when ~/.cache/skills_hub is absent).
BUILTIN_HOOK_FORMULAS: tuple[dict[str, Any], ...] = (
    {"id": "the-statistic", "name": "The Statistic", "match": [r"\b\d+(\.\d+)?\s?%", r"\b\d+ (out of|in) \d+\b", r"\b\d{2,}(,\d{3})+\b"]},
    {"id": "someone-elses-result", "name": "Someone Else's Result", "match": [r"\bthis (channel|guy|creator|account)\b", r"\bwent from .* to\b", r"\bin (a|one|two|three|\d+) (week|month|year)s?\b"]},
    {"id": "the-mistake", "name": "The Mistake", "match": [r"\byou('re| are) (probably |still )?(doing|making)\b", r"\bthe (mistake|reason) (everyone|most people|nobody)\b", r"\bstop (doing )?\b"]},
    {"id": "contrarian-flip", "name": "Contrarian Flip", "match": [r"\beveryone (says|thinks|tells you)\b", r"\bis (actually )?wrong\b", r"\bnobody (tells|talks about)\b"]},
    {"id": "the-reveal", "name": "The Reveal", "match": [r"\bI('m| am) going to show you\b", r"\bhere('s| is) (the|exactly)\b", r"\bon screen\b"]},
    {"id": "the-superlative", "name": "The Superlative", "match": [r"\bthe (best|worst|fastest|easiest|only)\b", r"\bnumber one\b"]},
    {"id": "the-clock", "name": "The Clock", "match": [r"\bin (the next )?\d+ (seconds|minutes|hours)\b", r"\bby the end of this video\b", r"\bunder \d+\b"]},
    {"id": "i-tried-it", "name": "I Tried It", "match": [r"\bI (tried|spent|tested|let|gave)\b", r"\bfor \d+ (days|weeks|months)\b", r"\bso you don'?t have to\b"]},
    {"id": "the-question", "name": "The Question", "match": [r"^(why|how|what|when|should|can|do|does|is)\b", r"\?\s*$"]},
    {"id": "the-before-after", "name": "Before and After", "match": [r"\bbefore\b.*\bafter\b", r"\bthis was\b.*\bthis is\b", r"\bused to\b"]},
    {"id": "the-teardown", "name": "The Teardown", "match": [r"\b(broke|break|breaking) (it )?down\b", r"\bteardown\b", r"\banalys(ed|is|e)\b", r"\bI pulled\b"]},
    {"id": "the-stack", "name": "The Stack", "match": [r"\b\w+ (plus|\+) \w+\b", r"\bcombine\b", r"\btogether\b"]},
    {"id": "the-warning", "name": "The Warning", "match": [r"\bdo not\b", r"\bdon'?t (upload|post|publish|start)\b", r"\bbefore you\b", r"\bstop\b"]},
    {"id": "the-list", "name": "The List", "match": [r"^\d+ \w+", r"\b(here are|these are) \d+\b"]},
    {"id": "the-receipt", "name": "The Receipt", "match": [r"\bthis is (the|my)\b", r"\bscreenshot\b", r"\bproof\b", r"\breceipts?\b"]},
    {"id": "the-insider", "name": "The Insider", "match": [r"\b(nobody|almost nobody|most people) (knows?|opens?|uses?)\b", r"\bhidden\b", r"\bburied\b"]},
    {"id": "the-impossible", "name": "The Impossible Claim", "match": [r"\bwithout\b", r"\bnever\b", r"\bin one\b", r"\bzero\b"]},
    {"id": "the-comparison", "name": "The Comparison", "match": [r"\bvs\.?\b", r"\bversus\b", r"\bwhich (one )?(is|wins)\b", r"\bsame .* (three|two) ways\b"]},
    {"id": "the-origin", "name": "The Origin", "match": [r"\bevery (video|post) .* starts\b", r"\bit all (starts|started)\b", r"\bthe (real )?reason\b"]},
    {"id": "the-deadline", "name": "The Deadline", "match": [r"\b(this|next) (week|month|year)\b", r"\bis changing\b", r"\bno longer\b", r"\bas of\b"]},
    {"id": "the-direct-address", "name": "The Direct Address", "match": [r"^if you\b", r"\bfor (anyone|everyone|people) who\b", r"\byou specifically\b"]},
)


def load_hook_formulas() -> list[dict[str, Any]]:
    if HOOKS_JSON.is_file():
        try:
            loaded = json.loads(HOOKS_JSON.read_text(encoding="utf-8")).get("hooks", [])
            if loaded:
                return loaded
        except Exception:
            pass
    return [dict(item) for item in BUILTIN_HOOK_FORMULAS]


def tokenize(text: str) -> list[str]:
    return [t.lower() for t in TOKEN_RE.findall(text)]


def detect_script_mix(text: str) -> dict[str, Any]:
    deva = len(re.findall(r"[\u0900-\u097F]", text))
    latin = len(re.findall(r"[A-Za-z]", text))
    total = max(1, deva + latin)
    if deva > 0 and latin > 0:
        lang = "hinglish_mixed"
    elif deva > 0:
        lang = "devanagari"
    else:
        hinglish_hits = sum(1 for w in tokenize(text) if w in {"hai", "hain", "ka", "ki", "ke", "mein", "nahi", "kya", "kyun", "kaise", "tum", "aap", "sirf", "bina"})
        lang = "roman_hinglish" if hinglish_hits >= 1 else "english"
    return {"language": lang, "devanagari_chars": deva, "latin_chars": latin, "devanagari_ratio": round(deva / total, 3)}


def match_formulas(text: str, formulas: list[dict[str, Any]]) -> list[str]:
    hits: list[str] = []
    lower = text.lower()
    for f in formulas:
        fid = f.get("id", "")
        matched = False
        for pat in f.get("match", []):
            try:
                if re.search(pat, lower, re.I):
                    matched = True
                    break
            except re.error:
                continue
        if not matched and fid in MULTILINGUAL_FORMULA_PATTERNS:
            for pat in MULTILINGUAL_FORMULA_PATTERNS[fid]:
                if re.search(pat, lower, re.I):
                    matched = True
                    break
        if matched:
            hits.append(fid)
    # Fallback multilingual scan even if hooks.json missing
    if not formulas:
        for fid, pats in MULTILINGUAL_FORMULA_PATTERNS.items():
            if any(re.search(p, lower, re.I) for p in pats):
                hits.append(fid)
    return hits


def _clamp100(val: float) -> int:
    return max(0, min(100, int(round(val))))


def score_hook(hook_text: str, formulas: list[dict[str, Any]] | None = None, banned: set[str] | None = None) -> dict[str, Any]:
    text = " ".join(hook_text.strip().split())
    if formulas is None:
        formulas = load_hook_formulas()
    if banned is None:
        banned = load_banned_from_voice_md()

    toks = tokenize(text)
    n_words = len(toks)
    tok_set = set(toks)
    lower = text.lower()

    # 1. Specificity (numbers, units, concrete named words, penalize vague words)
    nums = NUMBER_RE.findall(text)
    vague_hits = sorted(tok_set & VAGUE_WORDS)
    proper_caps = [w for w in text.split()[1:] if re.match(r"^[A-Z][A-Za-z0-9]{2,}$", w)]
    spec = 35 + min(45, len(nums) * 28) + min(20, len(proper_caps) * 10) - len(vague_hits) * 18
    if n_words >= 6 and not nums and not proper_caps:
        spec = min(spec, 45)
    specificity = _clamp100(spec)

    # 2. Direct Address (2nd person early in hook)
    first_8 = set(toks[:8])
    addr_early = len(first_8 & ADDRESS_TERMS)
    addr_any = len(tok_set & ADDRESS_TERMS)
    if addr_early >= 1:
        address = 92 if addr_early >= 2 or toks[0] in ADDRESS_TERMS else 82
    elif addr_any >= 1:
        address = 65
    elif nums and re.search(r"(internet|phone|bank|upi|google|paise|money|फोन|इंटरनेट|बैंक|पैसा)", lower):
        # Implied universal stake for Indian mobile viewer
        address = 68
    else:
        address = 32
    address = _clamp100(address)

    # 3. Stakes (consequence / loss / physical tension)
    stakes_hits = sorted(tok_set & STAKES_TERMS)
    stakes = _clamp100(30 + min(65, len(stakes_hits) * 26) + (10 if nums else 0))

    # 4. Curiosity / Open Loop
    cur_hits = sorted(tok_set & CURIOSITY_MARKERS)
    has_q = "?" in text or "।" in text and any(w in cur_hits for w in ("क्या", "क्यों", "कैसे"))
    has_dash_turn = any(sym in text for sym in ("—", "–", " - ", ":"))
    curiosity = _clamp100(32 + min(45, len(cur_hits) * 20) + (14 if has_q else 0) + (10 if has_dash_turn else 0))

    # 5. Brevity (sweet spot 9-24 words; clean penalty for bloat or filler)
    filler_hits = sorted(tok_set & FILLER_WORDS)
    if 9 <= n_words <= 24:
        brevity = 100
    elif 6 <= n_words < 9:
        brevity = 82
    elif 24 < n_words <= 32:
        brevity = 78 - (n_words - 24) * 3
    elif n_words < 6:
        brevity = max(25, n_words * 14)
    else:
        brevity = max(20, 60 - (n_words - 32) * 3)
    brevity = _clamp100(brevity - len(filler_hits) * 8)

    # Banned AI-slop phrase check (from voice.md)
    banned_hits = sorted(b for b in banned if b in lower)

    dims = {
        "specificity": specificity,
        "address": address,
        "stakes": stakes,
        "curiosity": curiosity,
        "brevity": brevity,
    }
    mean_score = sum(dims.values()) / len(dims)
    weakest_key = min(dims, key=lambda k: dims[k])
    weakest_val = dims[weakest_key]
    verdict = _clamp100(0.60 * mean_score + 0.40 * weakest_val - len(banned_hits) * 12)

    if verdict >= 78 and not banned_hits:
        grade = "STRONG"
    elif verdict >= 60:
        grade = "USABLE_FIX_WEAKEST"
    else:
        grade = "REWRITE"

    fix_map = {
        "specificity": "Add one concrete verified number, measurement, date, or named system (e.g. 17mm, 15s, 763 banks).",
        "address": "Pull the viewer into the first 6 words with 'tum/aap/your' or name the device in their hand.",
        "stakes": "State what breaks, costs money, dies, or leaks if they don't know this.",
        "curiosity": "Open a loop with contradiction ('nahi / but / lekin / bina') or an unanswered 'kaise / kyun'.",
        "brevity": f"Trim to 9-24 words (currently {n_words}) and strip filler words ({', '.join(filler_hits) or 'none'}).",
    }
    single_fix = (
        f"Remove banned AI-slop phrase(s): {', '.join(banned_hits)}."
        if banned_hits
        else fix_map[weakest_key]
    )

    return {
        "hook": text,
        "word_count": n_words,
        "char_count": len(text),
        "script": detect_script_mix(text),
        "scores": dims,
        "weakest": {"dimension": weakest_key, "score": weakest_val},
        "mean": round(mean_score, 1),
        "verdict": verdict,
        "grade": grade,
        "formulas_matched": match_formulas(text, formulas),
        "numbers_found": nums,
        "vague_words": vague_hits,
        "filler_words": filler_hits,
        "banned_phrases": banned_hits,
        "single_fix": single_fix,
    }


def lint_title(title: str, thumb: str | None = None, banned: set[str] | None = None) -> dict[str, Any]:
    if banned is None:
        banned = load_banned_from_voice_md()
    t = " ".join(title.strip().split())
    n = len(t)
    issues: list[dict[str, str]] = []
    good: list[str] = []

    if n > HARD_LIMIT:
        issues.append({"type": "length", "msg": f"{n} chars exceeds YouTube hard limit ({HARD_LIMIT})."})
    elif n > DESKTOP_CUT:
        issues.append({"type": "length", "msg": f"{n} chars exceeds desktop cut ({DESKTOP_CUT})."})
    else:
        good.append(f"{n} chars fits desktop cut ({DESKTOP_CUT}).")

    if n > MOBILE_CUT:
        head = t[:MOBILE_CUT].rsplit(" ", 1)[0]
        issues.append({"type": "mobile_cut", "msg": f'Mobile feed cuts near "{head}..." — keep subject before char {MOBILE_CUT}.'})
    else:
        good.append(f"Fits inside {MOBILE_CUT}-char mobile feed without truncation.")

    caps = [w for w in t.split() if len(w) > 2 and w.isascii() and w.isupper()]
    if len(caps) > 2:
        issues.append({"type": "shouting", "msg": f"{len(caps)} ALL-CAPS words (max 2): {', '.join(caps)}."})
    elif caps:
        good.append(f"{len(caps)} ALL-CAPS emphasis word(s).")

    toks = tokenize(t)
    vague = sorted(set(toks) & VAGUE_WORDS)
    if vague:
        issues.append({"type": "vague", "msg": f"Swap vague word(s) for concrete number/name: {', '.join(vague)}."})

    banned_hits = sorted(b for b in banned if b in t.lower())
    if banned_hits:
        issues.append({"type": "banned_voice", "msg": f"Banned voice.md phrase(s): {', '.join(banned_hits)}."})

    nums = NUMBER_RE.findall(t)
    if nums:
        good.append(f"Concrete number(s) found: {', '.join(nums)}.")

    thumb_report: dict[str, Any] | None = None
    if thumb is not None:
        th = " ".join(thumb.strip().split())
        th_toks = tokenize(th)
        th_content = set(th_toks) - STOP_WORDS
        ti_content = set(toks) - STOP_WORDS
        overlap = sorted(th_content & ti_content)
        thumb_report = {"text": th, "word_count": len(th_toks), "overlap_words": overlap}
        if len(th_toks) > 3:
            issues.append({"type": "thumb_words", "msg": f"Thumbnail text has {len(th_toks)} words (max 3)."})
        else:
            good.append(f"Thumbnail text concise ({len(th_toks)} words).")
        if overlap:
            issues.append({"type": "thumb_overlap", "msg": f"Thumbnail repeats title word(s): {', '.join(overlap)}."})
        else:
            good.append("Thumbnail complements title (zero repeated content words).")

    score = _clamp100(100 - len(issues) * 14 + (6 if nums else 0))
    return {
        "title": t,
        "char_count": n,
        "script": detect_script_mix(t),
        "score": score,
        "pass": score >= 72 and n <= HARD_LIMIT and not banned_hits,
        "good": good,
        "issues": issues,
        "thumb": thumb_report,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Hinglish/Devanagari/English Hook & Title Evaluator")
    ap.add_argument("--hook", help="Single hook line to score")
    ap.add_argument("--hooks-file", help="Text file with one hook per line (ranked output)")
    ap.add_argument("--title", help="Video title to lint")
    ap.add_argument("--thumb", help="Thumbnail text (paired with --title)")
    ap.add_argument("--json", action="store_true", help="Output JSON")
    args = ap.parse_args()

    formulas = load_hook_formulas()
    banned = load_banned_from_voice_md()

    if args.hook:
        res = score_hook(args.hook, formulas, banned)
        print(json.dumps(res, ensure_ascii=False, indent=2) if args.json else
              f"[{res['grade']}] {res['verdict']}/100 ({res['script']['language']}) | "
              f"scores={res['scores']} | formulas={res['formulas_matched']} | fix: {res['single_fix']}")
        return 0

    if args.hooks_file:
        lines = [ln.strip() for ln in Path(args.hooks_file).read_text(encoding="utf-8").splitlines() if ln.strip()]
        ranked = sorted([score_hook(ln, formulas, banned) for ln in lines], key=lambda r: r["verdict"], reverse=True)
        if args.json:
            print(json.dumps({"count": len(ranked), "ranked": ranked}, ensure_ascii=False, indent=2))
        else:
            for i, r in enumerate(ranked, 1):
                print(f"#{i} [{r['verdict']}/100 {r['grade']}] {r['hook']}  -> fix: {r['single_fix']}")
        return 0

    if args.title:
        res = lint_title(args.title, args.thumb, banned)
        if args.json:
            print(json.dumps(res, ensure_ascii=False, indent=2))
        else:
            print(f"[{'PASS' if res['pass'] else 'FIX'}] {res['score']}/100 | {res['char_count']} chars | {res['script']['language']}")
            for g in res["good"]:
                print(f"  + {g}")
            for it in res["issues"]:
                print(f"  ! [{it['type']}] {it['msg']}")
        return 0

    ap.error("Provide --hook, --hooks-file, or --title")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
