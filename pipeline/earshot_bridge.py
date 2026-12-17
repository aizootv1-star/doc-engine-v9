#!/usr/bin/env python3
"""Procedural SFX & Audio Critique Bridge (MIT Leonxlnx/earshot + sfx_synth_v9 fallback).

Probes installed `earshot` CLI/cache for 922 procedural SFX recipes, generating custom
WAV assets purely on CPU without API audio models, and falling back deterministically
to `sfx_synth_v9.py` when `earshot` CLI is absent.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

from sfx_synth_v9 import synth_sfx_48k_stereo
from v9_common import FOLEY_CUES


EARSHOT_CACHE = Path.home() / ".cache" / "skills_hub" / "Leonxlnx" / "earshot"


def probe_earshot() -> dict[str, object]:
    return {
        "earshot_cli": shutil.which("earshot") is not None,
        "skill_cached": (EARSHOT_CACHE / "skills" / "earshot" / "SKILL.md").is_file(),
        "fallback_cues": len(FOLEY_CUES),
    }


def make_sfx(prompt: str, out_wav: Path, fallback_cue: str = "whoosh_soft", sample_rate: int = 48000) -> Path:
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cli = shutil.which("earshot")
    if cli:
        subprocess.run([cli, "make", prompt, "-o", str(out_wav)], check=True)
        return out_wav
    cue = fallback_cue if fallback_cue in FOLEY_CUES else "whoosh_soft"
    arr = synth_sfx_48k_stereo(cue)
    import wave
    import numpy as np

    pcm = np.clip(arr * 32767.0, -32768, 32767).astype(np.int16)
    nch = 2 if pcm.ndim == 2 and pcm.shape[1] == 2 else 1
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(nch)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return out_wav


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Earshot Procedural SFX & Critique Bridge.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--prompt", default="crisp shutter snap")
    p.add_argument("--fallback-cue", default="shutter_snap")
    p.add_argument("--out", type=Path, default=Path("sfx_out.wav"))
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_earshot(), indent=2))
        return 0

    out = make_sfx(args.prompt, args.out, fallback_cue=args.fallback_cue)
    print(f"SFX READY -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
