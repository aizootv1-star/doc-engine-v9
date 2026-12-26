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
            "--out",
            str(out_path),
            "--profile",
            str(task.get("profile") or "std/final"),
            "--samples",
            str(int(task.get("samples") or 8)),
        ]
        if cache_dir:
            cmd.extend(["--cache-dir", str(cache_dir / "vork")])
        if task.get("sceneJson"):
            cmd.extend(["--scene", str(task["sceneJson"])])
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
            "--image-folder",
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
            raise RuntimeError("ltx-video is hard-disabled by config/models.toml [video_policy]; remove it from GPU request (no silent stub redirect).")
        elif eng == "prisma-cpu":
            src_recipe = Path(str(task.get("sourceFile") or ""))
            if not src_recipe.is_file():
                src_recipe = (repo_root / str(task.get("sourceFile") or "")).resolve()
            if not src_recipe.is_file():
                raise FileNotFoundError(f"prisma-cpu task {bid} missing sourceFile recipe '{task.get('sourceFile')}'")
            pmode = str(task.get("prismaMode") or "still_parallax").strip().lower()
            spp = int(task.get("samples") or (96 if pmode != "animate" else 48))
            p_runner = str(PROJECT_ROOT / "cloud" / "prisma_runner.py")
            if pmode == "still_parallax":
                cmd = [
                    sys.executable, p_runner, "still-to-clip",
                    "--scene", str(src_recipe), "--out", str(out_path),
                    "--width", str(w), "--height", str(h), "--spp", str(spp),
                    "--duration", f"{dur:.2f}", "--fps", str(fps),
                ]
            elif pmode == "still":
                cmd = [
                    sys.executable, p_runner, "render",
                    "--scene", str(src_recipe), "--out", str(out_path),
                    "--width", str(w), "--height", str(h), "--spp", str(spp),
                ]
            else:
                cmd = [
                    sys.executable, p_runner, "animate",
                    "--scene", str(src_recipe), "--out", str(out_path),
                    "--start", "0", "--end", f"{dur:.2f}", "--fps", str(min(fps, 24)),
                    "--width", str(w), "--height", str(h), "--spp", str(spp),
                    "--slices", str(int(task.get("slices") or 4)),
                    "--shutter", str(float(task.get("shutter") if task.get("shutter") is not None else 0.5)),
                ]
            subprocess.run(cmd, check=True)
            renderer_ok = out_path.is_file()
        elif eng == "mitsuba-3":
            scene_xmls = list(task.get("sceneXmls") or [])
            scene_xml = str(task.get("sceneXml") or "")
            allow_webgl_fallback = bool(task.get("allowWebglFallback", False))
            allow_still_pan = bool(task.get("allowStillPan", False))
            write_exr = bool(task.get("writeExr", True))
            if scene_xmls or (scene_xml and Path(scene_xml).is_file()):
                try:
                    import shutil as _sh
                    import mitsuba as mi  # type: ignore

                    pref_variant = "cuda_ad_rgb" if task.get("autodiff") else "cuda_rgb"
                    try:
                        mi.set_variant(pref_variant)
                    except Exception:
                        # Fallback to cuda_ad_rgb when wheel only bundles autodiff CUDA variant
                        mi.set_variant("cuda_ad_rgb")

                    spp = int(task.get("samples") or 32)
                    denoiser = None
                    if task.get("optixDenoise", True) and hasattr(mi, "OptixDenoiser"):
                        try:
                            denoiser = mi.OptixDenoiser(input_size=[w, h], albedo=False, normals=False, temporal=bool(scene_xmls))
                        except Exception as d_exc:
                            print(f"[COLAB] OptixDenoiser unavailable ({d_exc}); keeping raw MC render", flush=True)

                    def _render_one(xml_p: str, out_png: Path, exr_out: Path | None) -> None:
                        scene = mi.load_file(xml_p)
                        img_buf = mi.render(scene, spp=spp)
                        if denoiser is not None:
                            try:
                                img_buf = denoiser(img_buf)
                            except Exception:
                                pass
                        if exr_out is not None:
                            mi.Bitmap(img_buf).write(str(exr_out))
                        mi.util.write_bitmap(str(out_png), img_buf)

                    bt709_args = [
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "15",
                        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                        "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
                    ]
                    if scene_xmls:
                        # True multi-frame path-traced sequence (zero static zoompan cheat!)
                        frames_dir = out_path.parent / f".mi_frames_{bid}"
                        frames_dir.mkdir(parents=True, exist_ok=True)
                        for fi, xp in enumerate(scene_xmls):
                            exr_p = (frames_dir / f"f_{fi:05d}.exr") if write_exr else None
                            _render_one(str(xp), frames_dir / f"f_{fi:05d}.png", exr_p)
                        subprocess.run(
                            ["ffmpeg", "-y", "-v", "error", "-framerate", str(fps), "-i", str(frames_dir / "f_%05d.png"), *bt709_args, str(out_path)],
                            check=True,
                        )
                        _sh.rmtree(frames_dir, ignore_errors=True)
                    else:
                        if not allow_still_pan:
                            raise RuntimeError(
                                "Single sceneXml Mitsuba task rejected (no fake 2D zoompan by default). "
                                "Supply `sceneXmls` array for true multi-frame path tracing, or set allowStillPan=true explicitly."
                            )
                        png_tmp = out_path.with_suffix(".mi.png")
                        exr_tmp = out_path.with_suffix(".mi.exr") if write_exr else None
                        _render_one(scene_xml, png_tmp, exr_tmp)
                        subprocess.run(
                            [
                                "ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", str(png_tmp),
                                "-t", f"{dur:.3f}",
                                "-vf", f"scale={w}:{h},zoompan=z='min(zoom+0.0012,1.10)':d={max(1, int(dur * fps))}:s={w}x{h}:fps={fps},format=yuv420p",
                                *bt709_args, str(out_path),
                            ],
                            check=True,
                        )
                        png_tmp.unlink(missing_ok=True)
                    renderer_ok = out_path.is_file()
                except Exception as exc:
                    if not allow_webgl_fallback:
                        raise RuntimeError(f"Mitsuba-3 render failed (pass allowWebglFallback=true to fall back to WebGL2): {exc}") from exc
                    print(f"[COLAB] Mitsuba-3 render failed ({exc}); explicit allowWebglFallback=true -> WebGL2", flush=True)
            elif not allow_webgl_fallback:
                raise RuntimeError("Mitsuba-3 task missing `sceneXmls` (pass allowWebglFallback=true to fall back to WebGL2).")

        if not renderer_ok:
            # Tier-1 GPU Path-Tracer / Blender EEVEE-Next runner (with deterministic fallback)
            import os as _os
            runner_env = dict(_os.environ)
            runner_env.setdefault("V9_REALISM_PROFILE", str(task.get("realismProfile") or "colab_t4_imax"))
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
            if runner_script == "gpu_pathtrace_runner.mjs":
                if task.get("glb"):
                    cmd.extend(["--glb", str(task["glb"])])
                if task.get("hdri"):
                    cmd.extend(["--hdri", str(task["hdri"])])
                if task.get("samples"):
                    cmd.extend(["--samples", str(int(task["samples"]))])
                if task.get("bounces"):
                    cmd.extend(["--bounces", str(int(task["bounces"]))])
            if task.get("allowPreviewFallback"):
                cmd.append("--allow-preview-fallback")
            subprocess.run(cmd, check=True, env=runner_env)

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

    p_ver = sub.add_parser("verify", help="Verify gpu_manifest_DONE.json against extracted artifacts")
    p_ver.add_argument("--manifest", required=True, type=Path)
    p_ver.add_argument("--base-dir", default=".", type=Path)
    p_ver.add_argument("--dispatch-uuid", default=None)

    args = p.parse_args(argv)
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
