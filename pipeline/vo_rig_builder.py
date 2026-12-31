#!/usr/bin/env python3
"""Real Audio-Driven `vo_rig_track.json` Builder (`pipeline/vo_rig_builder.py`).

Fixes the silent gap where `tts_v9.py` produced WAV audio WITHOUT `vo_rig_track.json`,
forcing `ArticulatedCharacter.tsx` onto fake looping mouth shapes.
Uses pure stdlib `wave` + `numpy` (zero extra deps — works identically on Termux, Cloud CI & Colab).
Exact output schema matches `VoRigTrack` in `src/types/episode.v9.ts`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import wave
from pathlib import Path
from typing import Any

import numpy as np

from v9_common import atomic_write_json


def _read_wav_mono_float(wav_path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(wav_path), "rb") as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {sw} bytes in {wav_path}")
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    return data, sr


def _classify_viseme(rms_norm: float, zcr: float, prev_rms: float) -> str:
    """Map real speech loudness + Zero-Crossing Rate (vowel vs fricative/plosive) to M0..M4."""
    if rms_norm < 0.08:
        return "M0"
    # High ZCR (s, f, sh, ch, t) tightens vertical mouth opening even at moderate energy
    if zcr > 0.22 and rms_norm < 0.60:
        return "M1"
    # Energy attack slightly opens mouth wider for plosives/stressed syllables
    eff = rms_norm + (0.08 if (rms_norm - prev_rms) > 0.16 else 0.0)
    if eff < 0.26:
        return "M1"
    if eff < 0.48:
        return "M2"
    if eff < 0.72:
        return "M3"
    return "M4"


def build_vo_rig_track(
    wav_path: Path,
    out_json: Path,
    *,
    fps: int = 30,
) -> dict[str, Any]:
    """Compute per-frame RMS, ZCR, real M0..M4 viseme & phrase-pause-aware blinks from WAV."""
    samples, sr = _read_wav_mono_float(wav_path)
    duration_sec = len(samples) / float(max(1, sr))
    total_frames = max(1, int(round(duration_sec * fps)))
    hop = max(1, int(round(sr / float(fps))))

    rms_raw = np.zeros(total_frames, dtype=np.float32)
    zcr_arr = np.zeros(total_frames, dtype=np.float32)
    for f in range(total_frames):
        s0 = f * hop
        s1 = min(len(samples), s0 + hop)
        if s1 <= s0:
            continue
        seg = samples[s0:s1]
        rms_raw[f] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
        if len(seg) > 1:
            crossings = np.count_nonzero(np.signbit(seg[1:]) != np.signbit(seg[:-1]))
            zcr_arr[f] = float(crossings) / float(len(seg) - 1)

    # Normalize robustly against 95th percentile so quiet lines stay readable & peaks don't crush range
    p95 = float(np.percentile(rms_raw, 95)) if total_frames else 0.0
    norm_scale = max(1e-4, p95)
    rms_norm = np.clip(rms_raw / norm_scale, 0.0, 1.0)
    # Mild temporal smoothing (3-tap) prevents distracting 1-frame mouth chatter
    if total_frames >= 3:
        rms_smooth = np.convolve(rms_norm, np.array([0.22, 0.56, 0.22], dtype=np.float32), mode="same")
    else:
        rms_smooth = rms_norm

    win_6 = max(2, int(round(fps * 0.20)))
    frames: list[dict[str, Any]] = []
    blink_len = max(2, int(round(fps * 0.11)))
    prev_r = 0.0
    for f in range(total_frames):
        rn = float(rms_smooth[f])
        zc = float(zcr_arr[f])
        roll_mean = float(np.mean(rms_smooth[max(0, f - win_6) : f + 1]))
        stress_peak = (rn - roll_mean) > 0.18
        vis = _classify_viseme(rn, zc, prev_r)
        frames.append({
            "f": f,
            "rms": round(rn, 4),
            "rmsNorm": round(rn, 4),
            "zcr": round(zc, 4),
            "viseme": vis,
            "isSpeaking": rn >= 0.08,
            "stressPeak": bool(stress_peak),
            "blink": False,
        })
        prev_r = rn

    # Clean second pass for natural deterministic blink windows anchored at speech dips
    next_b = max(45, int(fps * 2.2))
    f = 0
    while f < total_frames:
        rn = float(rms_smooth[f])
        if f >= next_b and (rn < 0.22 or f >= next_b + int(fps * 0.9)):
            for bf in range(f, min(total_frames, f + blink_len)):
                frames[bf]["blink"] = True
            next_b = f + blink_len + int(fps * (2.4 + ((f * 31) % 15) * 0.1))
            f += blink_len
        else:
            f += 1

    vo_sha = hashlib.sha256(wav_path.read_bytes()).hexdigest()
    payload: dict[str, Any] = {
        "schemaVersion": "v9.0",
        "fps": fps,
        "sampleRateHz": sr,
        "durationSec": round(duration_sec, 3),
        "sourceWav": wav_path.name,
        "voSha256": vo_sha,
        "mode": "real_audio_rms_zcr",
        "frames": frames,
    }
    atomic_write_json(out_json, payload)
    return payload


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build real audio-driven vo_rig_track.json from WAV.")
    ap.add_argument("wav", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--fps", type=int, default=30)
    ns = ap.parse_args(argv)
    rep = build_vo_rig_track(ns.wav, ns.out, fps=ns.fps)
    counts: dict[str, int] = {}
    for fr in rep["frames"]:
        counts[fr["viseme"]] = counts.get(fr["viseme"], 0) + 1
    print(json.dumps({"ok": True, "frames": len(rep["frames"]), "durationSec": rep["durationSec"], "visemes": counts, "out": str(ns.out)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
