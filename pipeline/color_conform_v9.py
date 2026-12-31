#!/usr/bin/env python3
"""V9 Master Video/Audio Color & Geometry Conform (`QA-COL-01`).

- Upscale `1920x1080` -> `2560x1440` (`lanczos`) to force YouTube VP9/AV1 transcode.
- Explicit `RGB -> Rec.709` limited range conversion + `noise=c0s=3:c0f=t+u:c1s=0:c2s=0:all_seed=42`
  temporal luma-only grain to crush 8-bit banding.
- Tag output bitstream explicitly (`-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv`).
- Pad audio 1 frame (`apad`) and hard-clamp `-t <exact_dur>` (NEVER use `-shortest`!).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from ffmpeg_grade_presets import resolve_grade_filter
from v9_common import LUTS_DIR


_SOXR_CACHE: bool | None = None


def _ffmpeg_has_soxr() -> bool:
    """Runtime-verify libsoxr works without SIGSEGV (Termux ARM64 compiles libsoxr but crashes at precision=28!)."""
    global _SOXR_CACHE
    if _SOXR_CACHE is not None:
        return _SOXR_CACHE
    try:
        r = subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-v", "error",
                "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono:d=0.05",
                "-af", "aresample=48000:resampler=soxr:precision=28",
                "-f", "null", "-",
            ],
            capture_output=True,
            timeout=5,
        )
        _SOXR_CACHE = r.returncode == 0
    except Exception:
        _SOXR_CACHE = False
    return _SOXR_CACHE


def verify_post_aac_tp(mp4_path: Path, max_tp_db: float = -1.0) -> float:
    """Measure final encoded AAC true-peak via ebur128=peak=true and fail if > max_tp_db."""
    import re

    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4_path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    matches = re.findall(r"Peak:\s*(-?[0-9.]+)\s*dBFS", proc.stderr)
    if not matches:
        return -99.0
    tp = float(matches[-1])
    if tp > max_tp_db:
        raise RuntimeError(f"POST_AAC_TP_FAIL: {mp4_path.name} Peak {tp:.2f} dBFS > {max_tp_db:.2f} dBTP")
    return tp


def ffmpeg_has_filter(filter_name: str) -> bool:
    try:
        out = subprocess.check_output(["ffmpeg", "-hide_banner", "-filters"], text=True, stderr=subprocess.STDOUT)
        return any(f" {filter_name} " in line for line in out.splitlines())
    except Exception:
        return False


def resolve_lut_path(lut_preset: str | None) -> Path | None:
    if not lut_preset:
        return None
    clean = str(lut_preset).strip().lower()
    if clean in {"none", "off", "disabled", ""}:
        return None
    cand = LUTS_DIR / (clean if clean.endswith(".cube") else f"{clean}.cube")
    return cand if cand.is_file() else None


def probe_video_stream(mp4_path: Path) -> dict[str, str | int | float]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,width,height,color_space,color_primaries,color_transfer,color_range,duration,pix_fmt",
        "-of",
        "json",
        str(mp4_path),
    ]
    data = json.loads(subprocess.check_output(cmd, text=True))
    streams = data.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})
    return {
        "width": int(v_stream.get("width", 0)),
        "height": int(v_stream.get("height", 0)),
        "pix_fmt": str(v_stream.get("pix_fmt", "")),
        "color_space": str(v_stream.get("color_space", "")),
        "color_primaries": str(v_stream.get("color_primaries", "")),
        "color_transfer": str(v_stream.get("color_transfer", "")),
        "color_range": str(v_stream.get("color_range", "")),
        "video_duration": float(v_stream.get("duration", 0.0)),
        "audio_duration": float(a_stream.get("duration", 0.0)),
    }


def _detect_input_color_params(raw_video: Path) -> tuple[str, str | None]:
    """Detect whether input video is already limited TV-range so we NEVER double-crush [16..235] -> [29..218]."""
    if not raw_video.is_file():
        return ("full", None)
    try:
        info = probe_video_stream(raw_video)
    except Exception:
        return ("tv", None)
    cr = str(info.get("color_range", "")).strip().lower()
    cs = str(info.get("color_space", "")).strip().lower()
    pf = str(info.get("pix_fmt", "")).strip().lower()
    if cr in {"pc", "jpeg", "full"}:
        in_range = "full"
    elif cr in {"tv", "mpeg", "limited"}:
        in_range = "tv"
    elif pf.startswith(("rgb", "bgr", "gbr", "yuvj")):
        in_range = "full"
    else:
        # Remotion H.264 `yuv420p` shards are already limited TV-range even when untagged!
        in_range = "tv"
    in_matrix: str | None = None
    if cs in {"bt470bg", "smpte170m", "bt601"}:
        in_matrix = "bt601"
    elif cs == "bt709":
        in_matrix = "bt709"
    return (in_range, in_matrix)


def build_conform_command(
    raw_video: Path,
    master_audio: Path,
    out_mp4: Path,
    exact_duration_sec: float,
    target_width: int = 2560,
    target_height: int = 1440,
    grain_strength: int = 3,
    crf: int = 17,
    preset: str = "medium",
    lut_cube: Path | None = None,
    grade_look: str | None = None,
    halation_opacity: float = 0.0,
    crt_scanlines: bool = False,
    use_libplacebo: bool = False,
    bit_depth: int = 8,
    already_grained: bool = False,
    grade_mode: str = "full",
) -> list[str]:
    pix_fmt = "yuv420p10le" if int(bit_depth) == 10 else "yuv420p"
    vf_steps: list[str] = []
    padded_w = ((target_width + 15) // 16) * 16
    crop_step = f"crop={target_width}:{target_height}:0:0" if padded_w != target_width else None
    in_range, in_matrix = _detect_input_color_params(raw_video)
    matrix_clause = f"in_color_matrix={in_matrix}:" if in_matrix else ""
    scale_tail = f"flags=lanczos:{matrix_clause}in_range={in_range}:out_color_matrix=bt709:out_range=tv"

    if use_libplacebo and ffmpeg_has_filter("libplacebo"):
        vf_steps.append(f"libplacebo=w={target_width}:h={target_height}:colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv")
        if crop_step:
            vf_steps.append(f"pad={padded_w}:{target_height}:0:0:color=black")
    elif crop_step:
        # Pad mod-16 BEFORE range/matrix conversion and crop AFTER final format=yuv420p so x86 AVX2 swscale never corrupts the 8px tail
        raw_info = {}
        try:
            raw_info = probe_video_stream(raw_video) if raw_video.is_file() else {}
        except Exception:
            raw_info = {}
        if raw_info.get("width") == target_width and raw_info.get("height") == target_height:
            vf_steps.append(f"pad={padded_w}:{target_height}:0:0:color=black")
            vf_steps.append(f"scale={padded_w}:{target_height}:{scale_tail}")
        else:
            vf_steps.append(f"scale={target_width}:{target_height}:flags=lanczos")
            vf_steps.append(f"pad={padded_w}:{target_height}:0:0:color=black")
            vf_steps.append(f"scale={padded_w}:{target_height}:{scale_tail}")
    else:
        vf_steps.append(f"scale={target_width}:{target_height}:{scale_tail}")

    if lut_cube is not None and lut_cube.is_file() and grade_mode != "skip":
        lut_escaped = lut_cube.resolve().as_posix().replace("'", "\\'")
        vf_steps.append(f"lut3d=file='{lut_escaped}':interp=tetrahedral")
    elif grade_mode != "skip":
        grade_vf = resolve_grade_filter(grade_look, subtle=(grade_mode == "subtle"))
        if grade_vf:
            vf_steps.append(grade_vf)

    if crt_scanlines:
        vf_steps.append("drawgrid=w=iw:h=4:t=1:c=black@0.12")

    eff_grain = 0 if already_grained else max(0, int(grain_strength))
    if eff_grain > 0:
        vf_steps.append(f"noise=c0s={eff_grain}:c0f=t+u:c1s=0:c2s=0:all_seed=42")
    vf_steps.append(f"format={pix_fmt}")
    vf_steps.append("setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv")
    if crop_step:
        vf_steps.append(crop_step)

    soxr = ":resampler=soxr:precision=28" if _ffmpeg_has_soxr() else ""
    audio_preset = str(os.environ.get("V9_AUDIO_PRESET", "standard")).strip()
    limiter_4x = (
        f"aresample=48000{soxr},"
        f"aresample=192000{soxr},"
        "alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,"
        f"aresample=48000{soxr},"
        "apad=pad_dur=0.034"
    )
    if audio_preset == "zack_dry_explainer":
        # Measured Zack D. Batch-3 explainer blueprint: dry chest warmth, sub<=3%, 4x oversampled TP<=-1.0 dBTP
        af = f"aresample=48000{soxr},highpass=f=85,acompressor=threshold=-18dB:ratio=2.4:attack=5:release=60,{limiter_4x}"
    else:
        # Never stack single-pass dynamic loudnorm on already-mastered audio (pumps dynamics!)
        af = limiter_4x

    if halation_opacity > 0.005:
        op = max(0.02, min(0.45, float(halation_opacity)))
        tail_idx = -3 if crop_step else -2
        pre_chain = ",".join(vf_steps[:tail_idx])
        tail_chain = (
            f"format={pix_fmt},setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv,{crop_step}"
            if crop_step
            else f"format={pix_fmt},setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv"
        )
        fc = (
            f"[0:v:0]{pre_chain},split=2[base][hi];"
            f"[hi]eq=brightness=-0.62:contrast=2.1,gblur=sigma=9[glow];"
            f"[base][glow]blend=all_mode=screen:all_opacity={op:.2f},{tail_chain}[vout]"
        )
        return [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_video),
            "-i",
            str(master_audio),
            "-filter_complex",
            fc,
            "-af",
            af,
            "-map",
            "[vout]",
            "-map",
            "1:a:0",
            "-fps_mode",
            "cfr",
            "-c:v",
            "libx264",
            "-preset",
            preset,
            "-crf",
            str(crf),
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
            "-c:a",
            "aac",
            "-b:a",
            "256k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            "-t",
            f"{exact_duration_sec:.4f}",
            str(out_mp4),
        ]

    vf = ",".join(vf_steps)
    return [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(raw_video),
        "-i",
        str(master_audio),
        "-vf",
        vf,
        "-af",
        af,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-fps_mode",
        "cfr",
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        str(crf),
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
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        "-t",
        f"{exact_duration_sec:.4f}",
        str(out_mp4),
    ]


def build_dub_remux_command(
    video_mp4: Path,
    dub_audio: Path,
    out_mp4: Path,
    exact_duration_sec: float | None = None,
) -> list[str]:
    """Swap spoken audio track over finished video without re-encoding pixels (-c:v copy)."""
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(video_mp4),
        "-i",
        str(dub_audio),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
    ]
    if exact_duration_sec is not None:
        cmd.extend(["-t", f"{exact_duration_sec:.4f}"])
    cmd.append(str(out_mp4))
    return cmd


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Conform V9 master MP4 to 1440p Rec.709 with temporal grain.")
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--audio", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--duration", required=True, type=float)
    parser.add_argument("--width", type=int, default=2560)
    parser.add_argument("--height", type=int, default=1440)
    parser.add_argument("--grain", type=int, default=3)
    parser.add_argument("--lut", default=None, help="LUT preset name in assets/luts/ or .cube path")
    parser.add_argument("--match-ref", default=None, type=Path, help="Optional reference frame PNG/JPG to match via color-grade-ai (emits matched .cube)")
    parser.add_argument("--grade", default=None, help="Optional FFmpeg 16-look film grade from ffmpeg_grade_presets.py")
    parser.add_argument("--halation", type=float, default=0.0)
    parser.add_argument("--crt-scanlines", action="store_true")
    parser.add_argument("--bit-depth", type=int, choices=[8, 10], default=8, help="8=universal yuv420p (with TPDF/luma dither), 10=archival yuv420p10le")
    parser.add_argument("--already-grained", action="store_true", help="Skip FFmpeg temporal noise when 3D FilmFinishEffect already added grain+TPDF (zero double-grain)")
    parser.add_argument("--grade-mode", choices=["full", "subtle", "skip"], default="full", help="subtle prevents double-grade washout over agx_punchy")
    parser.add_argument("--ticket", type=Path, default=None, help="Optional render_ticket.json; auto-skips double-grade/grain when hdr_post_applied=true")
    parser.add_argument("--force-regrade", action="store_true", help="Override ticket hdr_post_applied auto-skip (use only for intentional re-grade)")
    parser.add_argument("--max-tp", type=float, default=-1.0, help="Post-AAC true-peak ceiling in dBTP (verified via ebur128=peak=true)")
    parser.add_argument("--dub-only", action="store_true", help="Zero-reencode -c:v copy audio swap")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    already_grained = bool(args.already_grained)
    grade_mode = str(args.grade_mode)
    skip_ticket_lut = False
    if args.ticket and args.ticket.is_file() and not args.force_regrade:
        try:
            tk = json.loads(args.ticket.read_text(encoding="utf-8"))
            if tk.get("hdr_post_applied") is True or tk.get("already_grained") is True:
                already_grained = True
                grade_mode = "skip"
                skip_ticket_lut = True
                print("[CONFORM] v10.3 hdr_post_applied=true -> skipping duplicate LUT/grade/grain", flush=True)
        except Exception:
            pass

    if args.dub_only:
        cmd = build_dub_remux_command(args.video, args.audio, args.out, args.duration)
    else:
        effective_dur = float(args.duration)
        if args.video.is_file():
            try:
                vid_out = subprocess.check_output(
                    ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "default=nw=1:nk=1", str(args.video)],
                    text=True,
                ).strip()
                if vid_out and vid_out != "N/A":
                    vid_d = float(vid_out)
                    if vid_d > 0.5 and vid_d < effective_dur:
                        effective_dur = vid_d
            except Exception:
                pass
        lut_path = None if skip_ticket_lut else (Path(args.lut) if args.lut and Path(args.lut).is_file() else resolve_lut_path(args.lut))
        if lut_path is None and not skip_ticket_lut and args.match_ref and args.match_ref.is_file():
            mg_py = Path(__file__).resolve().parent.parent / "vendor" / "color_grade_ai" / "match_grade.py"
            if mg_py.is_file():
                sample_png = args.out.with_suffix(".match_src.png")
                match_cube = args.out.with_suffix(".match.cube")
                subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-i", str(args.video), "-frames:v", "1", str(sample_png)],
                    check=True,
                )
                subprocess.run(
                    [sys.executable, str(mg_py), str(args.match_ref), str(sample_png), "--emit", str(match_cube)],
                    check=True,
                )
                sample_png.unlink(missing_ok=True)
                if match_cube.is_file():
                    lut_path = match_cube
        cmd = build_conform_command(
            raw_video=args.video,
            master_audio=args.audio,
            out_mp4=args.out,
            exact_duration_sec=effective_dur,
            target_width=args.width,
            target_height=args.height,
            grain_strength=args.grain,
            lut_cube=lut_path,
            grade_look=args.grade,
            halation_opacity=args.halation,
            crt_scanlines=args.crt_scanlines,
            bit_depth=args.bit_depth,
            already_grained=already_grained,
            grade_mode=grade_mode,
        )
    if args.dry_run:
        print(" ".join(cmd))
        return 0
    subprocess.run(cmd, check=True)
    tp_db = verify_post_aac_tp(args.out, max_tp_db=float(args.max_tp))
    meta = probe_video_stream(args.out)
    meta["post_aac_true_peak_db"] = tp_db
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
