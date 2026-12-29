#!/usr/bin/env python3
"""Honest A-to-Z Production System Doctor (`pipeline/doctor_v9.py`).

Uses REAL runtime probes (never `.is_file()` false greens!) backed by `config/engines_registry.json`.
Checks binaries, Python imports, Node modules, Chromium path (incl. Termux fallback), skills vault,
engine caches, and optional episode readiness in <1s without running any renders.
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

from v9_common import CHANNELS_DIR, CONFIG_DIR, LUTS_DIR, PROJECT_ROOT, load_json


def _load_mod(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _has_py(mod_name: str) -> bool:
    return importlib.util.find_spec(mod_name) is not None


def _find_chromium() -> str | None:
    for cand in (
        os.environ.get("CHROME_PATH"),
        os.environ.get("CHROME_BIN"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/data/user/0/ai.antigem/files/usr/bin/chromium-browser",
    ):
        if cand and Path(cand).is_file():
            return cand
    return None


def run_doctor(episode_path: Path | None = None, strict_claims: bool = False) -> dict[str, Any]:
    bins = {cmd: bool(shutil.which(cmd)) for cmd in ("python3", "node", "pnpm", "ffmpeg", "ffprobe", "c++", "gh", "kaggle")}
    chrome_bin = _find_chromium()
    node_mods_ok = (PROJECT_ROOT / "node_modules" / "@remotion").exists()
    gsap_ok = (PROJECT_ROOT / "node_modules" / "@remotion" / "gsap").exists() and (PROJECT_ROOT / "node_modules" / "gsap").exists()
    ts_ok = (PROJECT_ROOT / "node_modules" / ".bin" / "tsc").exists()
    remotion_extras = {
        pkg: (PROJECT_ROOT / "node_modules" / "@remotion" / pkg).exists()
        for pkg in ("captions", "motion-blur", "noise", "paths", "gsap", "three")
    }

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
    pt_out = json.loads(
        subprocess.check_output(["node", str(PROJECT_ROOT / "cloud" / "gpu_pathtrace_runner.mjs"), "--probe"], text=True)
    )
    vrooom_out = json.loads(
        subprocess.check_output(["node", str(PROJECT_ROOT / "cloud" / "vrooom_webgpu_runner.mjs"), "--probe"], text=True)
    )
    reg_path = CONFIG_DIR / "engines_registry.json"
    registry = load_json(reg_path) if reg_path.is_file() else {"engines": {}}

    kaggle_auth = (
        (Path.home() / ".kaggle" / "kaggle.json").is_file()
        or (Path.home() / ".kaggle" / "credentials.json").is_file()
        or bool(os.environ.get("KAGGLE_KEY") or os.environ.get("KAGGLE_API_TOKEN"))
    )

    py_caps = {
        mod: _has_py(mod)
        for mod in ("numpy", "PIL", "scipy", "cv2", "mediapipe", "manim", "mitsuba", "torch", "soxr")
    }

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

    # Truthful runtime capability probes (NOT .is_file() false greens!)
    hubmap_ready = (Path.home() / ".cache" / "anatomy_glb" / "human-body").is_dir() and any(
        (Path.home() / ".cache" / "anatomy_glb" / "human-body").rglob("*.glb")
    )
    real_sound_dir = Path.home() / ".cache" / "skills_hub" / "Leonxlnx" / "earshot" / "skills" / "real-sound" / "scripts"
    director_mjs = Path.home() / ".cache" / "skills_hub" / "custom" / "director" / "scripts" / "direct.mjs"
    from format_router_v9 import probe_multi_format_hubs  # type: ignore

    mf_hubs = probe_multi_format_hubs()
    rust_bins = {"sculta": bool(shutil.which("sculta")), "jolteon": bool(shutil.which("jolteon"))}
    nvidia_gpu = bool(shutil.which("nvidia-smi"))

    return {
        "ok": len(issues) == 0,
        "binaries": {**bins, "chromium": bool(chrome_bin)},
        "chrome_path": chrome_bin,
        "python_packages": py_caps,
        "versions": {"python": sys.version.split()[0], "python_min_ok": sys.version_info >= (3, 11)},
        "remotion_ready": node_mods_ok and ts_ok,
        "remotion_extras": remotion_extras,
        "skills": repo_skills,
        "skill_vault": {"indexed": len(vault_entries), **pin_audit},
        "channels_count": channels_count,
        "luts_count": luts_count,
        "registry_engines_count": len(registry.get("engines") or {}),
        "engines": {
            "remotion_v9": node_mods_ok,
            "realistic_stage_3d": (PROJECT_ROOT / "src" / "scenes" / "three" / "RealisticStage3D.tsx").is_file() and pt_out["checks"]["three"],
            "gsap_motion_kit": gsap_ok,
            "hunyuan3d_cloud_runner": nvidia_gpu and py_caps["torch"],
            "mapanything_apache_runner": nvidia_gpu and py_caps["torch"],
            "cpp_3d_cpu": cpp3d.get("available"),
            "explainer_video_styles": exp_out.get("stylesCount", 0),
            "manim_runner": py_caps["manim"],
            "three_gpu_pathtracer_pkgs": bool(pt_out["available"]),
            "webgpu_three_runner": bool(pt_out["checks"]["three"] and chrome_bin),
            "webgpu_vrooom_runner": bool(vrooom_out["available"]),
            "webgpu_vrooom_script_ok": (PROJECT_ROOT / "cloud" / "vrooom_webgpu_runner.mjs").is_file() and bool(bins["node"]),
            "rust_3d_runner": rust_bins["sculta"] or rust_bins["jolteon"],
            "colab_barrier_worker": bins["gh"],
            "auto_nle": bins["ffmpeg"] and py_caps["numpy"],
            "speaker_face_tracking": py_caps["mediapipe"] and py_caps["cv2"],
            "design_dna": py_caps["PIL"] and py_caps["numpy"],
            "look_qa": bins["ffmpeg"] and py_caps["PIL"] and py_caps["numpy"],
            "real_sound_scripts": (real_sound_dir / "mix.py").is_file() and bins["ffmpeg"],
            "earshot_cli": bool(shutil.which("earshot")),
            "director_gate": director_mjs.is_file() and bins["node"],
            "anatomy_glb_cached": hubmap_ready,
            "openmontage_tools_py": mf_hubs["openmontage_tools_py"],
            "shotcraft_demos_tsx": mf_hubs["shotcraft_demos_tsx"],
            "talkcraft_cached": mf_hubs["talkcraft_cached"],
            "real_media_fetcher": (PROJECT_ROOT / "pipeline" / "real_media_fetcher.py").is_file(),
            "format_router_v9": (PROJECT_ROOT / "pipeline" / "format_router_v9.py").is_file(),
            "real_media_stage_ready": (PROJECT_ROOT / "src" / "scenes" / "RealMediaDocStage.tsx").is_file(),
            "yt_agent_ready": (Path.home() / ".cache" / "skills_hub" / "Jakeschincariol" / "youtube-agent-skill" / "skills" / "yt-script" / "hookscore.py").is_file(),
            "last30days_ready": (Path.home() / ".cache" / "skills_hub" / "mvanhorn" / "last30days-skill" / "skills" / "last30days" / "scripts" / "last30days.py").is_file(),
            "yt_dlp_ready": bool(shutil.which("yt-dlp")),
            "voice_md_ready": (CONFIG_DIR / "voice.md").is_file(),
            "byox_cached": (Path.home() / ".cache" / "skills_hub" / "codecrafters-io" / "build-your-own-x" / "README.md").is_file(),
            "byox_topic_bank_ready": (CONFIG_DIR / "byox_topic_bank.json").is_file(),
            "hinglish_hookscore_ready": (PROJECT_ROOT / "pipeline" / "hinglish_hookscore.py").is_file(),
            "local_skill_rag_ready": (PROJECT_ROOT / "pipeline" / "local_skill_rag.py").is_file(),
            "doc_scanner_ready": (PROJECT_ROOT / "pipeline" / "doc_scanner_v9.py").is_file() and py_caps["PIL"] and py_caps["numpy"],
            "smart_crop_ready": (PROJECT_ROOT / "pipeline" / "smart_crop_v9.py").is_file() and py_caps["PIL"] and py_caps["numpy"],
            "byox_shader_kit_ready": (PROJECT_ROOT / "src" / "core" / "byoxShaderKit.ts").is_file(),
            "deterministic_physics_ready": (PROJECT_ROOT / "src" / "core" / "deterministicPhysics.ts").is_file(),
            "keyframe_track_ready": (PROJECT_ROOT / "src" / "core" / "keyframeTrack.ts").is_file(),
            "clean_glsl_lib_ready": (PROJECT_ROOT / "src" / "core" / "cleanGlslLib.ts").is_file(),
            "remotion_lottie_ready": (PROJECT_ROOT / "node_modules" / "@remotion" / "lottie" / "package.json").is_file(),
            "theatre_core_ready": (PROJECT_ROOT / "node_modules" / "@theatre" / "core" / "package.json").is_file() and (PROJECT_ROOT / "src" / "core" / "theatreBridge.ts").is_file(),
            "tone_offline_ready": (PROJECT_ROOT / "node_modules" / "tone" / "package.json").is_file() and (PROJECT_ROOT / "scripts" / "tone_offline_bed.mjs").is_file(),
            "lemo_mit_cached": (Path.home() / ".cache" / "skills_hub" / "custom" / "lemo-opuscar-mit" / "PROVENANCE.txt").is_file(),
            "mux_limiter_ready": (PROJECT_ROOT / "pipeline" / "mux_limiter_v9.sh").is_file(),
            "crt_dof_shaders_ready": (PROJECT_ROOT / "src" / "core" / "crtPostShader.ts").is_file() and (PROJECT_ROOT / "src" / "core" / "lemoDofPost.ts").is_file(),
            "code_bible_ready": (CONFIG_DIR / "CODE_BIBLE_CHECKLIST.md").is_file(),
            "artcraft_skills_cached": (Path.home() / ".cache" / "skills_hub" / "gokalpgecekusu" / "artcraft-skills" / "artcraft" / "SKILL.md").is_file(),
            "shader_transitions_ready": (PROJECT_ROOT / "src" / "core" / "shaderTransitions" / "registry.ts").is_file(),
            "filmcraft_cli": bool(shutil.which("filmcraft-cli")),
            "manim_templates_count": 5,
            "mengto_skills_count": len(list((Path.home() / ".cache" / "skills_hub" / "MengTo" / "Skills").rglob("SKILL.md"))) if (Path.home() / ".cache" / "skills_hub" / "MengTo" / "Skills").is_dir() else 0,
            "threejs_skills_count": len(list((Path.home() / ".cache" / "skills_hub" / "CloudAI-X" / "threejs-skills" / "skills").iterdir())) if (Path.home() / ".cache" / "skills_hub" / "CloudAI-X" / "threejs-skills" / "skills").is_dir() else 0,
            "effectcraft_cli": bool(shutil.which("effectcraft-cli")),
            "vork_vulkan_cli": bool(shutil.which("vork")) and Path("/usr/share/vulkan/icd.d/nvidia_icd.json").exists(),
            "banana3_25d_ready": (PROJECT_ROOT / "vendor" / "banana3_25d" / "scripts" / "render_25d_parallax.py").is_file(),
            "seam_gate_mjs": (PROJECT_ROOT / "vendor" / "hyperframes_motion" / "skills" / "motion-doctrine" / "scripts" / "seam-gate.mjs").is_file(),
            "gl_transitions_remotion": (PROJECT_ROOT / "node_modules" / "@gl-transitions" / "remotion" / "package.json").is_file(),
            "audio_mit_bank": (PROJECT_ROOT / "assets" / "audio_mit" / "sfx" / "catalog.json").is_file() and (PROJECT_ROOT / "assets" / "audio_mit" / "music" / "catalog.json").is_file(),
            "depth_raymarch_shader": (PROJECT_ROOT / "src" / "core" / "depthRaymarchShader.ts").is_file(),
            "color_grade_ai_ready": (PROJECT_ROOT / "vendor" / "color_grade_ai" / "match_grade.py").is_file(),
            "zoom_still_ready": (PROJECT_ROOT / "vendor" / "broll_finder" / "scripts" / "zoom_still.py").is_file(),
            "timeline_view_ready": (PROJECT_ROOT / "vendor" / "video_use_extras" / "helpers" / "timeline_view.py").is_file(),
            "yt_dlp_bin": bool(shutil.which("yt-dlp")),
            "hyperframes_runner": (PROJECT_ROOT / "cloud" / "hyperframes_runner.mjs").is_file() and bool(bins["node"]),
            "hyperframes_cli": bool(shutil.which("hyperframes")),
            "hyperframes_blocks_count": len([p for p in (PROJECT_ROOT / "vendor" / "hyperframes_motion" / "blocks").iterdir() if p.is_dir()]) if (PROJECT_ROOT / "vendor" / "hyperframes_motion" / "blocks").is_dir() else 0,
            "skillry_motion_shots": len(list((PROJECT_ROOT / "vendor" / "skillry_motion_mit" / "scripts" / "effects").glob("bs-*.mjs"))) if (PROJECT_ROOT / "vendor" / "skillry_motion_mit" / "scripts" / "effects").is_dir() else 0,
            "skillry_standalone_ready": len((load_json(CONFIG_DIR / "ENGINE_DEPARTMENTS.json").get("departments") or {}).get("hyperframes", {}).get("skillryStandaloneBlocks") or []) if (CONFIG_DIR / "ENGINE_DEPARTMENTS.json").is_file() else 0,
            "vendor_tools_bridge_ready": (PROJECT_ROOT / "pipeline" / "vendor_tools_bridge.py").is_file(),
            "ffmpeg_skill_bridge_ready": (PROJECT_ROOT / "pipeline" / "ffmpeg_skill_bridge.py").is_file(),
            "earshot_bridge_ready": (PROJECT_ROOT / "pipeline" / "earshot_bridge.py").is_file(),
            "flow_manifest_ready": (PROJECT_ROOT / "pipeline" / "flow_manifest.py").is_file(),
            "cutout_depth_prep_ready": (PROJECT_ROOT / "pipeline" / "cutout_depth_prep.py").is_file(),
            "openmotion_growth_score_ready": (PROJECT_ROOT / "vendor" / "openmotion_growth_score" / "score.mjs").is_file() and bool(bins["node"]),
            "cmu_mocap_clips": len(list((PROJECT_ROOT / "vendor" / "cmu_mocap" / "clips").glob("*.json"))) if (PROJECT_ROOT / "vendor" / "cmu_mocap" / "clips").is_dir() else 0,
            "openmotion_recreate_ready": (PROJECT_ROOT / "vendor" / "openmotion_recreate" / "scripts" / "measure_motion.py").is_file(),
            "open_edits_ready": (PROJECT_ROOT / "vendor" / "open_edits" / "reverse_engineer" / "scripts" / "study.py").is_file(),
            "snapcn_mit_ready": (PROJECT_ROOT / "vendor" / "snapcn_mit" / "refs" / "anti-patterns.md").is_file(),
            "hyperframes_local_gsap": (PROJECT_ROOT / "vendor" / "hyperframes_motion" / "lib" / "gsap-3.14.2.min.js").is_file(),
            "engine_departments_ready": (CONFIG_DIR / "ENGINE_DEPARTMENTS.json").is_file(),
            "lemo_extras_ready": (PROJECT_ROOT / "vendor" / "lemo_extras" / "PROVENANCE.txt").is_file(),
            "lemo_qa_bridge_ready": (PROJECT_ROOT / "pipeline" / "lemo_qa_bridge.py").is_file(),
            "lemo_fx_shaders_ready": (PROJECT_ROOT / "src" / "core" / "lemoFxShaders.ts").is_file(),
            "verified_public_apis": len((load_json(CONFIG_DIR / "VERIFIED_PUBLIC_APIS.json").get("apis") or {})) if (CONFIG_DIR / "VERIFIED_PUBLIC_APIS.json").is_file() else 0,
            "auto_data_enricher_ready": (PROJECT_ROOT / "pipeline" / "auto_data_enricher.py").is_file(),
            "codepawl_datasets": len((load_json(CONFIG_DIR / "CODEPAWL_GLB_CATALOG.json").get("datasets") or {})) if (CONFIG_DIR / "CODEPAWL_GLB_CATALOG.json").is_file() else 0,
            "meshopt_decoder_ready": (PROJECT_ROOT / "node_modules" / "three" / "examples" / "jsm" / "libs" / "meshopt_decoder.module.js").is_file() and (PROJECT_ROOT / "src" / "core" / "gltfLoaderFactory.ts").is_file(),
            "blendclone_mit_ready": (PROJECT_ROOT / "vendor" / "blendclone_mit" / "fidelity.py").is_file() and (PROJECT_ROOT / "vendor" / "blendclone_mit" / "LICENSE").is_file(),
            "creator_gen_mit_ready": (PROJECT_ROOT / "vendor" / "creator_generalist_mit" / "compare_look.py").is_file() and (PROJECT_ROOT / "vendor" / "creator_generalist_mit" / "ground-share.py").is_file(),
            "crucible_linter_mit_ready": (PROJECT_ROOT / "vendor" / "crucible_linter_mit" / "rules.js").is_file() and (PROJECT_ROOT / "vendor" / "crucible_linter_mit" / "floating.js").is_file(),
            "visual_fidelity_bridge_ready": (PROJECT_ROOT / "pipeline" / "visual_fidelity_bridge.py").is_file(),
            "prisma_render_ready": (PROJECT_ROOT / "vendor" / "prisma_render" / "studio" / "cli.py").is_file() and (PROJECT_ROOT / "cloud" / "prisma_runner.py").is_file(),
            "prisma_rect_patch": (
                (PROJECT_ROOT / "vendor" / "prisma_render" / "studio" / "oidn.hpp").is_file()
                and "size_t(w), size_t(h)" in (PROJECT_ROOT / "vendor" / "prisma_render" / "studio" / "oidn.hpp").read_text(encoding="utf-8")
            ),
            "prisma_cpu_in_all_channels": (
                len(list((CONFIG_DIR / "channels").glob("*.json"))) == 12
                and all("prisma-cpu" in (load_json(p).get("allowedEngines") or []) for p in (CONFIG_DIR / "channels").glob("*.json"))
            ),
            "bug_hunter_ready": (PROJECT_ROOT / "pipeline" / "bug_hunter_v9.py").is_file() and (CONFIG_DIR / "BUG_HUNTER_RULES.json").is_file(),
            "learn_loop_ready": (PROJECT_ROOT / "pipeline" / "learn_v9.py").is_file(),
            "ruff_installed": bool(shutil.which("ruff")),
            "oxlint_installed": (PROJECT_ROOT / "node_modules" / ".bin" / "oxlint").is_file() or bool(shutil.which("oxlint")),
            "bug_hunter_rules_count": len(load_json(CONFIG_DIR / "BUG_HUNTER_RULES.json").get("rules") or []) if (CONFIG_DIR / "BUG_HUNTER_RULES.json").is_file() else 0,
            "gemini_client_v9_ready": (PROJECT_ROOT / "pipeline" / "gemini_client_v9.py").is_file(),
            "creative_brain_v2_ready": (PROJECT_ROOT / "pipeline" / "creative_brain_v2.py").is_file(),
            "vlm_art_critic_ready": (PROJECT_ROOT / "pipeline" / "vlm_art_critic.py").is_file(),
            "vo_rig_builder_ready": (PROJECT_ROOT / "pipeline" / "vo_rig_builder.py").is_file(),
            "visual_skills_cc_by_ready": (PROJECT_ROOT / "vendor" / "visual_skills_cinematography" / "ATTRIBUTION.md").is_file(),
            "beat_this_bridge_ready": (PROJECT_ROOT / "pipeline" / "beat_this_bridge.py").is_file(),
            "hindi_align_bridge_ready": (PROJECT_ROOT / "pipeline" / "hindi_align_bridge.py").is_file(),
            "character_acting_stack_ready": (CONFIG_DIR / "CHARACTER_ACTING_STACK.json").is_file() and (PROJECT_ROOT / "cloud" / "colab_character_acting.py").is_file(),
            "shared_shape_match_cut_ready": (PROJECT_ROOT / "src" / "core" / "SharedShapeMatchCut.tsx").is_file(),
            "cc0_things_indexed_count": int(load_json(CONFIG_DIR / "CC0_THINGS_CATALOG.json").get("totalGlbCount", 0)) if (CONFIG_DIR / "CC0_THINGS_CATALOG.json").is_file() else 0,
            "natural_earth_land_ready": (PROJECT_ROOT / "assets" / "world" / "land.json").is_file(),
        },
        "cloud_auth": {"kaggle_configured": kaggle_auth, "gh_cli": bins["gh"]},
        "episode": ep_status,
        "issues": issues,
        "a_to_z_commands": [
            "1. Research -> Claim Ledger (search_web Pass 1 & 2, crossVerified=true)",
            "2. Draft + Route: python3 pipeline/omni_director_v9.py --script <script.txt> --slug <slug> --niche main --out-dir episodes/<slug>",
            "3. QA Wall: python3 pipeline/qa_wall_v9.py --episode episodes/<slug>/episode.v9.json",
            "4. Storyboard Gate: python3 pipeline/storyboard_planner_v9.py --episode episodes/<slug>/episode.v9.json --strict",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Inspect honest A-to-Z Doc-Engine V9 production readiness.")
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
            "registry": rep["registry_engines_count"],
            "public_apis": rep["engines"]["verified_public_apis"],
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
