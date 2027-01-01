#!/usr/bin/env python3
"""Reusable Zero-Blender Three.js r187 WebGL2 Fast Renderer for Google Colab Tesla T4.

Verified benchmark (2026-12-30, `ct_heart_threejs_5s_proof.mp4`):
  - 150 native 1080x1920 @ 30fps frames in 19.87s (132 ms/frame) on Tesla T4 EGL
  - 17x faster than Blender Cycles OptiX (334.8s), ~440x faster than CPU-OIDN (~2.5 hr)
  - ZERO Blender, ZERO temp PNG disk bloat (JPEG image2pipe straight into ffmpeg stdin)
  - Real HarfBuzz Devanagari shaping via Chromium + `fonts-noto-core` (never Termux libass)

Usage (inside Colab VM):
  python3 cloud/colab_threejs_runner.py --html /content/ct_web/scene.html \
    --web-dir /content/ct_web --audio /content/audio.m4a \
    --out /content/out.mp4 --frames 150 --fps 30 --audio-preset zack_dry_explainer

Local/CI dry-run probe:
  python3 cloud/colab_threejs_runner.py --print-setup
"""

from __future__ import annotations

import argparse
import base64
import functools
import hashlib
import http.server
import json
import os
import socketserver
import subprocess
import sys
import threading
import time
from pathlib import Path

NVIDIA_EGL_VENDOR_PATH = Path("/usr/share/glvnd/egl_vendor.d/10_nvidia.json")
NVIDIA_EGL_LIB = "/usr/lib64-nvidia/libEGL_nvidia.so.0"
REQUIRED_APT_LIBS = (
    "libatk1.0-0",
    "libatk-bridge2.0-0",
    "libcups2",
    "libdrm2",
    "libxkbcommon0",
    "libxcomposite1",
    "libxdamage1",
    "libxfixes3",
    "libxrandr2",
    "libgbm1",
    "libpango-1.0-0",
    "libcairo2",
    "libnspr4",
    "libnss3",
    "fonts-noto-core",
)
AUDIO_PRESETS = {
    "zack_dry_explainer": (
        "aresample=48000,highpass=f=85,acompressor=threshold=-18dB:ratio=2.4:attack=5:release=60,"
        "loudnorm=I=-14.2:LRA=2.1:TP=-1.5,"
        "aresample=192000,alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,aresample=48000"
    ),
    "imax_cinematic": (
        "aresample=48000,loudnorm=I=-14.2:LRA=5.2:TP=-1.5,"
        "aresample=192000,alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,aresample=48000"
    ),
    "dark_glass": (
        "aresample=48000,loudnorm=I=-14.2:LRA=4.2:TP=-1.5,"
        "aresample=192000,alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,aresample=48000"
    ),
    "standard": (
        "aresample=48000,loudnorm=I=-14.2:LRA=4.0:TP=-1.5,"
        "aresample=192000,alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,aresample=48000"
    ),
    "copy_master": (
        "aresample=192000,alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,aresample=48000"
    ),
    "auto": "",
}


def resolve_audio_filter(audio_preset: str, audio_path: Path | None, video_dur_sec: float) -> tuple[str, str]:
    """Pick audio filter chain with exact apad=whole_dur (ZERO -shortest!)."""
    chosen = audio_preset
    if chosen == "auto":
        name_l = (audio_path.name.lower() if audio_path else "")
        chosen = "copy_master" if "master_v9" in name_l else "zack_dry_explainer"
    base_af = AUDIO_PRESETS.get(chosen) or AUDIO_PRESETS["zack_dry_explainer"]
    af = f"{base_af},apad=whole_dur={max(0.1, video_dur_sec):.4f}"
    return chosen, af


def _probe_stream_duration(media_path: Path, stream_sel: str = "v:0") -> float:
    try:
        out = subprocess.check_output(
            [
                "ffprobe", "-v", "error",
                "-select_streams", stream_sel,
                "-show_entries", "stream=duration",
                "-of", "default=nw=1:nk=1",
                str(media_path),
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        return float(out) if out and out != "N/A" else 0.0
    except Exception:
        return 0.0


def _verify_post_aac_tp(mp4_path: Path, max_tp_db: float = -1.0) -> float:
    """Measure final encoded AAC true-peak via ebur128=peak=true (reusing color_conform_v9 when importable)."""
    try:
        pipe_dir = str(Path(__file__).resolve().parent.parent / "pipeline")
        if pipe_dir not in sys.path:
            sys.path.insert(0, pipe_dir)
        from color_conform_v9 import verify_post_aac_tp as _cc_tp  # type: ignore

        return float(_cc_tp(mp4_path, max_tp_db=max_tp_db))
    except ImportError:
        import re

        proc = subprocess.run(
            ["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4_path), "-af", "ebur128=peak=true", "-f", "null", "-"],
            capture_output=True,
            text=True,
            check=True,
        )
        matches = re.findall(r"Peak:\s*(-?[0-9.]+)\s*dBFS", proc.stderr)
        tp = float(matches[-1]) if matches else -99.0
        if tp > max_tp_db:
            raise RuntimeError(f"POST_AAC_TP_FAIL: {mp4_path.name} Peak {tp:.2f} dBFS > {max_tp_db:.2f} dBTP") from None
        return tp


def _read_json_if_file(path: Path | None) -> dict[str, object] | None:
    if path is None or not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else None
    except Exception:
        return None


def build_runtime_payload(
    *,
    episode_dir: Path | None = None,
    enable_v103: bool = False,
    cinema_spec_path: Path | None = None,
    beat_grid_path: Path | None = None,
    vo_rig_path: Path | None = None,
    plate_lighting_path: Path | None = None,
    runtime_payload_path: Path | None = None,
    width: int = 1080,
    height: int = 1920,
    fps: int = 30,
    seed: int = 1337,
) -> dict[str, object]:
    """Assemble canonical `window.__V9_RUNTIME_PAYLOAD__` (`runtime_payload.v1`) from CLI flags or episode dir."""
    if runtime_payload_path is not None:
        loaded = _read_json_if_file(runtime_payload_path)
        if loaded is None:
            raise ValueError(f"--runtime-payload missing or invalid JSON object: {runtime_payload_path}")
        base = dict(loaded)
        base.setdefault("schemaVersion", "runtime_payload.v1")
        base.setdefault("deterministicSeed", int(seed))
        base.setdefault("fps", int(fps))
        base.setdefault("width", int(width))
        base.setdefault("height", int(height))
        if enable_v103:
            base["enableV103"] = True
        return base

    cinema_spec = _read_json_if_file(cinema_spec_path)
    beat_grid = _read_json_if_file(beat_grid_path)
    vo_rig = _read_json_if_file(vo_rig_path)
    plate_lighting = _read_json_if_file(plate_lighting_path)
    ep_id = episode_dir.name if episode_dir is not None else ""

    if episode_dir is not None and episode_dir.is_dir():
        if cinema_spec is None:
            sp = _read_json_if_file(episode_dir / "plan" / "shot_plan.json")
            if sp:
                if isinstance(sp.get("cinemaSpec"), dict):
                    cinema_spec = dict(sp["cinemaSpec"])
                elif isinstance(sp.get("shots"), list) and sp["shots"] and isinstance(sp["shots"][0], dict) and isinstance(sp["shots"][0].get("cinemaSpec"), dict):
                    cinema_spec = dict(sp["shots"][0]["cinemaSpec"])
        if cinema_spec is None:
            bh = _read_json_if_file(episode_dir / "plan" / "brain_handoff.v1.json")
            if bh:
                ep_id = str(bh.get("episodeId") or ep_id)
                mp = bh.get("mindPlan")
                if isinstance(mp, dict) and isinstance(mp.get("cinemaSpec"), dict):
                    cinema_spec = dict(mp["cinemaSpec"])
        if beat_grid is None:
            beat_grid = _read_json_if_file(episode_dir / "plan" / "beat_grid.json")
        if vo_rig is None:
            vo_rig = _read_json_if_file(episode_dir / "audio" / "vo_rig_track.json")
        if plate_lighting is None:
            direct_pl = episode_dir / "assets_depth" / "plate_lighting.json"
            if direct_pl.is_file():
                plate_lighting = _read_json_if_file(direct_pl)
            elif (episode_dir / "assets_depth").is_dir():
                cands = sorted((episode_dir / "assets_depth").glob("*_plate_lighting.json"))
                if cands:
                    plate_lighting = _read_json_if_file(cands[0])

    # Keep payload compact while preserving full stress/rms frames for deterministic impulse sampling
    vo_out: dict[str, object] | None = None
    if vo_rig is not None:
        raw_frames = vo_rig.get("frames") if isinstance(vo_rig.get("frames"), list) else []
        vo_out = {
            "fps": vo_rig.get("fps", fps),
            "voSha256": str(vo_rig.get("voSha256", "")),
            "framesCount": len(raw_frames),
            "frames": raw_frames,
        }

    return {
        "schemaVersion": "runtime_payload.v1",
        "episodeId": ep_id,
        "enableV103": bool(enable_v103 or (cinema_spec is not None and bool(cinema_spec.get("enableV103")))),
        "deterministicSeed": int(seed),
        "fps": int(fps),
        "width": int(width),
        "height": int(height),
        "cinemaSpec": cinema_spec,
        "plateLighting": plate_lighting,
        "beatGrid": beat_grid,
        "voRig": vo_out,
    }


def build_ffmpeg_video_args(fps: int, *, crf: int = 18, preset: str = "fast") -> list[str]:
    """FFmpeg 9.x safe CFR + Rec.709 tv SAR 1:1 + explicit x264 VUI flags (no deprecated frame-sync or tail truncation)."""
    return [
        "-fps_mode", "cfr",
        "-r", str(fps),
        "-vf", "setsar=1,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv",
        "-c:v", "libx264", "-preset", preset, "-crf", str(crf),
        "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
        "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off",
        "-movflags", "+faststart",
    ]


def _check_stage_audit(
    page: object,
    *,
    allow_plate_only: bool = False,
    allow_2d_ui: bool = False,
) -> dict[str, object] | None:
    """Enforce hard Frame-0 window.__STAGE_AUDIT__() gate before burning GPU frames."""
    audit_res = page.evaluate(  # type: ignore[attr-defined]
        "() => (typeof window.__STAGE_AUDIT__ === 'function' ? window.__STAGE_AUDIT__() : null)"
    )
    if not isinstance(audit_res, dict):
        return None
    if audit_res.get("ok") is False:
        raise RuntimeError(f"STAGE_AUDIT_FAIL: {audit_res}")
    for key in ("boxedHudViolations", "capsuleViolations", "ctBlobViolations", "flatDepthViolations"):
        if int(audit_res.get(key, 0) or 0) > 0:
            raise RuntimeError(f"STAGE_AUDIT_FAIL ({key}={audit_res.get(key)}): {audit_res}")
    if audit_res.get("v103Active") is True:
        if int(audit_res.get("subRtSamples", 0) or 0) != 0:
            raise RuntimeError(f"STAGE_AUDIT_FAIL (subRtSamples!=0): {audit_res}")
        if str(audit_res.get("rendererToneMapping", "NoToneMapping")) != "NoToneMapping":
            raise RuntimeError(f"STAGE_AUDIT_FAIL (double tonemap risk): {audit_res}")
        if not allow_plate_only and not allow_2d_ui:
            dc = int(audit_res.get("drawCalls", 0) or 0)
            if 0 < dc <= 1:
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (FAKE_FULLSCREEN_QUAD drawCalls={dc} — single-quad static plate blocked, L121): {audit_res}"
                )
            pb = audit_res.get("payloadBound")
            if isinstance(pb, dict) and not any(bool(v) for v in pb.values()):
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (UNBOUND_RUNTIME_PAYLOAD — scratch scene bypassed stage_engine payload, L121): {audit_res}"
                )
            if audit_res.get("filmGradeActive") is False:
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (FILM_GRADE_STACK_INACTIVE — FilmGradeStack required for v10.7, L122): {audit_res}"
                )
            if "hero3dTriangles" in audit_res and int(audit_res.get("hero3dTriangles", 0) or 0) < 2500:
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (DUST_OVER_JPG_TRIANGLES={audit_res.get('hero3dTriangles')}<2500, L122): {audit_res}"
                )
            if "hero3dScreenCoveragePct" in audit_res and float(audit_res.get("hero3dScreenCoveragePct", 0.0) or 0.0) < 18.0:
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (LOW_3D_COVERAGE={audit_res.get('hero3dScreenCoveragePct')}<18.0, L122): {audit_res}"
                )
            if "active3dMotionEntities" in audit_res and int(audit_res.get("active3dMotionEntities", 0) or 0) < 1:
                raise RuntimeError(
                    f"STAGE_AUDIT_FAIL (ZERO_ACTIVE_3D_MOTION_ENTITIES, L122): {audit_res}"
                )
            if audit_res.get("fakePlateFlags"):
                raise RuntimeError(f"STAGE_AUDIT_FAIL (FAKE_STATIC_PLATE_FLAGS={audit_res.get('fakePlateFlags')}): {audit_res}")
    return audit_res


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _verify_render_ticket_if_needed(
    mode: str,
    ticket_path: Path | None,
    episode_dir: Path | None,
    allow_unticketed: bool,
) -> None:
    if mode != "anim":
        return
    if allow_unticketed:
        print("WARN: --allow-unticketed override active (R&D only; never ship un-ticketed production MP4s).", flush=True)
        return
    if ticket_path is None or episode_dir is None:
        print(
            "EXIT_42_NO_TICKET: --mode anim requires --ticket <render_ticket.json> and --episode-dir <dir> "
            "(or explicit --allow-unticketed for R&D smoke tests).",
            file=sys.stderr,
        )
        raise SystemExit(42)
    repo_pipeline = Path(__file__).resolve().parent.parent / "pipeline"
    if str(repo_pipeline) not in sys.path:
        sys.path.insert(0, str(repo_pipeline))
    from ticket_mint import verify_ticket  # type: ignore

    verify_ticket(ticket_path, episode_dir)


def ensure_nvidia_egl_icd() -> None:
    """Unlock NVIDIA Tesla T4 hardware EGL inside Colab headless Chromium."""
    if not Path(NVIDIA_EGL_LIB).is_file():
        raise RuntimeError(f"NVIDIA EGL library missing at {NVIDIA_EGL_LIB}; verify GPU runtime.")
    NVIDIA_EGL_VENDOR_PATH.parent.mkdir(parents=True, exist_ok=True)
    NVIDIA_EGL_VENDOR_PATH.write_text(
        json.dumps({"file_format_version": "1.0.0", "ICD": {"library_path": NVIDIA_EGL_LIB}}),
        encoding="utf-8",
    )
    os.environ["__EGL_VENDOR_LIBRARY_FILENAMES"] = str(NVIDIA_EGL_VENDOR_PATH)


def install_colab_chromium_deps() -> None:
    """Install Playwright Chromium + all required shared libs & Noto Devanagari (fail-fast)."""
    subprocess.run(["python3", "-m", "pip", "install", "-q", "playwright"], check=True)
    subprocess.run(["python3", "-m", "playwright", "install", "chromium"], check=True)
    subprocess.run(["apt-get", "-qq", "update"], check=True)
    base_cmd = ["apt-get", "-qq", "install", "-y", *REQUIRED_APT_LIBS]
    # Ubuntu 24.04 uses libasound2t64 while 22.04 uses libasound2
    res = subprocess.run([*base_cmd, "libasound2t64"])
    if res.returncode != 0:
        subprocess.run([*base_cmd, "libasound2"], check=True)
    subprocess.run(["fc-cache", "-f"], check=True)


def assert_hardware_gpu(renderer_str: str, allow_software: bool = False) -> None:
    """Fail loudly if headless Chromium silently fell back to CPU SwiftShader."""
    low = (renderer_str or "").lower()
    is_hw = ("nvidia" in low) or ("tesla" in low) or ("geforce" in low) or ("a100" in low) or ("l4" in low)
    if not is_hw and not allow_software:
        raise RuntimeError(
            f"Expected NVIDIA hardware WebGL2 GPU, got '{renderer_str}'. "
            "Check /usr/share/glvnd/egl_vendor.d/10_nvidia.json or pass --allow-software."
        )


def render_threejs_scene(
    *,
    html_name: str,
    web_dir: Path,
    out_path: Path,
    audio_path: Path | None = None,
    width: int = 1080,
    height: int = 1920,
    frames: int = 150,
    fps: int = 30,
    mode: str = "anim",
    still_frame: int = 0,
    stills_csv: str = "",
    capture: str = "canvas",
    audio_preset: str = "zack_dry_explainer",
    allow_software: bool = False,
    port: int = 8765,
    segment_frames: int = 0,
    resume_from_segment: int = 0,
    segments_dir: Path | None = None,
    runtime_payload: dict[str, object] | None = None,
    allow_plate_only: bool = False,
    allow_2d_ui: bool = False,
) -> dict[str, object]:
    if not allow_software:
        ensure_nvidia_egl_icd()

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(web_dir))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    from playwright.sync_api import sync_playwright  # type: ignore

    t0 = time.time()
    renderer_str = ""
    render_sec = 0.0
    stage_audit: dict[str, object] | None = None
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--use-gl=angle",
                    "--use-angle=gl-egl",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
            page.on("console", lambda m: print("CON:", m.type, m.text, flush=True) if m.type == "error" else None)
            page.on("pageerror", lambda e: print("PAGEERR:", e, flush=True))
            if runtime_payload is not None:
                payload_json = json.dumps(runtime_payload, ensure_ascii=False)
                seed_int = int(runtime_payload.get("deterministicSeed", 1337) or 1337) & 0xFFFFFFFF
                page.add_init_script(
                    f"""
                    window.__V9_RUNTIME_PAYLOAD__ = {payload_json};
                    (() => {{
                      let s = {seed_int} >>> 0 || 1;
                      Math.random = function() {{
                        s = (s + 0x6D2B79F5) >>> 0;
                        let t = Math.imul(s ^ (s >>> 15), 1 | s);
                        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                      }};
                    }})();
                    """
                )
            page.goto(f"http://127.0.0.1:{port}/{html_name}", wait_until="domcontentloaded", timeout=60000)
            page.wait_for_function("() => window.__READY__ === true || Boolean(window.__ERR__)", timeout=60000)
            err = page.evaluate("() => window.__ERR__ || null")
            if err:
                raise RuntimeError(f"Three.js scene error: {err}")

            renderer_str = str(page.evaluate("() => window.__GL_INFO__ || ''"))
            print(f"WEBGL_RENDERER: {renderer_str}", flush=True)
            assert_hardware_gpu(renderer_str, allow_software=allow_software)

            if mode == "still":
                t_ren = time.time()
                out_path.parent.mkdir(parents=True, exist_ok=True)
                if capture == "screenshot":
                    page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", still_frame)
                    page.screenshot(path=str(out_path), type="jpeg", quality=92)
                else:
                    data_url = page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", still_frame)
                    out_path.write_bytes(base64.b64decode(data_url.split(",", 1)[1]))
                render_sec = time.time() - t_ren
                browser.close()
            elif mode == "stills-multi":
                t_ren = time.time()
                stills_dir = out_path.parent
                stills_dir.mkdir(parents=True, exist_ok=True)
                idxs = [int(x.strip()) for x in stills_csv.split(",") if x.strip()]
                saved: list[Path] = []
                for idx in idxs:
                    sp = stills_dir / f"f{idx:04d}.jpg"
                    if capture == "screenshot":
                        page.evaluate("(i) => window.__RENDER_FRAME__(i)", idx)
                        page.screenshot(path=str(sp), type="jpeg", quality=92)
                    else:
                        data_url = page.evaluate("(i) => window.__RENDER_FRAME__(i)", idx)
                        sp.write_bytes(base64.b64decode(data_url.split(",", 1)[1]))
                    saved.append(sp)
                    print(f"STILL {sp.name} saved", flush=True)
                if saved:
                    ins: list[str] = []
                    use = saved[:8]
                    for sp in use:
                        ins += ["-i", str(sp)]
                    fc = "".join(f"[{i}:v]scale=360:640[v{i}];" for i in range(len(use)))
                    if len(use) >= 8:
                        fc += "[v0][v1][v2][v3]hstack=4[r0];[v4][v5][v6][v7]hstack=4[r1];[r0][r1]vstack=2[out]"
                    else:
                        fc += "".join(f"[v{i}]" for i in range(len(use))) + f"hstack={len(use)}[out]"
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex", fc, "-map", "[out]", "-q:v", "3", str(out_path)],
                        check=True,
                    )
                render_sec = time.time() - t_ren
                browser.close()
            elif segment_frames > 0:
                seg_root = segments_dir or (out_path.parent / f"{out_path.stem}_segments")
                seg_root.mkdir(parents=True, exist_ok=True)
                total_segs = (frames + segment_frames - 1) // segment_frames
                manifest: list[dict[str, object]] = []
                t_ren = time.time()
                for seg_idx in range(total_segs):
                    f0 = seg_idx * segment_frames
                    f1 = min(frames, f0 + segment_frames)
                    seg_mp4 = seg_root / f"seg_{seg_idx:03d}.mp4"
                    if seg_idx < resume_from_segment and seg_mp4.is_file() and seg_mp4.stat().st_size > 1024:
                        print(f"SEGMENT {seg_idx + 1}/{total_segs} RESUMED ({seg_mp4.name})", flush=True)
                        manifest.append({"segment": seg_idx, "file": seg_mp4.name, "sha256": _sha256_file(seg_mp4)})
                        continue
                    seg_cmd = [
                        "ffmpeg", "-y", "-v", "error",
                        "-f", "image2pipe", "-vcodec", "mjpeg", "-r", str(fps), "-i", "-",
                        *build_ffmpeg_video_args(fps, crf=14, preset="fast"),
                        str(seg_mp4),
                    ]
                    ff = subprocess.Popen(seg_cmd, stdin=subprocess.PIPE)
                    assert ff.stdin is not None
                    for i in range(f0, f1):
                        if capture == "screenshot":
                            page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", i)
                            if seg_idx == 0 and i == f0:
                                stage_audit = _check_stage_audit(page, allow_plate_only=allow_plate_only, allow_2d_ui=allow_2d_ui)
                            ff.stdin.write(page.screenshot(type="jpeg", quality=94))
                        else:
                            data_url = page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", i)
                            if seg_idx == 0 and i == f0:
                                stage_audit = _check_stage_audit(page, allow_plate_only=allow_plate_only, allow_2d_ui=allow_2d_ui)
                            ff.stdin.write(base64.b64decode(data_url.split(",", 1)[1]))
                    ff.stdin.close()
                    rc = ff.wait()
                    if rc != 0:
                        raise RuntimeError(f"ffmpeg segment {seg_idx} exited with code {rc}")
                    sh = _sha256_file(seg_mp4)
                    manifest.append({"segment": seg_idx, "file": seg_mp4.name, "frames": f1 - f0, "sha256": sh})
                    (seg_root / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
                    print(f"SEGMENT {seg_idx + 1}/{total_segs} DONE ({seg_mp4.name}, sha256={sh[:12]})", flush=True)
                concat_txt = seg_root / "concat.txt"
                concat_txt.write_text("".join(f"file '{seg_root / m['file']}'\n" for m in manifest), encoding="utf-8")
                out_path.parent.mkdir(parents=True, exist_ok=True)
                v_dur = frames / float(max(1, fps))
                mux_cmd = ["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(concat_txt)]
                if audio_path and audio_path.is_file():
                    _, af = resolve_audio_filter(audio_preset, audio_path, v_dur)
                    mux_cmd += [
                        "-i", str(audio_path), "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                        "-af", af, "-t", f"{v_dur:.4f}",
                    ]
                else:
                    mux_cmd += ["-c:v", "copy"]
                mux_cmd += ["-movflags", "+faststart", str(out_path)]
                subprocess.run(mux_cmd, check=True)
                render_sec = time.time() - t_ren
                browser.close()
            else:
                out_path.parent.mkdir(parents=True, exist_ok=True)
                v_dur = frames / float(max(1, fps))
                ff_cmd = [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "image2pipe", "-vcodec", "mjpeg", "-r", str(fps), "-i", "-",
                ]
                if audio_path and audio_path.is_file():
                    _, af = resolve_audio_filter(audio_preset, audio_path, v_dur)
                    ff_cmd += [
                        "-i", str(audio_path),
                        "-map", "0:v", "-map", "1:a",
                        "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                        "-af", af, "-t", f"{v_dur:.4f}",
                    ]
                ff_cmd += [
                    *build_ffmpeg_video_args(fps, crf=18, preset="fast"),
                    str(out_path),
                ]
                ff = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE)
                assert ff.stdin is not None
                t_ren = time.time()
                for i in range(frames):
                    if capture == "screenshot":
                        page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", i)
                        if i == 0:
                            stage_audit = _check_stage_audit(page, allow_plate_only=allow_plate_only, allow_2d_ui=allow_2d_ui)
                        ff.stdin.write(page.screenshot(type="jpeg", quality=92))
                    else:
                        data_url = page.evaluate("(idx) => window.__RENDER_FRAME__(idx)", i)
                        if i == 0:
                            stage_audit = _check_stage_audit(page, allow_plate_only=allow_plate_only, allow_2d_ui=allow_2d_ui)
                        ff.stdin.write(base64.b64decode(data_url.split(",", 1)[1]))
                    if i == 0 or (i + 1) % 30 == 0 or (i + 1) == frames:
                        el = time.time() - t_ren
                        print(f"FRAME {i + 1}/{frames} elapsed={el:.2f}s ({(el / (i + 1)) * 1000:.0f} ms/f)", flush=True)
                ff.stdin.close()
                rc = ff.wait()
                render_sec = time.time() - t_ren
                browser.close()
                if rc != 0:
                    raise RuntimeError(f"ffmpeg exited with code {rc}")
    finally:
        httpd.shutdown()

    post_aac_tp_db: float | None = None
    av_drift_ms: float | None = None
    if mode == "anim" and audio_path and audio_path.is_file() and out_path.is_file():
        post_aac_tp_db = round(_verify_post_aac_tp(out_path, max_tp_db=-1.0), 2)
        out_v = _probe_stream_duration(out_path, "v:0")
        out_a = _probe_stream_duration(out_path, "a:0")
        if out_v > 0.0 and out_a > 0.0:
            drift_s = abs(out_v - out_a)
            av_drift_ms = round(drift_s * 1000.0, 1)
            if drift_s > 0.05:
                raise RuntimeError(f"AV_SYNC_DRIFT_FAIL: |v={out_v:.3f}s - a={out_a:.3f}s| = {drift_s:.3f}s > 0.05s")

    return {
        "ok": out_path.is_file() and out_path.stat().st_size > 1024,
        "out": str(out_path),
        "bytes": out_path.stat().st_size if out_path.is_file() else 0,
        "webglRenderer": renderer_str,
        "mode": mode,
        "frames": 1 if mode == "still" else frames,
        "renderSec": round(render_sec, 2),
        "totalSec": round(time.time() - t0, 2),
        "msPerFrame": round((render_sec / max(1, 1 if mode == "still" else frames)) * 1000, 1),
        "postAacTruePeakDb": post_aac_tp_db,
        "avDriftMs": av_drift_ms,
        "stageAudit": stage_audit,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Zero-Blender Three.js r187 WebGL2 renderer for Colab Tesla T4.")
    ap.add_argument("--print-setup", action="store_true", help="Print required EGL ICD & apt libs JSON and exit.")
    ap.add_argument("--install-deps", action="store_true", help="Install Playwright Chromium + 14 apt libs + Noto Devanagari.")
    ap.add_argument("--html", default="scene.html")
    ap.add_argument("--web-dir", type=Path, default=Path("/content/ct_web"))
    ap.add_argument("--audio", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=Path("/content/out.mp4"))
    ap.add_argument("--width", type=int, default=1080)
    ap.add_argument("--height", type=int, default=1920)
    ap.add_argument("--frames", type=int, default=150)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--mode", choices=("still", "stills-multi", "anim"), default="anim")
    ap.add_argument("--still-frame", type=int, default=0)
    ap.add_argument("--stills", default="", help="Comma-separated frame indices for --mode stills-multi.")
    ap.add_argument("--capture", choices=("canvas", "screenshot"), default="canvas", help="Use 'screenshot' to composite DOM HarfBuzz Devanagari + Canvas2D + WebGL2 alpha.")
    ap.add_argument("--audio-preset", choices=tuple(AUDIO_PRESETS.keys()), default="zack_dry_explainer")
    ap.add_argument("--ticket", type=Path, default=None, help="v10 HMAC render_ticket.json (required for --mode anim unless --allow-unticketed).")
    ap.add_argument("--episode-dir", type=Path, default=None, help="Episode root directory matching render_ticket.json.")
    ap.add_argument("--allow-unticketed", action="store_true", help="Explicit R&D bypass for un-ticketed smoke tests.")
    ap.add_argument("--segment-frames", type=int, default=0, help="If >0 (e.g. 150), render resumable 5s segments with SHA-256 manifest.")
    ap.add_argument("--resume-from-segment", type=int, default=0)
    ap.add_argument("--segments-dir", type=Path, default=None)
    ap.add_argument("--enable-v103", action="store_true", help="Enable v10.3 cinema pipeline in window.__V9_RUNTIME_PAYLOAD__.")
    ap.add_argument("--cinema-spec", type=Path, default=None)
    ap.add_argument("--beat-grid", type=Path, default=None)
    ap.add_argument("--vo-rig", type=Path, default=None)
    ap.add_argument("--plate-lighting", type=Path, default=None)
    ap.add_argument("--runtime-payload", type=Path, default=None)
    ap.add_argument("--seed", type=int, default=1337, help="Deterministic mulberry32 Math.random seed injected into Chromium.")
    ap.add_argument("--allow-plate-only", action="store_true", help="Explicit R&D bypass for single-quad plate tests (L121).")
    ap.add_argument("--allow-2d-ui", action="store_true", help="Explicit bypass for pure 2D Liquid Glass / SaaS UI reels (L122).")
    ap.add_argument("--allow-software", action="store_true")
    args = ap.parse_args(argv)

    if args.print_setup:
        print(json.dumps({
            "eglVendorPath": str(NVIDIA_EGL_VENDOR_PATH),
            "eglLibrary": NVIDIA_EGL_LIB,
            "aptLibs": list(REQUIRED_APT_LIBS),
            "audioPresets": list(AUDIO_PRESETS.keys()),
            "ticketRequiredForAnim": True,
            "blenderUsed": False,
        }, indent=2))
        return 0

    if args.install_deps:
        install_colab_chromium_deps()
        if args.ticket is None and not (args.web_dir / args.html).is_file():
            print(json.dumps({"ok": True, "installedDeps": True, "renderSkipped": True}, indent=2))
            return 0

    _verify_render_ticket_if_needed(args.mode, args.ticket, args.episode_dir, args.allow_unticketed)

    runtime_payload = build_runtime_payload(
        episode_dir=args.episode_dir,
        enable_v103=args.enable_v103,
        cinema_spec_path=args.cinema_spec,
        beat_grid_path=args.beat_grid,
        vo_rig_path=args.vo_rig,
        plate_lighting_path=args.plate_lighting,
        runtime_payload_path=args.runtime_payload,
        width=args.width,
        height=args.height,
        fps=args.fps,
        seed=args.seed,
    )

    rep = render_threejs_scene(
        html_name=args.html,
        web_dir=args.web_dir,
        out_path=args.out,
        audio_path=args.audio,
        width=args.width,
        height=args.height,
        frames=args.frames,
        fps=args.fps,
        mode=args.mode,
        still_frame=args.still_frame,
        stills_csv=args.stills,
        capture=args.capture,
        audio_preset=args.audio_preset,
        allow_software=args.allow_software,
        segment_frames=args.segment_frames,
        resume_from_segment=args.resume_from_segment,
        segments_dir=args.segments_dir,
        runtime_payload=runtime_payload,
        allow_plate_only=args.allow_plate_only,
        allow_2d_ui=args.allow_2d_ui,
    )
    print(json.dumps(rep, indent=2), flush=True)
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
