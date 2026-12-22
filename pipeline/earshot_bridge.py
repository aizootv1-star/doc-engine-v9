#!/usr/bin/env python3
"""Procedural SFX & Real-Sound Audio Bridge (`earshot` + `real-sound` + `3d-animator/kit/mix.py`).

Wires cached `Leonxlnx/earshot/skills/real-sound/scripts/{mix.py,master.py,qa.py,mux.mjs}`
and `custom/3d-animator/kit/mix.py` (which uses `asetpts` instead of buggy FFmpeg 8 `adelay`).
Falls back honestly to `sfx_synth_v9.py` (logging explicit fallback reason) when the `earshot`
CLI is absent.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from sfx_synth_v9 import synth_sfx_48k_stereo
from v9_common import FOLEY_CUES

EARSHOT_CACHE = Path.home() / ".cache" / "skills_hub" / "Leonxlnx" / "earshot"
REAL_SOUND_SCRIPTS = EARSHOT_CACHE / "skills" / "real-sound" / "scripts"
ANIMATOR_MIX_PY = Path.home() / ".cache" / "skills_hub" / "custom" / "3d-animator" / "kit" / "mix.py"


def probe_earshot() -> dict[str, Any]:
    rs_files = {
        name: (REAL_SOUND_SCRIPTS / name).is_file()
        for name in ("mix.py", "master.py", "qa.py", "mux.mjs")
    }
    return {
        "earshot_cli": shutil.which("earshot") is not None,
        "skill_cached": (EARSHOT_CACHE / "skills" / "earshot" / "SKILL.md").is_file(),
        "real_sound_scripts": rs_files,
        "real_sound_ready": all(rs_files.values()),
        "animator_mix_ready": ANIMATOR_MIX_PY.is_file(),
        "fallback_cues": len(FOLEY_CUES),
    }


def mix_with_asetpts(cues_json: Path, out_wav: Path) -> dict[str, Any]:
    """Mix voice + ducked music + SFX cues via `3d-animator/kit/mix.py` (`asetpts` FFmpeg-safe sync)."""
    if not ANIMATOR_MIX_PY.is_file():
        raise FileNotFoundError(f"3d-animator mix.py missing at {ANIMATOR_MIX_PY}")
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, str(ANIMATOR_MIX_PY), str(cues_json), str(out_wav)], check=True)
    return {"engine": "3d-animator-asetpts-mix", "out": str(out_wav)}


def mux_master_audio(video_mp4: Path, audio_wav: Path, out_mp4: Path) -> dict[str, Any]:
    """Mux finished picture + 48kHz stereo soundtrack without re-encoding video (`real-sound/scripts/mux.mjs`)."""
    mux_mjs = REAL_SOUND_SCRIPTS / "mux.mjs"
    if not mux_mjs.is_file():
        raise FileNotFoundError(f"real-sound mux.mjs missing at {mux_mjs}")
    subprocess.run(
        ["node", str(mux_mjs), "--video", str(video_mp4), "--audio", str(audio_wav), "--out", str(out_mp4)],
        check=True,
    )
    return {"engine": "earshot-real-sound-mux", "out": str(out_mp4)}


def audit_soundtrack_qa(wav_path: Path) -> dict[str, Any]:
    """Run `real-sound/scripts/qa.py` if present on host."""
    qa_py = REAL_SOUND_SCRIPTS / "qa.py"
    if not qa_py.is_file():
        return {"available": False, "reason": "real-sound qa.py not cached"}
    res = subprocess.run([sys.executable, str(qa_py), str(wav_path)], capture_output=True, text=True)
    return {"available": True, "exit_code": res.returncode, "stdout": res.stdout.strip()[:1200], "stderr": res.stderr.strip()[:400]}


def make_sfx(prompt: str, out_wav: Path, fallback_cue: str = "whoosh_soft", sample_rate: int = 48000) -> Path:
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cli = shutil.which("earshot")
    if cli:
        subprocess.run([cli, "make", prompt, "-o", str(out_wav)], check=True)
        return out_wav
    print(f"[SFX] earshot CLI unavailable -> explicit fallback: sfx_synth_v9 ({fallback_cue})", file=sys.stderr)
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
    p = argparse.ArgumentParser(description="Earshot + Real-Sound + asetpts Audio Bridge.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--mix-cues", type=Path, default=None, help="Run 3d-animator/kit/mix.py on cues.json")
    p.add_argument("--mux-video", type=Path, default=None, help="Stream-copy mux video with --audio via real-sound/mux.mjs")
    p.add_argument("--audio", type=Path, default=None)
    p.add_argument("--qa", type=Path, default=None, help="Audit WAV with real-sound/qa.py")
    p.add_argument("--prompt", default="crisp shutter snap")
    p.add_argument("--fallback-cue", default="shutter_snap")
    p.add_argument("--out", type=Path, default=Path("sfx_out.wav"))
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_earshot(), indent=2))
        return 0
    if args.mix_cues:
        print(json.dumps(mix_with_asetpts(args.mix_cues, args.out)))
        return 0
    if args.mux_video and args.audio:
        print(json.dumps(mux_master_audio(args.mux_video, args.audio, args.out)))
        return 0
    if args.qa:
        print(json.dumps(audit_soundtrack_qa(args.qa), indent=2))
        return 0

    out = make_sfx(args.prompt, args.out, fallback_cue=args.fallback_cue)
    print(f"SFX READY -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
