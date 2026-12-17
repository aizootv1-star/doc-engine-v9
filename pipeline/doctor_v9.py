#!/usr/bin/env python3
"""A-to-Z Production System Doctor (`pipeline/doctor_v9.py`).

Verifies every tool, skill symlink, 4-engine cache, cloud auth readiness, and optional
episode readiness (`claim_ledger.json`, `episode.v9.json`, `render_plan.json`, `master_v9.wav`)
in <1s without running any heavy renders.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from v9_common import CHANNELS_DIR, LUTS_DIR, PROJECT_ROOT, load_json


def _load_mod(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run_doctor(episode_path: Path | None = None, strict_claims: bool = False) -> dict[str, Any]:
    bins = {cmd: bool(shutil.which(cmd)) for cmd in ("python3", "node", "pnpm", "ffmpeg", "ffprobe", "c++", "gh", "kaggle")}
    node_mods_ok = (PROJECT_ROOT / "node_modules" / "@remotion").exists()
    gsap_ok = (PROJECT_ROOT / "node_modules" / "@remotion" / "gsap").exists() and (PROJECT_ROOT / "node_modules" / "gsap").exists()
    ts_ok = (PROJECT_ROOT / "node_modules" / ".bin" / "tsc").exists()

    from skill_vault_v9 import CORE_PIN_SLUGS, audit_pinned_tokens, discover_skills  # type: ignore

    skills_dir = Path.home() / ".agents" / "skills"
    vault_entries = discover_skills(write_index=False)
    vault_ids = {s["id"].lower(): True for s in vault_entries}
    vault_names = {s["name"].lower(): True for s in vault_entries}
    pin_audit = audit_pinned_tokens()
    repo_skills = {
        s: (skills_dir / s / "SKILL.md").exists() or vault_ids.get(s.lower(), False) or vault_names.get(s.lower(), False)
        for s in (
            *CORE_PIN_SLUGS,
            "motionmaxxing",
            "fireship-style-edit",
            "video-use",
            "manim-video",
            "design-dna",
            "threejs-lighting",
            "motion-design",
            "earshot",
            "cloveric-claude-drawing-skill",
            "chart-animation",
            "line-art-animation",
            "chekhov-dramaturgy",
        )
    }

    channels_count = len(list(CHANNELS_DIR.glob("*.json"))) if CHANNELS_DIR.is_dir() else 0
    luts_count = len(list(LUTS_DIR.glob("*.cube"))) if LUTS_DIR.is_dir() else 0

    cpp3d = _load_mod("cpp3d_runner", PROJECT_ROOT / "cloud" / "cpp3d_runner.py").probe_cpp3d()
    exp_out = json.loads(
        subprocess.check_output(["node", str(PROJECT_ROOT / "cloud" / "explainer_beat_runner.mjs"), "--probe"], text=True)
    )

    kaggle_auth = (
        (Path.home() / ".kaggle" / "kaggle.json").is_file()
        or (Path.home() / ".kaggle" / "credentials.json").is_file()
        or bool(os.environ.get("KAGGLE_KEY") or os.environ.get("KAGGLE_API_TOKEN"))
    )

    ep_status: dict[str, Any] | None = None
    issues: list[str] = []
    if episode_path:
        ep_dir = episode_path.parent
        ep = load_json(episode_path)
        ledger_p = ep_dir / "claim_ledger.json"
        cross_verified = False
        if ledger_p.is_file():
            ledger = load_json(ledger_p)
            cross_verified = bool(ledger.get("crossVerified", False))
            if strict_claims and not cross_verified:
                issues.append("claim_ledger.json missing crossVerified=true")
        else:
            issues.append("Missing claim_ledger.json")

        ep_status = {
            "slug": ep.get("slug"),
            "render_mode": ep.get("renderMode", "auto"),
            "beats": len(ep.get("beats") or []),
            "has_claim_ledger": ledger_p.is_file(),
            "crossVerified": cross_verified,
            "has_render_plan": (ep_dir / "render_plan.json").is_file(),
            "has_master_audio": (ep_dir / "audio" / "master_v9.wav").is_file(),
            "has_vo_rig": (ep_dir / "audio" / "vo_rig_track.json").is_file(),
            "has_packaging": (ep_dir / "packaging.json").is_file(),
        }

    for req_bin in ("python3", "node", "pnpm", "ffmpeg", "c++"):
        if not bins.get(req_bin):
            issues.append(f"Missing binary: {req_bin}")
    if not node_mods_ok or not ts_ok:
        issues.append("Missing node_modules / TypeScript binary")
    if not cpp3d.get("available"):
        issues.append(f"cpp-3d-styles not ready: {cpp3d.get('reason')}")
    if not exp_out.get("available"):
        issues.append("explainer-video cache not ready")

    return {
        "ok": len(issues) == 0,
        "binaries": bins,
        "versions": {"python": sys.version.split()[0], "python_min_ok": sys.version_info >= (3, 11)},
        "remotion_ready": node_mods_ok and ts_ok,
        "skills": repo_skills,
        "skill_vault": {"indexed": len(vault_entries), **pin_audit},
        "channels_count": channels_count,
        "luts_count": luts_count,
        "engines": {
            "remotion_v9": node_mods_ok,
            "gsap_motion_kit": gsap_ok,
            "hunyuan3d_cloud_runner": (PROJECT_ROOT / "cloud" / "hunyuan3d_prop_gen.py").is_file(),
            "mapanything_apache_runner": (PROJECT_ROOT / "cloud" / "mapanything_scene.py").is_file(),
            "cpp_3d_cpu": cpp3d.get("available"),
            "explainer_video_styles": exp_out.get("stylesCount", 0),
            "manim_runner": (PROJECT_ROOT / "cloud" / "manim_runner.py").is_file(),
            "webgpu_three_runner": (PROJECT_ROOT / "cloud" / "webgpu_three_runner.mjs").is_file(),
            "rust_3d_runner": (PROJECT_ROOT / "cloud" / "rust_3d_runner.py").is_file(),
            "colab_barrier_worker": (PROJECT_ROOT / "cloud" / "colab_worker.py").is_file(),
            "auto_nle": (PROJECT_ROOT / "pipeline" / "auto_nle_v9.py").is_file(),
            "design_dna": (PROJECT_ROOT / "pipeline" / "design_dna.py").is_file(),
            "look_qa": (PROJECT_ROOT / "pipeline" / "look_qa_v9.py").is_file(),
            "cpu_art_bridge": (PROJECT_ROOT / "pipeline" / "cpu_art_bridge.py").is_file(),
            "earshot_bridge": (PROJECT_ROOT / "pipeline" / "earshot_bridge.py").is_file(),
            "anatomy_fetcher": (PROJECT_ROOT / "cloud" / "anatomy_fetcher.py").is_file(),
            "effectcraft_runner": (PROJECT_ROOT / "cloud" / "effectcraft_runner.py").is_file(),
            "vork_cloud_runner": (PROJECT_ROOT / "cloud" / "vork_broll_runner.py").is_file(),
        },
        "cloud_auth": {"kaggle_configured": kaggle_auth, "gh_cli": bins["gh"]},
        "episode": ep_status,
        "issues": issues,
        "a_to_z_commands": [
            "1. Research -> Claim Ledger (search_web Pass 1 & 2, crossVerified=true)",
            "2. Draft + Route: python3 pipeline/run_episode_v9.py <slug> --niche <niche> --render-mode hybrid --script <script.txt> --from-step init --to-step assets",
            "3. Audio + QA: python3 pipeline/run_episode_v9.py <slug> --from-step audio --to-step qa --live-tts --strict-claims",
            "4. Cloud Ship (later): python3 pipeline/run_episode_v9.py <slug> --from-step ship --to-step ship --ship --ship-target github|kaggle --render-mode hybrid",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Inspect A-to-Z Doc-Engine V9 production readiness.")
    p.add_argument("--episode", type=Path, default=None)
    p.add_argument("--strict-claims", action="store_true")
    p.add_argument("--compact", action="store_true", help="Single-line low-token status output for AI agents.")
    args = p.parse_args(argv)
    rep = run_doctor(args.episode, strict_claims=args.strict_claims)
    if args.compact:
        slim: dict[str, Any] = {
            "ok": rep["ok"],
            "issues": rep["issues"],
            "channels": rep["channels_count"],
            "luts": rep["luts_count"],
            "explainer": rep["engines"]["explainer_video_styles"],
            "skills_ok": sum(1 for v in rep["skills"].values() if v),
            "vault": rep["skill_vault"]["indexed"],
            "pin_tokens": rep["skill_vault"]["estimatedTokensPerTurn"],
            "auth": rep["cloud_auth"],
        }
        if rep["episode"]:
            e = rep["episode"]
            slim["ep"] = {
                "slug": e["slug"],
                "beats": e["beats"],
                "mode": e["render_mode"],
                "xver": e["crossVerified"],
                "audio": e["has_master_audio"],
                "pkg": e["has_packaging"],
            }
        print(json.dumps(slim, separators=(",", ":")))
    else:
        print(json.dumps(rep, indent=2))
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
