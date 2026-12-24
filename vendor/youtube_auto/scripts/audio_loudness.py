#!/usr/bin/env python3
"""Measure local video/audio or YouTube video loudness (-14 LUFS target) for retention diagnosis.

Adapted from deeployCO/youtube-seo-skills (MIT License).
Supports both local media files (direct FFmpeg loudnorm check pre-upload) AND public
YouTube URLs/IDs (yt-dlp temp download -> FFmpeg loudnorm).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def resolve_ffmpeg() -> str:
    return shutil.which("ffmpeg") or os.path.expanduser("~/.local/bin/ffmpeg") or "ffmpeg"


def measure_file(media_path: Path) -> dict:
    ff = subprocess.run(
        [
            resolve_ffmpeg(), "-hide_banner", "-nostats",
            "-i", str(media_path),
            "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True, text=True,
    )
    m = re.search(r"\{[^{}]*input_i[^{}]*\}", ff.stderr, re.DOTALL)
    if not m:
        return {"error": "Could not parse loudnorm output", "stderr": ff.stderr[-2000:]}
    loud = json.loads(m.group(0))

    input_i = float(loud.get("input_i", "0"))
    input_tp = float(loud.get("input_tp", "0"))
    input_lra = float(loud.get("input_lra", "0"))

    verdict = []
    if input_i < -16:
        verdict.append(f"QUIET — integrated loudness {input_i:.1f} LUFS is below -16; viewers may volume-hunt")
    elif input_i > -12:
        verdict.append(f"LOUD — integrated loudness {input_i:.1f} LUFS will be turned down by YouTube (-14 LUFS target)")
    else:
        verdict.append(f"OK — integrated loudness {input_i:.1f} LUFS is within YouTube normalization band")

    if input_tp > -1:
        verdict.append(f"CLIPPING risk — true peak {input_tp:.2f} dBTP exceeds -1")
    if input_lra > 15:
        verdict.append(f"HIGH dynamic range ({input_lra:.1f} LU) — viewers will volume-hunt")
    elif input_lra < 4:
        verdict.append(f"OVER-COMPRESSED ({input_lra:.1f} LU) — audio feels flat")

    return {
        "success": True,
        "source": str(media_path),
        "integrated_lufs": round(input_i, 2),
        "true_peak_dbtp": round(input_tp, 2),
        "loudness_range_lu": round(input_lra, 2),
        "youtube_target_lufs": -14.0,
        "verdict": verdict,
        "raw": loud,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze YouTube -14 LUFS audio loudness")
    parser.add_argument("target", help="Local media file path OR YouTube URL / video ID")
    args = parser.parse_args()

    expanded = Path(os.path.expanduser(args.target))
    if expanded.exists():
        res = measure_file(expanded.resolve())
        json.dump(res, sys.stdout, indent=2)
        print()
        return 0 if res.get("success") else 1

    with tempfile.TemporaryDirectory(prefix="yt_loud_") as tmpdir:
        audio_path = Path(tmpdir) / "audio.m4a"
        dl = subprocess.run(
            [
                "yt-dlp", "-x", "--audio-format", "m4a",
                "-o", str(audio_path), "--no-warnings", args.target,
            ],
            capture_output=True, text=True,
        )
        if dl.returncode != 0 or not audio_path.exists():
            print(json.dumps({"error": "yt-dlp audio download failed", "stderr": dl.stderr}))
            return 1
        res = measure_file(audio_path)
        json.dump(res, sys.stdout, indent=2)
        print()
        return 0 if res.get("success") else 1


if __name__ == "__main__":
    sys.exit(main())
