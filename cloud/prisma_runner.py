#!/usr/bin/env python3
"""Apache-2.0 Prisma Render Studio CPU/Photoreal Runner for doc-engine-v9.

Strictly opt-in for 2-5s ultra-realistic hero/product/macro inserts (glass,
liquid Beer-Lambert absorption, brushed metal, porcelain, studio cyclorama).
Supports rectangular 16:9 (1920x1080) and 9:16 (1080x1920) via our local
backward-compatible rectangular patch in vendor/prisma_render/ (L055).

Subcommands:
  probe
  build [--out-bin <path>] [--opt -O3|-O2]
  preflight-glb <model.glb>
  render --scene <scene.json> --out <frame.png|frame.exr> [--width 1920] [--height 1080] [--spp 64] [--photo <photo.json>]
  animate --scene <scene.json> --photo <photo.json> --out <shot.mp4> --start 0 --end 2 --fps 24 [--width 1280] [--height 720] [--spp 48]
"""

from __future__ import annotations

import argparse
import ctypes.util
import json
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


def _check_scene_import(scene_path: Path) -> None:
    doc = json.loads(scene_path.read_text(encoding="utf-8"))
    imp = doc.get("import")
    if isinstance(imp, str) and imp.lower().endswith(".glb"):
        imp_path = (scene_path.parent / imp).resolve()
        if not imp_path.is_file():
            imp_path = Path(imp).resolve()
        pf = preflight_glb_for_prisma(imp_path)
        if not pf["ok"]:
            raise RuntimeError(f"GLB incompatible with Prisma: {'; '.join(pf['blockers'])}")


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
    _check_scene_import(scene)
    binary = (bin_path or _default_bin_path()).resolve()
    if not binary.is_file():
        binary = build_studio(binary, opt="-O2" if _is_termux_phone() else "-O3")
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(f"Prisma refuses to overwrite existing output: {out}")
    cmd = [
        sys.executable,
        str(CLI_PY),
        "render",
        str(scene),
        "--out",
        str(out),
        "--width",
        str(width),
        "--height",
        str(height),
        "--spp",
        str(spp),
        "--time",
        str(time_s),
    ]
    if photo is not None:
        cmd.extend(["--photo", str(photo)])
    if workers is not None:
        cmd.extend(["--workers", str(workers)])
    env = {**os.environ, "PRISMA_STUDIO_BIN": str(binary)}
    res = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Prisma render failed:\n{res.stdout}\n{res.stderr}".strip())
    return json.loads(res.stdout.strip().splitlines()[-1])


def encode_frames_bt709(frames_dir: Path, out_mp4: Path, fps: float) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found; cannot encode Prisma PNG sequence to MP4.")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg,
        "-y",
        "-v",
        "error",
        "-framerate",
        str(fps),
        "-i",
        str(frames_dir / "frame-%04d.png"),
        "-vf",
        "scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,setsar=1,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "14",
        "-pix_fmt",
        "yuv420p",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_range",
        "tv",
        "-x264-params",
        "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
        "-movflags",
        "+faststart",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True)


def animate_prisma_shot(
    scene: Path,
    photo: Path,
    out_mp4: Path,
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
    bin_path: Path | None = None,
    allow_local_smoke: bool = False,
) -> dict[str, Any]:
    est_frames = max(1, int((end - start) * fps))
    _guard_phone_budget(width, height, spp, est_frames, allow_local_smoke)
    _check_scene_import(scene)
    binary = (bin_path or _default_bin_path()).resolve()
    if not binary.is_file():
        binary = build_studio(binary, opt="-O2" if _is_termux_phone() else "-O3")
    with tempfile.TemporaryDirectory(prefix="prisma_anim_") as td:
        frames_dir = Path(td) / "frames"
        frames_dir.mkdir()
        cmd = [
            sys.executable,
            str(CLI_PY),
            "animate",
            str(scene),
            "--photo",
            str(photo),
            "--out",
            str(frames_dir),
            "--start",
            str(start),
            "--end",
            str(end),
            "--fps",
            str(fps),
            "--width",
            str(width),
            "--height",
            str(height),
            "--spp",
            str(spp),
            "--shutter",
            str(shutter),
            "--slices",
            str(slices),
        ]
        if camera is not None:
            cmd.extend(["--camera", str(camera)])
        if workers is not None:
            cmd.extend(["--workers", str(workers)])
        env = {**os.environ, "PRISMA_STUDIO_BIN": str(binary)}
        res = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Prisma animate failed:\n{res.stdout}\n{res.stderr}".strip())
        meta = json.loads(res.stdout.strip().splitlines()[-1])
        encode_frames_bt709(frames_dir, out_mp4, fps)
        meta["mp4"] = str(out_mp4)
        return meta


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="doc-engine-v9 Apache-2.0 Prisma Render Studio runner")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("probe")

    pb = sub.add_parser("build")
    pb.add_argument("--out-bin", type=Path, default=None)
    pb.add_argument("--opt", default="-O3", choices=["-O2", "-O3"])

    pg = sub.add_parser("preflight-glb")
    pg.add_argument("glb", type=Path)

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

    pa = sub.add_parser("animate")
    pa.add_argument("--scene", type=Path, required=True)
    pa.add_argument("--photo", type=Path, required=True)
    pa.add_argument("--out", type=Path, required=True)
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
    pa.add_argument("--bin", type=Path, default=None)
    pa.add_argument("--allow-local-smoke", action="store_true")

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
    if ns.cmd == "render":
        rep = render_prisma_shot(
            ns.scene,
            ns.out,
            width=ns.width,
            height=ns.height,
            spp=ns.spp,
            photo=ns.photo,
            workers=ns.workers,
            time_s=ns.time,
            bin_path=ns.bin,
            allow_local_smoke=ns.allow_local_smoke,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if ns.cmd == "animate":
        rep = animate_prisma_shot(
            ns.scene,
            ns.photo,
            ns.out,
            start=ns.start,
            end=ns.end,
            fps=ns.fps,
            width=ns.width,
            height=ns.height,
            spp=ns.spp,
            shutter=ns.shutter,
            slices=ns.slices,
            camera=ns.camera,
            workers=ns.workers,
            bin_path=ns.bin,
            allow_local_smoke=ns.allow_local_smoke,
        )
        print(json.dumps(rep, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
