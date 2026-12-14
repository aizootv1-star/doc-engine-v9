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
from pathlib import Path
from typing import Any

import numpy as np

from v9_common import AUDIO_VAULT_DIR, atomic_write_json, load_json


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
    for f_idx in range(total_video_frames):
        norm_e = min(1.0, rms_list[f_idx] / norm_denom)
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
                "rms": round(norm_e, 4),
                "zcr": round(zcr, 4),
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


def _decode_sfx_to_48k_stereo(sfx_path: Path, apply_hpf_35: bool = False) -> np.ndarray:
    """Decode any vault MP3/WAV into a clean 48kHz stereo float32 array via ffmpeg."""
    cmd = ["ffmpeg", "-v", "error", "-i", str(sfx_path)]
    if apply_hpf_35:
        cmd.extend(["-af", "highpass=f=35"])
    cmd.extend(["-ar", "48000", "-ac", "2", "-f", "s16le", "-"])
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return arr.reshape(-1, 2)


def build_audio_master(
    vo_raw: Path,
    out_dir: Path,
    bgm_stem: str | None = "bgm_tension.mp3",
    episode_json: Path | None = None,
    fps: int = 30,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    vo_clean = out_dir / "vo_clean_48k.wav"
    room_tone = out_dir / "room_tone_48k.wav"
    bgm_duck = out_dir / "bgm_duck_48k.wav"
    sfx_bus = out_dir / "sfx_bus_48k.wav"
    pre_master = out_dir / "pre_master_48k.wav"
    master_wav = out_dir / "master_v9.wav"
    vo_rig_json = out_dir / "vo_rig_track.json"

    # 1. Clean TTS DSP (NO afftdn!), upfront 48kHz resample (avoid Termux ARM64 libsoxr SIGSEGV), stereo output
    is_android = "ANDROID_ROOT" in os.environ or "com.termux" in os.environ.get("PREFIX", "") or "ai.antigem" in str(AUDIO_VAULT_DIR)
    resample_filter = "aresample=48000" if is_android else "aresample=48000:resampler=soxr:precision=28"
    vo_filter = (
        f"{resample_filter},"
        "highpass=f=85:p=2,"
        "equalizer=f=220:t=q:w=1.4:g=-1.8,"
        "equalizer=f=3200:t=q:w=1.1:g=2.0,"
        "deesser=i=0.35:m=0.5:f=0.5:s=o,"
        "acompressor=threshold=-20dB:ratio=2.8:attack=12:release=140:makeup=2.0,"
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

    # 2. Generate subtle brown-pink -52 LUFS warm room tone floor
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"anoisesrc=color=brown:r=48000:a=0.0025:d={dur_sec:.4f}",
            "-af",
            "lowpass=f=450,highpass=f=60,pan=stereo|c0=c0|c1=c0,volume=-14dB",
            "-c:a",
            "pcm_s16le",
            str(room_tone),
        ],
        check=True,
    )

    # 3. Prepare ducked BGM stem cleanly (loop to 48kHz WAV first, then sidechaincompress)
    bgm_path = (AUDIO_VAULT_DIR / bgm_stem) if bgm_stem else None
    bgm_raw_48k = out_dir / "bgm_raw_48k.wav"
    has_bgm = bgm_path is not None and bgm_path.exists()
    if has_bgm and bgm_path is not None:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-stream_loop",
                "-1",
                "-i",
                str(bgm_path),
                "-t",
                f"{dur_sec:.4f}",
                "-c:a",
                "pcm_s16le",
                "-ar",
                "48000",
                "-ac",
                "2",
                str(bgm_raw_48k),
            ],
            check=True,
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
                "[0:a]volume=-18.5dB[bgm];[bgm][1:a]sidechaincompress=threshold=0.022:ratio=4.5:attack=25:release=360:makeup=1[out]",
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

    # 4. Sample-accurate NumPy SFX bus with J-cut lead (-50ms), stereo pan, & sub-pulse clamp
    sfx_canvas = np.zeros((total_samples, 2), dtype=np.float32)
    sfx_cache: dict[tuple[str, bool], np.ndarray] = {}
    if episode_json and episode_json.exists():
        ep = load_json(episode_json)
        t_cursor = 0.0
        for beat in ep.get("beats", []):
            b_dur = float(beat.get("durationSec", 0.0))
            for sfx in beat.get("sfxCues") or []:
                cue = str(sfx.get("cue", ""))
                sfx_file = AUDIO_VAULT_DIR / f"{cue}.mp3"
                if not sfx_file.exists():
                    continue
                is_sub = cue == "sub_pulse_tight"
                key = (cue, is_sub)
                if key not in sfx_cache:
                    sfx_cache[key] = _decode_sfx_to_48k_stereo(sfx_file, apply_hpf_35=is_sub)
                clip = sfx_cache[key]

                jcut_ms = int(sfx.get("jCutLeadMs", -50))
                start_sec = max(0.0, t_cursor + (jcut_ms / 1000.0))
                s0 = int(round(start_sec * 48000))
                if s0 >= total_samples:
                    continue

                vol_db = float(sfx.get("gainDb", -10.0))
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

    mix_arr = _read_48k_stereo(vo_clean) + _read_48k_stereo(room_tone) + sfx_canvas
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

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(pre_master),
            "-af",
            "loudnorm=I=-14.2:TP=-1.0:LRA=7.0",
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

    # QA-AUD-01 verification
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
        "rigFrames": len(rig["frames"]),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run V9 audio DSP mastering + lip-sync extraction.")
    parser.add_argument("--vo-raw", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument("--bgm", default="bgm_tension.mp3")
    parser.add_argument("--episode", type=Path, default=None)
    parser.add_argument("--fps", type=int, default=30)
    args = parser.parse_args(argv)

    result = build_audio_master(
        vo_raw=args.vo_raw,
        out_dir=args.out_dir,
        bgm_stem=None if args.bgm.lower() == "none" else args.bgm,
        episode_json=args.episode,
        fps=args.fps,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
