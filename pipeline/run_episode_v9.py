#!/usr/bin/env python3
"""Serial 8-Stage Orchestrator for V9-ULTIMATE Documentary Episodes (`Step 1` .. `Step 8`).

Enforces strict sequential execution with zero stage overlaps or skipped validations:
  1. init        -> Ensure clean workspace & channel config
  2. claims      -> Validate `claim_ledger.json` (2+ sources on sensitive claims)
  3. draft       -> Build/validate `episode.v9.json` + TypeScript typecheck guard
  4. assets      -> Audit PNG cutouts (`4px` despill + `1px` choke) & depth DOF plates
  5. audio       -> Optional TTS (`--live-tts`) + 48kHz two-pass mastering + `vo_rig_track.json`
  6. packaging   -> Emit `packaging.json`, Valet mid-rolls, `hi-Latn.srt`, `en-US.srt`
  7. qa          -> Blocking 10-Gate QA Matrix + YPP Ad-Safety check
  8. ship        -> Optional isolated Cloud x64 dispatch (`--ship`)
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

from v9_common import EPISODES_DIR, PROJECT_ROOT, load_json
from v9_dag import V9DagRunner, compute_stage_fingerprint

STEPS = ("init", "claims", "draft", "assets", "audio", "packaging", "qa", "ship")


def _run(cmd: list[str], cwd: Path = PROJECT_ROOT, compact: bool = False) -> None:
    if not compact:
        print(f"  $ {' '.join(cmd)}")
    if compact:
        proc = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)
        if proc.returncode != 0:
            if proc.stdout:
                print(proc.stdout, end="")
            if proc.stderr:
                print(proc.stderr, file=sys.stderr, end="")
            raise subprocess.CalledProcessError(proc.returncode, cmd)
    else:
        subprocess.run(cmd, cwd=str(cwd), check=True)


def run_serial_pipeline(
    slug: str,
    niche: str = "geopolitics",
    mode: str = "pilot",
    from_step: str = "init",
    to_step: str = "qa",
    live_tts: bool = False,
    ship: bool = False,
    comp_id: str = "MasterV9-16x9",
    shards: int = 6,
    zero_credit_3d: bool = True,
    auto_direct: bool = True,
    render_mode: str = "auto",
    ship_target: str = "github",
    strict_claims: bool = False,
    script_file: Path | None = None,
    force: bool = False,
    compact: bool = False,
    fetch_data: bool = False,
    allow_template_demo: bool = False,
    v10_handoff: bool = False,
) -> None:
    ep_dir = EPISODES_DIR / slug
    handoff_p = ep_dir / "plan" / "brain_handoff.v1.json"
    use_handoff = v10_handoff or handoff_p.is_file()
    i_start = STEPS.index(from_step)
    i_end = STEPS.index(to_step)
    if i_start > i_end:
        raise ValueError(f"from-step '{from_step}' cannot follow to-step '{to_step}'")

    active = set(STEPS[i_start : i_end + 1])

    if "init" in active:
        if not compact:
            print("\n[Step 1/8] INIT — Episode Workspace")
        rm = "auto" if render_mode == "off" else render_mode
        _run(["python3", "pipeline/episode_manager.py", "new", slug, "--niche", niche, "--mode", mode, "--render-mode", rm], compact=compact)

    ledger_path = ep_dir / "claim_ledger.json"
    ep_json = ep_dir / "episode.v9.json"
    dag = V9DagRunner(ep_dir)

    if "claims" in active:
        if not compact:
            print("\n[Step 2/8] CLAIMS — Ledger Integrity")
        cmd_cl = ["python3", "pipeline/claim_gate.py", "--ledger", str(ledger_path)]
        if strict_claims:
            cmd_cl.append("--strict")
        _run(cmd_cl, compact=compact)

    if "draft" in active:
        if not compact:
            print("\n[Step 3/8] DRAFT — Schema & Episode Generation")
        if use_handoff and handoff_p.is_file():
            if not compact:
                print("  (v10.2 single-spine active: compiling plan/brain_handoff.v1.json; bypassing legacy heuristic directors)")
            _run(["python3", "pipeline/brain_handoff_v9.py", "compile", "--episode-dir", str(ep_dir)], compact=compact)
        elif script_file or force or not ep_json.exists() or len(load_json(ep_json).get("beats", [])) <= 1:
            rm = "auto" if render_mode == "off" else render_mode
            draft_cmd = ["python3", "pipeline/v9_draft.py", "--episode-dir", str(ep_dir), "--niche", niche, "--render-mode", rm]
            if zero_credit_3d:
                draft_cmd.append("--zero-credit-3d")
            if auto_direct:
                draft_cmd.append("--auto-direct")
            if script_file:
                draft_cmd.extend(["--script", str(script_file)])
            if force:
                draft_cmd.append("--force")
            _run(draft_cmd, compact=compact)
        _run(["python3", "pipeline/validate_schema.py", str(ep_json)], compact=compact)
        cmd_cl_ep = ["python3", "pipeline/claim_gate.py", "--ledger", str(ledger_path), "--episode", str(ep_json)]
        if strict_claims:
            cmd_cl_ep.append("--strict")
        _run(cmd_cl_ep, compact=compact)

    if "assets" in active:
        if not compact:
            print("\n[Step 4/8] ASSETS — Cutout Matting, Depth Plates & Hybrid 4-Engine Plan")
        cutout_dir = ep_dir / "assets_cutout"
        pngs = sorted(cutout_dir.glob("*.png")) if cutout_dir.exists() else []
        if pngs:
            _run(["python3", "pipeline/cutout_gate.py", "--despill", str(cutout_dir)], compact=compact)
        elif not compact:
            print("  (skipped: no PNGs in assets_cutout/)")
        if fetch_data and ep_json.exists():
            _run(["python3", "pipeline/auto_data_enricher.py", "--episode", str(ep_json)], compact=compact)
        if render_mode != "off" and ep_json.exists():
            if auto_direct and ep_json.exists():
                b_w, b_h = ("1080", "1920") if comp_id == "ShortsV9-9x16" else ("1920", "1080")
                rp_out = ep_dir / "render_plan.json"
                res_plan = dag.run_stage(
                    "omni_plan",
                    inputs=[ep_json],
                    outputs=[rp_out, ep_dir / "gpu_manifest_request.json"],
                    fn=lambda: _run(
                        [
                            "python3",
                            "pipeline/omni_director_v9.py",
                            "--episode",
                            str(ep_json),
                            "--niche",
                            niche,
                            "--render-mode",
                            render_mode,
                            "--mode",
                            mode,
                            "--out-dir",
                            str(ep_dir),
                        ],
                        compact=compact,
                    )
                    or {"mode": render_mode},
                    params={"mode": render_mode, "w": b_w, "h": b_h},
                    force=force,
                )
                if res_plan["status"] == "executed":
                    # Re-anchor fingerprint against post-enriched ep_json so next run hits cached cleanly
                    new_fp = compute_stage_fingerprint("omni_plan", [ep_json], {"mode": render_mode, "w": b_w, "h": b_h})
                    dag.state.setdefault("stages", {}).setdefault("omni_plan", {})["fingerprint"] = new_fp
                    from v9_common import atomic_write_json

                    atomic_write_json(dag.state_path, dag.state)
                elif not compact and res_plan["status"] == "cached":
                    print(f"  (cached omni_plan {res_plan['fingerprint']})")
            else:
                b_w, b_h = ("1080", "1920") if comp_id == "ShortsV9-9x16" else ("1920", "1080")
                rp_out = ep_dir / "render_plan.json"
                res_plan = dag.run_stage(
                    "hybrid_plan",
                    inputs=[ep_json],
                    outputs=[rp_out],
                    fn=lambda: _run(
                        [
                            "python3",
                            "pipeline/hybrid_director_v9.py",
                            "--episode",
                            str(ep_json),
                            "--mode",
                            render_mode,
                            "--width",
                            b_w,
                            "--height",
                            b_h,
                            "--out",
                            str(rp_out),
                        ],
                        compact=compact,
                    )
                    or {"mode": render_mode},
                    params={"mode": render_mode, "w": b_w, "h": b_h},
                    force=force,
                )
                if not compact and res_plan["status"] == "cached":
                    print(f"  (cached hybrid_plan {res_plan['fingerprint']})")

    if "audio" in active:
        if not compact:
            print("\n[Step 5/8] AUDIO — TTS Alignment & Two-Pass 48kHz Mastering")
        if use_handoff and live_tts:
            raise RuntimeError(
                "ZERO_PHONE_LOAD: Local --live-tts is blocked in --v10-handoff mode. "
                "Dispatch `.github/workflows/prep-cloud.yml` (8-key GH Cloud / x64 libsoxr / omniasr) instead."
            )
        vo_raw = ep_dir / "audio" / "vo_raw.wav"
        if live_tts:
            tts_cmd = ["python3", "pipeline/tts_v9.py", "--episode", str(ep_json)]
            if force:
                tts_cmd.append("--force")
            _run(tts_cmd, compact=compact)
        if vo_raw.exists():
            master_wav = ep_dir / "audio" / "master_v9.wav"
            vo_rig = ep_dir / "audio" / "vo_rig_track.json"
            res_aud = dag.run_stage(
                "audio_master",
                inputs=[vo_raw, ep_json],
                outputs=[master_wav, vo_rig],
                fn=lambda: _run(
                    [
                        "python3",
                        "pipeline/audio_master_v9.py",
                        "--vo-raw",
                        str(vo_raw),
                        "--out-dir",
                        str(ep_dir / "audio"),
                        "--episode",
                        str(ep_json),
                    ],
                    compact=compact,
                )
                or {},
                force=force,
            )
            if not compact and res_aud["status"] == "cached":
                print(f"  (cached audio_master {res_aud['fingerprint']})")
        elif not compact:
            print("  (skipped: audio/vo_raw.wav not present; pass --live-tts or provide WAV)")

    if "packaging" in active:
        if not compact:
            print("\n[Step 6/8] PACKAGING — Thumbnails, Mid-Rolls & Bilingual SRTs")
        pkg_out = ep_dir / "packaging.json"
        res_pkg = dag.run_stage(
            "packaging",
            inputs=[ep_json, ledger_path],
            outputs=[pkg_out],
            fn=lambda: _run(["python3", "pipeline/package_youtube_v9.py", "--episode", str(ep_json), "--ledger", str(ledger_path)], compact=compact) or {},
            force=force,
        )
        if not compact and res_pkg["status"] == "cached":
            print(f"  (cached packaging {res_pkg['fingerprint']})")

    if "qa" in active:
        if not compact:
            print("\n[Step 7/8] QA_GATE — Blocking Pre-Cloud Gate Matrix + TS Typecheck")
        tsc_fp = compute_stage_fingerprint("tsc", [PROJECT_ROOT / "src", PROJECT_ROOT / "tsconfig.json"], {})
        if force or dag.state.get("tsc_fp") != tsc_fp:
            _run(["./node_modules/.bin/tsc", "--noEmit"], compact=compact)
            dag.state["tsc_fp"] = tsc_fp
            from v9_common import atomic_write_json

            atomic_write_json(dag.state_path, dag.state)
        elif not compact:
            print(f"  (cached tsc {tsc_fp[:12]})")
        _run(["python3", "pipeline/preflight_v9.py", "--episode", str(ep_json), "--strict"], compact=True)
        _run([
            "python3", "pipeline/ad_safety_gate.py",
            "--episode", str(ep_json),
            "--packaging", str(ep_dir / "packaging.json"),
            "--ledger", str(ledger_path),
        ], compact=compact)
        fg_cmd = ["python3", "pipeline/factory_gate.py", "--episode", str(ep_json)]
        if allow_template_demo:
            fg_cmd.append("--allow-template-demo")
        _run(fg_cmd, compact=compact)
        qa_cmd = ["python3", "pipeline/qa_suite_v9.py", "--episode", str(ep_json)]
        if compact:
            qa_cmd.append("--compact")
        _run(qa_cmd, compact=False)

    if "ship" in active:
        if ship:
            if ship_target == "kaggle":
                print(f"\n[Step 8/8] CLOUD_SHIP — Kaggle GPU Studio (mode={render_mode})")
                _run(["bash", "scripts/kaggle_push_v9.sh", slug, comp_id, render_mode])
            else:
                print("\n[Step 8/8] CLOUD_SHIP — Isolated GitHub Actions x64 Matrix")
                _run(["bash", "scripts/ship_and_fetch_v9.sh", slug, comp_id, str(shards), render_mode])
        elif not compact:
            print("\n[Step 8/8] CLOUD_SHIP — Ready (add --ship --ship-target kaggle|github)")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run V9-ULTIMATE serial 8-stage pipeline.")
    parser.add_argument("slug", help="Episode slug inside episodes/<slug>")
    parser.add_argument("--niche", default="geopolitics")
    parser.add_argument("--mode", default="pilot", choices=["full", "pilot", "shorts-9x16"])
    parser.add_argument("--from-step", default="init", choices=STEPS)
    parser.add_argument("--to-step", default="qa", choices=STEPS)
    parser.add_argument("--live-tts", action="store_true")
    parser.add_argument("--ship", action="store_true")
    parser.add_argument("--comp-id", default="MasterV9-16x9", choices=["MasterV9-16x9", "ShortsV9-9x16"])
    parser.add_argument("--shards", type=int, default=6)
    parser.add_argument("--script", type=Path, default=None, help="Optional raw script .txt/.md for $0-credit semantic auto-direction.")
    parser.add_argument("--no-zero-credit-3d", action="store_true")
    parser.add_argument("--no-auto-direct", action="store_true")
    parser.add_argument("--render-mode", default="auto", choices=["off", "auto", "mix", "hybrid"])
    parser.add_argument("--ship-target", default="github", choices=["kaggle", "github"])
    parser.add_argument("--strict-claims", action="store_true", help="Enforce crossVerified=true & real URLs.")
    parser.add_argument("--force", action="store_true", help="Bypass DAG stage caches and re-run active steps.")
    parser.add_argument("--fetch-data", action="store_true", help="Auto-enrich beats using 30 verified zero-key public APIs (cached, offline-safe).")
    parser.add_argument("--allow-template-demo", action="store_true", help="R&D only: allow raw explainer-video/cpp-3d demo scenes without custom source_file.")
    parser.add_argument("--v10-handoff", action="store_true", help="Enable v10.2 Mind↔Harness single-spine mode (zero heavy phone load; auto-enables when plan/brain_handoff.v1.json exists).")
    parser.add_argument("-q", "--compact", action="store_true", help="Low-token compact summary output for AI agents.")
    args = parser.parse_args(argv)

    run_serial_pipeline(
        slug=args.slug,
        niche=args.niche,
        mode=args.mode,
        from_step=args.from_step,
        to_step=args.to_step,
        live_tts=args.live_tts,
        ship=args.ship,
        comp_id=args.comp_id,
        shards=args.shards,
        zero_credit_3d=not args.no_zero_credit_3d,
        auto_direct=not args.no_auto_direct,
        render_mode=args.render_mode,
        ship_target=args.ship_target,
        strict_claims=args.strict_claims,
        script_file=args.script,
        force=args.force,
        compact=args.compact,
        fetch_data=args.fetch_data,
        allow_template_demo=args.allow_template_demo,
        v10_handoff=args.v10_handoff,
    )
    if args.compact:
        print(f"PIPELINE_OK: slug={args.slug} steps={args.from_step}..{args.to_step}")
    else:
        print("\nSERIAL PIPELINE COMPLETE.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
