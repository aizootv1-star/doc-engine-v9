#!/usr/bin/env python3
"""YouTube 2026 Packaging Generator (3 A/B/C Watch-Time-Share variants + Valet-safe Mid-Rolls + upload_plan.v1)."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from ad_safety_gate import validate_midroll_breaks
from v9_common import atomic_write_json, load_json

_FORBIDDEN_TITLE_CHARS_RE = re.compile(r"[<>|]+")
_THUMB_MAX_BYTES = 50_000_000
_THUMB_RECOMMENDED_BYTES = 2_000_000
_STOP_WORDS = {"the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "is", "are", "it", "how", "why", "this", "that", "ka", "ki", "ke", "se", "ko", "me", "hai", "aur"}


def _sanitize_yt_title(raw: str, max_len: int = 100) -> str:
    cleaned = _FORBIDDEN_TITLE_CHARS_RE.sub(" ", str(raw or ""))
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned[:max_len].strip()


def _content_words(txt: str) -> set[str]:
    toks = re.findall(r"[\w\u0900-\u097F]+", str(txt or "").lower())
    return {t for t in toks if len(t) > 1 and t not in _STOP_WORDS}


def _title_thumb_jaccard(title: str, thumb_text: str) -> float:
    a, b = _content_words(title), _content_words(thumb_text)
    if not a or not b:
        return 0.0
    return round(len(a & b) / float(len(a | b)), 3)


def _fmt_srt_time(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h, rem = divmod(ms_total, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _atomic_write_text(path: Path, text: str) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def _resolve_beat_spans(episode: dict[str, Any], out_dir: Path) -> tuple[list[tuple[float, float]], str]:
    beats = episode.get("beats") or []
    tl_p = out_dir / "plan" / "audio_timeline.json"
    if tl_p.is_file():
        try:
            tl = json.loads(tl_p.read_text(encoding="utf-8"))
            tl_beats = tl.get("beats")
            if isinstance(tl_beats, list) and len(tl_beats) == len(beats) and beats:
                spans: list[tuple[float, float]] = []
                for tb in tl_beats:
                    st = float(tb.get("start_sec", tb.get("startSec", 0.0)))
                    en = float(tb.get("end_sec", tb.get("endSec", st)))
                    if en > st:
                        spans.append((st, en))
                if len(spans) == len(beats):
                    return spans, "audio_timeline.json"
        except Exception:
            pass
    spans = []
    cur = 0.0
    for b in beats:
        dur = float(b.get("durationSec", 0.0))
        spans.append((cur, cur + dur))
        cur += dur
    return spans, "episode_beats"


def export_bilingual_srts(episode: dict[str, Any], out_dir: Path) -> dict[str, str]:
    """Emit atomic verified `hi-Latn.srt` and `en-US.srt` locked to audio_timeline.json when present."""
    out_dir.mkdir(parents=True, exist_ok=True)
    beats = episode.get("beats", [])
    spans, timing_source = _resolve_beat_spans(episode, out_dir)
    hi_lines: list[str] = []
    en_lines: list[str] = []
    for idx, b in enumerate(beats, start=1):
        st, en = spans[idx - 1]
        start_ts = _fmt_srt_time(st)
        end_ts = _fmt_srt_time(en)
        raw_hi = re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", str(b.get("displayText") or b.get("narration") or "")).strip()
        raw_en = re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", str((b.get("typography") or {}).get("headline") or raw_hi)).strip()
        hi_lines.append(f"{idx}\n{start_ts} --> {end_ts}\n{raw_hi}\n")
        en_lines.append(f"{idx}\n{start_ts} --> {end_ts}\n{raw_en}\n")

    hi_path = out_dir / "hi-Latn.srt"
    en_path = out_dir / "en-US.srt"
    _atomic_write_text(hi_path, "\n".join(hi_lines))
    _atomic_write_text(en_path, "\n".join(en_lines))
    return {"hiLatnSrt": str(hi_path), "enUsSrt": str(en_path), "timingSource": timing_source}


def _fmt_ts(sec: float) -> str:
    total = max(0, int(round(sec)))
    m, s = divmod(total, 60)
    h, m = divmod(m, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def validate_and_normalize_chapters(
    raw_chapters: list[dict[str, Any]],
    total_dur: float,
) -> tuple[list[dict[str, Any]], bool, str]:
    """Enforce official YouTube chapter rules: starts at 00:00, >=3 entries, each interval >=10s."""
    if total_dur < 30.0:
        return [], False, "duration_under_30s"

    cleaned: list[dict[str, Any]] = []
    for ch in raw_chapters:
        sec = int(round(float(ch.get("sec", 0))))
        lbl = _sanitize_yt_title(str(ch.get("label") or "Chapter"), 60) or "Chapter"
        if not cleaned:
            cleaned.append({"time": "00:00", "sec": 0, "label": lbl})
            continue
        if sec - cleaned[-1]["sec"] >= 10 and (total_dur - sec) >= 10:
            cleaned.append({"time": _fmt_ts(sec), "sec": sec, "label": lbl})

    if len(cleaned) < 3:
        s1 = max(10, int(total_dur * 0.33))
        s2 = max(s1 + 10, int(total_dur * 0.67))
        if (total_dur - s2) >= 10:
            cleaned = [
                {"time": "00:00", "sec": 0, "label": "Cold Open"},
                {"time": _fmt_ts(s1), "sec": s1, "label": "Inside The Mechanism"},
                {"time": _fmt_ts(s2), "sec": s2, "label": "Final Proof"},
            ]
        else:
            return [], False, "cannot_fit_3_10s_chapters"
    return cleaned, True, "ok"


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


def build_upload_plan(pkg: dict[str, Any], slug: str) -> dict[str, Any]:
    """Build YouTube Data API v3 upload_plan.v1 directly consumable by yt_upload.py."""
    v0 = (pkg.get("variants") or [{}])[0]
    paid = bool((pkg.get("paidProductPlacementDetails") or {}).get("hasPaidProductPlacement", False))
    return {
        "schemaVersion": "upload_plan.v1",
        "video": f"episodes/{slug}/output/{slug}_master.mp4",
        "title": _sanitize_yt_title(str(v0.get("title") or slug), 100),
        "description": str(pkg.get("description") or "")[:5000],
        "tags": list(pkg.get("tags") or [slug.replace("-", " "), "documentary", "explainer"]),
        "categoryId": 27,
        "privacy": "private",
        "madeForKids": False,
        "containsSyntheticMedia": bool(pkg.get("containsSyntheticMedia", False)),
        "hasPaidProductPlacement": paid,
        "paidProductPlacementDetails": {"hasPaidProductPlacement": paid},
        "thumbnail": f"episodes/{slug}/thumbnails/thumb_{v0.get('id', 'A_MYSTERY')}.jpg",
        "thumbnailLimits": {"maxSizeBytes": _THUMB_MAX_BYTES, "recommendedSizeBytes": _THUMB_RECOMMENDED_BYTES},
        "subtitles": {
            "hi-Latn": f"episodes/{slug}/hi-Latn.srt",
            "en-US": f"episodes/{slug}/en-US.srt",
        },
        "midRollBreaksSec": list(pkg.get("midRollBreaksSec") or []),
    }


def build_packaging(
    episode: dict[str, Any],
    ledger: dict[str, Any] | None = None,
    *,
    asset_manifest: dict[str, Any] | None = None,
    credits_text: str = "",
    synthetic_media: bool | None = None,
) -> dict[str, Any]:
    title = _sanitize_yt_title(str(episode.get("title", "Documentary Investigation")), 100) or "Documentary Investigation"
    niche = str(episode.get("niche", "geopolitics"))
    beats = episode.get("beats", [])
    total_dur = sum(float(b.get("durationSec", 0.0)) for b in beats)

    top_stat = ""
    if ledger and ledger.get("claims"):
        top_stat = str(ledger["claims"][0].get("value", "")).split("/")[0].strip()
    short_title = _sanitize_yt_title(title[:54], 100)

    raw_chapters: list[dict[str, Any]] = [{"sec": 0, "label": "Cold Open"}]
    cursor = 0.0
    for b in beats:
        dur = float(b.get("durationSec", 0.0))
        if b.get("chapterTitle"):
            raw_chapters.append({"sec": cursor, "label": str(b["chapterTitle"])})
        cursor += dur
    chapters, chapters_valid, chapters_reason = validate_and_normalize_chapters(raw_chapters, total_dur)

    # 3 distinct A/B/C Test & Compare angles optimizing Watch Time Share (50 MB max / 2 MB recommended)
    def _mk_variant(vid: str, angle: str, vtitle: str, mode: str, thumb_txt: str, elems: list[str]) -> dict[str, Any]:
        clean_t = _sanitize_yt_title(vtitle, 100)
        clean_th = " ".join(thumb_txt.split()[:4])
        jac = _title_thumb_jaccard(clean_t, clean_th)
        if jac > 0.35:
            clean_th = "THE PROOF" if vid == "A_MYSTERY" else ("REAL COST" if vid == "B_STAKES" else "EXPOSED")
            jac = _title_thumb_jaccard(clean_t, clean_th)
        return {
            "id": vid,
            "angle": angle,
            "title": clean_t,
            "thumbMode": mode,
            "thumbText": clean_th,
            "titleThumbJaccard": jac,
            "maxSizeBytes": _THUMB_MAX_BYTES,
            "recommendedSizeBytes": _THUMB_RECOMMENDED_BYTES,
            "elements": elems,
        }

    variants = [
        _mk_variant("A_MYSTERY", "Investigative Curiosity Gap", short_title, "paper_dossier", (top_stat or "HIDDEN TRUTH")[:18], ["host_shocked_or_intense_cutout", "map_or_evidence_prop", "vermilion_stamp_text"]),
        _mk_variant("B_STAKES", "Personal Consequence & Numbers", f"{title[:40]}: Why It Matters Now"[:56], "carbon_split", "AB KYA HOGA?" if niche == "geopolitics" else "REAL COST", ["dark_carbon_half", "tabular_stat_badge", "hero_cutout"]),
        _mk_variant("C_CONTRAST", "Illusion vs Reality Split", f"Inside The {title[:44]}"[:56], "diagonal_guillotine", "EXPOSED", ["mineral_vs_carbon_split", "single_subject_cutout", "minimal_2_word_hook"]),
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

    desc_parts = [f"{title} — Primary-source visual investigation & data breakdown."]
    if chapters_valid and chapters:
        chapter_lines = "\n".join(f"{c['time']} {c['label']}" for c in chapters)
        desc_parts.append(f"CHAPTERS:\n{chapter_lines}")
    desc_parts.append("VERIFIED SOURCES:\n" + ("\n".join(sources_block) if sources_block else "- Primary public archives cited on screen."))
    if niche in {"medical_zach_3d", "health", "science"}:
        desc_parts.append("DISCLAIMER: Educational visualization only — not medical advice.")
    if niche in {"wealth", "business", "postmortem"}:
        desc_parts.append("DISCLAIMER: Educational analysis only — not SEBI-registered investment advice.")
    if credits_text.strip():
        desc_parts.append("CREDITS:\n" + credits_text.strip()[:900])
    description = "\n\n".join(desc_parts)[:5000]

    am = asset_manifest or {}
    syn_advisory = bool(am.get("hasPhotorealAiPlates") or am.get("containsC2paMedia"))
    syn_flag = bool(synthetic_media) if synthetic_media is not None else bool(episode.get("containsSyntheticMedia", False))
    paid_flag = bool(episode.get("hasPaidProductPlacement", False))

    echo_bridge = str(episode.get("nextEpisodeBridge") or "").strip()
    if not echo_bridge:
        for b in reversed(beats):
            if b.get("storyBeatType") == "ECHO_OUTRO":
                echo_bridge = re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", str(b.get("narration") or "")).strip()[:140]
                break

    pinned = (
        f"Next Investigation Open Loop: {echo_bridge} — What should we audit first?"
        if echo_bridge
        else "Which piece of evidence surprised you most? Let us know below."
    )

    slug = str(episode.get("slug") or "episode")
    return {
        "schemaVersion": "v9.2",
        "episodeSlug": slug,
        "testAndCompareGoal": "WatchTimeShare",
        "uploadPlanReady": True,
        "uploadPlanPath": f"episodes/{slug}/upload_plan.json",
        "containsSyntheticMedia": syn_flag,
        "syntheticMediaAdvisory": syn_advisory,
        "paidProductPlacementDetails": {"hasPaidProductPlacement": paid_flag},
        "chaptersValid": chapters_valid,
        "chaptersSkippedReason": "" if chapters_valid else chapters_reason,
        "variants": variants,
        "chapters": chapters,
        "midRollBreaksSec": midrolls,
        "valetSafetyStatus": "PASS_HYBRID_AUTO_MANUAL",
        "description": description,
        "nextVideoBridge": echo_bridge or None,
        "pinnedComment": pinned,
        "qualityGuides": {
            "copyPolish": "vendor/humanizer/SKILL.md",
            "preUploadCheck": "vendor/yt_editor_extras/yt_upload.py",
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build packaging.json + upload_plan.json with 2026 Test&Compare & Valet-safe Mid-Rolls.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--synthetic-media", action="store_true", help="Explicitly set status.containsSyntheticMedia=true.")
    args = parser.parse_args(argv)

    ep = load_json(args.episode)
    ep_dir = args.episode.parent
    ledger_path = args.ledger or (ep_dir / "claim_ledger.json")
    ledger = load_json(ledger_path) if ledger_path.exists() else None
    am_path = ep_dir / "asset_manifest.json"
    asset_manifest = load_json(am_path) if am_path.is_file() else None
    cred_path = ep_dir / "CREDITS.md"
    credits_txt = cred_path.read_text(encoding="utf-8") if cred_path.is_file() else ""
    out_path = args.out or (ep_dir / "packaging.json")

    pkg = build_packaging(
        ep,
        ledger,
        asset_manifest=asset_manifest,
        credits_text=credits_txt,
        synthetic_media=True if args.synthetic_media else None,
    )
    srts = export_bilingual_srts(ep, out_path.parent)
    pkg["subtitles"] = srts
    up_plan = build_upload_plan(pkg, str(ep.get("slug") or ep_dir.name))
    up_path = out_path.parent / "upload_plan.json"
    atomic_write_json(up_path, up_plan)
    atomic_write_json(out_path, pkg)
    print(f"Wrote {out_path} & {up_path} ({len(pkg['variants'])} variants, {len(pkg['chapters'])} chapters, {len(pkg['midRollBreaksSec'])} mid-rolls)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
