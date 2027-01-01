#!/usr/bin/env python3
"""Golden Core v10 Cryptographic Render Ticket Minter & Verifier (`pipeline/ticket_mint.py`).

Blocks full MP4 rendering on Colab T4 & GitHub Actions unless audio_timeline, vision_board,
shot_plan, and per-world VLM-approved hero stills are intact and untampered.
Exit code 42 indicates a hard integrity/policy refusal.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SECRET_ENV = "V9_TICKET_HMAC_SECRET"
DEFAULT_DEV_KEY = "doc-engine-v9-local-integrity-key-v10"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _canonical_hmac(payload: dict[str, Any]) -> str:
    secret = os.environ.get(SECRET_ENV, DEFAULT_DEV_KEY).encode("utf-8")
    body = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hmac.new(secret, body, hashlib.sha256).hexdigest()


def _validate_vision_and_shots(
    audio_tl: dict[str, Any],
    vision_board: dict[str, Any],
    shot_plan: dict[str, Any],
    stills_verdict: dict[str, Any],
    stills_dir: Path,
) -> tuple[list[str], dict[str, Any]]:
    errors: list[str] = []

    if shot_plan.get("ai_video_allowed") is not False:
        errors.append("POLICY_VIOLATION: shot_plan.ai_video_allowed must be strictly false.")

    cap_policy = shot_plan.get("caption_policy", {})
    if cap_policy.get("box_or_pill_allowed") is not False:
        errors.append("ANTI_BOX_VIOLATION: caption_policy.box_or_pill_allowed must be false.")
    if cap_policy.get("preset") == "hormozi_pop":
        errors.append("ANTI_BOX_VIOLATION: hormozi_pop preset banned on Golden Core.")

    dur = float(audio_tl.get("duration_sec", 0.0))
    if dur <= 0.0:
        errors.append("AUDIO_CLOCK_MISSING: audio_timeline.duration_sec <= 0.")
    if "truePeakDb" in audio_tl and float(audio_tl["truePeakDb"]) > -1.0:
        errors.append(f"AUDIO_TRUE_PEAK_CLIP: truePeakDb={audio_tl['truePeakDb']} > -1.0 dBTP.")
    if "lufs" in audio_tl and abs(float(audio_tl["lufs"]) - (-14.2)) > 0.8:
        errors.append(f"AUDIO_LUFS_DRIFT: lufs={audio_tl['lufs']} outside [-15.0, -13.4].")

    shots = shot_plan.get("shots", [])
    if not shots:
        errors.append("SHOT_PLAN_EMPTY: zero shots declared.")
    else:
        max_end = max(float(s.get("end_sec", 0.0)) for s in shots)
        if abs(max_end - dur) > 0.25:
            errors.append(f"AUDIO_DRIFT: shot_plan ends at {max_end:.2f}s vs audio_timeline {dur:.2f}s.")

    world_seq = [str(s.get("world_key", "")) for s in shots]
    distinct_worlds = sorted(set(w for w in world_seq if w))
    min_worlds = 4 if dur >= 20.0 else 2
    if len(distinct_worlds) < min_worlds:
        errors.append(f"SINGLE_VOID_VIOLATION: {len(distinct_worlds)} distinct worlds < required {min_worlds}.")

    run_len = 1
    max_run = 1
    for i in range(1, len(world_seq)):
        run_len = run_len + 1 if world_seq[i] == world_seq[i - 1] else 1
        max_run = max(max_run, run_len)
    if max_run > 2 and dur >= 20.0:
        errors.append(f"WORLD_STAGNATION: {max_run} consecutive beats on same world_key (max 2).")

    # Anti-JPG-slideshow guard (L121/L122): calibrated <=5.5s shot hold & <=20% plate-only cap
    max_shot_cap = float(shot_plan.get("max_shot_sec", 5.5))
    max_plate_ratio = float(shot_plan.get("max_plate_only_ratio", 0.20))
    plate_only_count = 0
    for s in shots:
        s_dur = float(s.get("end_sec", 0.0)) - float(s.get("start_sec", 0.0))
        if dur >= 20.0 and s_dur > max_shot_cap + 0.01:
            errors.append(
                f"SHOT_TOO_LONG: world '{s.get('world_key', '')}' lasts {s_dur:.2f}s > max {max_shot_cap:.1f}s (slideshow hold — L122)."
            )
        has_glb_field = "glbAsset" in s or "glb_asset" in s
        glb_val = str(s.get("glbAsset", s.get("glb_asset", "")) or "").strip().lower()
        is_plate_only = (
            s.get("plate_only") is True
            or (
                has_glb_field
                and glb_val in ("", "none", "null")
                and int(s.get("independent_cutout_layers", 0) or 0) < 2
                and s.get("real_3d_animation") is not True
            )
        )
        if is_plate_only:
            plate_only_count += 1
    if shots and (plate_only_count / len(shots)) > max_plate_ratio and shot_plan.get("allow_plate_only") is not True:
        errors.append(
            f"FAKE_PLATE_SLIDESHOW: {plate_only_count}/{len(shots)} shots are plate-only (>{int(max_plate_ratio * 100)}% cap, glb=none, <2 cutouts, no real 3D anim — L122)."
        )

    still_hashes: dict[str, str] = {}
    world_scores = stills_verdict.get("worlds", {})
    min_axis_seen = 10.0
    for wk in distinct_worlds:
        still_path = stills_dir / f"{wk}.png"
        if not still_path.is_file():
            jpg_alt = stills_dir / f"{wk}.jpg"
            if jpg_alt.is_file():
                still_path = jpg_alt
            else:
                errors.append(f"MISSING_HERO_STILL: {still_path}")
                continue
        still_hashes[wk] = sha256_file(still_path)
        ws = world_scores.get(wk)
        if not isinstance(ws, dict):
            errors.append(f"MISSING_VLM_VERDICT: no critic verdict for world '{wk}'.")
            continue
        axes = ws.get("axes", {})
        if not axes:
            errors.append(f"EMPTY_VLM_AXES: world '{wk}' missing critic axes.")
            continue
        for ax_name, val in axes.items():
            fv = float(val)
            min_axis_seen = min(min_axis_seen, fv)
            if fv < 7.5:
                errors.append(f"VLM_FAIL: world '{wk}' axis '{ax_name}'={fv:.2f} < 7.5.")
        if float(axes.get("anti_box_anti_cartoon", 0.0)) < 9.0:
            errors.append(f"VLM_ANTI_BOX_FAIL: world '{wk}' anti_box_anti_cartoon < 9.0.")
        if "photoreal_organ_coherence" in axes and float(axes["photoreal_organ_coherence"]) < 8.5:
            errors.append(f"VLM_ORGAN_FAIL: world '{wk}' photoreal_organ_coherence < 8.5.")

    uncovered = vision_board.get("uncovered_spoken_nouns", [])
    if uncovered:
        errors.append(f"NOUN_COVERAGE_GAP: uncovered spoken nouns: {uncovered}")

    metrics = {
        "distinct_worlds": len(distinct_worlds),
        "min_worlds_required": min_worlds,
        "max_consecutive_same_world": max_run,
        "stills_inspected": len(still_hashes),
        "vlm_min_axis_score": round(min_axis_seen, 2) if still_hashes else 0.0,
        "audio_duration_sec": round(dur, 3),
        "still_hashes": still_hashes,
        "still_filenames": {
            wk: (stills_dir / f"{wk}.png").name if (stills_dir / f"{wk}.png").is_file() else f"{wk}.jpg"
            for wk in still_hashes
        },
    }
    return errors, metrics


def mint_ticket(episode_dir: Path) -> Path:
    plan_dir = episode_dir / "plan"
    qa_dir = episode_dir / "qa"
    stills_dir = episode_dir / "stills"

    req = {
        "audio_timeline": plan_dir / "audio_timeline.json",
        "vision_board": plan_dir / "vision_board.json",
        "shot_plan": plan_dir / "shot_plan.json",
        "stills_verdict": qa_dir / "stills_verdict.json",
    }
    for k, p in req.items():
        if not p.is_file():
            raise SystemExit(f"TICKET_MINT_ABORT: missing required artifact {k}: {p}")

    audio_tl = json.loads(req["audio_timeline"].read_text(encoding="utf-8"))
    vision_board = json.loads(req["vision_board"].read_text(encoding="utf-8"))
    shot_plan = json.loads(req["shot_plan"].read_text(encoding="utf-8"))
    stills_verdict = json.loads(req["stills_verdict"].read_text(encoding="utf-8"))

    errors, metrics = _validate_vision_and_shots(
        audio_tl, vision_board, shot_plan, stills_verdict, stills_dir
    )
    if errors:
        msg = "\n  - ".join(errors)
        raise SystemExit(f"TICKET_MINT_REJECTED ({len(errors)} blockers):\n  - {msg}")

    hashes_map = {
        "audio_timeline_sha256": sha256_file(req["audio_timeline"]),
        "vision_board_sha256": sha256_file(req["vision_board"]),
        "shot_plan_sha256": sha256_file(req["shot_plan"]),
        "stills_verdict_sha256": sha256_file(req["stills_verdict"]),
    }
    ledger_p = episode_dir / "claim_ledger.json"
    if ledger_p.is_file():
        hashes_map["claim_ledger_sha256"] = sha256_file(ledger_p)
    asset_mp = episode_dir / "asset_manifest.json"
    if asset_mp.is_file():
        am_obj = json.loads(asset_mp.read_text(encoding="utf-8"))
        if am_obj.get("aiVideoAllowed") is True:
            raise SystemExit("TICKET_MINT_REJECTED: asset_manifest.json has aiVideoAllowed=true.")
        if any(a.get("commercialSafe") is False for a in (am_obj.get("assets") or [])):
            raise SystemExit("TICKET_MINT_REJECTED: asset_manifest.json contains non-commercial asset.")
        hashes_map["asset_manifest_sha256"] = sha256_file(asset_mp)

    hdr_post_applied = bool(
        shot_plan.get("compute_target") == "colab_t4_stage_engine"
        or (shot_plan.get("cinemaSpec") or {}).get("enableV103")
        or any((s.get("cinemaSpec") or {}).get("enableV103") for s in shot_plan.get("shots", []))
    )
    core_payload = {
        "ticket_version": "v10",
        "episode_id": str(shot_plan.get("episode_id", episode_dir.name)),
        "minted_at_utc": datetime.now(timezone.utc).isoformat(),
        "hdr_post_applied": hdr_post_applied,
        "already_grained": hdr_post_applied,
        "hashes": hashes_map,
        "verified_counts": metrics,
    }
    ticket = {**core_payload, "hmac_sha256": _canonical_hmac(core_payload)}
    out_path = plan_dir / "render_ticket.json"
    tmp_path = plan_dir / "render_ticket.json.tmp"
    tmp_path.write_text(json.dumps(ticket, indent=2), encoding="utf-8")
    tmp_path.replace(out_path)
    return out_path


def verify_ticket(ticket_path: Path, episode_dir: Path, *, max_age_hours: float | None = None) -> dict[str, Any]:
    if not ticket_path.is_file():
        print(f"EXIT_42_NO_TICKET: Full MP4 render refused — missing {ticket_path}", file=sys.stderr)
        raise SystemExit(42)
    try:
        ticket = json.loads(ticket_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"EXIT_42_CORRUPT_TICKET: {exc}", file=sys.stderr)
        raise SystemExit(42) from exc
    given_sig = str(ticket.get("hmac_sha256", ""))
    core_payload = {k: v for k, v in ticket.items() if k != "hmac_sha256"}
    expected_sig = _canonical_hmac(core_payload)
    if not hmac.compare_digest(given_sig, expected_sig):
        print("EXIT_42_BAD_HMAC: render_ticket.json signature invalid or tampered.", file=sys.stderr)
        raise SystemExit(42)

    if max_age_hours is not None and max_age_hours > 0:
        raw_ts = str(ticket.get("minted_at_utc") or "")
        try:
            minted = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            age_h = (datetime.now(timezone.utc) - minted).total_seconds() / 3600.0
            if age_h > float(max_age_hours):
                print(f"EXIT_42_TICKET_EXPIRED: ticket age {age_h:.2f}h > {max_age_hours:.2f}h.", file=sys.stderr)
                raise SystemExit(42)
        except ValueError as exc:
            print(f"EXIT_42_TICKET_EXPIRED: invalid minted_at_utc '{raw_ts}' ({exc}).", file=sys.stderr)
            raise SystemExit(42) from exc

    checks = {
        "audio_timeline_sha256": episode_dir / "plan" / "audio_timeline.json",
        "vision_board_sha256": episode_dir / "plan" / "vision_board.json",
        "shot_plan_sha256": episode_dir / "plan" / "shot_plan.json",
        "stills_verdict_sha256": episode_dir / "qa" / "stills_verdict.json",
    }
    if "claim_ledger_sha256" in ticket.get("hashes", {}):
        checks["claim_ledger_sha256"] = episode_dir / "claim_ledger.json"
    if "asset_manifest_sha256" in ticket.get("hashes", {}):
        checks["asset_manifest_sha256"] = episode_dir / "asset_manifest.json"
    for hkey, fpath in checks.items():
        if not fpath.is_file():
            print(f"EXIT_42_MISSING_INPUT: {fpath}", file=sys.stderr)
            raise SystemExit(42)
        if sha256_file(fpath) != ticket["hashes"].get(hkey):
            print(f"EXIT_42_DRIFT: {fpath.name} changed after ticket minting. Re-run stills + mint!", file=sys.stderr)
            raise SystemExit(42)

    still_names = ticket["verified_counts"].get("still_filenames", {})
    for wk, expected_h in ticket["verified_counts"].get("still_hashes", {}).items():
        sp = episode_dir / "stills" / still_names.get(wk, f"{wk}.png")
        if not sp.is_file() or sha256_file(sp) != expected_h:
            print(f"EXIT_42_STILL_DRIFT: hero still {sp} missing or altered.", file=sys.stderr)
            raise SystemExit(42)
    return ticket


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Mint or verify v10 HMAC render_ticket.json")
    sub = p.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("mint")
    m.add_argument("--episode-dir", type=Path, required=True)
    v = sub.add_parser("verify")
    v.add_argument("--ticket", type=Path, required=True)
    v.add_argument("--episode-dir", type=Path, required=True)
    v.add_argument("--max-age-hours", type=float, default=None)
    args = p.parse_args(argv)
    if args.cmd == "mint":
        out = mint_ticket(args.episode_dir)
        print(f"TICKET_MINTED: {out}")
    else:
        t = verify_ticket(args.ticket, args.episode_dir, max_age_hours=args.max_age_hours)
        print(f"TICKET_VERIFIED: {t['episode_id']} ({t['verified_counts']['distinct_worlds']} worlds)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
