#!/usr/bin/env python3
"""V9 Audio Master & Deterministic Lip-Sync Extractor (`QA-AUD-01`, `QA-AUD-02`).

Verified DSP Chain (ZERO `afftdn` on clean TTS!):
1. Upfront SoXR 24kHz -> 48kHz stereo/mono prep (`aresample=48000:resampler=soxr:precision=28`).
2. Clean vocal sculpting (`highpass=f=85`, warm presence `equalizer`, `deesser`, `acompressor`).
3. Warm `-52 LUFS` room tone bed so voice pauses never drop to `-inf`.
4. Optional BGM stem ducked cleanly under VO via `sidechaincompress`.
5. Optional J-cut SFX & clamped `sub_pulse_tight` (`>=35Hz HPF`, `<=-4.5 dBFS`, stereo pan).
6. Final `loudnorm=I=-14.2:TP=-1.0:LRA=7.0`.
7. Deterministic 30fps `vo_rig_track.json` (`M0..M4` visemes + RMS + ZCR + blink triggers).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import wave
import zlib
from pathlib import Path
from typing import Any

import numpy as np

from v9_common import AUDIO_VAULT_DIR, PROJECT_ROOT, atomic_write_json, load_json
from sfx_synth_v9 import is_supported_synth_cue, normalize_synth_cue, synth_sfx_48k_stereo

AUDIO_PRESETS: dict[str, dict[str, Any]] = {
    "standard": {"lra": 3.2, "bgm_highpass_hz": 0, "split_sub_120": False},
    "zack_dry_explainer": {"lra": 2.1, "bgm_highpass_hz": 95, "split_sub_120": False},
    "imax_cinematic": {"lra": 5.2, "bgm_highpass_hz": 0, "split_sub_120": True, "sub_ratio": 8.0},
    "dark_glass": {"lra": 4.2, "bgm_highpass_hz": 0, "split_sub_120": True, "sub_ratio": 6.0},
}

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


MIT_AUDIO_DIR = PROJECT_ROOT / "assets" / "audio_mit"
MIT_BGM_MAP: dict[str, str] = {
    "bgm_tension.mp3": "cinematic-min.mp3",   # ~54.2% sub-bass (25-110Hz) moody bed
    "bgm_groove.mp3": "docu-pluck.mp3",       # WARNING: ~2.5% sub-bass playful plucks (use bgm_ticking.mp3 for deep bass!)
    "bgm_ticking.mp3": "tech-pulse.mp3",      # ~68.6% sub-bass modern tech pulse (layer w/ bgm_tension for ~78% V01 sub!)
    "bgm_calm.mp3": "ambient-pad.mp3",
    "bgm.mp3": "lofi-warm.mp3",
}
MIT_SFX_MAP: dict[str, str] = {
    "whip_air_04s": "whoosh-soft.mp3",
    "curtain_wipe": "whoosh-wind.mp3",
    "stamp_slam": "stamp-hit.mp3",
    "shutter_snap": "camera-shutter.mp3",
    "typewriter_tick": "keys-typing-soft.mp3",
    "splitflap_clack": "ui-click-soft.mp3",
    "page_curl": "page-flip.mp3",
    "page_flip_fast": "page-flip.mp3",
    "paper_tear": "pencil-scribble.mp3",
    "marker_brush": "pencil-scribble.mp3",
    "brush_circle": "pencil-scribble.mp3",
    "clock_tick": "clock-tick-soft.mp3",
    "geiger_tick": "clock-tick-soft.mp3",
    "glitch_burst": "glitch-zap.mp3",
    "radar_ping": "pop-reveal.mp3",
    "coin_clink": "chime-reward.mp3",
    "sub_pulse_tight": "impact-deep-soft.mp3",
    "riser": "riser-soft.mp3",
    "sub_drop": "impact-deep-soft.mp3",
    "whoosh": "whoosh-soft.mp3",
    "click": "ui-click-soft.mp3",
    "pop": "pop-reveal.mp3",
    "tick": "clock-tick-soft.mp3",
}


def resolve_bgm_file(stem_name: str, prefer_mit: bool = True) -> Path | None:
    raw = str(stem_name or "").strip()
    if not raw or raw.lower() == "none":
        return None
    if raw.startswith("mit:"):
        clip_id = raw[4:].strip()
        cand = MIT_AUDIO_DIR / "music" / "clips" / (clip_id if clip_id.endswith(".mp3") else f"{clip_id}.mp3")
        return cand if cand.is_file() else None
    if prefer_mit:
        mapped = MIT_BGM_MAP.get(raw)
        if mapped:
            mc = MIT_AUDIO_DIR / "music" / "clips" / mapped
            if mc.is_file():
                return mc
        direct_mit = MIT_AUDIO_DIR / "music" / "clips" / (raw if raw.endswith(".mp3") else f"{raw}.mp3")
        if direct_mit.is_file():
            return direct_mit
    legacy = AUDIO_VAULT_DIR / raw
    return legacy if legacy.is_file() else None


def resolve_sfx_file(cue: str, prefer_mit: bool = True) -> Path | None:
    raw = str(cue or "").strip()
    if not raw or raw.startswith("synth:"):
        return None
    if raw.startswith("mit:"):
        clip_id = raw[4:].strip()
        cand = MIT_AUDIO_DIR / "sfx" / "clips" / (clip_id if clip_id.endswith(".mp3") else f"{clip_id}.mp3")
        return cand if cand.is_file() else None
    if prefer_mit:
        mapped = MIT_SFX_MAP.get(raw)
        if mapped:
            mc = MIT_AUDIO_DIR / "sfx" / "clips" / mapped
            if mc.is_file():
                return mc
        direct_mit = MIT_AUDIO_DIR / "sfx" / "clips" / (raw if raw.endswith(".mp3") else f"{raw}.mp3")
        if direct_mit.is_file():
            return direct_mit
    legacy = AUDIO_VAULT_DIR / f"{raw}.mp3"
    return legacy if legacy.is_file() else None


def _probe_duration_sec(media_path: Path) -> float:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(media_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return float(out)


def measure_loudness(wav_path: Path) -> dict[str, float]:
    """Run ebur128 loudness & true-peak check using ffmpeg."""
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-nostats",
        "-i",
        str(wav_path),
        "-filter_complex",
        "loudnorm=I=-14.2:TP=-1.0:LRA=7.0:print_format=json",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    stderr = proc.stderr
    start = stderr.rfind("{")
    end = stderr.rfind("}")
    if start == -1 or end == -1:
        raise RuntimeError("Failed to parse loudnorm telemetry from ffmpeg")
    raw = json.loads(stderr[start : end + 1])
    return {
        "input_i": float(raw["input_i"]),
        "input_tp": float(raw["input_tp"]),
        "input_lra": float(raw["input_lra"]),
        "input_thresh": float(raw["input_thresh"]),
        "target_offset": float(raw.get("target_offset", 0.0)),
    }


def find_best_music_window(
    bgm_path: Path,
    target_sec: float,
    threshold_lufs: float = -40.0,
) -> dict[str, Any]:
    """Clean-room ebur128 100ms momentary-loudness sliding-window music offset finder.

    Returns the start offset (seconds) whose `target_sec` slice maximizes mean active
    energy (avoiding silent/weak intros) along with the peak timestamp and LUFS value.
    Pure FFmpeg + stdlib (Termux + Cloud safe).
    """
    dur = _probe_duration_sec(bgm_path)
    cmd = [
        "ffmpeg", "-nostdin", "-hide_banner", "-i", str(bgm_path),
        "-af", "ebur128=peak=none", "-f", "null", "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    import re as _re
    samples: list[tuple[float, float]] = []
    for ln in proc.stderr.splitlines():
        if " M:" not in ln or " t:" not in ln:
            continue
        m_t = _re.search(r"t:\s*([0-9.]+)", ln)
        m_m = _re.search(r"M:\s*(-?[0-9.]+)", ln)
        if not m_t or not m_m:
            continue
        t_val = float(m_t.group(1))
        lufs = float(m_m.group(1))
        if lufs < -120.0:
            lufs = -120.0
        samples.append((t_val, lufs))

    if not samples:
        return {
            "best_offset_sec": 0.0,
            "peak_sec": 0.0,
            "peak_lufs": -70.0,
            "window_mean_lufs": -70.0,
            "active_ratio": 0.0,
            "duration_sec": round(dur, 3),
        }

    peak_t, peak_lufs = max(samples, key=lambda x: x[1])
    active_ratio = sum(1 for _, v in samples if v >= threshold_lufs) / len(samples)
    if dur <= target_sec or target_sec <= 0:
        mean_l = sum(v for _, v in samples) / len(samples)
        return {
            "best_offset_sec": 0.0,
            "peak_sec": round(peak_t, 3),
            "peak_lufs": round(peak_lufs, 2),
            "window_mean_lufs": round(mean_l, 2),
            "active_ratio": round(active_ratio, 3),
            "duration_sec": round(dur, 3),
        }

    # Slide a window matching target_sec across the 100ms ebur128 trace (linear energy mean)
    max_start = max(0.0, dur - target_sec)
    energies = [10.0 ** (v / 10.0) for _, v in samples]
    times = [t for t, _ in samples]
    best_off = 0.0
    best_e = -1.0
    j = 0
    acc = 0.0
    n = len(samples)
    for i in range(n):
        t0 = times[i]
        if t0 > max_start + 0.05:
            break
        while j < n and times[j] < t0 + target_sec:
            acc += energies[j]
            j += 1
        cnt = max(1, j - i)
        mean_e = acc / cnt
        if mean_e > best_e:
            best_e = mean_e
            best_off = min(max_start, t0)
        acc -= energies[i]

    import math as _math
    win_lufs = 10.0 * _math.log10(max(best_e, 1e-12))
    return {
        "best_offset_sec": round(best_off, 3),
        "peak_sec": round(peak_t, 3),
        "peak_lufs": round(peak_lufs, 2),
        "window_mean_lufs": round(win_lufs, 2),
        "active_ratio": round(active_ratio, 3),
        "duration_sec": round(dur, 3),
    }


def extract_vo_rig_track(
    vo_wav_48k: Path,
    out_json: Path,
    fps: int = 30,
) -> dict[str, Any]:
    """Compute deterministic per-frame RMS, ZCR, and `M0..M4` visemes from 48kHz WAV."""
    with wave.open(str(vo_wav_48k), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    if sw != 2:
        raise ValueError(f"Expected 16-bit PCM WAV, got sampwidth={sw}")

    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if nch > 1:
        samples = samples.reshape(-1, nch).mean(axis=1)

    total_sec = len(samples) / float(sr)
    total_video_frames = max(1, int(math.ceil(total_sec * fps)))
    hop = max(1, int(round(sr / float(fps))))

    rms_list: list[float] = []
    zcr_list: list[float] = []
    for f_idx in range(total_video_frames):
        s0 = min(len(samples), f_idx * hop)
        s1 = min(len(samples), s0 + hop)
        win = samples[s0:s1]
        if len(win) == 0:
            rms_list.append(0.0)
            zcr_list.append(0.0)
            continue
        rms = float(np.sqrt(np.mean(win * win)))
        signs = np.signbit(win)
        zcr = float(np.mean(signs[1:] != signs[:-1])) if len(win) > 1 else 0.0
        rms_list.append(rms)
        zcr_list.append(zcr)

    peak_rms = max(rms_list) if rms_list else 1e-6
    norm_denom = max(peak_rms, 1e-4)

    frames_out: list[dict[str, Any]] = []
    smoothed_rms = 0.0
    for f_idx in range(total_video_frames):
        raw_norm_e = min(1.0, rms_list[f_idx] / norm_denom)
        # Asymmetric attack (0.65) / release (0.35) smoothing so visemes never chatter between adjacent frames
        alpha = 0.65 if raw_norm_e >= smoothed_rms else 0.35
        smoothed_rms = alpha * raw_norm_e + (1.0 - alpha) * smoothed_rms
        norm_e = smoothed_rms
        zcr = zcr_list[f_idx]
        if norm_e < 0.04:
            viseme = "M0"  # Closed rest
        elif zcr > 0.24 and norm_e < 0.45:
            viseme = "M1"  # Sibilant / fricative ("s", "f", "t")
        elif norm_e < 0.24:
            viseme = "M2"  # Narrow vowel / light consonant
        elif norm_e < 0.56:
            viseme = "M3"  # Mid open
        else:
            viseme = "M4"  # Wide stressed vowel

        # Deterministic periodic blinks every ~108 frames (3.6s) outside peak open mouth
        blink = (f_idx % 108) in (0, 1, 2) and f_idx > 12

        frames_out.append(
            {
                "f": f_idx,
                "rms": round(norm_e, 5),
                "zcr": round(zcr, 5),
                "viseme": viseme,
                "blink": blink,
            }
        )

    payload = {
        "schemaVersion": "v9.0",
        "fps": fps,
        "sampleRateHz": sr,
        "durationSec": round(total_sec, 4),
        "frames": frames_out,
    }
    atomic_write_json(out_json, payload, indent=None)
    return payload


def audit_master_audio(wav_path: Path, preset: str = "standard", *, out_json: Path | None = None) -> dict[str, Any]:
    """Pure-NumPy spectral, mono-correlation & dynamics audit for mastered 48kHz audio (zero cv2/soxr)."""
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        raw = wf.readframes(wf.getnframes())
    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if nch >= 2 and len(pcm) >= 2:
        st = pcm.reshape(-1, nch)
        left, right = st[:, 0], st[:, 1]
        mono = 0.5 * (left + right)
        denom = float(np.sqrt(np.sum(left * left) * np.sum(right * right)) + 1e-12)
        stereo_corr = round(float(np.sum(left * right) / denom), 4)
    else:
        mono = pcm
        stereo_corr = 1.0

    # FFT spectral ratios (sub 20-90 Hz, low-mid 90-300 Hz)
    n = min(len(mono), sr * 30)
    win = mono[:n] * np.hanning(n).astype(np.float32) if n >= 256 else mono
    spec = np.abs(np.fft.rfft(win)) ** 2 if len(win) >= 16 else np.zeros(8, dtype=np.float32)
    freqs = np.fft.rfftfreq(len(win), d=1.0 / max(1, sr)) if len(win) >= 16 else np.zeros(8, dtype=np.float32)
    tot_pow = float(np.sum(spec[(freqs >= 20.0) & (freqs <= 20000.0)]) + 1e-12)
    sub_pct = round(float(np.sum(spec[(freqs >= 20.0) & (freqs < 90.0)]) / tot_pow * 100.0), 2)
    low_mid_pct = round(float(np.sum(spec[(freqs >= 90.0) & (freqs < 300.0)]) / tot_pow * 100.0), 2)
    peak_db = round(float(20.0 * math.log10(max(1e-7, float(np.max(np.abs(pcm)))))), 2) if len(pcm) else -99.0
    rms_db = round(float(20.0 * math.log10(max(1e-7, float(np.sqrt(np.mean(mono * mono)))))), 2) if len(mono) else -99.0

    issues: list[str] = []
    if preset == "zack_dry_explainer" and sub_pct > 3.5:
        issues.append(f"zack_dry_explainer subBassPct={sub_pct}% > 3.5% limit")
    if preset == "dark_glass" and sub_pct < 18.0:
        issues.append(f"dark_glass subBassPct={sub_pct}% < 18.0% target")
    if stereo_corr < 0.0:
        issues.append(f"stereo_corr={stereo_corr} < 0.0 (phase cancellation risk on mobile speakers)")

    report = {
        "preset": preset,
        "sampleRateHz": sr,
        "channels": nch,
        "subBassPct": sub_pct,
        "lowMidPct": low_mid_pct,
        "samplePeakDb": peak_db,
        "rmsDb": rms_db,
        "stereoCorrelation": stereo_corr,
        "issues": issues,
        "pass": len(issues) == 0,
    }
    if out_json is not None:
        atomic_write_json(out_json, report)
    return report


def _decode_sfx_to_48k_stereo(sfx_path: Path, apply_hpf_35: bool = False) -> np.ndarray:
    """Decode any vault MP3/WAV into a clean 48kHz stereo float32 array via ffmpeg."""
    cmd = ["ffmpeg", "-v", "error", "-i", str(sfx_path)]
    if apply_hpf_35:
        cmd.extend(["-af", "highpass=f=35"])
    cmd.extend(["-ar", "48000", "-ac", "2", "-f", "s16le", "-"])
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return arr.reshape(-1, 2)


def shape_sfx_instance(
    clip: np.ndarray,
    cue: str,
    occurrence_idx: int,
    perspective: str = "close",
) -> tuple[np.ndarray, float]:
    """Vary consecutive SFX hits (`±3%` rate, `±1.5dB` gain) + acoustic perspective (`sound.md`)."""
    if len(clip) < 4:
        return clip, 0.0
    seed = (zlib.crc32(cue.encode("utf-8")) + occurrence_idx) & 0xFFFFFFFF
    # Strictly non-zero alternating cycle for repeats so consecutive hits never match
    rate_cycle = (-1.0, 0.75, -0.5, 1.0, -0.75, 0.5)
    gain_cycle = (0.8, -0.9, 0.4, -0.6, 1.0, -0.4)
    if occurrence_idx == 0:
        rate_norm = 0.0
        gain_norm = 0.0
    else:
        rate_norm = rate_cycle[(occurrence_idx + (seed % 6)) % len(rate_cycle)]
        gain_norm = gain_cycle[(occurrence_idx + ((seed >> 4) % 6)) % len(gain_cycle)]
    rate = 1.0 + rate_norm * 0.03  # +-3.0% pitch/speed
    gain_delta_db = gain_norm * 1.5  # +-1.5 dB

    if abs(rate - 1.0) > 1e-4:
        src_n = len(clip)
        dst_n = max(4, int(round(src_n / rate)))
        src_x = np.linspace(0.0, float(src_n - 1), num=src_n, dtype=np.float32)
        dst_x = np.linspace(0.0, float(src_n - 1), num=dst_n, dtype=np.float32)
        ch0 = np.interp(dst_x, src_x, clip[:, 0]).astype(np.float32)
        ch1 = np.interp(dst_x, src_x, clip[:, 1]).astype(np.float32)
        shaped = np.column_stack((ch0, ch1))
    else:
        shaped = clip

    persp = str(perspective or "close").lower()
    # Transient boost (+3 dB) strictly for direct ("close") short percussive clips <=150ms + 3ms edge micro-ramps
    if persp == "close" and len(shaped) <= int(0.15 * 48000):
        gain_delta_db += 3.0
    ramp = min(int(0.003 * 48000), len(shaped) // 4)
    if ramp > 1:
        r_in = np.linspace(0.0, 1.0, ramp, dtype=np.float32)[:, None]
        shaped = shaped.copy()
        shaped[:ramp] *= r_in
        shaped[-ramp:] *= r_in[::-1]

    if persp == "obstructed" and len(shaped) >= 5:
        # Soften high transients cleanly via 5-tap zero-phase moving average
        k = np.full(5, 0.2, dtype=np.float32)
        shaped = np.column_stack(
            (np.convolve(shaped[:, 0], k, mode="same"), np.convolve(shaped[:, 1], k, mode="same"))
        ).astype(np.float32)
        gain_delta_db -= 2.5
    elif persp == "distant" and len(shaped) >= 3:
        k = np.full(3, 1.0 / 3.0, dtype=np.float32)
        shaped = np.column_stack(
            (np.convolve(shaped[:, 0], k, mode="same"), np.convolve(shaped[:, 1], k, mode="same"))
        ).astype(np.float32)
        gain_delta_db -= 3.5

    return shaped, gain_delta_db


def build_audio_master(
    vo_raw: Path,
    out_dir: Path,
    bgm_stem: str | None = "bgm_tension.mp3",
    episode_json: Path | None = None,
    fps: int = 30,
    prefer_mit_audio: bool = True,
    audio_preset: str | None = None,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    preset_key = str(audio_preset or os.environ.get("V9_AUDIO_PRESET", "standard")).strip()
    pcfg = AUDIO_PRESETS.get(preset_key, AUDIO_PRESETS["standard"])
    used_bgm_files: list[str] = []
    used_sfx_files: list[str] = []
    vo_clean = out_dir / "vo_clean_48k.wav"
    room_tone = out_dir / "room_tone_48k.wav"
    bgm_duck = out_dir / "bgm_duck_48k.wav"
    sfx_bus = out_dir / "sfx_bus_48k.wav"
    pre_master = out_dir / "pre_master_48k.wav"
    master_wav = out_dir / "master_v9.wav"
    vo_rig_json = out_dir / "vo_rig_track.json"

    # 1. Clean TTS DSP (NO afftdn!): highpass -> boxy mud cut -> deesser BEFORE comp -> comp -> presence/air AFTER comp
    soxr_opt = ":resampler=soxr:precision=28" if _ffmpeg_has_soxr() else ""
    resample_filter = f"aresample=48000{soxr_opt}"
    vo_filter = (
        f"{resample_filter},"
        "highpass=f=80:p=2,"
        "equalizer=f=230:t=q:w=1.5:g=-2.5,"
        "deesser=i=0.38:m=0.5:f=0.5:s=o,"
        "acompressor=threshold=-18dB:ratio=3.0:attack=18:release=130:makeup=3.0,"
        "equalizer=f=3200:t=q:w=1.2:g=2.0,"
        "highshelf=f=9500:g=1.5,"
        "pan=stereo|c0=c0|c1=c0"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(vo_raw),
            "-af",
            vo_filter,
            "-c:a",
            "pcm_s16le",
            "-ar",
            "48000",
            str(vo_clean),
        ],
        check=True,
    )

    dur_sec = _probe_duration_sec(vo_clean)
    total_samples = max(1, int(round(dur_sec * 48000)))

    # 2. Generate calibrated -52.0 LUFS (post-filter) warm 60-450Hz room tone floor
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"anoisesrc=color=pink:r=48000:a=0.1:d={dur_sec:.4f}",
            "-af",
            "lowpass=f=450,highpass=f=60,pan=stereo|c0=c0|c1=c0",
            "-c:a",
            "pcm_s16le",
            str(room_tone),
        ],
        check=True,
    )
    with wave.open(str(room_tone), "rb") as wf:
        rt_arr = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    rt_rms = float(np.sqrt(np.mean(rt_arr * rt_arr))) if len(rt_arr) else 1e-6
    target_rt_rms = 10.0 ** (-52.0 / 20.0)
    if rt_rms > 1e-9:
        rt_arr = np.clip(rt_arr * (target_rt_rms / rt_rms), -0.99, 0.99)
        with wave.open(str(room_tone), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(48000)
            wf.writeframes((rt_arr * 32767.0).astype(np.int16).tobytes())

    # 3. Prepare Beat-Aware Multi-Act BGM Bus with 2.0kHz vocal pocket & VO sidechain compression
    bgm_raw_48k = out_dir / "bgm_raw_48k.wav"
    ep_loaded = load_json(episode_json) if (episode_json and episode_json.exists()) else None
    bgm_segments: list[tuple[Path, float, float]] = []
    bgm_drops: list[tuple[float, float]] = []
    if ep_loaded and ep_loaded.get("beats"):
        t_cur = 0.0
        for b in ep_loaded["beats"]:
            bd = float(b.get("durationSec", 0.0))
            stem_name = str(b.get("bgmStem") or bgm_stem or "")
            cand = resolve_bgm_file(stem_name, prefer_mit=prefer_mit_audio) if stem_name else None
            if cand and cand.exists() and bd > 0:
                used_bgm_files.append(str(cand.relative_to(PROJECT_ROOT)) if PROJECT_ROOT in cand.parents else str(cand))
                if bgm_segments and bgm_segments[-1][0] == cand:
                    prev_p, prev_s, prev_d = bgm_segments[-1]
                    bgm_segments[-1] = (prev_p, prev_s, prev_d + bd)
                else:
                    bgm_segments.append((cand, t_cur, bd))
            drop_ms = int(b.get("bgmDropMs") or 0)
            if drop_ms > 0 and bd > 0.3:
                drop_sec = min(1.2, max(0.3, drop_ms / 1000.0), max(0.25, bd * 0.65))
                bgm_drops.append((t_cur, min(dur_sec, t_cur + drop_sec)))
            t_cur += bd
    elif bgm_stem:
        cand = resolve_bgm_file(bgm_stem, prefer_mit=prefer_mit_audio)
        if cand and cand.exists():
            used_bgm_files.append(str(cand.relative_to(PROJECT_ROOT)) if PROJECT_ROOT in cand.parents else str(cand))
            bgm_segments.append((cand, 0.0, dur_sec))

    has_bgm = bool(bgm_segments)
    if has_bgm:
        bgm_canvas = np.zeros((total_samples, 2), dtype=np.float32)
        bgm_cache: dict[Path, np.ndarray] = {}
        fade_samples = int(0.8 * 48000)
        for seg_path, seg_start_sec, seg_dur_sec in bgm_segments:
            if seg_path not in bgm_cache:
                bgm_cache[seg_path] = _decode_sfx_to_48k_stereo(seg_path, apply_hpf_35=False)
            loop_src = bgm_cache[seg_path]
            if len(loop_src) == 0:
                continue
            s0 = int(round(seg_start_sec * 48000))
            s1 = min(total_samples, int(round((seg_start_sec + seg_dur_sec) * 48000)))
            need = max(0, s1 - s0)
            if need <= 0:
                continue
            tiled = np.resize(loop_src, (need, 2)).astype(np.float32)
            fi = min(fade_samples, need // 3)
            if fi > 1 and s0 > 0:
                ramp = np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
                tiled[:fi] *= ramp
                tiled[-fi:] *= ramp[::-1]
            bgm_canvas[s0:s1] += tiled

        # Automated 0.45s BGM tension vacuum before the 80% twist beat when opted in
        if ep_loaded and ep_loaded.get("enableTwistVacuum") and dur_sec >= 8.0 and not bgm_drops:
            t_vac = dur_sec * 0.80
            bgm_drops.append((max(0.0, t_vac - 0.45), t_vac))

        # Apply intentional BGM dropouts to room tone (`<=1.2s`) while keeping -52 LUFS room tone alive (`QA-AUD-02`)
        drop_fade = int(0.08 * 48000)
        for d_start_sec, d_end_sec in bgm_drops:
            ds = max(0, min(total_samples, int(round(d_start_sec * 48000))))
            de = max(ds, min(total_samples, int(round(d_end_sec * 48000))))
            if de > ds:
                pre0 = max(0, ds - drop_fade)
                if ds > pre0:
                    bgm_canvas[pre0:ds] *= np.linspace(1.0, 0.0, ds - pre0, dtype=np.float32)[:, None]
                bgm_canvas[ds:de] = 0.0
                post1 = min(total_samples, de + drop_fade)
                if post1 > de:
                    bgm_canvas[de:post1] *= np.linspace(0.0, 1.0, post1 - de, dtype=np.float32)[:, None]

        with wave.open(str(bgm_raw_48k), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(48000)
            wf.writeframes((np.clip(bgm_canvas, -0.99, 0.99) * 32767.0).astype(np.int16).tobytes())

        hp_hz = int(pcfg.get("bgm_highpass_hz", 0))
        if bool(pcfg.get("split_sub_120", False)):
            sub_ratio = float(pcfg.get("sub_ratio", 6.0))
            bgm_fc = (
                "[0:a]volume=-18.5dB,asplit=2[b_lo][b_hi];"
                "[b_lo]lowpass=f=120[lo];"
                "[1:a]asplit=2[v1][v2];"
                f"[lo][v1]sidechaincompress=threshold=0.020:ratio={sub_ratio:.1f}:attack=12:release=320:makeup=1[lo_d];"
                "[b_hi]highpass=f=120,equalizer=f=2000:t=q:w=1.0:g=-3.5[hi];"
                "[hi][v2]sidechaincompress=threshold=0.030:ratio=3.5:attack=18:release=360:makeup=1[hi_d];"
                "[lo_d][hi_d]amix=inputs=2:normalize=0[out]"
            )
        else:
            hp_clause = f"highpass=f={hp_hz}:p=2," if hp_hz > 0 else ""
            bgm_fc = (
                f"[0:a]volume=-18.5dB,{hp_clause}equalizer=f=2000:t=q:w=1.0:g=-3.5[bgm];"
                "[bgm][1:a]sidechaincompress=threshold=0.025:ratio=6.0:attack=18:release=360:makeup=1[out]"
            )

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(bgm_raw_48k),
                "-i",
                str(vo_clean),
                "-filter_complex",
                bgm_fc,
                "-map",
                "[out]",
                "-c:a",
                "pcm_s16le",
                "-ar",
                "48000",
                str(bgm_duck),
            ],
            check=True,
        )

    # 4. Sample-accurate NumPy SFX bus with J-cut lead (-50ms), non-repeat variation, & sub-pulse clamp
    sfx_canvas = np.zeros((total_samples, 2), dtype=np.float32)
    sfx_cache: dict[tuple[str, bool], np.ndarray] = {}
    cue_counts: dict[str, int] = {}
    if episode_json and episode_json.exists():
        ep = load_json(episode_json)
        t_cursor = 0.0
        for beat in ep.get("beats", []):
            b_dur = float(beat.get("durationSec", 0.0))
            for sfx in beat.get("sfxCues") or []:
                cue = str(sfx.get("cue", ""))
                sfx_file = resolve_sfx_file(cue, prefer_mit=prefer_mit_audio)
                use_synth = cue.startswith("synth:") or (sfx_file is None and is_supported_synth_cue(cue))
                if not use_synth and sfx_file is None:
                    continue
                is_sub = cue in ("sub_pulse_tight", "sub_drop", "synth:sub_drop")
                occ = cue_counts.get(cue, 0)
                cue_counts[cue] = occ + 1
                if use_synth:
                    used_sfx_files.append(f"synth:{normalize_synth_cue(cue)}")
                    seed = (zlib.crc32(normalize_synth_cue(cue).encode("utf-8")) + occ * 17) & 0xFFFFFFFF
                    raw_clip = synth_sfx_48k_stereo(cue, seed=seed, pan=0.0)
                else:
                    assert sfx_file is not None
                    used_sfx_files.append(str(sfx_file.relative_to(PROJECT_ROOT)) if PROJECT_ROOT in sfx_file.parents else str(sfx_file))
                    key = (str(sfx_file), is_sub)
                    if key not in sfx_cache:
                        sfx_cache[key] = _decode_sfx_to_48k_stereo(sfx_file, apply_hpf_35=is_sub)
                    raw_clip = sfx_cache[key]
                clip, delta_db = shape_sfx_instance(
                    raw_clip,
                    cue=cue,
                    occurrence_idx=occ,
                    perspective=str(sfx.get("perspective", "close")),
                )

                jcut_ms = int(sfx.get("jCutLeadMs", -50))
                start_sec = max(0.0, t_cursor + (jcut_ms / 1000.0))
                s0 = int(round(start_sec * 48000))
                if s0 >= total_samples:
                    continue

                vol_db = float(sfx.get("gainDb", -10.0)) + delta_db
                if is_sub:
                    vol_db = min(vol_db, -4.5)
                gain = 10.0 ** (vol_db / 20.0)

                pan = max(-0.35, min(0.35, float(sfx.get("pan", 0.0))))
                left_g = gain * (1.0 - max(0.0, pan))
                right_g = gain * (1.0 + min(0.0, pan))

                take = min(len(clip), total_samples - s0)
                sfx_canvas[s0 : s0 + take, 0] += clip[:take, 0] * left_g
                sfx_canvas[s0 : s0 + take, 1] += clip[:take, 1] * right_g
            t_cursor += b_dur

    # Mix all 48kHz stereo stems cleanly in float32, then master via FFmpeg loudnorm
    def _read_48k_stereo(p: Path) -> np.ndarray:
        with wave.open(str(p), "rb") as wf:
            raw = wf.readframes(wf.getnframes())
            arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            if wf.getnchannels() == 1:
                arr = np.repeat(arr[:, None], 2, axis=1)
            else:
                arr = arr.reshape(-1, 2)
        out = np.zeros((total_samples, 2), dtype=np.float32)
        take = min(len(arr), total_samples)
        out[:take] = arr[:take]
        return out

    # 4b. Per-world ambience canvas with -150ms J-cut lead & 120ms cosine crossfade (-32 LUFS)
    world_ambience_canvas = np.zeros((total_samples, 2), dtype=np.float32)
    if ep_loaded and ep_loaded.get("beats"):
        amb_cache: dict[Path, np.ndarray] = {}
        t_amb = 0.0
        jcut_amb = int(0.150 * 48000)
        xfade_amb = int(0.120 * 48000)
        amb_gain = 10.0 ** (-32.0 / 20.0)
        for beat in ep_loaded["beats"]:
            b_dur = float(beat.get("durationSec", 0.0))
            amb_stem = str(beat.get("ambienceStem") or "").strip()
            amb_p = resolve_bgm_file(amb_stem, prefer_mit=prefer_mit_audio) if amb_stem else None
            if amb_p and amb_p.is_file() and b_dur > 0:
                if amb_p not in amb_cache:
                    amb_cache[amb_p] = _decode_sfx_to_48k_stereo(amb_p, apply_hpf_35=True)
                src = amb_cache[amb_p]
                if len(src) > 0:
                    s0 = max(0, int(round(t_amb * 48000)) - jcut_amb)
                    s1 = min(total_samples, int(round((t_amb + b_dur) * 48000)))
                    need = max(0, s1 - s0)
                    if need > 0:
                        tiled = np.resize(src, (need, 2)).astype(np.float32) * amb_gain
                        xf = min(xfade_amb, need // 3)
                        if xf > 1:
                            cos_in = (0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, xf, dtype=np.float32)))[:, None]
                            tiled[:xf] *= cos_in
                            tiled[-xf:] *= cos_in[::-1]
                        world_ambience_canvas[s0:s1] += tiled
            t_amb += b_dur

    mix_arr = _read_48k_stereo(vo_clean) + _read_48k_stereo(room_tone) + sfx_canvas + world_ambience_canvas
    if has_bgm and bgm_duck.exists():
        mix_arr += _read_48k_stereo(bgm_duck)
    mix_arr = np.clip(mix_arr, -0.99, 0.99)

    with wave.open(str(pre_master), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(48000)
        wf.writeframes((mix_arr * 32767.0).astype(np.int16).tobytes())

    # Save standalone SFX bus only if needed cleanly for inspection
    if np.any(sfx_canvas):
        with wave.open(str(sfx_bus), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(48000)
            wf.writeframes((np.clip(sfx_canvas, -0.99, 0.99) * 32767.0).astype(np.int16).tobytes())

    # Two-Pass Linear Loudness Master with preset LRA + 4x oversampled 192kHz true-peak ceiling
    target_lra = float(pcfg.get("lra", 3.2))
    lim_4x = (
        f"aresample=192000{soxr_opt},"
        "alimiter=limit=0.84:attack=3:release=40:asc=true:level=disabled,"
        f"aresample=48000{soxr_opt}"
    )
    pass1 = measure_loudness(pre_master)
    if -70.0 <= pass1["input_i"] <= -1.0:
        af_master = (
            f"loudnorm=I=-14.2:TP=-1.0:LRA={target_lra:.1f}:linear=true:"
            f"measured_I={pass1['input_i']:.2f}:measured_TP={pass1['input_tp']:.2f}:"
            f"measured_LRA={pass1['input_lra']:.2f}:measured_thresh={pass1['input_thresh']:.2f}:"
            f"offset={pass1['target_offset']:.2f},"
            f"{lim_4x}"
        )
    else:
        af_master = f"loudnorm=I=-14.2:TP=-1.0:LRA={target_lra:.1f},{lim_4x}"

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(pre_master),
            "-af",
            af_master,
            "-c:a",
            "pcm_s16le",
            "-ar",
            "48000",
            str(master_wav),
        ],
        check=True,
    )

    stats = measure_loudness(master_wav)
    rig = extract_vo_rig_track(vo_clean, vo_rig_json, fps=fps)

    # QA-AUD-01 verification + pure-NumPy spectral/stereo audit
    spec_rep = audit_master_audio(master_wav, preset=preset_key, out_json=out_dir / "audio_master_report.json")
    if not (-15.2 <= stats["input_i"] <= -13.2):
        raise RuntimeError(f"QA-AUD-01 FAIL: integrated loudness {stats['input_i']:.2f} LUFS out of [-15.2, -13.2]")
    if stats["input_tp"] > -0.8:
        raise RuntimeError(f"QA-AUD-01 FAIL: true peak {stats['input_tp']:.2f} dBTP > -0.8 dBTP")

    return {
        "voCleanPath": str(vo_clean),
        "masterWavPath": str(master_wav),
        "voRigPath": str(vo_rig_json),
        "durationSec": round(dur_sec, 4),
        "lufs": stats["input_i"],
        "truePeakDb": stats["input_tp"],
        "lra": stats["input_lra"],
        "subBassPct": spec_rep["subBassPct"],
        "stereoCorrelation": spec_rep["stereoCorrelation"],
        "rigFrames": len(rig["frames"]),
        "audioSourcesUsed": {
            "bgm": sorted(set(used_bgm_files)),
            "sfx": sorted(set(used_sfx_files)),
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run V9 audio DSP mastering + lip-sync extraction.")
    parser.add_argument("--vo-raw", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument("--bgm", default="bgm_tension.mp3")
    parser.add_argument("--episode", type=Path, default=None)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--preset", choices=tuple(AUDIO_PRESETS.keys()), default=None, help="Audio dynamics preset (standard/zack_dry_explainer/imax_cinematic/dark_glass)")
    parser.add_argument("--legacy-audio", action="store_true", help="Prefer legacy assets/audio/ instead of assets/audio_mit/")
    args = parser.parse_args(argv)

    result = build_audio_master(
        vo_raw=args.vo_raw,
        out_dir=args.out_dir,
        bgm_stem=None if args.bgm.lower() == "none" else args.bgm,
        episode_json=args.episode,
        fps=args.fps,
        prefer_mit_audio=not args.legacy_audio,
        audio_preset=args.preset,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
