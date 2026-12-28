#!/usr/bin/env python3
"""Zero-Install MIT Production Bridge for `vendor/lemo_extras/` (`lemo_qa_bridge.py`).

Adapts the highest-ROI MIT tools from `lemomo-ai/lemo-opuscar` (`main @ 439b98a`)
so they run identically on **Termux ARM64** AND **GitHub Cloud x64** using only:
  stdlib + numpy + scipy + Pillow + ffmpeg/ffprobe (ZERO cv2, ZERO librosa, ZERO soxr required).

Subcommands:
  analyze-mp4 <file.mp4> [--flat 0.6] [--max-flat-sec 2.2] [--spike-level 40]
                         [--max-spike-pct 4.0] [--events <episode.v9.json>] [--json]
  sub-bass    <file.mp4|wav> [--json]
  bake-shadows <height.bin|height.png> --out <shadow.png> [--width-km 100] [--height-km 100]
               [--gw W --gh H] [--ex 3.2] [--sun-alt 20.5] [--sun-az 295] [--reach-km 40]
  solar-vec   --year Y --month M --day D --utc-hour H --lat LAT --lon LON [--json]
  slice-foley <out_dir> <src_name>=<audio_file> [...]
"""

from __future__ import annotations

import argparse
import fractions
import json
import math
import subprocess
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.signal import butter, find_peaks, resample_poly, sosfilt

try:
    import soundfile as _sf  # type: ignore
except ImportError:
    _sf = None

try:
    import soxr as _soxr  # type: ignore
except ImportError:
    _soxr = None


def _probe_video(media_path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration",
        "-of", "json", str(media_path),
    ]
    data = json.loads(subprocess.check_output(cmd, text=True))
    streams = data.get("streams") or []
    vstream = next((s for s in streams if s.get("codec_type") == "video"), None)
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    fps = 30.0
    if vstream and vstream.get("r_frame_rate"):
        try:
            fps = float(fractions.Fraction(vstream["r_frame_rate"]))
        except Exception:
            fps = 30.0
    if not (1.0 <= fps <= 240.0):
        fps = 30.0
    dur = float((data.get("format") or {}).get("duration") or 0.0)
    return {
        "fps": fps,
        "duration_sec": dur,
        "has_video": vstream is not None,
        "has_audio": has_audio,
        "width": int(vstream["width"]) if vstream and vstream.get("width") else 0,
        "height": int(vstream["height"]) if vstream and vstream.get("height") else 0,
    }


def _decode_audio_mono_f32(media_path: Path, sr: int = 24000) -> np.ndarray:
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(media_path), "-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
        capture_output=True,
    )
    if proc.returncode != 0 or not proc.stdout:
        return np.zeros(0, dtype=np.float32)
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def measure_sub_bass(media_path: Path, sr: int = 48000) -> dict[str, Any]:
    """Port of `lowcheck.py`: band energy (20-60 / 60-120 / 120-500 Hz) relative to 20-20000 Hz in dB."""
    x = _decode_audio_mono_f32(media_path, sr=sr).astype(np.float64)
    if len(x) < 1024:
        return {"ok": True, "has_audio": False, "detail": "Audio stream absent or <1024 samples"}
    freqs = np.fft.rfftfreq(len(x), 1.0 / sr)
    power = np.abs(np.fft.rfft(x)) ** 2
    total = float(power[(freqs >= 20.0) & (freqs < 20000.0)].sum())
    if total <= 1e-18:
        return {"ok": True, "has_audio": True, "silent": True, "band_20_60_db": -99.0, "band_60_120_db": -99.0, "band_120_500_db": -99.0}

    def band_db(lo: float, hi: float) -> float:
        p = float(power[(freqs >= lo) & (freqs < hi)].sum())
        return round(10.0 * math.log10(max(p, 1e-24) / total), 2)

    b_sub = band_db(20.0, 60.0)
    b_bass = band_db(60.0, 120.0)
    b_lowmid = band_db(120.0, 500.0)
    # Warn only if extreme sub-bass rumble dominates the whole mix (> -2 dB)
    ok = b_sub < -2.0 and b_bass < -1.0
    return {
        "ok": ok,
        "has_audio": True,
        "silent": False,
        "band_20_60_db": b_sub,
        "band_60_120_db": b_bass,
        "band_120_500_db": b_lowmid,
    }


def _extract_event_times(events_path: Path) -> list[tuple[float, str]]:
    """Read either `episode.v9.json` beat starts/SFX or generic `events.json` (`ev: [{t, type}]`)."""
    data = json.loads(events_path.read_text(encoding="utf-8"))
    out: list[tuple[float, str]] = []
    if isinstance(data.get("ev"), list):
        for e in data["ev"]:
            if isinstance(e, dict) and "t" in e:
                out.append((float(e["t"]), str(e.get("type") or "hit")))
        return out
    cur_t = 0.0
    for b in data.get("beats") or []:
        dur = float(b.get("durationSec") or 0.0)
        if b.get("tensionPeak") or b.get("sfxCues"):
            out.append((cur_t, str(b.get("id") or "beat")))
        cur_t += dur
    return out


def detect_alternating_strobe(
    frames_gray: np.ndarray,
    fps: float = 30.0,
    min_jump: float = 1.5,
    min_run: int = 6,
) -> dict[str, Any]:
    """Detect consecutive odd/even frame luma strobing (e.g. concurrency>=2 tab shader mismatch)."""
    if len(frames_gray) < 4:
        return {"ok": True, "max_alt_run": 0, "alt_pairs_total": 0, "peak_start_sec": 0.0, "mean_alt_jump": 0.0, "min_run": min_run}
    lum = frames_gray.astype(np.float32).mean(axis=(1, 2))
    d = np.diff(lum)
    is_alt = (np.abs(d[:-1]) >= min_jump) & (np.abs(d[1:]) >= min_jump) & (d[:-1] * d[1:] < 0)
    run = max_run = best_start = 0
    for idx, flag in enumerate(is_alt):
        if flag:
            run += 1
            if run > max_run:
                max_run = run
                best_start = idx - run + 1
        else:
            run = 0
    alt_vals = np.abs(d[:-1][is_alt])
    mean_jump = round(float(alt_vals.mean()), 3) if len(alt_vals) > 0 else 0.0
    return {
        "ok": max_run < min_run,
        "max_alt_run": int(max_run),
        "alt_pairs_total": int(is_alt.sum()),
        "peak_start_sec": round(best_start / max(fps, 1e-6), 3),
        "mean_alt_jump": mean_jump,
        "min_jump": min_jump,
        "min_run": min_run,
    }


def analyze_mp4(
    mp4_path: Path,
    flat_threshold: float = 0.6,
    max_flat_sec: float = 2.2,
    spike_level: int = 40,
    max_spike_pct: float = 4.0,
    events_path: Path | None = None,
    strict_flicker: bool = False,
) -> dict[str, Any]:
    """Unified motion + flat-stretch + flicker + onset + sub-bass report (`rhythm_report` + `flicker` + `motioncheck` + `lowcheck`)."""
    meta = _probe_video(mp4_path)
    fps = meta["fps"]
    w, h = 320, 180
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(mp4_path), "-vf", f"scale={w}:{h},format=gray", "-f", "rawvideo", "-"],
        capture_output=True,
    )
    if proc.returncode != 0 or not proc.stdout:
        return {"ok": False, "error": f"Failed to decode video frames from {mp4_path}"}

    fr = np.frombuffer(proc.stdout, dtype=np.uint8).reshape(-1, h, w).astype(np.int16)
    n_frames = len(fr)
    dur = n_frames / fps if fps > 0 else meta["duration_sec"]

    # Motion energy & hard cuts (adapted from rhythm_report.py + motioncheck.py)
    if n_frames >= 2:
        diff = np.r_[0.0, np.abs(np.diff(fr.astype(np.float32), axis=0)).mean(axis=(1, 2))]
    else:
        diff = np.zeros(n_frames, dtype=np.float32)
    med = ndimage.median_filter(diff, size=min(25, max(3, n_frames | 1))) if n_frames >= 3 else diff
    cuts = [round(i / fps, 3) for i in range(2, n_frames) if diff[i] > 6.0 * max(float(med[i]), 0.5) and diff[i] > 8.0]

    flat_mask = diff < flat_threshold
    flat_stretches: list[tuple[float, float]] = []
    run_start = 0
    run_len = 0
    for idx, is_flat in enumerate(np.append(flat_mask, False)):
        if is_flat:
            if run_len == 0:
                run_start = idx
            run_len += 1
        else:
            if run_len > 0:
                span_sec = run_len / fps
                if span_sec > max_flat_sec:
                    flat_stretches.append((round(run_start / fps, 2), round((run_start + run_len) / fps, 2)))
                run_len = 0

    # Temporal flicker spike detector (adapted from flow-field/demo/tools/flicker.py)
    if n_frames >= 3:
        spike_pcts = []
        for k in range(1, n_frames - 1):
            a, b, c = fr[k - 1], fr[k], fr[k + 1]
            spike = ((b - np.maximum(a, c)) > spike_level) | ((np.minimum(a, c) - b) > spike_level)
            spike_pcts.append(float(spike.mean() * 100.0))
        flicker_mean = round(float(np.mean(spike_pcts)), 3)
        flicker_max = round(float(np.max(spike_pcts)), 3)
        flicker_peak_sec = round((int(np.argmax(spike_pcts)) + 1) / fps, 3)
    else:
        flicker_mean = 0.0
        flicker_max = 0.0
        flicker_peak_sec = 0.0

    # Alternating odd/even strobe detector (catches multi-tab shader/material mismatch like L074 15Hz blink)
    alt_strobe = detect_alternating_strobe(fr, fps=fps)

    # Audio spectral-flux onsets & silences (adapted from rhythm_report.py)
    audio_info: dict[str, Any] = {"has_audio": meta["has_audio"], "onsets_count": 0, "onsets_per_sec": 0.0, "quiet_windows_sec": []}
    if meta["has_audio"]:
        sr = 24000
        x = _decode_audio_mono_f32(mp4_path, sr=sr)
        if len(x) >= 1024:
            hop = 240
            nfft = 1024
            padded = np.pad(x, (0, nfft))
            win_frames = np.lib.stride_tricks.sliding_window_view(padded, nfft)[::hop] * np.hanning(nfft)
            spec = np.abs(np.fft.rfft(win_frames, axis=1))
            flux = np.r_[0.0, np.maximum(0.0, np.diff(np.log1p(spec * 10.0), axis=0)).sum(1)]
            scale = float(np.percentile(flux, 99)) + 1e-9
            flux = flux / scale
            thr = ndimage.median_filter(flux, size=min(31, max(3, len(flux) | 1))) + 0.12
            peaks, _ = find_peaks(flux, height=thr, distance=max(1, int(0.07 * sr / hop)))
            onsets = peaks * (hop / float(sr))
            half_sec = int(round(sr * 0.5))
            quiet = []
            for s0 in range(0, max(0, len(x) - half_sec + 1), half_sec):
                seg = x[s0 : s0 + half_sec]
                db = 20.0 * math.log10(float(np.sqrt(np.mean(seg * seg))) + 1e-9)
                if db < -45.0:
                    quiet.append(round(s0 / float(sr), 2))
            audio_info = {
                "has_audio": True,
                "onsets_count": int(len(onsets)),
                "onsets_per_sec": round(len(onsets) / max(len(x) / float(sr), 0.01), 2),
                "quiet_windows_sec": quiet[:20],
            }
            if events_path and events_path.is_file() and len(onsets) > 0:
                evs = _extract_event_times(events_path)
                offsets = []
                for t_ev, label in evs:
                    j = int(np.argmin(np.abs(onsets - t_ev)))
                    offsets.append({"t": round(t_ev, 3), "label": label, "offset_ms": round(float((onsets[j] - t_ev) * 1000.0), 1)})
                if offsets:
                    ab = [abs(o["offset_ms"]) for o in offsets]
                    audio_info["alignment"] = {
                        "hits_checked": len(offsets),
                        "median_abs_ms": round(float(np.median(ab)), 1),
                        "within_60ms": int(sum(1 for v in ab if v <= 60.0)),
                    }
        audio_info["sub_bass"] = measure_sub_bass(mp4_path)

    flicker_ok = flicker_max <= max_spike_pct if strict_flicker else True
    strobe_ok = bool(alt_strobe["ok"])
    flat_ok = len(flat_stretches) == 0
    sub_ok = True
    if audio_info.get("sub_bass", {}).get("has_audio"):
        sub_ok = bool(audio_info["sub_bass"].get("ok", True))

    warnings: list[str] = []
    if not flat_ok:
        warnings.append(f"{len(flat_stretches)} flat stretch(es) > {max_flat_sec}s: {flat_stretches[:4]}")
    if flicker_max > max_spike_pct:
        warnings.append(f"Flicker spike max={flicker_max}% at {flicker_peak_sec}s (thr={max_spike_pct}%)")
    if not strobe_ok:
        warnings.append(
            f"Alternating strobe detected: max_alt_run={alt_strobe['max_alt_run']} frames at "
            f"{alt_strobe['peak_start_sec']}s (mean_jump={alt_strobe['mean_alt_jump']} luma; likely concurrency>=2 material mismatch)"
        )
    if not sub_ok:
        warnings.append(f"Sub-bass imbalance: {audio_info['sub_bass']}")

    return {
        "ok": flat_ok and flicker_ok and strobe_ok,
        "file": str(mp4_path),
        "fps": round(fps, 3),
        "frames": n_frames,
        "duration_sec": round(dur, 2),
        "motion": {
            "mean": round(float(diff.mean()), 3),
            "median": round(float(np.median(diff)), 3),
            "hard_cuts_count": len(cuts),
            "hard_cuts_sec": cuts[:30],
            "flat_stretches_gt_max": flat_stretches,
        },
        "flicker": {
            "mean_spike_pct": flicker_mean,
            "max_spike_pct": flicker_max,
            "peak_sec": flicker_peak_sec,
            "spike_level": spike_level,
            "alternating_strobe": alt_strobe,
        },
        "audio": audio_info,
        "warnings": warnings,
    }


def solar_position(year: int, month: int, day: int, utc_hours: float, lat: float, lon: float) -> tuple[float, float]:
    """NOAA Meeus solar position (~0.01 deg): returns (altitude_deg, azimuth_deg_from_north_cw)."""
    y, m = year, month
    if m <= 2:
        y, m = y - 1, m + 12
    a = y // 100
    b = 2 - a + a // 4
    jd = int(365.25 * (y + 4716)) + int(30.6001 * (m + 1)) + day + b - 1524.5 + utc_hours / 24.0
    t = (jd - 2451545.0) / 36525.0
    l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360.0
    mm = 357.52911 + t * (35999.05029 - 0.0001537 * t)
    ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
    r = math.radians
    c = (
        math.sin(r(mm)) * (1.914602 - t * (0.004817 + 0.000014 * t))
        + math.sin(r(2 * mm)) * (0.019993 - 0.000101 * t)
        + math.sin(r(3 * mm)) * 0.000289
    )
    lam = l0 + c - 0.00569 - 0.00478 * math.sin(r(125.04 - 1934.136 * t))
    eps0 = 23.0 + (26.0 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60.0) / 60.0
    eps = eps0 + 0.00256 * math.cos(r(125.04 - 1934.136 * t))
    dec = math.degrees(math.asin(math.sin(r(eps)) * math.sin(r(lam))))
    yy = math.tan(r(eps / 2.0)) ** 2
    eqt = 4.0 * math.degrees(
        yy * math.sin(2 * r(l0))
        - 2 * ecc * math.sin(r(mm))
        + 4 * ecc * yy * math.sin(r(mm)) * math.cos(2 * r(l0))
        - 0.5 * yy * yy * math.sin(4 * r(l0))
        - 1.25 * ecc * ecc * math.sin(2 * r(mm))
    )
    tst = (utc_hours * 60.0 + eqt + 4.0 * lon) % 1440.0
    ha = tst / 4.0 - 180.0
    cos_zen = max(-1.0, min(1.0, math.sin(r(lat)) * math.sin(r(dec)) + math.cos(r(lat)) * math.cos(r(dec)) * math.cos(r(ha))))
    zen = math.degrees(math.acos(cos_zen))
    az = math.degrees(math.atan2(math.sin(r(ha)), math.cos(r(ha)) * math.sin(r(lat)) - math.tan(r(dec)) * math.cos(r(lat)))) + 180.0
    return 90.0 - zen, az % 360.0


def solar_to_three_vec(alt_deg: float, az_deg: float) -> list[float]:
    """Convert (altitude, azimuth CW from North) into Three.js unit vector (x=East, y=Up, z=South)."""
    alt = math.radians(alt_deg)
    az = math.radians(az_deg)
    ca = math.cos(alt)
    return [round(ca * math.sin(az), 5), round(math.sin(alt), 5), round(-ca * math.cos(az), 5)]


def bake_terrain_shadows(
    height_path: Path,
    out_path: Path,
    width_km: float = 100.0,
    height_km: float = 100.0,
    gw: int = 0,
    gh: int = 0,
    ex: float = 3.2,
    sun_alt_deg: float = 20.5,
    sun_az_deg: float = 295.0,
    reach_km: float = 40.0,
    up: int = 1,
) -> dict[str, Any]:
    """Bake zero-shimmer low-sun penumbra shadows (`map-explainer/demo/tools/bake.py`)."""
    if height_path.suffix.lower() == ".bin":
        if gw <= 0 or gh <= 0:
            raise ValueError("--gw and --gh are required for raw float32 .bin height grids")
        h = np.fromfile(height_path, dtype="<f4").reshape(gh, gw)
    else:
        im = Image.open(height_path).convert("L")
        h = np.asarray(im, dtype=np.float32) * (4000.0 / 255.0)
    y = np.maximum(h, 0.0) / 1000.0 * ex
    if up > 1:
        y = ndimage.zoom(y, up, order=1)
    hh, ww = y.shape
    sun = solar_to_three_vec(sun_alt_deg, sun_az_deg)
    hor = max(1e-6, math.hypot(sun[0], sun[2]))
    tan_el = max(0.02, sun[1] / hor)
    dx, dz = sun[0] / hor, sun[2] / hor
    kx = width_km / max(1, ww - 1)
    kz = height_km / max(1, hh - 1)
    step = min(kx, kz) * 0.75
    rr0, cc0 = np.mgrid[0:hh, 0:ww].astype(np.float32)
    occ = np.zeros_like(y)
    d = step
    while d < reach_km:
        rr = rr0 + dz * d / kz
        cc = cc0 + dx * d / kx
        hs = ndimage.map_coordinates(y, [rr, cc], order=1, mode="nearest")
        ray = y + d * tan_el
        occ = np.maximum(occ, (hs - ray) / (0.02 + d * 0.04))
        d += step * (1.0 + d / 25.0)
    lit = np.clip(1.0 - occ, 0.0, 1.0)
    lit = lit * lit * (3.0 - 2.0 * lit)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((lit * 255.0 + 0.5).astype(np.uint8)).save(out_path)
    return {
        "ok": True,
        "out": str(out_path),
        "width": ww,
        "height": hh,
        "shadowed_ratio": round(float((lit < 0.5).mean()), 4),
    }


def slice_foley_grains(out_dir: Path, named_paths: list[tuple[str, Path]]) -> dict[str, Any]:
    """Slice real CC0 recordings into tagged `tap`/`stroke`/`squeak` grains (`foley_lib.py`, soxr-optional)."""
    sr_target = 48000
    out_dir.mkdir(parents=True, exist_ok=True)
    hp = lambda x, f: sosfilt(butter(2, f, "high", fs=sr_target, output="sos"), x)
    lib: list[dict[str, Any]] = []
    for name, path in named_paths:
        if _sf is not None:
            y, sr = _sf.read(str(path), always_2d=True)
            y = y.mean(1).astype(np.float64)
        else:
            sr = sr_target
            y = _decode_audio_mono_f32(path, sr=sr_target).astype(np.float64)
        if sr != sr_target:
            if _soxr is not None:
                y = _soxr.resample(y, sr, sr_target)
            else:
                g = math.gcd(int(sr_target), int(sr))
                y = resample_poly(y, int(sr_target) // g, int(sr) // g)
        y = hp(y, 70.0)
        y /= np.abs(y).max() + 1e-12
        hop = int(0.002 * sr_target)
        n = len(y) // hop
        env = np.array([math.sqrt(float(np.mean(y[i * hop : (i + 1) * hop] ** 2))) for i in range(n)])
        sm = np.convolve(env, np.ones(5) / 5.0, "same")
        floor = float(np.percentile(sm, 15)) + 1e-9
        act = sm > floor * 5.0
        segs: list[tuple[int, int]] = []
        i = 0
        while i < n:
            if not act[i]:
                i += 1
                continue
            j = i
            while j < n and (act[j] or (j + 12 < n and act[j : j + 12].any())):
                j += 1
            if j - i >= 4:
                segs.append((i, j))
            i = j + 1
        for k, (a, b) in enumerate(segs):
            s0 = max(0, a * hop - int(0.004 * sr_target))
            s1 = min(len(y), b * hop + int(0.01 * sr_target))
            x = y[s0:s1].copy()
            dur = len(x) / sr_target
            if dur < 0.012:
                continue
            pk = int(np.argmax(env[a:b]))
            attack = pk * hop / sr_target
            crest = float(np.abs(x).max() / (math.sqrt(float(np.mean(x * x))) + 1e-12))
            nfft = 1 << int(math.ceil(math.log2(max(len(x), 2048))))
            spec = np.abs(np.fft.rfft(x * np.hanning(len(x)), n=nfft))
            freqs = np.fft.rfftfreq(nfft, 1.0 / sr_target)
            cen = float((spec * freqs).sum() / (spec.sum() + 1e-12))
            band = (freqs > 1400) & (freqs < 5000)
            tonal = float(20.0 * math.log10(spec[band].max() / (float(np.median(spec[band])) + 1e-12))) if band.any() else 0.0
            fpk = float(freqs[band][int(np.argmax(spec[band]))]) if band.any() else 0.0
            kind = "squeak" if tonal > 30.0 and dur > 0.05 else ("tap" if dur < 0.09 and attack < 0.012 else "stroke")
            fade = min(len(x) // 4, int(0.006 * sr_target))
            if fade > 0:
                x[:fade] *= np.linspace(0.0, 1.0, fade)
                x[-fade:] *= np.linspace(1.0, 0.0, fade)
            x = x / (np.abs(x).max() + 1e-12) * 0.9
            fn = f"{kind}_{name}_{k:03d}.wav"
            out_wav = out_dir / fn
            if _sf is not None:
                _sf.write(str(out_wav), x.astype(np.float32), sr_target)
            else:
                pcm = np.clip(x * 32767.0, -32768, 32767).astype("<i2")
                import wave
                with wave.open(str(out_wav), "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(sr_target)
                    wf.writeframes(pcm.tobytes())
            lib.append({
                "file": fn, "src": name, "kind": kind, "dur": round(dur, 4),
                "attack": round(attack, 4), "crest": round(crest, 2),
                "centroid": round(cen), "tonal_db": round(tonal, 1), "tone_hz": round(fpk),
            })
    (out_dir / "index.json").write_text(json.dumps(lib, indent=2), encoding="utf-8")
    counts = Counter(g["kind"] for g in lib)
    return {"ok": True, "grains": len(lib), "counts": dict(counts), "index": str(out_dir / "index.json")}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Zero-install MIT bridge for vendor/lemo_extras/")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_an = sub.add_parser("analyze-mp4")
    p_an.add_argument("mp4", type=Path)
    p_an.add_argument("--flat", type=float, default=0.6)
    p_an.add_argument("--max-flat-sec", type=float, default=2.2)
    p_an.add_argument("--spike-level", type=int, default=40)
    p_an.add_argument("--max-spike-pct", type=float, default=4.0)
    p_an.add_argument("--events", type=Path, default=None)
    p_an.add_argument("--strict-flicker", action="store_true")
    p_an.add_argument("--json", action="store_true")

    p_sb = sub.add_parser("sub-bass")
    p_sb.add_argument("media", type=Path)
    p_sb.add_argument("--json", action="store_true")

    p_bk = sub.add_parser("bake-shadows")
    p_bk.add_argument("height", type=Path)
    p_bk.add_argument("--out", required=True, type=Path)
    p_bk.add_argument("--width-km", type=float, default=100.0)
    p_bk.add_argument("--height-km", type=float, default=100.0)
    p_bk.add_argument("--gw", type=int, default=0)
    p_bk.add_argument("--gh", type=int, default=0)
    p_bk.add_argument("--ex", type=float, default=3.2)
    p_bk.add_argument("--sun-alt", type=float, default=20.5)
    p_bk.add_argument("--sun-az", type=float, default=295.0)
    p_bk.add_argument("--reach-km", type=float, default=40.0)
    p_bk.add_argument("--up", type=int, default=1)

    p_sv = sub.add_parser("solar-vec")
    p_sv.add_argument("--year", required=True, type=int)
    p_sv.add_argument("--month", required=True, type=int)
    p_sv.add_argument("--day", required=True, type=int)
    p_sv.add_argument("--utc-hour", required=True, type=float)
    p_sv.add_argument("--lat", required=True, type=float)
    p_sv.add_argument("--lon", required=True, type=float)
    p_sv.add_argument("--json", action="store_true")

    p_sf = sub.add_parser("slice-foley")
    p_sf.add_argument("out_dir", type=Path)
    p_sf.add_argument("sources", nargs="+", help="name=path pairs")

    args = ap.parse_args(argv)
    if args.cmd == "analyze-mp4":
        rep = analyze_mp4(
            args.mp4,
            flat_threshold=args.flat,
            max_flat_sec=args.max_flat_sec,
            spike_level=args.spike_level,
            max_spike_pct=args.max_spike_pct,
            events_path=args.events,
            strict_flicker=args.strict_flicker,
        )
        print(json.dumps(rep, indent=2) if args.json else (
            f"motion mean={rep['motion']['mean']} med={rep['motion']['median']} cuts={rep['motion']['hard_cuts_count']} "
            f"flat>{args.max_flat_sec}s={len(rep['motion']['flat_stretches_gt_max'])} | "
            f"flicker max={rep['flicker']['max_spike_pct']}% | "
            f"onsets={rep['audio']['onsets_count']} ({rep['audio']['onsets_per_sec']}/s) | "
            f"OK={rep['ok']}"
        ))
        return 0 if rep["ok"] else 1
    if args.cmd == "sub-bass":
        rep = measure_sub_bass(args.media)
        print(json.dumps(rep, indent=2))
        return 0 if rep["ok"] else 1
    if args.cmd == "bake-shadows":
        rep = bake_terrain_shadows(
            args.height, args.out,
            width_km=args.width_km, height_km=args.height_km,
            gw=args.gw, gh=args.gh, ex=args.ex,
            sun_alt_deg=args.sun_alt, sun_az_deg=args.sun_az,
            reach_km=args.reach_km, up=args.up,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if args.cmd == "solar-vec":
        alt, az = solar_position(args.year, args.month, args.day, args.utc_hour, args.lat, args.lon)
        rep = {"altitude_deg": round(alt, 3), "azimuth_deg": round(az, 3), "three_vec": solar_to_three_vec(alt, az)}
        print(json.dumps(rep, indent=2))
        return 0
    if args.cmd == "slice-foley":
        pairs = []
        for raw in args.sources:
            k, v = raw.split("=", 1)
            pairs.append((k, Path(v)))
        print(json.dumps(slice_foley_grains(args.out_dir, pairs), indent=2))
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
