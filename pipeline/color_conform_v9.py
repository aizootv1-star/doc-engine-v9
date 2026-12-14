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
import subprocess
import sys
from pathlib import Path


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
) -> list[str]:
    vf = (
        f"scale={target_width}:{target_height}:flags=lanczos:in_range=full:out_color_matrix=bt709:out_range=tv,"
        f"noise=c0s={grain_strength}:c0f=t+u:c1s=0:c2s=0:all_seed=42,"
        f"format=yuv420p"
    )
    import os
    is_android = "ANDROID_ROOT" in os.environ or "ai.antigem" in os.getcwd()
    resampler = "aresample=48000" if is_android else "aresample=48000:resampler=soxr:precision=28"
    af = f"{resampler},apad=pad_dur=0.034"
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Conform V9 master MP4 to 1440p Rec.709 with temporal grain.")
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--audio", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--duration", required=True, type=float)
    parser.add_argument("--width", type=int, default=2560)
    parser.add_argument("--height", type=int, default=1440)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    cmd = build_conform_command(
        raw_video=args.video,
        master_audio=args.audio,
        out_mp4=args.out,
        exact_duration_sec=args.duration,
        target_width=args.width,
        target_height=args.height,
    )
    if args.dry_run:
        print(" ".join(cmd))
        return 0
    subprocess.run(cmd, check=True)
    meta = probe_video_stream(args.out)
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
