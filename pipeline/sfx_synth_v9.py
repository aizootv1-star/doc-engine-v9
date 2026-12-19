#!/usr/bin/env python3
"""Procedural 48kHz Stereo Foley SFX Synthesizer (`explainer-video` synth_audio pattern).

Provides zero-cost, seed-deterministic 48kHz stereo float32 Foley cues when `cue`
is prefixed with `synth:` or when a matching `.mp3` is absent from `assets/audio/`.
"""

from __future__ import annotations

import math
import zlib

import numpy as np
from scipy import signal

SR = 48000

SUPPORTED_SYNTH_CUES = frozenset(
    {
        "whoosh",
        "whoosh_big",
        "pop",
        "click",
        "ui_click",
        "keystroke",
        "typewriter",
        "marker",
        "highlighter",
        "riser",
        "sub_drop",
        "impact",
        "stomp",
        "chime",
        "radar_ping",
        "paper_flip",
        "paper_tear",
        "paper",
        "data_tick",
        "glitch",
        "shutter",
        "stamp",
        "coin_clink",
        "splitflap_clack",
        "curtain_wipe",
        "creak",
        "flutter",
        "rumble",
        "splash",
        "gunshot_pistol",
        "ak47_shot",
        "glass_shatter",
        "poly_stretch",
        "slowmo_impact",
        "bullet_ricochet",
    }
)

CUE_ALIASES = {
    "stamp_slam": "stamp",
    "sub_pulse_tight": "sub_drop",
    "page_flip_fast": "paper_flip",
    "page_curl": "paper_flip",
    "marker_swipe": "marker",
    "marker_brush": "marker",
    "brush_circle": "marker",
    "glitch_burst": "glitch",
    "geiger_tick": "data_tick",
    "clock_tick": "data_tick",
    "typewriter_tick": "typewriter",
    "shutter_snap": "shutter",
    "whip_air_04s": "whoosh_big",
    "whoosh-big": "whoosh_big",
}


def normalize_synth_cue(cue: str) -> str:
    raw = cue.strip().lower().removeprefix("synth:")
    return CUE_ALIASES.get(raw, raw)


def is_supported_synth_cue(cue: str) -> bool:
    return normalize_synth_cue(cue) in SUPPORTED_SYNTH_CUES


def _stereo_pan(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    angle = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * (math.pi / 4.0)
    left = mono * math.cos(angle)
    right = mono * math.sin(angle)
    return np.stack([left, right], axis=-1).astype(np.float32)


def _add_room_tail(stereo: np.ndarray, send: float = 0.14) -> np.ndarray:
    """Lightweight deterministic multi-tap acoustic room send (`director/lib/sound.js` room pattern)."""
    if send <= 0 or len(stereo) < 64:
        return stereo
    pad = int(0.18 * SR)
    out = np.pad(stereo.astype(np.float32), ((0, pad), (0, 0)))
    taps = ((int(0.035 * SR), 0.36, 0.24), (int(0.068 * SR), 0.22, 0.32), (int(0.112 * SR), 0.14, 0.18))
    for d, g_l, g_r in taps:
        end = d + len(stereo)
        out[d:end, 0] += stereo[:, 1] * (g_l * send)
        out[d:end, 1] += stereo[:, 0] * (g_r * send)
    return np.clip(out, -0.99, 0.99).astype(np.float32)


def synth_sfx_48k_stereo(cue: str, seed: int | None = None, pan: float = 0.0) -> np.ndarray:
    """Synthesize a clean 48kHz stereo float32 Foley SFX array in `[-1, 1]`."""
    k = normalize_synth_cue(cue)
    if k not in SUPPORTED_SYNTH_CUES:
        raise ValueError(f"Unsupported procedural SFX cue: {cue}")

    if seed is None:
        seed = zlib.crc32(k.encode("utf-8")) & 0xFFFFFFFF
    rng = np.random.default_rng(seed)

    if k == "whoosh":
        n = int(0.36 * SR)
        noise = rng.standard_normal(n)
        b, a = signal.butter(3, [220 / (SR / 2), 2600 / (SR / 2)], btype="band")
        swept = signal.lfilter(b, a, noise)
        t = np.linspace(0, 1, n)
        env = np.sin(np.pi * t) ** 1.8
        left = swept * env * np.linspace(1.0, 0.45, n)
        right = swept * env * np.linspace(0.45, 1.0, n)
        return np.stack([left, right], axis=-1).astype(np.float32) * 0.34

    if k == "pop":
        n = int(0.11 * SR)
        t = np.arange(n) / SR
        freq = 160 + 460 * np.exp(-t * 42)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        sig = np.sin(phase) * np.exp(-t * 32)
        return _stereo_pan(sig * 0.42, pan)

    if k in ("click", "ui_click"):
        n = int(0.045 * SR)
        t = np.arange(n) / SR
        sig = (np.sin(2 * np.pi * 1850 * t) * 0.65 + np.sin(2 * np.pi * 3400 * t) * 0.35) * np.exp(-t * 130)
        return _stereo_pan(sig * 0.35, pan)

    if k in ("keystroke", "typewriter"):
        n = int(0.055 * SR)
        t = np.arange(n) / SR
        burst = rng.standard_normal(n) * np.exp(-t * 170)
        b, a = signal.butter(2, [900 / (SR / 2), 5500 / (SR / 2)], btype="band")
        sig = signal.lfilter(b, a, burst) + np.sin(2 * np.pi * 920 * t) * np.exp(-t * 140) * 0.3
        return _stereo_pan(sig * 0.32, pan)

    if k in ("marker", "highlighter"):
        n = int(0.28 * SR)
        t = np.linspace(0, 1, n)
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [1600 / (SR / 2), 6200 / (SR / 2)], btype="band")
        felt = signal.lfilter(b, a, noise) * (np.sin(np.pi * t) ** 0.7)
        return _stereo_pan(felt * 0.18, pan)

    if k == "riser":
        n = int(0.85 * SR)
        t = np.linspace(0, 1, n)
        freq = 140 * (4.2 ** (t ** 1.7))
        phase = 2 * np.pi * np.cumsum(freq) / SR
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [400 / (SR / 2), 4500 / (SR / 2)], btype="band")
        shimmer = signal.lfilter(b, a, noise) * (t ** 2.2) * 0.35
        sig = (np.sin(phase) * 0.55 + shimmer) * (t ** 1.6) * (np.linspace(1.0, 0.0, n) ** 0.12)
        return _stereo_pan(sig * 0.32, pan)

    if k in ("sub_drop", "impact", "stomp"):
        n = int(0.58 * SR)
        t = np.arange(n) / SR
        freq = 44 + 125 * np.exp(-t * 19)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        punch = rng.standard_normal(n) * np.exp(-t * 85) * 0.25
        sig = np.tanh((np.sin(phase) * np.exp(-t * 6.2) + punch) * 1.35)
        # Apply 35Hz HPF cleanly so sub-drop never muddies smartphone speakers
        b, a = signal.butter(2, 35 / (SR / 2), btype="high")
        sig = signal.lfilter(b, a, sig)
        return _stereo_pan(sig * 0.48, pan)

    if k == "chime":
        n = int(0.65 * SR)
        t = np.arange(n) / SR
        sig = (
            np.sin(2 * np.pi * 880 * t) * 0.55
            + np.sin(2 * np.pi * 1318.5 * t) * 0.30
            + np.sin(2 * np.pi * 1760 * t) * 0.15
        ) * np.exp(-t * 5.8)
        return _stereo_pan(sig * 0.30, pan)

    if k == "radar_ping":
        n = int(0.52 * SR)
        t = np.arange(n) / SR
        sig = np.sin(2 * np.pi * 1480 * t) * np.exp(-t * 7.5) * (1 - np.exp(-t * 250))
        return _stereo_pan(sig * 0.28, pan)

    if k in ("paper_flip", "paper"):
        n = int(0.19 * SR)
        t = np.linspace(0, 1, n)
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [1200 / (SR / 2), 7500 / (SR / 2)], btype="band")
        crisp = signal.lfilter(b, a, noise) * np.exp(-((t - 0.22) ** 2) / 0.035)
        return _stereo_pan(crisp * 0.26, pan)

    if k == "data_tick":
        n = int(0.032 * SR)
        t = np.arange(n) / SR
        sig = np.sin(2 * np.pi * 2450 * t) * np.exp(-t * 210)
        return _stereo_pan(sig * 0.22, pan)

    if k == "glitch":
        n = int(0.14 * SR)
        t = np.arange(n) / SR
        sq = np.sign(np.sin(2 * np.pi * (320 + 900 * ((t * 37) % 1)) * t))
        sig = sq * np.exp(-t * 18)
        return _stereo_pan(sig * 0.20, pan)

    if k == "shutter":
        n = int(0.12 * SR)
        t = np.arange(n) / SR
        c1 = rng.standard_normal(n) * np.exp(-t * 160)
        c2 = np.roll(rng.standard_normal(n) * np.exp(-t * 180), int(0.042 * SR))
        c2[: int(0.042 * SR)] = 0
        return _stereo_pan((c1 + c2) * 0.25, pan)

    if k == "whoosh_big":
        n = int(0.75 * SR)
        noise = rng.standard_normal(n)
        b1, a1 = signal.butter(3, [150 / (SR / 2), 950 / (SR / 2)], btype="band")
        b2, a2 = signal.butter(2, [70 / (SR / 2), 260 / (SR / 2)], btype="band")
        mid = signal.lfilter(b1, a1, noise)
        low = signal.lfilter(b2, a2, noise)
        t = np.linspace(0, 1, n)
        env = np.sin(np.pi * t) ** 2.2
        sig = (mid + low * 1.35) * env
        return _add_room_tail(_stereo_pan(sig * 0.36, pan), send=0.18)

    if k == "paper_tear":
        n = int(0.32 * SR)
        t = np.linspace(0, 1, n)
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [1400 / (SR / 2), 6800 / (SR / 2)], btype="band")
        rip_env = (np.sin(np.pi * t) ** 0.8) * (0.45 + 0.55 * (np.sin(2 * np.pi * 24 * t) > 0))
        rip = signal.lfilter(b, a, noise) * rip_env
        return _stereo_pan(rip * 0.28, pan)

    if k == "coin_clink":
        n = int(0.45 * SR)
        t = np.arange(n) / SR
        ping = (
            np.sin(2 * np.pi * 2920 * t) * 0.5
            + np.sin(2 * np.pi * 4410 * t) * 0.35
            + np.sin(2 * np.pi * 6120 * t) * 0.2
        ) * np.exp(-t * 14.0)
        d2 = int(0.038 * SR)
        bounce = np.zeros_like(ping)
        bounce[d2:] = ping[: n - d2] * 0.55
        return _add_room_tail(_stereo_pan((ping + bounce) * 0.30, pan), send=0.16)

    if k == "splitflap_clack":
        n = int(0.11 * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [800 / (SR / 2), 4800 / (SR / 2)], btype="band")
        flap1 = signal.lfilter(b, a, noise) * np.exp(-t * 140)
        d2 = int(0.026 * SR)
        flap2 = np.zeros_like(flap1)
        flap2[d2:] = flap1[: n - d2] * 0.72
        return _stereo_pan((flap1 + flap2) * 0.34, pan)

    if k in ("curtain_wipe", "flutter"):
        n = int(0.48 * SR)
        t = np.linspace(0, 1, n)
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [360 / (SR / 2), 1850 / (SR / 2)], btype="band")
        mod = 0.5 + 0.5 * (np.sin(2 * np.pi * 17 * t) if k == "flutter" else np.ones_like(t))
        cloth = signal.lfilter(b, a, noise) * (np.sin(np.pi * t) ** 1.3) * mod
        return _stereo_pan(cloth * 0.24, pan)

    if k == "creak":
        n = int(0.42 * SR)
        t = np.arange(n) / SR
        pulse_f = 55 + 22 * np.sin(2 * np.pi * 3.5 * t)
        grain = np.sin(2 * np.pi * 680 * t) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * np.cumsum(pulse_f) / SR)))
        env = np.sin(np.pi * np.linspace(0, 1, n)) ** 1.2
        return _add_room_tail(_stereo_pan(grain * env * 0.22, pan), send=0.14)

    if k == "rumble":
        n = int(0.95 * SR)
        t = np.linspace(0, 1, n)
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [38 / (SR / 2), 165 / (SR / 2)], btype="band")
        sub = signal.lfilter(b, a, noise) * (np.sin(np.pi * t) ** 1.4)
        return _stereo_pan(sub * 0.42, pan)

    if k == "splash":
        n = int(0.65 * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        b, a = signal.butter(2, [450 / (SR / 2), 5200 / (SR / 2)], btype="band")
        drops = signal.lfilter(b, a, noise) * np.exp(-t * 5.5) * (0.65 + 0.35 * np.sin(2 * np.pi * 28 * t))
        low = np.sin(2 * np.pi * (95 * np.exp(-t * 8) + 45) * t) * np.exp(-t * 14) * 0.4
        return _add_room_tail(_stereo_pan((drops + low) * 0.32, pan), send=0.18)

    if k == "gunshot_pistol":
        n = int(0.55 * SR)
        t = np.arange(n) / SR
        crack = rng.standard_normal(n) * np.exp(-t * 68)
        b_hi, a_hi = signal.butter(2, [900 / (SR / 2), 9000 / (SR / 2)], btype="band")
        snap = signal.lfilter(b_hi, a_hi, crack)
        punch = np.sin(2 * np.pi * (145 * np.exp(-t * 32) + 52) * t) * np.exp(-t * 22)
        tail = signal.lfilter(*signal.butter(2, [220 / (SR / 2), 1800 / (SR / 2)], btype="band"), rng.standard_normal(n)) * np.exp(-t * 8.5) * 0.35
        sig = np.tanh((snap * 1.4 + punch * 0.9 + tail) * 1.6)
        return _add_room_tail(_stereo_pan(sig * 0.56, pan), send=0.22)

    if k == "ak47_shot":
        n = int(0.68 * SR)
        t = np.arange(n) / SR
        sig_total = np.zeros(n, dtype=np.float64)
        for shot_idx, delay_s in enumerate((0.0, 0.11, 0.22)):
            s0 = int(delay_s * SR)
            sub_n = n - s0
            if sub_n <= 10:
                continue
            ts = np.arange(sub_n) / SR
            cr = rng.standard_normal(sub_n) * np.exp(-ts * 52)
            bh, ah = signal.butter(2, [650 / (SR / 2), 8500 / (SR / 2)], btype="band")
            sn = signal.lfilter(bh, ah, cr)
            th = np.sin(2 * np.pi * (115 * np.exp(-ts * 26) + 46) * ts) * np.exp(-ts * 17) * 1.15
            bolt = np.sin(2 * np.pi * 3400 * ts) * np.exp(-ts * 190) * 0.22
            burst = np.tanh((sn * 1.5 + th + bolt) * 1.65) * (0.95 if shot_idx == 0 else 0.85)
            sig_total[s0:] += burst
        return _add_room_tail(_stereo_pan(np.clip(sig_total, -0.95, 0.95) * 0.54, pan), send=0.24)

    if k == "glass_shatter":
        n = int(0.95 * SR)
        t = np.arange(n) / SR
        crackle = rng.standard_normal(n)
        bh, ah = signal.butter(2, [2200 / (SR / 2), 11500 / (SR / 2)], btype="band")
        grit = signal.lfilter(bh, ah, crackle) * np.exp(-t * 4.8) * (0.55 + 0.45 * (np.sin(2 * np.pi * 38 * t) > 0))
        pings = np.zeros(n, dtype=np.float64)
        for i in range(14):
            d0 = int((0.004 * i + 0.012 * (i % 4)) * SR)
            if d0 >= n - 10:
                continue
            ts = np.arange(n - d0) / SR
            freq = 3100 + ((i * 733) % 4800)
            pings[d0:] += np.sin(2 * np.pi * freq * ts) * np.exp(-ts * (12 + (i % 7))) * 0.16
        crunch = np.sin(2 * np.pi * 120 * t) * np.exp(-t * 28) * 0.35
        return _add_room_tail(_stereo_pan((grit * 0.8 + pings + crunch) * 0.48, pan), send=0.26)

    if k == "poly_stretch":
        n = int(0.72 * SR)
        t = np.arange(n) / SR
        glide = 110 + 280 * np.sin(np.pi * (t / 0.72)) ** 1.4
        phase = 2 * np.pi * np.cumsum(glide) / SR
        creak = np.sin(phase) * (0.45 + 0.55 * np.sin(2 * np.pi * 14 * t)) * np.sin(np.pi * (t / 0.72))
        b, a = signal.butter(2, [180 / (SR / 2), 1400 / (SR / 2)], btype="band")
        rub = signal.lfilter(b, a, rng.standard_normal(n)) * np.sin(np.pi * (t / 0.72)) * 0.25
        return _add_room_tail(_stereo_pan((creak * 0.55 + rub) * 0.38, pan), send=0.16)

    if k == "slowmo_impact":
        n = int(1.05 * SR)
        t = np.arange(n) / SR
        sub = np.sin(2 * np.pi * (38 + 145 * np.exp(-t * 6.5)) * t) * np.exp(-t * 3.4)
        metal = (np.sin(2 * np.pi * 780 * t) + 0.5 * np.sin(2 * np.pi * 1340 * t)) * np.exp(-t * 5.2) * 0.18
        air = signal.lfilter(*signal.butter(2, [90 / (SR / 2), 420 / (SR / 2)], btype="band"), rng.standard_normal(n)) * np.exp(-t * 4.5) * 0.35
        b_hp, a_hp = signal.butter(2, 35 / (SR / 2), btype="high")
        sig = signal.lfilter(b_hp, a_hp, np.tanh((sub * 1.1 + metal + air) * 1.3))
        return _add_room_tail(_stereo_pan(sig * 0.52, pan), send=0.22)

    if k == "bullet_ricochet":
        n = int(0.45 * SR)
        t = np.arange(n) / SR
        f = 2400 * np.exp(-t * 5.2) + 680
        whine = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7.5)
        twang = np.sin(2 * np.pi * 1120 * t) * np.exp(-t * 22) * 0.3
        return _add_room_tail(_stereo_pan((whine * 0.65 + twang) * 0.36, pan), send=0.22)

    # stamp
    n = int(0.26 * SR)
    t = np.arange(n) / SR
    thud = np.sin(2 * np.pi * (65 + 180 * np.exp(-t * 38)) * t) * np.exp(-t * 16)
    snap = rng.standard_normal(n) * np.exp(-t * 95) * 0.45
    return _add_room_tail(_stereo_pan(np.tanh((thud + snap) * 1.4) * 0.42, pan), send=0.12)
