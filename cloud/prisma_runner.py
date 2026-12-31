#!/usr/bin/env python3
"""Apache-2.0 Prisma Render Studio CPU/Photoreal Runner for doc-engine-v9.

Supports BOTH Shorts (9:16) and Long Videos (16:9) seamlessly:
  - Single combined recipe JSON (`<bid>.prisma.json`: scene + photo + camera + mode)
    OR raw upstream Prisma scene JSON (+ optional sibling `<stem>.photo.json` / `<stem>.camera.json`)
  - `still-to-clip` (100x faster Long-Video mode: 1 high-spp PNG -> smooth eased push-in MP4)
  - Parallel frame-range sharding (`--frame-start` / `--frame-end` / `--frames-dir` + `stitch`)
  - `scaffold` helper (`factory.py prisma scaffold --episode <json> --beat <id>`)
  - Strict Rec.709 `bt709 tv` `SAR 1:1` `x264-params` output + GLB preflight blocking Draco/meshopt/KTX2/WebP
"""

from __future__ import annotations

import argparse
import ctypes.util
from fractions import Fraction
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
VENDOR_DIR = ROOT / "vendor" / "prisma_render"
CLI_PY = VENDOR_DIR / "studio" / "cli.py"
PIPE_DIR = ROOT / "pipeline"

PRISMA_UNSUPPORTED_EXTS = {
    "EXT_meshopt_compression": "Prisma GLB importer drops meshopt-compressed meshes; decompress before Prisma.",
    "KHR_draco_mesh_compression": "Prisma GLB importer does not decode Draco meshes; decompress before Prisma.",
    "KHR_texture_basisu": "Prisma GLB importer does not support KTX2/BasisU textures; convert to PNG/JPEG.",
    "EXT_texture_webp": "Prisma GLB importer drops WebP textures; convert to PNG/JPEG.",
}


def _default_bin_path() -> Path:
    tmp = os.environ.get("TMPDIR") or tempfile.gettempdir()
    env_bin = os.environ.get("PRISMA_STUDIO_BIN")
    if env_bin:
        return Path(env_bin)
    local_build = VENDOR_DIR / "build" / "studio"
    if local_build.is_file():
        return local_build
    return Path(tmp) / "doc_engine_prisma" / "studio"


def _is_termux_phone() -> bool:
    return bool(os.environ.get("TERMUX_VERSION")) or str(Path.home()).startswith("/data/user/")


def _find_compiler() -> str | None:
    for cc in ("clang++", "g++", "c++"):
        path = shutil.which(cc)
        if path:
            return path
    return None


def _check_rect_patch() -> dict[str, bool]:
    checks = {
        "optics_aspect": "aspectRatio" in (VENDOR_DIR / "include" / "prisma" / "optics.hpp").read_text(encoding="utf-8") if (VENDOR_DIR / "include" / "prisma" / "optics.hpp").is_file() else False,
        "oidn_rect": "size_t(w), size_t(h)" in (VENDOR_DIR / "studio" / "oidn.hpp").read_text(encoding="utf-8") if (VENDOR_DIR / "studio" / "oidn.hpp").is_file() else False,
        "look_rect": "int w, h;" in (VENDOR_DIR / "studio" / "look.hpp").read_text(encoding="utf-8") if (VENDOR_DIR / "studio" / "look.hpp").is_file() else False,
        "film_rect": "addRect(" in (VENDOR_DIR / "studio" / "film.hpp").read_text(encoding="utf-8") if (VENDOR_DIR / "studio" / "film.hpp").is_file() else False,
        "exr_rect": "def exr(width, rgb, height=None):" in (VENDOR_DIR / "studio" / "export.py").read_text(encoding="utf-8") if (VENDOR_DIR / "studio" / "export.py").is_file() else False,
        "cli_height": '"--height"' in (VENDOR_DIR / "studio" / "cli.py").read_text(encoding="utf-8") if CLI_PY.is_file() else False,
    }
    return checks


def probe() -> dict[str, Any]:
    bin_path = _default_bin_path()
    patch = _check_rect_patch()
    license_ok = all((VENDOR_DIR / f).is_file() for f in ("LICENSE", "NOTICE", "THIRD_PARTY.md", "PROVENANCE.txt"))
    oidn_env = os.environ.get("PRISMA_OIDN")
    oidn_ok = Path(oidn_env).is_file() if oidn_env else bool(ctypes.util.find_library("OpenImageDenoise"))
    return {
        "ok": CLI_PY.is_file() and license_ok and all(patch.values()),
        "vendor_dir": str(VENDOR_DIR),
        "licensed_files_ok": license_ok,
        "rect_patch": patch,
        "rect_patch_ok": all(patch.values()),
        "compiler": _find_compiler(),
        "binary_path": str(bin_path),
        "binary_built": bin_path.is_file(),
        "oidn_available": oidn_ok,
        "is_termux_phone": _is_termux_phone(),
        "ffmpeg": shutil.which("ffmpeg"),
        "modes": ["still_parallax", "animate", "still"],
        "tone_mappings": ["aces", "agx", "agx-punchy", "neutral"],
    }


def _read_glb_json(glb_path: Path) -> dict[str, Any]:
    data = glb_path.read_bytes()
    if len(data) < 20:
        raise ValueError(f"Truncated GLB header: {glb_path}")
    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError(f"Not a glTF 2.0 binary: {glb_path}")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A or 20 + chunk_len > len(data) or total_len > len(data):
        raise ValueError(f"Invalid GLB JSON chunk: {glb_path}")
    return json.loads(data[20 : 20 + chunk_len].decode("utf-8"))


def preflight_glb_for_prisma(glb_path: Path) -> dict[str, Any]:
    if not glb_path.is_file():
        return {"ok": False, "path": str(glb_path), "blockers": ["GLB file not found"], "warnings": []}
    if str(PIPE_DIR) not in sys.path:
        sys.path.insert(0, str(PIPE_DIR))
    from validate_glb import validate_glb  # type: ignore

    val = validate_glb(glb_path, min_triangles=1)
    blockers: list[str] = []
    warnings: list[str] = []
    exts_used = set(val.get("extensionsUsed") or [])
    exts_req = set(val.get("extensionsRequired") or [])
    for ext, msg in PRISMA_UNSUPPORTED_EXTS.items():
        if ext in exts_req or ext in exts_used:
            blockers.append(f"{ext}: {msg}")
    if val.get("requiresMeshopt") and not any("EXT_meshopt_compression" in b for b in blockers):
        blockers.append(PRISMA_UNSUPPORTED_EXTS["EXT_meshopt_compression"])
    if val.get("requiresDraco") and not any("KHR_draco_mesh_compression" in b for b in blockers):
        blockers.append(PRISMA_UNSUPPORTED_EXTS["KHR_draco_mesh_compression"])
    if val.get("requiresKtx2") and not any("KHR_texture_basisu" in b for b in blockers):
        blockers.append(PRISMA_UNSUPPORTED_EXTS["KHR_texture_basisu"])

    try:
        doc = _read_glb_json(glb_path)
        if doc.get("animations"):
            warnings.append("GLB has animations: Prisma renders default pose only.")
        for mesh in doc.get("meshes") or []:
            for prim in mesh.get("primitives") or []:
                mode = prim.get("mode", 4)
                if mode in (0, 1, 2, 3):
                    warnings.append(f"Primitive mode={mode} (points/lines) is skipped by Prisma.")
                    break
        for img in doc.get("images") or []:
            if img.get("mimeType") == "image/webp":
                blockers.append(PRISMA_UNSUPPORTED_EXTS["EXT_texture_webp"])
                break
    except Exception as exc:
        blockers.append(f"GLB JSON parse failed: {exc}")

    return {
        "ok": len(blockers) == 0,
        "path": str(glb_path),
        "triangles": val.get("triangles"),
        "extensionsUsed": sorted(exts_used),
        "extensionsRequired": sorted(exts_req),
        "blockers": blockers,
        "warnings": sorted(set(warnings)),
    }


def _unpack_recipe(
    recipe_path: Path,
    td: Path,
    *,
    photo_override: Path | None = None,
    camera_override: Path | None = None,
) -> tuple[Path, Path | None, Path | None, dict[str, Any]]:
    """Support BOTH combined `.prisma.json` bundle AND raw Prisma scene JSON (+ sibling photo/camera)."""
    raw = json.loads(recipe_path.read_text(encoding="utf-8"))
    if isinstance(raw, dict) and isinstance(raw.get("scene"), dict):
        scene_doc = raw["scene"]
        # Resolve relative `import` against the original recipe folder so GLB paths keep working
        if isinstance(scene_doc.get("import"), str):
            imp = Path(scene_doc["import"])
            if not imp.is_absolute():
                cand = (recipe_path.parent / imp).resolve()
                if cand.is_file():
                    scene_doc = {**scene_doc, "import": str(cand)}
        sp = td / "scene.json"
        sp.write_text(json.dumps(scene_doc), encoding="utf-8")
        pp: Path | None = photo_override
        if pp is None and isinstance(raw.get("photo"), dict):
            pp = td / "photo.json"
            pp.write_text(json.dumps(raw["photo"]), encoding="utf-8")
        cp: Path | None = camera_override
        if cp is None and isinstance(raw.get("camera"), list):
            cp = td / "camera.json"
            cp.write_text(json.dumps(raw["camera"]), encoding="utf-8")
        meta = {k: v for k, v in raw.items() if k not in {"scene", "photo", "camera"}}
        return sp, pp, cp, meta

    # Raw Prisma scene JSON
    stem = recipe_path.name
    if stem.endswith(".prisma.json"):
        stem = stem[: -len(".prisma.json")]
    else:
        stem = recipe_path.stem
    sib_photo = photo_override or next(
        (p for p in (recipe_path.parent / f"{stem}.photo.json", recipe_path.with_suffix(".photo.json")) if p.is_file()),
        None,
    )
    sib_cam = camera_override or next(
        (p for p in (recipe_path.parent / f"{stem}.camera.json", recipe_path.with_suffix(".camera.json")) if p.is_file()),
        None,
    )
    return recipe_path, sib_photo, sib_cam, {}


def _check_scene_import(scene_path: Path, base_dir: Path | None = None) -> None:
    doc = json.loads(scene_path.read_text(encoding="utf-8"))
    imp = doc.get("import")
    if isinstance(imp, str) and imp.lower().endswith(".glb"):
        root_dir = base_dir or scene_path.parent
        imp_path = Path(imp) if Path(imp).is_absolute() else (root_dir / imp).resolve()
        if not imp_path.is_file():
            imp_path = Path(imp).resolve()
        pf = preflight_glb_for_prisma(imp_path)
        if not pf["ok"]:
            raise RuntimeError(f"GLB incompatible with Prisma: {'; '.join(pf['blockers'])}")


def validate_recipe(recipe_path: Path) -> dict[str, Any]:
    if not recipe_path.is_file():
        return {"ok": False, "path": str(recipe_path), "errors": ["Recipe file not found"]}
    errors: list[str] = []
    warnings: list[str] = []
    with tempfile.TemporaryDirectory(prefix="prisma_val_") as td_s:
        try:
            sp, pp, cp, meta = _unpack_recipe(recipe_path, Path(td_s))
            scene_doc = json.loads(sp.read_text(encoding="utf-8"))
            if "import" not in scene_doc:
                for req in ("version", "materials", "parts", "camera"):
                    if req not in scene_doc:
                        errors.append(f"Missing scene.{req}")
            else:
                try:
                    _check_scene_import(sp, recipe_path.parent)
                except Exception as exc:
                    errors.append(str(exc))
            if pp is not None:
                pdoc = json.loads(pp.read_text(encoding="utf-8"))
                if not isinstance(pdoc, dict):
                    errors.append("photo settings must be a JSON object")
                elif not pdoc.get("lights") and not pdoc.get("sky") and not pdoc.get("hdri"):
                    warnings.append("photo has no lights/sky/hdri — scene may render dark.")
            if cp is not None:
                cdoc = json.loads(cp.read_text(encoding="utf-8"))
                if not isinstance(cdoc, list) or not cdoc:
                    errors.append("camera path must be a non-empty list of keyframes")
        except Exception as exc:
            errors.append(str(exc))
    return {"ok": len(errors) == 0, "path": str(recipe_path), "errors": errors, "warnings": warnings}


def build_studio(out_bin: Path | None = None, opt: str = "-O3") -> Path:
    cc = _find_compiler()
    if not cc:
        raise RuntimeError("No C++20 compiler found (need clang++ or g++).")
    target = (out_bin or _default_bin_path()).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    arch_flags: list[str] = []
    if subprocess.run([cc, "-march=native", "-x", "c++", "-E", os.devnull], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        arch_flags = ["-march=native"]
    cmd = [
        cc,
        "-std=c++20",
        opt,
        "-ffp-contract=off",
        "-fno-math-errno",
        *arch_flags,
        f"-I{VENDOR_DIR / 'include'}",
        "-pthread",
        str(VENDOR_DIR / "studio" / "main.cpp"),
        "-o",
        str(target),
        "-ldl",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Prisma Studio build failed:\n{res.stderr.strip()}")
    return target


def _guard_phone_budget(width: int, height: int, spp: int, frames: int, allow_local_smoke: bool) -> None:
    if allow_local_smoke:
        return
    if _is_termux_phone() and (max(width, height) > 512 or spp > 24 or frames > 2):
        raise RuntimeError(
            f"Blocked heavy local Prisma render on Termux phone ({width}x{height}, {spp} spp, {frames} frames). "
            "Run on GitHub Cloud / Colab CPU, or pass --allow-local-smoke for tiny <=512px tests."
        )


def _bt709_encode_args(crf: int = 14) -> list[str]:
    return [
        "-fps_mode", "cfr",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", str(crf),
        "-pix_fmt", "yuv420p",
        "-colorspace", "bt709",
        "-color_primaries", "bt709",
        "-color_trc", "bt709",
        "-color_range", "tv",
        "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
        "-movflags", "+faststart",
    ]


def encode_frames_bt709(frames_dir: Path, out_mp4: Path, fps: float, *, crf: int = 14) -> int:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found; cannot encode Prisma PNG sequence to MP4.")
    frames = sorted(frames_dir.glob("frame-*.png"))
    if not frames:
        raise RuntimeError(f"No frame-*.png found in {frames_dir}")
    # Verify contiguous numbering starting at frame-0000.png
    expected = [f"frame-{i:04d}.png" for i in range(len(frames))]
    actual = [p.name for p in frames]
    if actual != expected:
        missing = sorted(set(expected) - set(actual))[:8]
        raise RuntimeError(f"Prisma frame sequence gap detected (count={len(frames)}, missing sample={missing})")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg, "-y", "-v", "error",
        "-framerate", str(fps),
        "-i", str(frames_dir / "frame-%04d.png"),
        "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,setsar=1,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv",
        *_bt709_encode_args(crf=crf),
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True)
    return len(frames)


def still_to_motion_clip(
    png_path: Path,
    out_mp4: Path,
    *,
    width: int,
    height: int,
    duration_sec: float,
    fps: float = 30.0,
    zoom_end: float = 1.07,
    pan_dir: str = "push_in",
    crf: int = 14,
) -> dict[str, Any]:
    """Turn 1 ultra-photoreal Prisma PNG into a buttery smooth Rec.709 bt709-tv motion clip (100x faster Long-Video mode)."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found; cannot run still-to-clip.")
    if not png_path.is_file():
        raise FileNotFoundError(f"Hero PNG missing: {png_path}")
    total_f = max(2, int(round(duration_sec * fps)))
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    dz = max(0.0, zoom_end - 1.0)
    # Cubic ease-out zoom progress so camera glides smoothly and settles naturally (no linear slide!)
    t_expr = f"(on/{max(1, total_f - 1)})"
    eased = f"(1-pow(1-{t_expr}\\,3))"
    z_expr = f"1+{dz:.4f}*{eased}"
    if pan_dir == "pull_out":
        z_expr = f"{zoom_end:.4f}-{dz:.4f}*{eased}"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"
    elif pan_dir == "drift_right":
        x_expr = f"(iw-iw/zoom)*(0.2+0.6*{eased})"
        y_expr = "ih/2-(ih/zoom/2)"
    elif pan_dir == "drift_left":
        x_expr = f"(iw-iw/zoom)*(0.8-0.6*{eased})"
        y_expr = "ih/2-(ih/zoom/2)"
    else:
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = f"(ih-ih/zoom)*(0.52-0.06*{eased})"
    up_w = width * 2
    up_h = height * 2
    vf = (
        f"scale={up_w}:{up_h}:flags=lanczos,"
        f"zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={total_f}:s={width}x{height}:fps={fps},"
        f"setsar=1,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv"
    )
    cmd = [ffmpeg, "-y", "-v", "error", "-i", str(png_path), "-vf", vf, "-frames:v", str(total_f), *_bt709_encode_args(crf=crf), str(out_mp4)]
    subprocess.run(cmd, check=True)
    return {"ok": True, "png": str(png_path), "mp4": str(out_mp4), "frames": total_f, "width": width, "height": height, "fps": fps, "pan_dir": pan_dir}


def render_prisma_shot(
    scene: Path,
    out: Path,
    *,
    width: int = 1920,
    height: int = 1080,
    spp: int = 64,
    photo: Path | None = None,
    workers: int | None = None,
    time_s: float = 0.0,
    bin_path: Path | None = None,
    allow_local_smoke: bool = False,
) -> dict[str, Any]:
    _guard_phone_budget(width, height, spp, 1, allow_local_smoke)
    binary = (bin_path or _default_bin_path()).resolve()
    if not binary.is_file():
        binary = build_studio(binary, opt="-O2" if _is_termux_phone() else "-O3")
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(f"Prisma refuses to overwrite existing output: {out}")
    with tempfile.TemporaryDirectory(prefix="prisma_ren_") as td_s:
        sp, pp, _, _ = _unpack_recipe(scene, Path(td_s), photo_override=photo)
        _check_scene_import(sp, scene.parent)
        cmd = [
            sys.executable, str(CLI_PY), "render", str(sp),
            "--out", str(out),
            "--width", str(width), "--height", str(height),
            "--spp", str(spp), "--time", str(time_s),
        ]
        if pp is not None:
            cmd.extend(["--photo", str(pp)])
        if workers is not None:
            cmd.extend(["--workers", str(workers)])
        env = {**os.environ, "PRISMA_STUDIO_BIN": str(binary)}
        res = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Prisma render failed:\n{res.stdout}\n{res.stderr}".strip())
        return json.loads(res.stdout.strip().splitlines()[-1])


def render_still_parallax_clip(
    scene: Path,
    out_mp4: Path,
    *,
    out_png: Path | None = None,
    width: int = 1920,
    height: int = 1080,
    spp: int = 96,
    duration_sec: float = 4.0,
    fps: float = 30.0,
    photo: Path | None = None,
    workers: int | None = None,
    time_s: float = 0.0,
    zoom_end: float = 1.07,
    pan_dir: str = "push_in",
    bin_path: Path | None = None,
    allow_local_smoke: bool = False,
) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="prisma_sp_") as td_s:
        png_p = out_png or (Path(td_s) / "hero.png")
        if png_p.exists():
            png_p.unlink()
        rmeta = render_prisma_shot(
            scene, png_p, width=width, height=height, spp=spp, photo=photo,
            workers=workers, time_s=time_s, bin_path=bin_path, allow_local_smoke=allow_local_smoke,
        )
        cmeta = still_to_motion_clip(
            png_p, out_mp4, width=width, height=height, duration_sec=duration_sec,
            fps=fps, zoom_end=zoom_end, pan_dir=pan_dir,
        )
        return {**cmeta, "render_ms": rmeta.get("render_ms"), "mode": "still_parallax", "spp": spp}


def animate_prisma_shot(
    scene: Path,
    photo: Path | None,
    out_mp4: Path | None,
    *,
    start: float,
    end: float,
    fps: float = 24.0,
    width: int = 1280,
    height: int = 720,
    spp: int = 48,
    shutter: float = 0.5,
    slices: int = 8,
    camera: Path | None = None,
    workers: int | None = None,
    frame_start: int | None = None,
    frame_end: int | None = None,
    frames_dir: Path | None = None,
    bin_path: Path | None = None,
    allow_local_smoke: bool = False,
) -> dict[str, Any]:
    total_frames = max(1, math.ceil((Fraction(str(end)) - Fraction(str(start))) * Fraction(str(fps))))
    fs = 0 if frame_start is None else max(0, int(frame_start))
    fe = total_frames if frame_end is None else min(total_frames, int(frame_end))
    if fe <= fs:
        raise ValueError(f"Empty frame range [{fs}, {fe}) for total_frames={total_frames}")
    est_frames = fe - fs
    _guard_phone_budget(width, height, spp, est_frames, allow_local_smoke)
    binary = (bin_path or _default_bin_path()).resolve()
    if not binary.is_file():
        binary = build_studio(binary, opt="-O2" if _is_termux_phone() else "-O3")

    with tempfile.TemporaryDirectory(prefix="prisma_anim_") as td_s:
        td = Path(td_s)
        sp, pp, cp, _ = _unpack_recipe(scene, td, photo_override=photo, camera_override=camera)
        if pp is None:
            raise RuntimeError("Prisma animate requires a photo settings JSON (either inside .prisma.json['photo'] or via --photo).")
        _check_scene_import(sp, scene.parent)
        raw_dir = td / "raw_frames"
        raw_dir.mkdir()
        # Exact sub-range timestamps so parallel shards compute identical frame_count & camera/vapor times
        sub_start = float(Fraction(str(start)) + Fraction(fs, 1) / Fraction(str(fps)))
        sub_end = float(Fraction(str(start)) + Fraction(fe, 1) / Fraction(str(fps)) - Fraction(1, 20) / Fraction(str(fps)))
        if sub_end <= sub_start:
            sub_end = sub_start + 0.5 / fps
        cmd = [
            sys.executable, str(CLI_PY), "animate", str(sp),
            "--photo", str(pp), "--out", str(raw_dir),
            "--start", f"{sub_start:.9f}", "--end", f"{sub_end:.9f}", "--fps", str(fps),
            "--width", str(width), "--height", str(height),
            "--spp", str(spp), "--shutter", str(shutter), "--slices", str(slices),
        ]
        if cp is not None:
            cmd.extend(["--camera", str(cp)])
        if workers is not None:
            cmd.extend(["--workers", str(workers)])
        env = {**os.environ, "PRISMA_STUDIO_BIN": str(binary)}
        res = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Prisma animate failed:\n{res.stdout}\n{res.stderr}".strip())
        meta = json.loads(res.stdout.strip().splitlines()[-1])
        produced = sorted(raw_dir.glob("frame-*.png"))
        if len(produced) != est_frames:
            raise RuntimeError(f"Shard frame mismatch: expected {est_frames} [{fs},{fe}), got {len(produced)}")

        dest_dir = frames_dir or (td / "shifted_frames")
        dest_dir.mkdir(parents=True, exist_ok=True)
        for i, src_png in enumerate(produced):
            dst_png = dest_dir / f"frame-{fs + i:04d}.png"
            shutil.copy2(src_png, dst_png)
        meta["frame_start"] = fs
        meta["frame_end"] = fe
        meta["frames_written"] = len(produced)
        meta["frames_dir"] = str(dest_dir)
        if out_mp4 is not None and fs == 0 and fe == total_frames:
            encode_frames_bt709(dest_dir, out_mp4, fps)
            meta["mp4"] = str(out_mp4)
        return meta


def scaffold_prisma_beat(
    episode_path: Path,
    beat_id: str,
    *,
    mode: str = "still_parallax",
    spp: int | None = None,
    glb: str | None = None,
) -> dict[str, Any]:
    """Scaffold a single editable `<beat_id>.prisma.json` tailored to an episode beat & regenerate render_plan.json."""
    ep_p = episode_path.resolve()
    ep = json.loads(ep_p.read_text(encoding="utf-8"))
    beat = next((b for b in ep.get("beats") or [] if str(b.get("id")) == beat_id), None)
    if beat is None:
        raise ValueError(f"Beat '{beat_id}' not found in {ep_p}")
    is_vert = str(ep.get("mode") or "") == "shorts-9x16"
    w, h = (1080, 1920) if is_vert else (1920, 1080)
    fps = int(ep.get("fps") or 30)
    dur = round(float(beat.get("durationSec") or 4.0) + 0.5, 2)
    eff_spp = int(spp or (96 if mode in {"still_parallax", "still"} else 48))
    slices = 1 if mode in {"still_parallax", "still"} else 4
    shutter = 0.0 if mode in {"still_parallax", "still"} else 0.5

    if glb:
        scene_doc: dict[str, Any] = {"version": 1, "import": glb}
    else:
        scene_doc = {
            "version": 1,
            "materials": {
                "heroMetal": {"preset": "brushedAluminum"},
                "accentGlass": {"preset": "opticalGlass"},
                "darkBase": {"color": [0.05, 0.06, 0.08], "metal": 0.1, "rough": 0.45},
            },
            "parts": {
                "plinth": {"shape": "box", "material": "darkBase", "size": [120, 18, 120], "corner": 8, "bevel": 1.5, "pos": [0, 9, 0]},
                "core": {"shape": "cylinder", "material": "heroMetal", "radius": 34, "height": 76, "bevel": 2.5, "pos": [0, 56, 0]},
                "shell": {"shape": "lathe", "smooth": True, "material": "accentGlass", "profile": [[0, 18], [46, 20], [48, 24], [48, 92], [38, 106], [34, 106], [44, 91], [44, 24], [0, 22]]},
            },
            "camera": {"eye": [0, 105, 310 if is_vert else 255], "target": [0, 58, 0], "fov": 32 if is_vert else 30},
        }
    recipe = {
        "prismaMode": mode,
        "width": w,
        "height": h,
        "fps": 24 if mode == "animate" else fps,
        "durationSec": dur,
        "spp": eff_spp,
        "slices": slices,
        "shutter": shutter,
        "scene": scene_doc,
        "photo": {
            "floor": [0.06, 0.07, 0.09],
            "floor_radius": 1200,
            "floor_rough": 0.42,
            "denoise": True,
            "detail": True,
            "blue_noise": True,
            "energy": True,
            "tonemap": "agx-punchy",
            "glare": 0.05,
            "ev": 0.25,
            "bounces": 8 if not glb else 12,
            "lights": [
                {"pos": [180, 260, 200], "target": [0, 55, 0], "size": [120, 120], "radiance": [14, 13, 12]},
                {"pos": [-210, 160, -140], "target": [0, 55, 0], "size": [100, 160], "radiance": [7, 10, 15]},
            ],
        },
        "camera": [
            {"time": 0.0, "eye": [0, 105, 310 if is_vert else 255], "target": [0, 58, 0], "fov": 32 if is_vert else 30},
            {"time": dur, "eye": [42, 92, 265 if is_vert else 215], "target": [0, 58, 0], "fov": 28 if is_vert else 26},
        ],
    }

    out_json = ep_p.parent / "engine_shots" / f"{beat_id}.prisma.json"
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(recipe, indent=2) + "\n", encoding="utf-8")
    rel_json = str(out_json.relative_to(ROOT)) if ROOT in out_json.parents else str(out_json)

    vd = beat.setdefault("visualData", {})
    vd["department"] = "prisma_hero_cpu"
    vd["renderEngine"] = "prisma-cpu"
    vd["engineStyleId"] = f"prisma_{mode}"
    vd["prismaMode"] = mode
    vd["prismaSpp"] = eff_spp
    vd["prismaSlices"] = slices
    vd["prismaShutter"] = shutter
    vd["sourceFile"] = rel_json
    vd["realismProfile"] = "prisma_cpu_photoreal"
    vd["brollPresentation"] = "full_stage"
    ep_p.write_text(json.dumps(ep, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Rebuild render_plan.json immediately so prisma_matrix & GATE-03C reflect the new scaffold
    subprocess.run([sys.executable, str(PIPE_DIR / "hybrid_director_v9.py"), "--episode", str(ep_p)], cwd=str(ROOT), check=True)
    return {"ok": True, "recipe": rel_json, "beat_id": beat_id, "mode": mode, "width": w, "height": h, "spp": eff_spp}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="doc-engine-v9 Apache-2.0 Prisma Render Studio runner")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("probe")

    pb = sub.add_parser("build")
    pb.add_argument("--out-bin", type=Path, default=None)
    pb.add_argument("--opt", default="-O3", choices=["-O2", "-O3"])

    pg = sub.add_parser("preflight-glb")
    pg.add_argument("glb", type=Path)

    pv = sub.add_parser("validate")
    pv.add_argument("recipe", type=Path)

    ps = sub.add_parser("scaffold")
    ps.add_argument("--episode", type=Path, required=True)
    ps.add_argument("--beat", required=True)
    ps.add_argument("--mode", default="still_parallax", choices=["still_parallax", "animate", "still"])
    ps.add_argument("--spp", type=int, default=None)
    ps.add_argument("--glb", default=None)

    pr = sub.add_parser("render")
    pr.add_argument("--scene", type=Path, required=True)
    pr.add_argument("--out", type=Path, required=True)
    pr.add_argument("--width", type=int, default=1920)
    pr.add_argument("--height", type=int, default=1080)
    pr.add_argument("--spp", type=int, default=64)
    pr.add_argument("--photo", type=Path, default=None)
    pr.add_argument("--workers", type=int, default=None)
    pr.add_argument("--time", type=float, default=0.0)
    pr.add_argument("--bin", type=Path, default=None)
    pr.add_argument("--allow-local-smoke", action="store_true")

    psc = sub.add_parser("still-to-clip")
    psc.add_argument("--scene", type=Path, default=None)
    psc.add_argument("--png", type=Path, default=None)
    psc.add_argument("--out", type=Path, required=True)
    psc.add_argument("--out-png", type=Path, default=None)
    psc.add_argument("--width", type=int, default=1920)
    psc.add_argument("--height", type=int, default=1080)
    psc.add_argument("--spp", type=int, default=96)
    psc.add_argument("--duration", type=float, default=4.0)
    psc.add_argument("--fps", type=float, default=30.0)
    psc.add_argument("--zoom-end", type=float, default=1.07)
    psc.add_argument("--pan-dir", default="push_in", choices=["push_in", "pull_out", "drift_left", "drift_right"])
    psc.add_argument("--photo", type=Path, default=None)
    psc.add_argument("--workers", type=int, default=None)
    psc.add_argument("--time", type=float, default=0.0)
    psc.add_argument("--bin", type=Path, default=None)
    psc.add_argument("--allow-local-smoke", action="store_true")

    pa = sub.add_parser("animate")
    pa.add_argument("--scene", type=Path, required=True)
    pa.add_argument("--photo", type=Path, default=None)
    pa.add_argument("--out", type=Path, default=None)
    pa.add_argument("--start", type=float, required=True)
    pa.add_argument("--end", type=float, required=True)
    pa.add_argument("--fps", type=float, default=24.0)
    pa.add_argument("--width", type=int, default=1280)
    pa.add_argument("--height", type=int, default=720)
    pa.add_argument("--spp", type=int, default=48)
    pa.add_argument("--shutter", type=float, default=0.5)
    pa.add_argument("--slices", type=int, default=8)
    pa.add_argument("--camera", type=Path, default=None)
    pa.add_argument("--workers", type=int, default=None)
    pa.add_argument("--frame-start", type=int, default=None)
    pa.add_argument("--frame-end", type=int, default=None)
    pa.add_argument("--frames-dir", type=Path, default=None)
    pa.add_argument("--bin", type=Path, default=None)
    pa.add_argument("--allow-local-smoke", action="store_true")

    pst = sub.add_parser("stitch")
    pst.add_argument("--frames-dir", type=Path, required=True)
    pst.add_argument("--out", type=Path, required=True)
    pst.add_argument("--fps", type=float, default=24.0)
    pst.add_argument("--crf", type=int, default=14)

    ns = ap.parse_args(argv)
    if ns.cmd == "probe":
        rep = probe()
        print(json.dumps(rep, indent=2))
        return 0 if rep["ok"] else 1
    if ns.cmd == "build":
        out = build_studio(ns.out_bin, opt=ns.opt)
        print(json.dumps({"ok": True, "binary": str(out)}))
        return 0
    if ns.cmd == "preflight-glb":
        rep = preflight_glb_for_prisma(ns.glb)
        print(json.dumps(rep, indent=2))
        return 0 if rep["ok"] else 2
    if ns.cmd == "validate":
        rep = validate_recipe(ns.recipe)
        print(json.dumps(rep, indent=2))
        return 0 if rep["ok"] else 2
    if ns.cmd == "scaffold":
        rep = scaffold_prisma_beat(ns.episode, ns.beat, mode=ns.mode, spp=ns.spp, glb=ns.glb)
        print(json.dumps(rep, indent=2))
        return 0
    if ns.cmd == "render":
        rep = render_prisma_shot(
            ns.scene, ns.out, width=ns.width, height=ns.height, spp=ns.spp,
            photo=ns.photo, workers=ns.workers, time_s=ns.time, bin_path=ns.bin,
            allow_local_smoke=ns.allow_local_smoke,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if ns.cmd == "still-to-clip":
        if ns.png is not None:
            rep = still_to_motion_clip(
                ns.png, ns.out, width=ns.width, height=ns.height, duration_sec=ns.duration,
                fps=ns.fps, zoom_end=ns.zoom_end, pan_dir=ns.pan_dir,
            )
        elif ns.scene is not None:
            rep = render_still_parallax_clip(
                ns.scene, ns.out, out_png=ns.out_png, width=ns.width, height=ns.height,
                spp=ns.spp, duration_sec=ns.duration, fps=ns.fps, photo=ns.photo,
                workers=ns.workers, time_s=ns.time, zoom_end=ns.zoom_end, pan_dir=ns.pan_dir,
                bin_path=ns.bin, allow_local_smoke=ns.allow_local_smoke,
            )
        else:
            raise ValueError("still-to-clip requires either --scene or --png")
        print(json.dumps(rep, indent=2))
        return 0
    if ns.cmd == "animate":
        rep = animate_prisma_shot(
            ns.scene, ns.photo, ns.out, start=ns.start, end=ns.end, fps=ns.fps,
            width=ns.width, height=ns.height, spp=ns.spp, shutter=ns.shutter, slices=ns.slices,
            camera=ns.camera, workers=ns.workers, frame_start=ns.frame_start, frame_end=ns.frame_end,
            frames_dir=ns.frames_dir, bin_path=ns.bin, allow_local_smoke=ns.allow_local_smoke,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if ns.cmd == "stitch":
        n = encode_frames_bt709(ns.frames_dir, ns.out, ns.fps, crf=ns.crf)
        print(json.dumps({"ok": True, "out": str(ns.out), "frames": n, "fps": ns.fps}))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
