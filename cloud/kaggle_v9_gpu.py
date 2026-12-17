#!/usr/bin/env python3
"""Kaggle T4 x2 & Google Colab T4 Cloud GPU Studio Runner for Doc-Engine V9 (Zero Phone Load).

Integrates:
- Full `tools_mount` caching (`blender-4.2.3`, `vork-0.9.2`, `hf_cache`, `pnpm-store`) + Google Drive cache.
- Hardware auto-tuning (`detect_hardware_profile`: Kaggle `2x T4 / 30GB` vs Colab `1x T4 / 12.7GB`).
- 3-Stage Watchdog (`watchdog_v9.py`: Pre-Flight -> Live Fallback -> Post-Render Self-Heal & Hold-on-Fail).
- Pro Blender 4.2 Cycles `OPTIX` + `AgX` (`blender_spec_gen.py` + `blender_broll_builder.py`) wired into `tmp_gpu_props.json` (`videoBrollPath`).
- Optional `vork` v0.9.2 Vulkan GPU runner (`vork_broll_runner.py`).
- Resumable SHA-256 sharded Remotion rendering (`film_cache_v9.py`) + `color_conform_v9.py` + 11-gate `qa_suite_v9.py`.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

WORK_DIR = Path(os.environ.get("V9_WORK_DIR", "/tmp/doc-engine-v9"))
OUT_DIR = Path(os.environ.get("V9_OUT_DIR", "/kaggle/working"))
INPUT_ROOT = Path(os.environ.get("V9_INPUT_ROOT", "/kaggle/input"))
DEFAULT_CACHE_DIR = (
    "/content/drive/MyDrive/DocEngineV9/cache"
    if Path("/content/drive/MyDrive").exists()
    else "/tmp/v9_cache"
)
CACHE_DIR = Path(os.environ.get("V9_CACHE_DIR", DEFAULT_CACHE_DIR))


def sh(cmd: str, cwd: Path | None = None, env: dict[str, str] | None = None) -> None:
    print(f"$ {cmd}", flush=True)
    subprocess.run(cmd, shell=True, cwd=str(cwd) if cwd else None, env=env, check=True)


def find_input_workspace(input_root: Path = INPUT_ROOT) -> Path | None:
    """Locate bundled doc-engine-v9 inside Kaggle `/kaggle/input` mounts (supports nested dataset paths)."""
    if not input_root.exists():
        return None
    for pkg in sorted(input_root.rglob("package.json")):
        if "node_modules" in pkg.parts:
            continue
        parent = pkg.parent
        if (parent / "src").exists():
            return parent
    return None


def find_tools_mount(input_root: Path = INPUT_ROOT) -> Path | None:
    """Locate optional static `doc-engine-v9-tools` dataset on Kaggle for instant cold-boot."""
    if not input_root.exists():
        return None
    for cand in sorted(input_root.iterdir()):
        if cand.is_dir() and "tools" in cand.name.lower():
            return cand
    return None


def hydrate_cache_from_tools(tools_mount: Path | None, cache_dir: Path) -> dict[str, bool]:
    """Symlink/seed Blender, vork, hf_cache, polyhaven, and pnpm-store from static Kaggle tools mount."""
    status = {"blender": False, "vork": False, "hf_cache": False, "pnpm_store": False, "polyhaven": False}
    if not tools_mount or not tools_mount.exists():
        return status
    cache_dir.mkdir(parents=True, exist_ok=True)

    for p in tools_mount.rglob("blender"):
        if p.is_file() and ((p.parent / "4.2").is_dir() or p.parent.name.lower().startswith("blender")):
            dst_dir = cache_dir / p.parent.name
            if not (dst_dir / "blender").is_file():
                shutil.copytree(p.parent, dst_dir, symlinks=True, dirs_exist_ok=True)
            dst_bin = dst_dir / "blender"
            dst_bin.chmod(dst_bin.stat().st_mode | 0o111)
            b_dst = cache_dir / "bin"
            b_dst.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ln", "-sf", str(dst_bin), str(b_dst / "blender")], check=False)
            if Path("/usr/local/bin").is_dir() and os.access("/usr/local/bin", os.W_OK):
                subprocess.run(["ln", "-sf", str(dst_bin), "/usr/local/bin/blender"], check=False)
            status["blender"] = True
            break

    for p in tools_mount.rglob("vork"):
        if p.is_file():
            v_dst = cache_dir / "vork" / "bin"
            v_dst.mkdir(parents=True, exist_ok=True)
            dst_v = v_dst / "vork"
            if not dst_v.is_file():
                shutil.copy2(p, dst_v)
            dst_v.chmod(dst_v.stat().st_mode | 0o111)
            status["vork"] = True
            break

    for cand_name, key in (("hf_cache", "hf_cache"), ("pnpm-store", "pnpm_store"), ("polyhaven", "polyhaven")):
        for d in tools_mount.rglob(cand_name):
            if d.is_dir():
                dst = cache_dir / cand_name
                if not dst.exists():
                    subprocess.run(["ln", "-sfn", str(d), str(dst)], check=False)
                status[key] = True
                break

    return status


def resolve_job_config(work_dir: Path) -> dict[str, str]:
    """Read optional `v9_job.json` written by `scripts/kaggle_push_v9.sh`, overridden by env vars."""
    job_file = work_dir / "v9_job.json"
    cfg: dict[str, str] = {}
    if job_file.exists():
        cfg = {str(k): str(v) for k, v in json.loads(job_file.read_text(encoding="utf-8")).items()}
    raw_hero = os.environ.get("V9_BLENDER_HERO") or cfg.get("blender_hero") or "0"
    raw_rmode = (os.environ.get("V9_RENDER_MODE") or cfg.get("render_mode") or "").strip().lower()
    if not raw_rmode:
        if raw_hero in {"auto", "mix", "hybrid", "full-blender", "off"}:
            raw_rmode = raw_hero
        else:
            raw_rmode = "mix" if raw_hero == "1" else "off"
    return {
        "slug": os.environ.get("V9_SLUG") or cfg.get("slug") or "reverse-flip-60s",
        "comp_id": os.environ.get("V9_COMP_ID") or cfg.get("comp_id") or "ShortsV9-9x16",
        "blender_hero": "1" if raw_rmode in {"auto", "mix", "hybrid", "full-blender"} else "0",
        "render_mode": raw_rmode,
        "vork_hero": os.environ.get("V9_VORK_HERO") or cfg.get("vork_hero") or "0",
        "hunyuan_3d": os.environ.get("V9_HUNYUAN_3D") or cfg.get("hunyuan_3d") or "0",
        "mapanything": os.environ.get("V9_MAPANYTHING") or cfg.get("mapanything") or "0",
        "polyhaven": os.environ.get("V9_POLYHAVEN") or cfg.get("polyhaven") or "1",
        "repo_url": os.environ.get("V9_REPO_URL") or cfg.get("repo_url") or "",
        "shard_frames": os.environ.get("V9_SHARD_FRAMES") or cfg.get("shard_frames") or "180",
        "shard_workers": os.environ.get("V9_SHARD_WORKERS") or cfg.get("shard_workers") or "",
        "hold_min": os.environ.get("V9_HOLD_ON_FAIL_MIN") or cfg.get("hold_min") or "0",
        "blender_only": os.environ.get("V9_BLENDER_ONLY") or cfg.get("blender_only") or "0",
    }


def _install_blender_cached(cache_dir: Path, tools_mount: Path | None) -> None:
    if subprocess.run("command -v blender >/dev/null", shell=True).returncode == 0:
        return
    cached_bin = cache_dir / "blender-4.2.3-linux-x64" / "blender"
    if not cached_bin.is_file() and tools_mount:
        for p in tools_mount.rglob("blender"):
            if p.is_file() and os.access(p, os.X_OK):
                cached_bin = p
                break
    if not cached_bin.is_file():
        tar_path = cache_dir / "blender-4.2.3-linux-x64.tar.xz"
        cache_dir.mkdir(parents=True, exist_ok=True)
        if not tar_path.exists():
            sh(f"curl -fsSL https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz -o {tar_path}")
        sh(f"tar -xf {tar_path} -C {cache_dir}")
    if cached_bin.is_file():
        b_dst = cache_dir / "bin"
        b_dst.mkdir(parents=True, exist_ok=True)
        sh(f"ln -sf {cached_bin} {b_dst / 'blender'}")
        if Path("/usr/local/bin").is_dir() and os.access("/usr/local/bin", os.W_OK):
            sh(f"ln -sf {cached_bin} /usr/local/bin/blender")


def setup_cloud_env(render_blender_hero: bool, cache_dir: Path, tools_mount: Path | None, blender_only: bool = False) -> None:
    cache_dir.mkdir(parents=True, exist_ok=True)
    bin_dir = cache_dir / "bin"
    bin_dir.mkdir(parents=True, exist_ok=True)
    os.environ["PATH"] = f"{bin_dir}:{os.environ.get('PATH', '')}"
    tools_status = hydrate_cache_from_tools(tools_mount, cache_dir)
    print(f"[TOOLS_CACHE] {json.dumps(tools_status)}", flush=True)

    os.environ["HF_HOME"] = str(cache_dir / "hf_cache")
    os.environ["TORCH_HOME"] = str(cache_dir / "torch_cache")
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = str(cache_dir / "pw_browsers")
    max_cpus = str(max(2, os.cpu_count() or 4))
    for var in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS", "OPENVDB_THREAD_COUNT"):
        os.environ.setdefault(var, max_cpus)

    sh("nvidia-smi || true")
    if blender_only:
        if subprocess.run("command -v ffmpeg >/dev/null", shell=True).returncode != 0:
            sh("apt-get update -qq && apt-get install -y -qq ffmpeg")
        if render_blender_hero:
            _install_blender_cached(cache_dir, tools_mount)
        return
    if subprocess.run("command -v ffmpeg >/dev/null && command -v g++ >/dev/null && fc-list :lang=hi | head -n1 | grep -q . && ldconfig -p | grep -q libatk-1.0", shell=True).returncode != 0:
        sh(
            "apt-get update -qq && apt-get install -y -qq ffmpeg g++ fontconfig fonts-noto-core "
            "libegl1 libgl1 libgbm1 libxkbcommon0 libdrm2"
        )
        sh(
            "for pkg in fonts-noto-extra libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libasound2 "
            "libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libpango-1.0-0 libcairo2 libvulkan1; do "
            "apt-get install -y -qq \"$pkg\" 2>/dev/null || apt-get install -y -qq \"${pkg}t64\" 2>/dev/null || true; "
            "done"
        )
        sh("fc-cache -f || true")
    if subprocess.run("command -v node >/dev/null && [ $(node -v | tr -d v | cut -d. -f1) -ge 20 ]", shell=True).returncode != 0:
        sh("curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs")
    if subprocess.run("command -v pnpm >/dev/null", shell=True).returncode != 0:
        sh("npm install -g pnpm@10 || true")
    if subprocess.run("python3 -c 'import numpy, PIL, scipy, faster_whisper' 2>/dev/null", shell=True).returncode != 0:
        sh("pip install -q numpy pillow scipy faster-whisper")

    if render_blender_hero:
        _install_blender_cached(cache_dir, tools_mount)


def inject_blender_shots_into_episode(ep: dict[str, Any], shot_records: list[dict[str, Any]]) -> dict[str, Any]:
    """Attach verified Blender `videoBrollPath` + presentation onto targeted beats in memory.

    Preserves `narration`, `wordTimings`, `typography`, `hostMode`, and audio cues so Remotion
    still composites Hinglish captions, TalkingHostRig, whip transitions, and `-14.2 LUFS` audio.
    """
    beats = ep.get("beats") or []
    if not beats or not shot_records:
        return ep
    by_id = {str(b.get("id")): b for b in beats}
    for rec in shot_records:
        bid = str(rec.get("beat_id") or "")
        chosen = by_id.get(bid)
        if chosen is None and len(shot_records) == 1:
            chosen = next((b for b in beats if b.get("visualModule") == "ZOcclusionCounterHero"), None) or beats[0]
        if chosen is None:
            continue
        vdata = chosen.setdefault("visualData", {})
        if rec.get("video_broll_rel"):
            vdata["videoBrollPath"] = str(rec["video_broll_rel"])
        if rec.get("presentation"):
            vdata["blenderPresentation"] = str(rec["presentation"])
        if rec.get("archetype"):
            vdata["blenderArchetype"] = str(rec["archetype"])
        if rec.get("engine_style_id"):
            vdata["engineStyleId"] = str(rec["engine_style_id"])
        vdata["renderEngine"] = str(rec.get("render_engine") or "blender")
    return ep


def inject_broll_into_episode(ep: dict[str, Any], broll_rel_path: str, target_beat_id: str | None = None) -> dict[str, Any]:
    """Attach verified `videoBrollPath` cleanly to target hero beat in memory (never mutates episode.v9.json on disk)."""
    beats = ep.get("beats") or []
    if not beats:
        return ep
    chosen = next((b for b in beats if str(b.get("id")) == target_beat_id), None) if target_beat_id else None
    if chosen is None:
        chosen = next((b for b in beats if b.get("visualModule") == "ZOcclusionCounterHero"), None) or beats[0]
    return inject_blender_shots_into_episode(
        ep,
        [{"beat_id": str(chosen.get("id")), "video_broll_rel": broll_rel_path, "presentation": "pip_exhibit"}],
    )


def main() -> int:
    src_bundle = find_input_workspace(INPUT_ROOT)
    if src_bundle and not WORK_DIR.exists():
        print(f"==> Copying read-only dataset bundle {src_bundle} -> {WORK_DIR}", flush=True)
        shutil.copytree(src_bundle, WORK_DIR, symlinks=True)

    repo_url = os.environ.get("V9_REPO_URL", "")
    if repo_url and not WORK_DIR.exists():
        sh(f"git clone --depth=1 {repo_url} {WORK_DIR}")

    if not WORK_DIR.exists():
        raise FileNotFoundError(
            f"Workspace missing at {WORK_DIR}. Attach private dataset via scripts/kaggle_push_v9.sh or set V9_REPO_URL."
        )

    for sub in ("cloud", "pipeline"):
        p = str(WORK_DIR / sub)
        if p not in sys.path:
            sys.path.insert(0, p)

    from film_cache_v9 import probe_gl_renderer, render_sharded_remotion  # type: ignore
    from watchdog_v9 import detect_hardware_profile, post_render_audit_and_heal, preflight_check  # type: ignore

    tools_mount = find_tools_mount(INPUT_ROOT)
    job = resolve_job_config(WORK_DIR)
    slug = job["slug"]
    comp_id = job["comp_id"]
    render_blender_hero = job["blender_hero"] == "1"
    render_mode = job["render_mode"]
    render_vork_hero = job["vork_hero"] == "1"
    blender_only = job.get("blender_only") == "1"

    setup_cloud_env(render_blender_hero, CACHE_DIR, tools_mount, blender_only=blender_only)

    if not blender_only:
        pnpm_store = CACHE_DIR / "pnpm-store"
        if not pnpm_store.is_symlink():
            pnpm_store.mkdir(parents=True, exist_ok=True)
        sh(
            f"pnpm install --no-frozen-lockfile --config.dangerously-allow-all-builds=true --store-dir {pnpm_store} "
            f"|| pnpm install --no-frozen-lockfile --store-dir {pnpm_store}",
            cwd=WORK_DIR,
        )
        sh("mkdir -p public && ln -sfn ../assets public/assets && ln -sfn ../episodes public/episodes", cwd=WORK_DIR)
        sh("npx remotion browser ensure", cwd=WORK_DIR)

    ep_dir = WORK_DIR / "episodes" / slug
    ep_json = ep_dir / "episode.v9.json"
    if not ep_json.exists():
        raise FileNotFoundError(f"Episode missing: {ep_json}")

    if blender_only:
        hw = detect_hardware_profile()
        workers = int(hw["recommended_workers"])
        concurrency = int(hw["recommended_concurrency"])
        print(f"[BLENDER_ONLY_MODE] tier={hw['tier']} gpus={hw['gpu_count']} cpus={hw['cpus']}", flush=True)
    else:
        # Watchdog Stage 1: Pre-Flight (before spending GPU render minutes)
        pre = preflight_check(WORK_DIR, ep_json, OUT_DIR)
        print(f"[WATCHDOG_PREFLIGHT] {json.dumps(pre)}", flush=True)
        if not pre["passed"]:
            (OUT_DIR / "watchdog_report.json").write_text(json.dumps(pre, indent=2), encoding="utf-8")
            return 1
        hw = pre["hardware"] if "hardware" in pre else detect_hardware_profile()
        workers = int(job["shard_workers"]) if job["shard_workers"].isdigit() else int(hw["recommended_workers"])
        concurrency = int(hw["recommended_concurrency"])
    print(f"[HW_PROFILE] tier={hw['tier']} workers={workers} concurrency={concurrency} mode={render_mode}", flush=True)

    rendered_shots: list[dict[str, Any]] = []
    generated_glb: Path | None = None
    recon_glb: Path | None = None

    if job.get("mapanything") == "1":
        map_dir = ep_dir / "assets_raw" / "map_photos"
        map_out = ep_dir / "assets_raw" / "map_scene.glb"
        if map_out.is_file():
            recon_glb = map_out
        elif map_dir.is_dir() and any(map_dir.iterdir()):
            try:
                from mapanything_scene import reconstruct_scene_glb  # type: ignore

                ma_res = reconstruct_scene_glb(map_dir, map_out, cache_dir=CACHE_DIR / "mapanything_glb")
                print(f"[MAPANYTHING] {json.dumps(ma_res)}", flush=True)
                if map_out.is_file():
                    recon_glb = map_out
            except Exception as exc:
                print(f"[MAPANYTHING] Skipped cleanly ({exc})", flush=True)

    if job.get("hunyuan_3d") == "1":
        hero_out = ep_dir / "assets_raw" / "hero.glb"
        if hero_out.is_file():
            generated_glb = hero_out
        else:
            ref_candidates = [ep_dir / "assets_raw" / "prop_ref.png", ep_dir / "assets_raw" / "hero.png"]
            if (ep_dir / "assets_cutout").is_dir():
                ref_candidates.extend(sorted((ep_dir / "assets_cutout").glob("*.png"))[:2])
            ref_img = next((p for p in ref_candidates if p.is_file()), None)
            if ref_img:
                try:
                    from hunyuan3d_prop_gen import generate_glb_from_image  # type: ignore

                    hy_res = generate_glb_from_image(ref_img, hero_out, cache_dir=CACHE_DIR / "hunyuan3d_glb")
                    print(f"[HUNYUAN3D] {json.dumps(hy_res)}", flush=True)
                    if hero_out.is_file():
                        generated_glb = hero_out
                except Exception as exc:
                    print(f"[HUNYUAN3D] Skipped cleanly ({exc})", flush=True)

    from concurrent.futures import ThreadPoolExecutor
    import hashlib

    cpu_futures = []
    blender_futures = []
    cpu_pool = ThreadPoolExecutor(max_workers=max(2, os.cpu_count() or 4))
    gpu_count = max(1, int(hw.get("gpu_count") or 1))
    gpu_pool = ThreadPoolExecutor(max_workers=gpu_count)

    # Dispatch CPU engines (`cpp-3d`, `explainer-video`) and GPU (`blender`) concurrently at max CPU+GPU load
    rplan_path = ep_dir / "render_plan.json"
    if rplan_path.exists() and not blender_only:
        rplan = json.loads(rplan_path.read_text(encoding="utf-8"))
        cpu_shots = [
            s
            for s in rplan.get("workloads", {}).get("github_cpu_shots", [])
            if s.get("render_engine") in {"cpp-3d", "explainer-video"} and s.get("video_broll_rel")
        ]
        cpp_root = CACHE_DIR / "repos" / "cpp-3d-styles"
        exp_root = CACHE_DIR / "repos" / "explainer-video"
        if any(s["render_engine"] == "cpp-3d" and not (WORK_DIR / s["video_broll_rel"]).exists() for s in cpu_shots):
            if not cpp_root.exists():
                cpp_root.parent.mkdir(parents=True, exist_ok=True)
                sh(f"git clone --depth 1 https://github.com/petergpt/cpp-3d-styles.git {cpp_root}")
        if any(s["render_engine"] == "explainer-video" and not (WORK_DIR / s["video_broll_rel"]).exists() for s in cpu_shots):
            if not exp_root.exists():
                exp_root.parent.mkdir(parents=True, exist_ok=True)
                sh(f"git clone --depth 1 https://github.com/doorlessai/explainer-video.git {exp_root}")
                sh(f"npm --prefix {exp_root} install --no-audit --no-fund")
                sh(f"npx --prefix {exp_root} playwright-core install chromium || true")

        eng_cache_dir = CACHE_DIR / "engine_shots"
        eng_cache_dir.mkdir(parents=True, exist_ok=True)

        def _run_cpu_shot(s: dict[str, Any]) -> dict[str, Any] | None:
            bid = str(s.get("beat_id") or "")
            rel = str(s["video_broll_rel"])
            out_clip = WORK_DIR / rel
            if out_clip.exists():
                return s
            sig = hashlib.sha256(json.dumps(s, sort_keys=True).encode("utf-8")).hexdigest()[:16]
            c_clip = eng_cache_dir / f"{slug}_{bid}_{sig}.mp4"
            if c_clip.exists() and c_clip.stat().st_size > 4096:
                out_clip.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(c_clip, out_clip)
                print(f"[ENGINE_CACHE_HIT] {s['render_engine']} beat={bid}", flush=True)
                return s
            try:
                if s["render_engine"] == "cpp-3d":
                    cmd_s = (
                        f"CPP3D_ROOT={cpp_root} python3 cloud/cpp3d_runner.py --out {out_clip} "
                        f"--seconds {s.get('renderSeconds', s.get('durationSec', 4.5))} "
                        f"--fps {s.get('fps', 30)} --width {s.get('width', 1920)} --height {s.get('height', 1080)}"
                    )
                    src_f = str(s.get("source_file") or "").strip()
                    if src_f and (WORK_DIR / src_f).exists():
                        cmd_s += f" --cpp-file {WORK_DIR / src_f}"
                    else:
                        cmd_s += f" --style-id {s.get('engine_style_id', '503')}"
                    sh(cmd_s, cwd=WORK_DIR)
                elif s["render_engine"] == "explainer-video":
                    target = str(s.get("source_file") or s.get("engine_style_id") or "vox-halftone")
                    sh(
                        f"EXPLAINER_ROOT={exp_root} node cloud/explainer_beat_runner.mjs "
                        f"--target {target} --aspect {s.get('aspect', '16:9')} "
                        f"--fps {s.get('fps', 30)} --duration {s.get('renderSeconds', s.get('durationSec', 4.5))} --out {out_clip}",
                        cwd=WORK_DIR,
                    )
                if out_clip.exists() and out_clip.stat().st_size > 4096:
                    shutil.copy2(out_clip, c_clip)
                    return s
            except Exception as exc:
                print(f"[ENGINE_FALLBACK] {s['render_engine']} beat={bid} skipped ({exc}); using native Remotion", flush=True)
            return None

        for s in cpu_shots:
            cpu_futures.append(cpu_pool.submit(_run_cpu_shot, s))

        for b_dec in rplan.get("beats", []):
            rel = str(b_dec.get("video_broll_rel") or "")
            if rel and b_dec.get("render_engine") == "vork" and (WORK_DIR / rel).exists():
                rendered_shots.append(b_dec)

    if render_blender_hero and render_mode != "off":
        shots_plan_path = ep_dir / "blender_shots.json"
        if not shots_plan_path.exists():
            legacy_spec = ep_dir / "blender_spec.json"
            if legacy_spec.exists():
                shots_plan_path = legacy_spec
            elif rplan_path.exists() and not shots_plan_path.exists():
                sh(f"python3 pipeline/hybrid_director_v9.py --episode {ep_json} --mode {render_mode} --out {rplan_path} --blender-out {shots_plan_path}", cwd=WORK_DIR)
            else:
                sh(f"python3 pipeline/blender_spec_gen.py --episode {ep_json} --mode {render_mode} --out {shots_plan_path}", cwd=WORK_DIR)

        plan_obj = json.loads(shots_plan_path.read_text(encoding="utf-8"))
        shot_list = list(plan_obj.get("shots") or [])
        if not shot_list and plan_obj.get("target_beat_id"):
            shot_list = [{**plan_obj, "beat_id": plan_obj["target_beat_id"], "presentation": "pip_exhibit"}]

        b_cache_dir = CACHE_DIR / "blender_shots"
        b_cache_dir.mkdir(parents=True, exist_ok=True)
        specs_tmp_dir = WORK_DIR / "tmp_blender_specs"
        specs_tmp_dir.mkdir(parents=True, exist_ok=True)

        def _run_blender_shot(idx: int, shot: dict[str, Any]) -> dict[str, Any] | None:
            bid = str(shot.get("beat_id") or "hero")
            out_rel = str(shot.get("video_broll_rel") or f"episodes/{slug}/assets_raw/blender_shots/{bid}.mp4")
            blender_out = WORK_DIR / out_rel
            blender_out.parent.mkdir(parents=True, exist_ok=True)

            shot_sig = hashlib.sha256(json.dumps(shot, sort_keys=True).encode("utf-8")).hexdigest()[:16]
            cached_mp4 = b_cache_dir / f"{slug}_{bid}_{shot_sig}.mp4"
            if cached_mp4.exists() and cached_mp4.stat().st_size > 4096:
                shutil.copy2(cached_mp4, blender_out)
                print(f"[BLENDER_CACHE_HIT] beat={bid} <- {cached_mp4.name}", flush=True)
                return {**shot, "video_broll_rel": out_rel}

            shot_spec_file = specs_tmp_dir / f"{bid}_spec.json"
            shot_spec_file.write_text(json.dumps(shot, indent=2), encoding="utf-8")

            req_glb_rel = str(shot.get("glb_path") or "assets/3d/fintech_vault_prop.glb")
            hero_glb = WORK_DIR / req_glb_rel
            if req_glb_rel == "assets/3d/fintech_vault_prop.glb":
                if recon_glb and recon_glb.exists() and str(shot.get("archetype") or "") in {"city_monolith", "dossier_tower", "hero_glb"}:
                    hero_glb = recon_glb
                elif generated_glb and generated_glb.exists():
                    hero_glb = generated_glb
            if not hero_glb.exists():
                ep_glb = ep_dir / "assets_raw" / "hero.glb"
                hero_glb = ep_glb if ep_glb.exists() else (WORK_DIR / "assets" / "3d" / "fintech_vault_prop.glb")

            qa_stills_dir = ep_dir / "qa_blender_stills" / bid
            ph_flag = f"--polyhaven-cache {CACHE_DIR / 'polyhaven'}" if job.get("polyhaven", "1") == "1" else "--no-polyhaven"
            cmd = (
                f"blender --background --python cloud/blender_broll_builder.py -- "
                f"--spec {shot_spec_file} --out {blender_out} --qa-stills {qa_stills_dir} {ph_flag}"
            )
            scene_py = str(shot.get("scene_py") or "").strip()
            if scene_py and (WORK_DIR / scene_py).exists():
                cmd += f" --scene-py {WORK_DIR / scene_py}"
            elif hero_glb.exists() and (str(shot.get("archetype") or "") in {"", "hero_glb"} or (generated_glb and hero_glb == generated_glb) or (recon_glb and hero_glb == recon_glb)):
                cmd += f" --glb {hero_glb}"
            shot_env = os.environ.copy()
            if gpu_count >= 2 and len(shot_list) >= 2:
                shot_env["CUDA_VISIBLE_DEVICES"] = str(idx % gpu_count)
            sh(cmd, cwd=WORK_DIR, env=shot_env)
            if blender_out.exists() and blender_out.stat().st_size > 4096:
                shutil.copy2(blender_out, cached_mp4)
                return {**shot, "video_broll_rel": out_rel}
            return None

        for idx, shot in enumerate(shot_list):
            blender_futures.append(gpu_pool.submit(_run_blender_shot, idx, shot))

    for fut in cpu_futures + blender_futures:
        res = fut.result()
        if res:
            rendered_shots.append(res)
    cpu_pool.shutdown(wait=True)
    gpu_pool.shutdown(wait=True)

    if blender_only:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        out_bdir = OUT_DIR / "blender_shots"
        out_bdir.mkdir(parents=True, exist_ok=True)
        exported: list[dict[str, Any]] = []
        for s in rendered_shots:
            rel = str(s.get("video_broll_rel") or "")
            src_mp4 = WORK_DIR / rel
            if src_mp4.is_file():
                dst_mp4 = out_bdir / src_mp4.name
                shutil.copy2(src_mp4, dst_mp4)
                exported.append({"beat_id": s.get("beat_id"), "video_broll_rel": rel, "out_file": f"blender_shots/{src_mp4.name}", "bytes": dst_mp4.stat().st_size})
        manifest = {"ok": bool(exported), "slug": slug, "shots_rendered": len(exported), "shots": exported}
        (OUT_DIR / f"{slug}_blender_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"[BLENDER_ONLY_DONE] {json.dumps(manifest)}", flush=True)
        return 0 if exported else 1

    if render_vork_hero:
        from vork_broll_runner import build_default_hero_scene, probe_vork_vulkan, render_vork_scene  # type: ignore

        v_probe = probe_vork_vulkan(CACHE_DIR, install_if_missing=True)
        print(f"[VORK_PROBE] {json.dumps(v_probe)}", flush=True)
        if v_probe.get("available"):
            v_scene = ep_dir / "assets_raw" / "vork_hero.json"
            v_out = ep_dir / "assets_raw" / "vork_hero.mp4"
            if not v_scene.exists():
                v_scene.parent.mkdir(parents=True, exist_ok=True)
                v_scene.write_text(json.dumps(build_default_hero_scene(), indent=2), encoding="utf-8")
            render_vork_scene(v_scene, v_out, CACHE_DIR)
            if not rendered_shots and v_out.exists():
                rendered_shots.append({"beat_id": "", "video_broll_rel": f"episodes/{slug}/assets_raw/vork_hero.mp4", "presentation": "pip_exhibit"})
        else:
            print(f"[VORK_PROBE] Skipping vork ({v_probe.get('reason')}); continuing cleanly.", flush=True)

    vo_raw = ep_dir / "audio" / "vo_raw.wav"
    rig_file = ep_dir / "audio" / "vo_rig_track.json"
    if vo_raw.exists():
        if not rig_file.exists() or rig_file.stat().st_size < 100:
            subprocess.run(
                f"python3 pipeline/tts_v9.py --episode {ep_json} --align-only --whisper --force",
                shell=True,
                cwd=str(WORK_DIR),
            )
        if not (ep_dir / "audio" / "master_v9.wav").exists():
            sh(
                f"python3 pipeline/audio_master_v9.py --vo-raw {vo_raw} --out-dir {ep_dir / 'audio'} --episode {ep_json}",
                cwd=WORK_DIR,
            )

    ep = json.loads(ep_json.read_text(encoding="utf-8"))
    if rendered_shots:
        ep = inject_blender_shots_into_episode(ep, rendered_shots)
        print(f"[BROLL_WIRE] Injected {len(rendered_shots)} Blender/3D shot(s) into Remotion composite timeline", flush=True)

    rig_path = ep_dir / "audio" / "vo_rig_track.json"
    rig = json.loads(rig_path.read_text(encoding="utf-8")) if rig_path.exists() else None
    props_path = WORK_DIR / "tmp_gpu_props.json"
    props_path.write_text(json.dumps({"episode": ep, "voRig": rig}), encoding="utf-8")

    fps = int(ep.get("fps", 30))
    total_frames = max(30, sum(max(15, int(round(float(b["durationSec"]) * fps))) for b in ep["beats"]))
    dur_sec = total_frames / float(fps)

    gl_flag, gl_env = probe_gl_renderer(
        WORK_DIR,
        comp_id,
        props_path,
        Path("/tmp/v9_3d_probe.png"),
        probe_frame=min(320, total_frames - 1),
    )

    raw_mp4 = WORK_DIR / f"{slug}_raw_gpu.mp4"
    film_cache_dir = CACHE_DIR / "film-cache" / slug
    conf_w, conf_h = (1080, 1920) if comp_id == "ShortsV9-9x16" else (2560, 1440)
    master_wav = ep_dir / "audio" / "master_v9.wav"
    if not master_wav.exists():
        sh(f"ffmpeg -y -v error -f lavfi -i anullsrc=r=48000:cl=stereo -t {dur_sec:.4f} {master_wav}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    final_mp4 = OUT_DIR / f"{slug}_master.mp4"
    qa_frames = WORK_DIR / "qa_frames"
    qa_frames.mkdir(exist_ok=True)

    def _render_and_conform() -> None:
        nonlocal gl_flag, gl_env
        try:
            shard_stats = render_sharded_remotion(
                work_dir=WORK_DIR,
                comp_id=comp_id,
                props_path=props_path,
                raw_mp4=raw_mp4,
                total_frames=total_frames,
                fps=fps,
                cache_dir=film_cache_dir,
                gl_flag=gl_flag,
                gl_env=gl_env,
                shard_frames=int(job["shard_frames"]),
                workers=workers,
                concurrency=concurrency,
                crf=14,
            )
        except Exception as exc:
            if gl_flag != "--gl=swangle":
                print(f"[WATCHDOG_RETRY] {gl_flag} failed ({exc}); falling back to --gl=swangle", flush=True)
                gl_flag, gl_env = "--gl=swangle", "swangle"
                shard_stats = render_sharded_remotion(
                    work_dir=WORK_DIR,
                    comp_id=comp_id,
                    props_path=props_path,
                    raw_mp4=raw_mp4,
                    total_frames=total_frames,
                    fps=fps,
                    cache_dir=film_cache_dir,
                    gl_flag=gl_flag,
                    gl_env=gl_env,
                    shard_frames=int(job["shard_frames"]),
                    workers=1,
                    concurrency=concurrency,
                    crf=14,
                )
            else:
                raise
        print(f"[SHARD_SUMMARY] {json.dumps(shard_stats)}", flush=True)
        sh(
            f"python3 pipeline/color_conform_v9.py --video {raw_mp4} --audio {master_wav} "
            f"--width {conf_w} --height {conf_h} --out {final_mp4} --duration {dur_sec:.4f}",
            cwd=WORK_DIR,
        )
        sh(f"ffmpeg -y -v error -i {final_mp4} -vf 'fps=0.1,scale=320:-1' -frames:v 5 {qa_frames}/f_%02d.png")

    _render_and_conform()

    audit = post_render_audit_and_heal(
        work_dir=WORK_DIR,
        ep_json=ep_json,
        final_mp4=final_mp4,
        raw_mp4=raw_mp4,
        master_wav=master_wav,
        qa_frames=qa_frames,
        cache_dir=film_cache_dir,
        expected_frames=total_frames,
        dur_sec=dur_sec,
        conf_w=conf_w,
        conf_h=conf_h,
        out_dir=OUT_DIR,
        hold_minutes=int(job["hold_min"]),
        rerender_fn=_render_and_conform,
    )
    print(f"[WATCHDOG_FINAL] {json.dumps(audit)}", flush=True)
    if not audit["passed"]:
        return 1
    print(f"\nDONE -> {final_mp4}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
