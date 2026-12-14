#!/usr/bin/env python3
"""Quota-guarded & DAG-cached episode drafter (Offline deterministic mode default; `--live-api` optional)."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from typing import Any

from bridge_import import extract_json_payload, normalize_episode_payload
from claim_gate import validate_claim_ledger
from quota_guard import QuotaGuard
from v9_common import atomic_write_json, load_channel_config, load_json, load_models_config
from v9_dag import V9DagRunner


def build_offline_scaffold(slug: str, niche: str, ledger: dict[str, Any]) -> dict[str, Any]:
    """Generate a deterministic, schema-valid V9 beat sequence directly from verified claims (0 API calls)."""
    load_channel_config(niche)
    claims = ledger.get("claims", [])
    beats: list[dict[str, Any]] = []

    cycle = [
        ("DetectiveDeskHost", "TACTILE_SNAP", "DESK_HERO", "lean_forward_intense"),
        ("TornStripUnroll", "SPRING_SLAM", "NONE", "neutral_explain"),
        ("GeoLayers3DFlight", "MAP_GLIDE", "WORLD_3D_EMBED", "point_exhibit"),
        ("ThermalReceiptPrinter", "LINEAR_TICK", "CORNER_PIP", "neutral_explain"),
        ("PolarityFlipXRay", "WHIP_PAN", "NONE", "neutral_explain"),
        ("ZOcclusionCounterHero", "STAMP_DECEL", "NONE", "neutral_explain"),
        ("SplitEvidencePresenter", "EDITORIAL_EASE", "SPLIT_EVIDENCE", "skeptical_hands"),
        ("GoboDarkDesk", "TACTILE_SNAP", "NONE", "neutral_explain"),
        ("SubSecondMontage", "WHIP_PAN", "NONE", "neutral_explain"),
    ]

    for idx, c in enumerate(claims[:9]):
        vmod, curve, hmode, hpose = cycle[idx % len(cycle)]
        dur = 4.6 if hmode != "NONE" else 3.8
        beats.append(
            {
                "id": f"b{idx + 1:02d}",
                "durationSec": dur,
                "visualModule": vmod,
                "motionCurve": curve,
                "enterFrames": 14,
                "hostMode": hmode,
                "hostPose": hpose,
                "bgmStem": "bgm_tension.mp3" if vmod in {"PolarityFlipXRay", "GoboDarkDesk"} else "bgm_ticking.mp3",
                "sfxCues": [
                    {
                        "cue": "whip_air_04s" if curve == "WHIP_PAN" else "stamp_slam",
                        "jCutLeadMs": -50,
                        "pan": 0.0,
                        "gainDb": -9.0,
                    }
                ],
                "claimRefs": [c["id"]],
                "chapterTitle": f"Exhibit {idx + 1}" if idx % 3 == 0 else None,
                "chapterReset": (idx % 3 == 2),
                "voPauseAfterMs": 550 if (idx % 3 == 2) else 250,
                "narration": f"{c['text']} [CLAIM:{c['id']}]",
                "typography": {"headline": str(c.get("value", "EXHIBIT")).upper()[:28], "lineHeight": 1.24, "letterSpacing": 0},
                "visualData": {"statValue": str(c.get("value", "")), "caption": c["text"][:90]},
            }
        )

    return {
        "schemaVersion": "v9.0",
        "slug": slug,
        "title": str(ledger.get("episode", slug)).replace("-", " ").title(),
        "niche": niche,
        "fps": 30,
        "beats": beats,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Draft V9 episode JSON from verified claim_ledger.json.")
    parser.add_argument("--episode-dir", required=True, type=Path)
    parser.add_argument("--niche", default="geopolitics")
    parser.add_argument("--live-api", action="store_true", help="Explicitly allow QuotaGuard-protected Gemini 3.8 Flash call.")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)

    ledger_path = args.episode_dir / "claim_ledger.json"
    out_path = args.episode_dir / "episode.v9.json"
    ledger = load_json(ledger_path)
    errs = validate_claim_ledger(ledger)
    if errs:
        print("CLAIM LEDGER ERRORS:", errs)
        return 1

    dag = V9DagRunner(args.episode_dir)
    models = load_models_config()
    model_id = models["llm"]["draft_fast"]

    def _run() -> dict[str, Any]:
        if args.live_api:
            api_key = os.environ.get("GEMINI_API_KEY", "").strip()
            if not api_key:
                raise RuntimeError("GEMINI_API_KEY missing in environment for --live-api")
            QuotaGuard().check_and_consume("gemini_llm_calls", 1)
            from google import genai  # type: ignore

            client = genai.Client(api_key=api_key)
            prompt = (
                f"Generate a V9 documentary episode JSON (schemaVersion='v9.0', niche='{args.niche}', slug='{args.episode_dir.name}') "
                f"strictly grounded in these verified claims:\n{ledger_path.read_text(encoding='utf-8')}"
            )
            resp = client.models.generate_content(model=model_id, contents=prompt)
            raw = extract_json_payload(resp.text or "")
            ep = normalize_episode_payload(raw, slug=args.episode_dir.name, niche=args.niche)
        else:
            ep = build_offline_scaffold(args.episode_dir.name, args.niche, ledger)

        atomic_write_json(out_path, ep)
        return {"model": model_id if args.live_api else "offline_scaffold", "beats": len(ep["beats"])}

    res = dag.run_stage(
        "draft_episode",
        inputs=[ledger_path],
        outputs=[out_path],
        fn=_run,
        params={"niche": args.niche, "live_api": args.live_api, "model": model_id},
        force=args.force,
    )
    print(res)
    return 0


if __name__ == "__main__":
    sys.exit(main())
