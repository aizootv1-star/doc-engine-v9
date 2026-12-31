#!/usr/bin/env python3
"""Multimodal VLM Art-Director Critic + Taste Memory (`pipeline/vlm_art_critic.py`).

Replaces blind `mean_luma / std` checking with an 8-axis visual taste rubric inspired by
VideoScore2, VBench-2.0, and VQAScore v3.1. Compares real rendered PNG stills (optionally
side-by-side against a Golden Reference Frame) using the 8-key Gemini REST pool.

Also owns append-only `config/TASTE_VERDICTS.jsonl` so every user praise/roast permanently
guides future `creative_brain_v2.py` concepts and VLM critiques.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

from gemini_client_v9 import MissingGeminiKeyError, critique_images
from v9_common import CONFIG_DIR, atomic_write_json

TASTE_LOG_DEFAULT = CONFIG_DIR / "TASTE_VERDICTS.jsonl"
RUBRIC_AXES = (
    "composition",
    "focal_hierarchy",
    "lighting_motivation",
    "texture_realism",
    "typography_taste",
    "emotion_story_clarity",
    "clutter_safe_zone",
    "cross_shot_continuity",
    "mute_continuity",
    "anti_box_anti_cartoon",
    "photoreal_organ_coherence",
)


def record_taste_verdict(
    *,
    verdict: str,
    category: str,
    note: str,
    episode: str = "",
    log_path: Path = TASTE_LOG_DEFAULT,
) -> dict[str, Any]:
    """Append a user/critic creative taste verdict (like/reject) to `TASTE_VERDICTS.jsonl`."""
    row = {
        "ts": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "verdict": verdict.lower(),
        "category": category,
        "episode": episode,
        "note": note.strip(),
    }
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    return row


def load_taste_verdicts(log_path: Path = TASTE_LOG_DEFAULT, limit: int = 25) -> list[dict[str, Any]]:
    if not log_path.is_file():
        return []
    out = [json.loads(ln) for ln in log_path.read_text(encoding="utf-8", errors="ignore").splitlines() if ln.strip()]
    return out[-limit:]


def evaluate_stills_with_vlm(
    still_paths: list[Path],
    *,
    golden_ref: Path | None = None,
    creative_goal: str = "",
    min_overall: float = 8.5,
    min_axis: float = 7.0,
    out_json: Path | None = None,
    taste_log_path: Path = TASTE_LOG_DEFAULT,
) -> dict[str, Any]:
    """Score real rendered PNG stills via Gemini Vision on 8 taste axes + surgical patch actions."""
    imgs: list[Path] = []
    ref_note = "No golden reference image attached."
    if golden_ref and golden_ref.is_file():
        imgs.append(golden_ref)
        ref_note = f"First image ({golden_ref.name}) is the GOLDEN REFERENCE BENCHMARK; judge all subsequent stills against its visual bar."
    imgs.extend([p for p in still_paths if p.is_file()])
    if not imgs:
        return {"ok": False, "overall": 0.0, "reason": "no_valid_images", "patches": []}

    recent_taste = load_taste_verdicts(taste_log_path, limit=8)
    taste_txt = "\n".join(f"- [{r['verdict'].upper()}] {r['category']}: {r['note']}" for r in recent_taste) or "(none yet)"

    sys_inst = (
        "You are a brutally honest Film Art Director & Finishing Supervisor. "
        "Do NOT give polite 9/10 scores to flat, cramped, muddy, boxy, or cartoon-looking frames. "
        "STRICTLY FAIL any frame with boxed HUD/stat pills, opaque subtitle containers, plastic CapsuleGeometry toy humans, "
        "smooth pink-potato raw CT organ blobs next to photoreal plates, ghost duplicate cutouts, bezel-clipped monitor text, "
        "mid-dissolve dim captions (<0.7 opacity), single-void repetition, fungus blotches, text collisions, or flat light."
    )
    prompt = (
        f"{ref_note}\nCreative Goal: {creative_goal or 'Broadcast-grade video still'}\n"
        f"Known User Taste Verdicts:\n{taste_txt}\n\n"
        f"Score each axis strictly from 0 to 10: {', '.join(RUBRIC_AXES)}.\n"
        "Return strict JSON:\n"
        "{\n"
        "  \"scores\": { <each axis>: number },\n"
        "  \"overall\": number,\n"
        "  \"verdict\": \"PASS\" | \"REVISE\",\n"
        "  \"topStrengths\": [string],\n"
        "  \"criticalDefects\": [string],\n"
        "  \"patches\": [{ \"image\": string, \"axis\": string, \"fixAction\": string, \"why\": string }]\n"
        "}"
    )
    raw = critique_images(prompt, imgs, system_instruction=sys_inst, temperature=0.2)
    scores = raw.get("scores") or {}
    vals = [float(scores[a]) for a in RUBRIC_AXES if a in scores]
    computed_overall = round(sum(vals) / len(vals), 2) if vals else float(raw.get("overall", 0.0))
    lowest_axis = min(vals) if vals else 0.0
    passed = computed_overall >= min_overall and lowest_axis >= min_axis and not (raw.get("criticalDefects") or [])
    report = {
        "schemaVersion": "vlm_art_critic.v1",
        "ok": passed,
        "overall": computed_overall,
        "lowestAxis": lowest_axis,
        "thresholds": {"minOverall": min_overall, "minAxis": min_axis},
        "scores": scores,
        "topStrengths": raw.get("topStrengths") or [],
        "criticalDefects": raw.get("criticalDefects") or [],
        "patches": raw.get("patches") or [],
        "imagesEvaluated": [p.name for p in imgs],
    }
    if out_json is not None:
        atomic_write_json(out_json, report)
    return report


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Multimodal VLM Art-Director Critic & Taste Verdict Logger.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_ev = sub.add_parser("critique")
    p_ev.add_argument("stills", nargs="+", type=Path)
    p_ev.add_argument("--golden-ref", type=Path, default=None)
    p_ev.add_argument("--goal", default="")
    p_ev.add_argument("--min-overall", type=float, default=8.5)
    p_ev.add_argument("--out", type=Path, default=None)

    p_tl = sub.add_parser("taste-log")
    p_tl.add_argument("--history", action="store_true")
    p_tl.add_argument("--verdict", choices=["like", "reject", "rule"], default="rule")
    p_tl.add_argument("--category", default="visual_taste")
    p_tl.add_argument("--episode", default="")
    p_tl.add_argument("--note", default="")

    ns = ap.parse_args(argv)
    if ns.cmd == "taste-log":
        if ns.history or not ns.note:
            rows = load_taste_verdicts()
            print(f"TASTE VERDICTS ({len(rows)}):")
            for r in rows:
                print(f"  [{r['ts']}] {r['verdict'].upper()} ({r['category']}): {r['note']}")
            return 0
        row = record_taste_verdict(verdict=ns.verdict, category=ns.category, note=ns.note, episode=ns.episode)
        print(json.dumps(row, indent=2, ensure_ascii=False))
        return 0

    try:
        rep = evaluate_stills_with_vlm(
            ns.stills,
            golden_ref=ns.golden_ref,
            creative_goal=ns.goal,
            min_overall=ns.min_overall,
            out_json=ns.out,
        )
    except MissingGeminiKeyError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(rep, indent=2, ensure_ascii=False))
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
