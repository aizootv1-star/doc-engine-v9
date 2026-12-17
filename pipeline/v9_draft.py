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
from style_director_v9 import auto_direct_episode, build_from_raw_script
from v9_common import atomic_write_json, load_channel_config, load_json, load_models_config
from v9_dag import V9DagRunner


def build_offline_scaffold(
    slug: str,
    niche: str,
    ledger: dict[str, Any],
    zero_credit_3d: bool = False,
) -> dict[str, Any]:
    """Generate a deterministic, channel-locked V9 beat sequence directly from verified claims (0 API calls)."""
    ch_cfg = load_channel_config(niche)
    allowed_mods = set(ch_cfg.get("allowedModules") or [])
    banned_mods = set(ch_cfg.get("bannedModules") or [])
    fallback_mod = str(ch_cfg.get("defaultFallbackModule") or "TornStripUnroll")
    claims = ledger.get("claims", [])
    beats: list[dict[str, Any]] = []

    raw_cycle = (
        [
            ("DetectiveDeskHost", "TACTILE_SNAP", "DESK_HERO", "lean_forward_intense", "corkboard_glide", "tungsten_cone", "silhouette_wipe"),
            ("GlobeChokepoint3D", "MAP_FLY", "WORLD_3D_EMBED", "point_exhibit", "tip_follow", "clean_daylight", "light_leak_flash"),
            ("CityScaleCubes3D", "STAMP_DECEL", "NONE", "neutral_explain", "crane_orbit", "clean_daylight", "polaroid_morph"),
            ("IsometricDiorama3D", "EASE_IN_OUT_EXPO", "CORNER_PIP", "neutral_explain", "crane_orbit", "polar_crimson_dark", "silhouette_wipe"),
            ("PaperDoodleStage", "SPRING_SLAM", "NONE", "neutral_explain", "dutch_slam", "clean_daylight", "book_page_turn"),
            ("CutawayMatrix3D", "EASE_OUT_QUART", "NONE", "neutral_explain", "crane_orbit", "gobo_blinds", "mosaic_glitch"),
            ("SplitEvidencePresenter", "TACTILE_SNAP", "SPLIT_EVIDENCE", "skeptical_hands", "vertical_scroll", "clean_daylight", "whip_blur"),
            ("PolarityFlipXRay", "EASE_IN_OUT_EXPO", "NONE", "neutral_explain", "crane_orbit", "polar_crimson_dark", "mosaic_glitch"),
            ("SubSecondMontage", "WHIP_PAN", "NONE", "neutral_explain", "static_drift", "polar_crimson_dark", "whip_blur"),
        ]
        if zero_credit_3d
        else [
            ("DetectiveDeskHost", "TACTILE_SNAP", "DESK_HERO", "lean_forward_intense", "corkboard_glide", "tungsten_cone", "silhouette_wipe"),
            ("TornStripUnroll", "SPRING_SLAM", "NONE", "neutral_explain", "dutch_slam", "daylight_kraft", "book_page_turn"),
            ("GeoLayers3DFlight", "MAP_FLY", "WORLD_3D_EMBED", "point_exhibit", "tip_follow", "clean_daylight", "light_leak_flash"),
            ("ThermalReceiptPrinter", "LINEAR_TICK", "CORNER_PIP", "neutral_explain", "static_drift", "daylight_kraft", "halftone_dot"),
            ("PolarityFlipXRay", "EASE_IN_OUT_EXPO", "NONE", "neutral_explain", "crane_orbit", "polar_crimson_dark", "mosaic_glitch"),
            ("ZOcclusionCounterHero", "STAMP_DECEL", "NONE", "neutral_explain", "yoyo_focus", "rack_focus_dof", "polaroid_morph"),
            ("SplitEvidencePresenter", "EASE_OUT_QUART", "SPLIT_EVIDENCE", "skeptical_hands", "vertical_scroll", "clean_daylight", "whip_blur"),
            ("GoboDarkDesk", "EASE_OUT_QUAD", "NONE", "neutral_explain", "crane_orbit", "gobo_blinds", "silhouette_wipe"),
            ("SubSecondMontage", "WHIP_PAN", "NONE", "neutral_explain", "static_drift", "polar_crimson_dark", "whip_blur"),
        ]
    )
    cycle = [
        row for row in raw_cycle
        if row[0] not in banned_mods and (not allowed_mods or row[0] in allowed_mods)
    ]
    if not cycle:
        pool = [m for m in (ch_cfg.get("allowedModules") or [fallback_mod]) if m not in banned_mods] or [fallback_mod]
        cycle = [
            (mod, "POP_OVER" if i % 2 == 0 else "SNAP_SETTLE", "NONE", "neutral_explain", "static_drift", "clean_daylight", "whip_blur")
            for i, mod in enumerate(pool)
        ]

    for idx, c in enumerate(claims[:9]):
        vmod, curve, hmode, hpose, cam_mode, light_mode, trans_type = cycle[idx % len(cycle)]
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
                "cameraMode": cam_mode,
                "lightingMode": light_mode,
                "transitionType": trans_type,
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
                "visualData": {"statValue": str(c.get("value", "")), "caption": c["text"][:90], "cloudPart": vmod == "GeoLayers3DFlight"},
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
    parser.add_argument("--zero-credit-3d", action="store_true", help="Use pure-code $0-credit 3D/Vector scene cycle (Globe3D, IsoRoom3D, CityScale3D, Cutaway3D, PaperDoodle).")
    parser.add_argument("--auto-direct", action="store_true", help="Run semantic script-to-visual auto-director ($0 credit) on generated beats.")
    parser.add_argument("--script", type=Path, default=None, help="Optional raw Hinglish/English script .txt/.md for instant $0-credit 15-20 min drafting.")
    parser.add_argument("--render-mode", default=None, choices=["off", "auto", "mix", "hybrid"], help="Render mode stored on episode.v9.json.")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)

    ledger_path = args.episode_dir / "claim_ledger.json"
    out_path = args.episode_dir / "episode.v9.json"
    existing_render_mode = None
    if out_path.exists():
        try:
            existing_render_mode = load_json(out_path).get("renderMode")
        except Exception:
            existing_render_mode = None
    target_render_mode = args.render_mode or existing_render_mode or "auto"
    ledger = load_json(ledger_path)
    errs = validate_claim_ledger(ledger)
    if errs:
        print("CLAIM LEDGER ERRORS:", errs)
        return 1

    dag = V9DagRunner(args.episode_dir)
    models = load_models_config()
    model_id = models["llm"]["draft_fast"]

    def _run() -> dict[str, Any]:
        if args.script and args.script.exists():
            ep, out_ledger = build_from_raw_script(
                args.script.read_text(encoding="utf-8"),
                slug=args.episode_dir.name,
                niche=args.niche,
                ledger=ledger,
            )
            atomic_write_json(ledger_path, out_ledger)
        elif args.live_api:
            api_key = os.environ.get("GEMINI_API_KEY", "").strip()
            if not api_key:
                raise RuntimeError("GEMINI_API_KEY missing in environment for --live-api")
            QuotaGuard().check_and_consume("gemini_llm_calls", 1)
            from google import genai  # type: ignore

            client = genai.Client(api_key=api_key)
            prompt = (
                f"Generate a V9 documentary episode JSON (schemaVersion='v9.0', niche='{args.niche}', slug='{args.episode_dir.name}') "
                f"strictly grounded in these verified claims:\n{ledger_path.read_text(encoding="utf-8")}"
            )
            resp = client.models.generate_content(model=model_id, contents=prompt)
            raw = extract_json_payload(resp.text or "")
            ep = normalize_episode_payload(raw, slug=args.episode_dir.name, niche=args.niche)
            if args.auto_direct:
                ep = auto_direct_episode(ep)
        else:
            ep = build_offline_scaffold(args.episode_dir.name, args.niche, ledger, zero_credit_3d=args.zero_credit_3d)
            if args.auto_direct:
                ep = auto_direct_episode(ep)

        ep["renderMode"] = target_render_mode
        atomic_write_json(out_path, ep)
        return {"model": model_id if args.live_api else "offline_scaffold", "beats": len(ep["beats"]), "zeroCredit3d": args.zero_credit_3d, "renderMode": target_render_mode}

    draft_inputs: list[Any] = [ledger_path]
    if args.script and args.script.exists():
        draft_inputs.append(args.script)

    res = dag.run_stage(
        "draft_episode",
        inputs=draft_inputs,
        outputs=[out_path],
        fn=_run,
        params={
            "niche": args.niche,
            "live_api": args.live_api,
            "zero_credit_3d": args.zero_credit_3d,
            "auto_direct": args.auto_direct,
            "model": model_id,
            "render_mode": target_render_mode,
        },
        force=args.force,
    )
    print(res)
    return 0


if __name__ == "__main__":
    sys.exit(main())
