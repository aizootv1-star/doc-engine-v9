#!/usr/bin/env python3
"""Colab T4 Character Acting Manifest & Driver Generator (`cloud/colab_character_acting.py`).

Honestly separates CPU-ready 2D acting (`vo_rig_builder.py` + `ctc-forced-aligner`) from GPU-only
3D/photoreal Hindi models (`met4citizen/TalkingHead` ARKit 52, `TMElyralab/MuseTalk`, `LatentSync`).
Generates reproducible Colab T4 setup commands (including `10_nvidia.json` EGL unlock) without
attempting to install heavy PyTorch/CUDA weights on Termux!
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
STACK_CFG = PROJECT_ROOT / "config" / "CHARACTER_ACTING_STACK.json"


def build_colab_plan(mode: str, audio_path: str = "vo_raw.wav", avatar_or_plate: str = "avatar.glb") -> dict[str, Any]:
    if mode == "talkinghead":
        return {
            "mode": "talkinghead",
            "repo": "https://github.com/met4citizen/TalkingHead",
            "license": "MIT",
            "requiresColabT4": True,
            "eglUnlock": "/usr/share/glvnd/egl_vendor.d/10_nvidia.json",
            "steps": [
                "Verify Tesla T4 GPU + write /usr/share/glvnd/egl_vendor.d/10_nvidia.json for Chromium WebGL2 EGL",
                "npm/pnpm install three + talkinghead (ARKit 52 blendshape avatar GLB)",
                f"Drive mouthOpen/viseme curves from {audio_path} + vo_rig_track.json + creative_bible.v2.json emotions",
                "Capture deterministic 30/60fps bt709 tv frames with Chrome headless EGL -> ffmpeg H.264",
            ],
            "inputs": {"audio": audio_path, "avatarGlb": avatar_or_plate},
        }
    if mode == "musetalk":
        return {
            "mode": "musetalk",
            "repo": "https://github.com/TMElyralab/MuseTalk",
            "license": "MIT (audit checkpoint licenses before commercial use)",
            "requiresColabT4": True,
            "steps": [
                "Clone TMElyralab/MuseTalk on Colab T4 CUDA runtime",
                "Download official inference weights (keep isolated on Colab /content/, never commit to git)",
                f"Run latent lip-sync on face plate '{avatar_or_plate}' with Hindi audio '{audio_path}'",
                "Run WALL-09 strobe check & -14.2 LUFS bt709 tv conform before splicing into Remotion master",
            ],
            "inputs": {"audio": audio_path, "facePlate": avatar_or_plate},
        }
    if mode == "latentsync":
        return {
            "mode": "latentsync",
            "repo": "https://github.com/bytedance/LatentSync",
            "license": "Apache-2.0 (audit checkpoint licenses)",
            "requiresColabT4": True,
            "steps": [
                "Clone bytedance/LatentSync on Colab T4 CUDA runtime (requires >=12 GB VRAM)",
                f"Sync '{avatar_or_plate}' to Hindi audio '{audio_path}'",
                "Conform output strictly to bt709 tv SAR 1:1 CFR and run VLM Art Critic",
            ],
            "inputs": {"audio": audio_path, "facePlate": avatar_or_plate},
        }
    return {
        "mode": "2d_cpu",
        "requiresColabT4": False,
        "steps": [
            f"python3 factory.py vo-rig {audio_path} --out audio/vo_rig_track.json --fps 30",
            f"python3 factory.py align {audio_path} --lang hin --out audio/word_timestamps.json",
            "Mount ArticulatedCharacter / TalkingHostRig driven by real vo_rig_track.json",
        ],
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Character Acting Stack inspector & Colab T4 plan builder.")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--plan", choices=["2d_cpu", "talkinghead", "musetalk", "latentsync"], default=None)
    ap.add_argument("--audio", default="vo_raw.wav")
    ap.add_argument("--target", default="avatar.glb")
    ns = ap.parse_args(argv)
    if ns.plan:
        print(json.dumps(build_colab_plan(ns.plan, ns.audio, ns.target), indent=2))
        return 0
    print(STACK_CFG.read_text(encoding="utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
