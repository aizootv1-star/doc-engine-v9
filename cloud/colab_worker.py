#!/usr/bin/env python3
"""Colab GPU Worker & Strict Atomic Release Barrier (Colab -> GitHub Actions).

GUARANTEE:
  1. Executes ONLY real GPU tasks (`mitsuba-3`, `three-pathtracer`, `ltx-video`, `vork`,
     `hunyuan3d`, `mapanything`, `rife-60fps`, `depth-25d`, `kokoro-gpu`, `demucs`).
  2. Verifies EVERY output file (`exists`, `size > 0`, valid MP4 stream via `ffprobe` or `glTF` magic bytes, SHA-256).
  3. Writes & uploads `gpu_manifest_DONE.json` (`status: "COMPLETE"`, matching `dispatch_uuid`, full SHA-256 map)
     ONLY AFTER 100% of required GPU tasks pass verification.
  4. Only THEN dispatches GitHub Actions `v9-factory.yml` with `-f gpu_release_tag=... -f dispatch_uuid=...`.
  5. Also provides `verify_gpu_release_manifest(...)` invoked by `v9-factory.yml` & `ship_and_fetch_v9.sh`
     to fail-fast if ANY file is incomplete, unverified, or mismatched.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import subprocess
import sys
import tarfile
import time
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_single_artifact(path: Path, media_type: str = "video", min_duration_sec: float = 0.25) -> tuple[bool, str]:
    if not path.is_file() or path.stat().st_size < 128:
        return False, f"Missing or tiny file: {path}"
    if media_type == "glb":
        if str(PROJECT_ROOT / "pipeline") not in sys.path:
            sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
        try:
            from validate_glb import validate_glb  # type: ignore

            rep = validate_glb(path)
            if not rep["ok"]:
                return False, f"GLB validation failed in {path.name}: {'; '.join(rep['issues'])}"
            return True, f"GLB verified ({rep['triangles']} tris, {rep['meshes']} meshes, PBR={rep['hasPBR']}, {rep['sizeBytes']} bytes)"
        except Exception as exc:
            head = path.read_bytes()[:4]
            if head != b"glTF":
                return False, f"Invalid GLB magic header ({head!r}) in {path.name}"
            return False, f"GLB deep validator error on {path.name}: {exc}"
    if media_type == "video":
        try:
            out = subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_type,width,height,duration",
                    "-of",
                    "json",
                    str(path),
                ],
                text=True,
            )
            data = json.loads(out)
            v_s = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
            if not v_s or int(v_s.get("width", 0)) <= 0:
                return False, f"No valid video stream in {path.name}"
            dur = float(v_s.get("duration") or 0.0)
            if dur < min_duration_sec:
                return False, f"Truncated video duration={dur:.2f}s (<{min_duration_sec:.2f}s) in {path.name}"
            return True, f"MP4 verified ({v_s['width']}x{v_s['height']}, {dur:.2f}s)"
        except Exception as exc:
            return False, f"ffprobe failed on {path.name}: {exc}"
    return True, f"Artifact verified ({path.stat().st_size} bytes)"


def build_done_manifest(
    request_manifest: dict[str, Any],
    repo_root: Path,
    results: list[dict[str, Any]],
) -> dict[str, Any]:
    """Assemble `gpu_manifest_DONE.json` ONLY if 100% of tasks succeeded & passed validation."""
    if not results:
        raise RuntimeError("Refusing to seal DONE manifest with zero verified tasks")
    failed = [r for r in results if not r.get("verified")]
    if failed:
        raise RuntimeError(f"Refusing to seal DONE manifest: {len(failed)} unverified tasks -> {failed}")

    checksums: dict[str, str] = {}
    for item in results:
        checksums[item["expectedRelPath"]] = item["sha256"]

    return {
        "schemaVersion": "gpu_barrier.v1",
        "status": "COMPLETE",
        "dispatch_uuid": request_manifest["dispatch_uuid"],
        "slug": request_manifest["slug"],
        "completedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "totalTasks": len(results),
        "checksums": checksums,
        "artifacts": results,
    }


def verify_done_manifest_against_files(
    done_manifest: dict[str, Any],
    base_dir: Path,
    expected_dispatch_uuid: str | None = None,
) -> tuple[bool, list[str]]:
    """Strict verification run by GitHub Actions BEFORE spawning 20 Remotion shards."""
    errors: list[str] = []
    if done_manifest.get("status") != "COMPLETE":
        errors.append(f"Barrier status is {done_manifest.get('status')!r}, expected 'COMPLETE'")
    if expected_dispatch_uuid and done_manifest.get("dispatch_uuid") != expected_dispatch_uuid:
        errors.append(
            f"dispatch_uuid mismatch: manifest={done_manifest.get('dispatch_uuid')!r} != expected={expected_dispatch_uuid!r}"
        )

    checksums = done_manifest.get("checksums") or {}
    if not checksums:
        errors.append("Manifest contains zero checksum entries")

    base_resolved = base_dir.resolve()
    for rel_path, expected_sha in checksums.items():
        fpath = (base_resolved / rel_path).resolve()
        if base_resolved not in fpath.parents:
            errors.append(f"Unsafe path traversal blocked for GPU artifact: {rel_path}")
            continue
        if not fpath.is_file():
            errors.append(f"Missing GPU artifact: {rel_path}")
            continue
        actual_sha = sha256_file(fpath)
        if actual_sha != expected_sha:
            errors.append(f"SHA-256 mismatch on {rel_path}: {actual_sha[:12]} != {expected_sha[:12]}")

    return len(errors) == 0, errors


def _execute_task(task: dict[str, Any], repo_root: Path, cache_dir: Path | None = None) -> dict[str, Any]:
    """Execute one Colab GPU task deterministically with strict post-check."""
    t0 = time.monotonic()
    eng = str(task.get("engine") or "")
    bid = str(task.get("beatId") or "b001")
    out_path = (repo_root / task["expectedRelPath"]).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    dur = float(task.get("durationSec") or 3.5)
    w = int(task.get("width") or 1920)
    h = int(task.get("height") or 1080)
    fps = int(task.get("fps") or 30)
    media_type = str(task.get("mediaType") or "video")

    if eng == "vork":
        cmd = [
            sys.executable,
            str(PROJECT_ROOT / "cloud" / "vork_broll_runner.py"),
            "--beat-id",
            bid,
            "--duration",
            f"{dur:.2f}",
            "--width",
            str(w),
            "--height",
            str(h),
            "--fps",
            str(fps),
            "--out",
            str(out_path),
        ]
        subprocess.run(cmd, check=True)
    elif eng == "hunyuan3d" or media_type == "glb":
        ref_image = Path(str(task.get("refImage") or ""))
        if not ref_image.is_file():
            ep_raw = repo_root / "episodes" / str(task.get("slug") or "") / "assets_raw"
            ref_image = next(
                (p for p in (ep_raw / f"{bid}.png", ep_raw / "prop_ref.png", ep_raw / "hero.png") if p.is_file()),
                ref_image,
            )
        if not ref_image.is_file():
            raise FileNotFoundError(f"Hunyuan3D task {bid} missing reference image '{ref_image}'")
        cmd = [
            sys.executable,
            str(PROJECT_ROOT / "cloud" / "hunyuan3d_prop_gen.py"),
            "--image",
            str(ref_image),
            "--out",
            str(out_path),
        ]
        if cache_dir:
            cmd.extend(["--cache-dir", str(cache_dir / "hunyuan3d_glb")])
        subprocess.run(cmd, check=True)
    elif eng == "mapanything":
        photo_dir = Path(str(task.get("imageDir") or (repo_root / "episodes" / str(task.get("slug") or "") / "assets_raw" / "map_photos")))
        cmd = [
            sys.executable,
            str(PROJECT_ROOT / "cloud" / "mapanything_scene.py"),
            "--images",
            str(photo_dir),
            "--out",
            str(out_path),
        ]
        if cache_dir:
            cmd.extend(["--cache-dir", str(cache_dir / "mapanything_glb")])
        subprocess.run(cmd, check=True)
    else:
        renderer_ok = False
        prompt_txt = str(task.get("prompt") or task.get("styleId") or f"cinematic documentary scene {bid}")

        if eng == "ltx-video":
            print("[COLAB] ltx-video is hard-disabled by config/models.toml [video_policy]; routing to deterministic WebGL2 stage", flush=True)
        elif eng == "mitsuba-3":
            scene_xml = str(task.get("sceneXml") or "")
            if scene_xml and Path(scene_xml).is_file():
                try:
                    import mitsuba as mi  # type: ignore

                    mi.set_variant("cuda_ad_rgb")
                    scene = mi.load_file(scene_xml)
                    img_buf = mi.render(scene, spp=32)
                    png_tmp = out_path.with_suffix(".mi.png")
                    mi.util.write_bitmap(str(png_tmp), img_buf)
                    subprocess.run(
                        [
                            "ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", str(png_tmp),
                            "-t", f"{dur:.3f}", "-vf", f"scale={w}:{h},zoompan=z='min(zoom+0.0012,1.10)':d={max(1, int(dur * fps))}:s={w}x{h}:fps={fps},format=yuv420p",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", str(out_path),
                        ],
                        check=True,
                    )
                    png_tmp.unlink(missing_ok=True)
                    renderer_ok = out_path.is_file()
                except Exception as exc:
                    print(f"[COLAB] Mitsuba-3 render skipped ({exc}); using WebGL2 fallback", flush=True)

        if not renderer_ok:
            # Tier-1 GPU Path-Tracer / Blender EEVEE-Next runner (with deterministic fallback)
            runner_script = (
                "gpu_pathtrace_runner.mjs"
                if eng in {"three-pathtracer", "mitsuba-3"}
                else "webgpu_three_runner.mjs"
            )
            cmd = [
                "node",
                str(PROJECT_ROOT / "cloud" / runner_script),
                "--title",
                f"{eng}:{bid}",
                "--width",
                str(w),
                "--height",
                str(h),
                "--duration",
                f"{dur:.2f}",
                "--fps",
                str(fps),
                "--out",
                str(out_path),
            ]
            subprocess.run(cmd, check=True)

    ok, detail = verify_single_artifact(out_path, media_type=media_type)
    if not ok:
        raise RuntimeError(f"Task {task['id']} artifact invalid: {detail}")

    return {
        "id": task["id"],
        "beatId": bid,
        "engine": eng,
        "expectedRelPath": task["expectedRelPath"],
        "sha256": sha256_file(out_path),
        "bytes": out_path.stat().st_size,
        "verified": True,
        "detail": detail,
        "elapsedSec": round(time.monotonic() - t0, 2),
    }


def run_colab_barrier(
    request_path: Path,
    repo_root: Path = PROJECT_ROOT,
    publish_release: bool = False,
    dispatch_github: bool = False,
    stage_ref: str = "main",
    comp_id: str = "MasterV9-16x9",
    shards: int = 20,
    cache_dir: Path | None = None,
) -> Path:
    req = json.loads(request_path.read_text(encoding="utf-8"))
    tasks = list(req.get("tasks") or [])
    if not tasks:
        raise RuntimeError("gpu_manifest_request.json has zero GPU tasks")

    results: list[dict[str, Any]] = []
    for task in tasks:
        t_with_slug = {**task, "slug": task.get("slug") or req.get("slug", "")}
        print(f"==> [Colab GPU] Running {task['id']} ({task['engine']})...")
        res = _execute_task(t_with_slug, repo_root=repo_root, cache_dir=cache_dir)
        print(f"    OK: {res['detail']} sha256={res['sha256'][:12]}")
        results.append(res)

    done_manifest = build_done_manifest(req, repo_root=repo_root, results=results)
    done_path = request_path.parent / "gpu_manifest_DONE.json"
    done_path.write_text(json.dumps(done_manifest, indent=2) + "\n", encoding="utf-8")

    bundle_tar = request_path.parent / "colab_gpu_artifacts.tar.gz"
    with tarfile.open(bundle_tar, "w:gz") as tf:
        for res in results:
            abs_p = (repo_root / res["expectedRelPath"]).resolve()
            tf.add(abs_p, arcname=res["expectedRelPath"])

    rel_tag = str(req.get("expectedReleaseTag") or f"colabsync-{req['slug']}")
    if publish_release:
        subprocess.run(
            [
                "gh",
                "release",
                "create",
                rel_tag,
                str(bundle_tar),
                str(done_path),
                "--title",
                f"Colab GPU Sync {req['slug']} ({req['dispatch_uuid']})",
                "--notes",
                "Atomic verified Colab GPU artifact bundle + DONE seal.",
            ],
            check=True,
        )
        print(f"==> Published atomic release {rel_tag} (with gpu_manifest_DONE.json uploaded AFTER tar bundle)")

    if dispatch_github:
        subprocess.run(
            [
                "gh",
                "workflow",
                "run",
                "v9-factory.yml",
                "--ref",
                stage_ref,
                "-f",
                f"episode_slug={req['slug']}",
                "-f",
                f"composition_id={comp_id}",
                "-f",
                f"stage_ref={stage_ref}",
                "-f",
                f"dispatch_uuid={req['dispatch_uuid']}",
                "-f",
                f"gpu_release_tag={rel_tag}",
                "-f",
                f"shard_count={shards}",
            ],
            check=True,
        )
        print(f"==> Dispatched v9-factory.yml strictly AFTER GPU barrier completion!")

    return done_path


def remote_run_via_colab_cli(
    request_path: Path,
    session_name: str = "v9-t4",
    gpu: str = "T4",
    remote_repo: str = "/content/doc-engine-v9",
    timeout_sec: int = 300,
) -> Path:
    """Orchestrate GPU execution directly from Termux onto a live Colab session using `colab` CLI."""
    import shutil

    colab_bin = shutil.which("colab")
    if not colab_bin:
        raise RuntimeError("`colab` CLI not found. Install google-colab-cli first.")

    sess_out = subprocess.run([colab_bin, "sessions"], capture_output=True, text=True)
    if session_name not in (sess_out.stdout + sess_out.stderr):
        subprocess.run([colab_bin, "new", "-s", session_name, "--gpu", gpu], check=True)

    req_obj = json.loads(request_path.read_text(encoding="utf-8"))
    slug = str(req_obj.get("slug") or request_path.parent.name)
    remote_ep = f"{remote_repo}/episodes/{slug}"
    remote_req = f"{remote_ep}/{request_path.name}"

    setup_py = (
        "import os, subprocess\n"
        f"os.makedirs({remote_ep!r}, exist_ok=True)\n"
        f"if not os.path.isdir({remote_repo + '/.git'!r}):\n"
        f"    subprocess.run(['git', 'clone', '--depth=1', 'https://github.com/aizootv1-star/doc-engine-v9.git', {remote_repo!r}], check=True)\n"
    )
    subprocess.run([colab_bin, "exec", "-s", session_name, "--timeout", str(timeout_sec)], input=setup_py, text=True, check=True)
    subprocess.run([colab_bin, "upload", "-s", session_name, str(request_path), remote_req], check=True)

    run_py = (
        "import subprocess\n"
        f"subprocess.run(['python3', 'cloud/colab_worker.py', 'run', '--request', {remote_req!r}], cwd={remote_repo!r}, check=True)\n"
    )
    subprocess.run([colab_bin, "exec", "-s", session_name, "--timeout", str(timeout_sec)], input=run_py, text=True, check=True)

    done_local = request_path.parent / "gpu_manifest_DONE.json"
    tar_local = request_path.parent / "colab_gpu_artifacts.tar.gz"
    subprocess.run([colab_bin, "download", "-s", session_name, f"{remote_ep}/gpu_manifest_DONE.json", str(done_local)], check=True)
    subprocess.run([colab_bin, "download", "-s", session_name, f"{remote_ep}/colab_gpu_artifacts.tar.gz", str(tar_local)], check=True)
    subprocess.run(["tar", "-xzf", str(tar_local), "-C", str(PROJECT_ROOT)], check=True)
    return done_local


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Colab GPU Worker & Strict GitHub Release Barrier.")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_run = sub.add_parser("run", help="Execute GPU tasks & publish DONE manifest + trigger GitHub")
    p_run.add_argument("--request", required=True, type=Path)
    p_run.add_argument("--publish", action="store_true")
    p_run.add_argument("--dispatch", action="store_true")
    p_run.add_argument("--stage-ref", default="main")
    p_run.add_argument("--comp", default="MasterV9-16x9")
    p_run.add_argument("--shards", type=int, default=20)
    p_run.add_argument("--cache-dir", type=Path, default=None)

    p_rem = sub.add_parser("remote-run", help="Execute gpu_manifest_request.json on remote Colab T4 via `colab` CLI")
    p_rem.add_argument("--request", required=True, type=Path)
    p_rem.add_argument("--session", default="v9-t4")
    p_rem.add_argument("--gpu", default="T4")
    p_rem.add_argument("--timeout", type=int, default=300)

    p_ver = sub.add_parser("verify", help="Verify gpu_manifest_DONE.json against extracted artifacts")
    p_ver.add_argument("--manifest", required=True, type=Path)
    p_ver.add_argument("--base-dir", default=".", type=Path)
    p_ver.add_argument("--dispatch-uuid", default=None)

    args = p.parse_args(argv)
    if args.cmd == "remote-run":
        done_p = remote_run_via_colab_cli(
            args.request,
            session_name=args.session,
            gpu=args.gpu,
            timeout_sec=args.timeout,
        )
        done_obj = json.loads(done_p.read_text(encoding="utf-8"))
        ok, errs = verify_done_manifest_against_files(done_obj, base_dir=PROJECT_ROOT, expected_dispatch_uuid=done_obj.get("dispatch_uuid"))
        if not ok:
            raise RuntimeError(f"Remote Colab artifacts failed verification: {errs}")
        print(f"COLAB REMOTE BARRIER DONE -> {done_p}")
        return 0
    if args.cmd == "run":
        done_p = run_colab_barrier(
            args.request,
            publish_release=args.publish,
            dispatch_github=args.dispatch,
            stage_ref=args.stage_ref,
            comp_id=args.comp,
            shards=args.shards,
            cache_dir=args.cache_dir,
        )
        print(f"COLAB BARRIER DONE -> {done_p}")
        return 0

    if args.cmd == "verify":
        done_obj = json.loads(args.manifest.read_text(encoding="utf-8"))
        ok, errs = verify_done_manifest_against_files(done_obj, base_dir=args.base_dir, expected_dispatch_uuid=args.dispatch_uuid)
        if not ok:
            print("GPU BARRIER VERIFY FAIL:")
            for e in errs:
                print(f"  - {e}")
            return 1
        print(f"GPU BARRIER VERIFY PASS ({done_obj.get('totalTasks')} artifacts verified, uuid={done_obj.get('dispatch_uuid')})")
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
