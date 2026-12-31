#!/usr/bin/env python3
"""Neural Beat & Downbeat Tracker Bridge (`pipeline/beat_this_bridge.py`).

Primary engine: `CPJKU/beat_this` (MIT, ISMIR transformer beat/downbeat tracker) when installed
(e.g. Cloud/Colab T4 or pip-enabled env).
Honest local fallback: pure-NumPy spectral-flux + tempo-autocorrelation tracker (explicitly labeled
`"engine": "numpy_spectral_fallback"` so callers never confuse fallback with neural `beat_this`).
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np

from v9_common import atomic_write_json


def probe_beat_this() -> dict[str, Any]:
    return {
        "beat_this_cli": bool(shutil.which("beat_this")),
        "beat_this_py": importlib.util.find_spec("beat_this") is not None,
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "numpy_fallback": True,
        "license": "MIT (CPJKU/beat_this)",
    }


def _decode_to_mono_wav(media_path: Path, tmp_wav: Path, sr: int = 22050) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(media_path), "-ac", "1", "-ar", str(sr), "-c:a", "pcm_s16le", str(tmp_wav)],
        check=True,
    )


def _numpy_spectral_beats(wav_path: Path) -> dict[str, Any]:
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    y = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    dur = len(y) / float(max(1, sr))
    hop = 512
    win = 1024
    if len(y) < win * 4:
        return {"engine": "numpy_spectral_fallback", "durationSec": round(dur, 3), "bpm": 0.0, "beatsSec": [], "downbeatsSec": []}

    hann = np.hanning(win).astype(np.float32)
    n_frames = 1 + (len(y) - win) // hop
    onset = np.zeros(n_frames, dtype=np.float32)
    prev_mag: np.ndarray | None = None
    for i in range(n_frames):
        seg = y[i * hop : i * hop + win] * hann
        mag = np.abs(np.fft.rfft(seg))
        if prev_mag is not None:
            diff = mag - prev_mag
            onset[i] = float(np.sum(np.maximum(0.0, diff)))
        prev_mag = mag
    onset_mean = float(np.mean(onset))
    onset_std = float(np.std(onset))
    onset = np.maximum(0.0, onset - onset_mean)
    fps_o = sr / float(hop)

    # Energy-normalized flux gate: flat tones/sines have phase-beating ripple (< 1.5% relative flux)
    if onset_std < 0.25 or float(np.max(onset)) < 0.8:
        return {
            "engine": "numpy_spectral_fallback",
            "hasBeatGrid": False,
            "rhythmicConfidence": 0.0,
            "durationSec": round(dur, 3),
            "bpm": 0.0,
            "beatsSec": [],
            "downbeatsSec": [],
            "burstCueSec": [],
        }

    # Tempo autocorrelation in 70..175 BPM band with rhythmic confidence gate (never hallucinate BPM on dry VO!)
    ac = np.correlate(onset, onset, mode="full")[n_frames - 1 :]
    lag_min = max(1, int(round(fps_o * 60.0 / 175.0)))
    lag_max = min(len(ac) - 1, int(round(fps_o * 60.0 / 70.0)))
    if lag_max <= lag_min:
        return {"engine": "numpy_spectral_fallback", "hasBeatGrid": False, "durationSec": round(dur, 3), "bpm": 0.0, "beatsSec": [], "downbeatsSec": [], "burstCueSec": []}
    band = ac[lag_min : lag_max + 1]
    best_lag = lag_min + int(np.argmax(band))
    med = float(np.median(band))
    peak_to_median = float(ac[best_lag]) / max(1e-6, med)
    if peak_to_median < 1.8:
        return {
            "engine": "numpy_spectral_fallback",
            "hasBeatGrid": False,
            "rhythmicConfidence": round(peak_to_median, 3),
            "durationSec": round(dur, 3),
            "bpm": 0.0,
            "beatsSec": [],
            "downbeatsSec": [],
            "burstCueSec": [],
        }
    bpm = round(60.0 * fps_o / max(1, best_lag), 1)
    period_s = 60.0 / max(1.0, bpm)

    # Align phase to peak summed onset strength
    best_phase = 0.0
    best_score = -1.0
    for step in range(best_lag):
        score = float(np.sum(onset[step::best_lag]))
        if score > best_score:
            best_score = score
            best_phase = step / fps_o

    beats: list[float] = []
    t = best_phase
    while t < dur:
        beats.append(round(t, 3))
        t += period_s
    downbeats = [b for idx, b in enumerate(beats) if idx % 4 == 0]
    burst_cues: list[float] = []
    for db in downbeats:
        if not burst_cues or (db - burst_cues[-1]) >= 0.7:
            burst_cues.append(db)
    return {
        "engine": "numpy_spectral_fallback",
        "hasBeatGrid": True,
        "rhythmicConfidence": round(peak_to_median, 3),
        "durationSec": round(dur, 3),
        "bpm": bpm,
        "beatsSec": beats,
        "downbeatsSec": downbeats,
        "burstCueSec": burst_cues,
    }


def extract_beats(media_path: Path, out_json: Path | None = None, *, prefer_neural: bool = True) -> dict[str, Any]:
    """Extract beat and downbeat timestamps via `CPJKU/beat_this` when installed, else labeled NumPy fallback."""
    bt_bin = shutil.which("beat_this")
    if prefer_neural and bt_bin:
        tmp_out = (out_json.parent if out_json else media_path.parent) / f".{media_path.stem}.beats"
        subprocess.run([bt_bin, str(media_path), "-o", str(tmp_out)], check=True)
        beats: list[float] = []
        downbeats: list[float] = []
        if tmp_out.is_file():
            for ln in tmp_out.read_text(encoding="utf-8", errors="ignore").splitlines():
                parts = ln.strip().split()
                if len(parts) >= 2:
                    ts = round(float(parts[0]), 3)
                    beats.append(ts)
                    if parts[1] == "1":
                        downbeats.append(ts)
            tmp_out.unlink(missing_ok=True)
        diffs = [b - a for a, b in zip(beats, beats[1:]) if b > a]
        bpm = round(60.0 / float(np.median(diffs)), 1) if diffs else 0.0
        res: dict[str, Any] = {"engine": "cpjku_beat_this", "hasBeatGrid": len(beats) > 0, "bpm": bpm, "beatsSec": beats, "downbeatsSec": downbeats, "burstCueSec": downbeats}
    else:
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            wav_p = Path(td) / "mono.wav"
            _decode_to_mono_wav(media_path, wav_p)
            res = _numpy_spectral_beats(wav_p)

    if out_json is not None:
        atomic_write_json(out_json, res)
    return res


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Beat & downbeat tracker (CPJKU/beat_this + NumPy fallback).")
    ap.add_argument("media", nargs="?", type=Path)
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--out", type=Path, default=None)
    ns = ap.parse_args(argv)
    if ns.probe or ns.media is None:
        print(json.dumps(probe_beat_this(), indent=2))
        return 0
    rep = extract_beats(ns.media, out_json=ns.out)
    print(json.dumps({"ok": True, "engine": rep["engine"], "bpm": rep["bpm"], "beatsCount": len(rep["beatsSec"]), "downbeatsCount": len(rep["downbeatsSec"])}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
