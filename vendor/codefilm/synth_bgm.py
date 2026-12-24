#!/usr/bin/env python3
"""
CodeFilm Studio — Zero-Dependency Procedural BGM Synthesizer (Tier 1 Audio Fallback)
Generates studio-grade, beat-locked 48 kHz stereo PCM16 WAV soundtracks with a natural
4-act energy arc (Intro -> Groove -> Peak -> Resolve) using pure Python + NumPy.

Use when the user has neither a local BGM track nor Suno MCP configured.

Usage:
  python3 scripts/synth_bgm.py --out project/bgm_48k.wav --style 25-amber-quant-terminal
  python3 scripts/synth_bgm.py --out project/bgm_48k.wav --preset tech-pulse --bpm 126 --key Em --duration 40
"""
import argparse
import os
import wave
import numpy as np

SR = 48000

NOTE_SEMITONES = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
    "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}

# Maps every CodeFilm Studio Pack ID to (preset, bpm, key)
STYLE_DEFAULTS = {
    "01-kinetic-rsvp-launch": ("kinetic-drums", 150.0, "Cm"),
    "02-macro-ui-shader": ("tech-pulse", 120.0, "Em"),
    "03-monochrome-3d-dof": ("minimal-felt", 108.0, "Dm"),
    "04-3d-command-palette": ("tech-pulse", 126.0, "Am"),
    "05-prism-edge-network": ("tech-pulse", 124.0, "Cm"),
    "06-codeflow-diff-ide": ("tech-pulse", 128.0, "Em"),
    "07-elastic-zoom-demo": ("playful-marimba", 122.0, "G"),
    "08-editorial-teal-search": ("minimal-felt", 120.0, "D"),
    "09-repo-showcase-grid": ("playful-marimba", 120.0, "C"),
    "10-parchment-serif-editorial": ("minimal-felt", 104.0, "F"),
    "11-emotive-watercolor-point": ("minimal-felt", 112.0, "G"),
    "12-monochrome-ink-blocks": ("editorial-jazz", 122.0, "C"),
    "13-multiplayer-vector-canvas": ("editorial-jazz", 124.0, "F"),
    "14-swiss-bauhaus-poster": ("kinetic-drums", 120.0, "Dm"),
    "15-tactile-gouache-motion": ("playful-marimba", 120.0, "G"),
    "16-editorial-data-explainer": ("editorial-jazz", 118.0, "D"),
    "17-cinemascope-35mm-trailer": ("tactical-tension", 100.0, "Dm"),
    "18-liquid-glass-optics": ("minimal-felt", 116.0, "C"),
    "19-crank-1bit-handheld": ("playful-marimba", 128.0, "C"),
    "20-glyph-dot-matrix": ("tech-pulse", 128.0, "Cm"),
    "21-industrial-spec-manual": ("kinetic-drums", 124.0, "Am"),
    "22-optical-lens-monograph": ("minimal-felt", 102.0, "Em"),
    "23-luminous-mesh-fintech": ("tech-pulse", 124.0, "D"),
    "24-splitflap-fintech-board": ("editorial-jazz", 124.0, "C"),
    "25-amber-quant-terminal": ("tactical-tension", 126.0, "Cm"),
    "26-tactical-contour-sandtable": ("tactical-tension", 120.0, "Dm"),
    "27-gamified-candy-3d": ("playful-marimba", 126.0, "F"),
    "28-dopamine-wrapped-data": ("playful-marimba", 128.0, "G"),
    "29-elastic-pastel-browser": ("playful-marimba", 122.0, "D"),
    "30-cosmos-starfield-chronicle": ("tactical-tension", 114.0, "Cm"),
    "31-phosphor-crt-arcade": ("tech-pulse", 126.0, "Am"),
    "32-high-contrast-mincho-teaser": ("kinetic-drums", 136.0, "Dm"),
    "33-inflatable-ceramic-3d": ("playful-marimba", 120.0, "F"),
}


def parse_key(key_str: str):
    k = key_str.strip()
    minor = k.endswith("m") and not k.endswith("dim")
    root_name = k[:-1] if minor else k
    semi = NOTE_SEMITONES.get(root_name, 0)
    # Root MIDI around C3 (48)
    root_midi = 48 + semi
    scale = [0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]
    return root_midi, minor, scale


def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def add_stereo(buf: np.ndarray, start_s: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0):
    i0 = int(round(start_s * SR))
    if i0 >= len(buf) or len(sig) == 0:
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    n = min(len(sig), len(buf) - i0)
    if n <= 0:
        return
    s = sig[:n] * gain
    pan = float(np.clip(pan, -1.0, 1.0))
    gl = np.sqrt(0.5 * (1.0 - pan))
    gr = np.sqrt(0.5 * (1.0 + pan))
    buf[i0:i0 + n, 0] += s * gl
    buf[i0:i0 + n, 1] += s * gr


def synth_kick(dur=0.22, f0=148.0, f1=44.0, punch=1.0):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    freq = f1 + (f0 - f1) * np.exp(-t * 36.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 14.0) * np.minimum(1.0, t / 0.002)
    click = np.sin(2.0 * np.pi * 1600.0 * t) * np.exp(-t * 180.0) * 0.25 * punch
    return np.tanh((np.sin(phase) * 1.25 + click) * env)


def synth_snare(rng, dur=0.18, tight=False):
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    # Simple high-pass character via first difference blend
    hp = np.concatenate([[0.0], np.diff(noise)]) * 0.8 + noise * 0.35
    decay = 28.0 if tight else 17.0
    body = np.sin(2.0 * np.pi * (195.0 - 40.0 * t) * t) * np.exp(-t * 26.0) * 0.55
    snappy = hp * np.exp(-t * decay) * 0.52
    return (body + snappy) * np.minimum(1.0, t / 0.0015)


def synth_rim(rng, dur=0.055):
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    tone = (np.sin(2.0 * np.pi * 780.0 * t) * 0.6 + np.sin(2.0 * np.pi * 1640.0 * t) * 0.4)
    tick = rng.standard_normal(n) * np.exp(-t * 120.0) * 0.25
    return (tone * np.exp(-t * 68.0) + tick) * np.minimum(1.0, t / 0.001)


def synth_hat(rng, dur=0.065, open_hat=False):
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    # Double-diff emphasises crisp top-end shimmer
    hp = np.concatenate([[0.0, 0.0], np.diff(noise, n=2)]) * 0.55
    decay = 16.0 if open_hat else 62.0
    return hp * np.exp(-t * decay) * np.minimum(1.0, t / 0.001)


def synth_marimba(hz, dur=0.45):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    f1 = np.sin(2.0 * np.pi * hz * t) * np.exp(-t * 7.5)
    f4 = np.sin(2.0 * np.pi * hz * 3.98 * t) * np.exp(-t * 26.0) * 0.24
    mallet = np.sin(2.0 * np.pi * hz * 2.0 * t) * np.exp(-t * 65.0) * 0.16
    env = np.minimum(1.0, t / 0.0025)
    return (f1 + f4 + mallet) * env


def synth_felt_piano(hz, dur=1.8):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = (
        np.sin(2.0 * np.pi * hz * t) * 0.62
        + np.sin(2.0 * np.pi * hz * 2.0 * t) * 0.24 * np.exp(-t * 2.2)
        + np.sin(2.0 * np.pi * hz * 3.0 * t) * 0.09 * np.exp(-t * 4.5)
        + np.sin(2.0 * np.pi * hz * 4.0 * t) * 0.03 * np.exp(-t * 8.0)
    )
    attack = np.minimum(1.0, t / 0.012)
    decay = np.exp(-t * 1.45)
    tail = np.maximum(0.0, np.sin(np.pi * np.clip(1.0 - t / dur, 0.0, 1.0))) ** 0.5
    return sig * attack * decay * np.minimum(1.0, tail * 2.5)


def synth_pluck(hz, dur=0.36, bright=1.0):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = np.zeros_like(t)
    for k in range(1, 7):
        damp = np.exp(-t * (5.0 + k * 5.2 / max(0.3, bright)))
        sig += (1.0 / (k ** 1.15)) * np.sin(2.0 * np.pi * hz * k * t) * damp
    return sig * np.minimum(1.0, t / 0.003) * 0.7


def synth_bass(hz, dur=0.42, drive=1.1):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = (
        np.sin(2.0 * np.pi * hz * t) * 0.78
        + np.sin(2.0 * np.pi * hz * 2.0 * t) * 0.25 * np.exp(-t * 6.0)
        + np.sin(2.0 * np.pi * hz * 3.0 * t) * 0.08 * np.exp(-t * 12.0)
    )
    env = np.minimum(1.0, t / 0.006) * np.exp(-t * 3.2)
    fade_out = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.03))
    return np.tanh(sig * drive) * env * fade_out


def synth_pad_chord(midis, dur=2.2):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = np.zeros_like(t)
    for m in midis:
        hz = midi_to_hz(m)
        sig += (
            np.sin(2.0 * np.pi * hz * t) * 0.45
            + np.sin(2.0 * np.pi * (hz * 1.003) * t) * 0.28
            + np.sin(2.0 * np.pi * (hz * 0.997) * t) * 0.27
            + np.sin(2.0 * np.pi * hz * 2.0 * t) * 0.10
        )
    u = t / dur
    env = np.maximum(0.0, np.sin(np.pi * u)) ** 0.75
    return (sig / max(1, len(midis))) * env


def chord_degrees(minor: bool):
    # 4-bar commercial progressions (scale degree offsets)
    if minor:
        return [
            [0, 2, 4, 6],  # i7
            [5, 7, 9, 11], # VI7
            [2, 4, 6, 8],  # III7
            [4, 6, 8, 10], # v7
        ]
    return [
        [0, 2, 4, 6],  # Imaj7
        [4, 6, 8, 10], # V6/9
        [5, 7, 9, 11], # vi7
        [3, 5, 7, 9],  # IVmaj7
    ]


def degree_to_midi(root_midi: int, scale: list, deg: int) -> int:
    oct_shift = deg // 7
    idx = deg % 7
    return root_midi + 12 * oct_shift + scale[idx]


def apply_simple_reverb(buf: np.ndarray, wet: float = 0.16):
    out = buf.copy()
    taps = [(0.029, 0.38, -0.3), (0.053, 0.26, 0.35), (0.089, 0.18, -0.25), (0.137, 0.12, 0.2)]
    for delay_s, g, cross in taps:
        d = int(delay_s * SR)
        if d < len(buf):
            delayed = np.zeros_like(buf)
            delayed[d:, 0] = buf[:-d, 0] * (1.0 - max(0.0, cross)) + buf[:-d, 1] * max(0.0, cross)
            delayed[d:, 1] = buf[:-d, 1] * (1.0 + min(0.0, cross)) + buf[:-d, 0] * abs(min(0.0, cross))
            out += delayed * (g * wet)
    return out


def generate_bgm(preset: str, bpm: float, key_str: str, duration: float, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    root_midi, minor, scale = parse_key(key_str)
    beat = 60.0 / bpm
    bar = 4.0 * beat
    n_samples = int(round(duration * SR))
    buf = np.zeros((n_samples, 2), dtype=np.float64)

    prog = chord_degrees(minor)
    total_bars = int(duration // bar)
    if total_bars < 4:
        total_bars = 4

    # 4-act bar boundaries: Intro (20%), Groove (35%), Peak (35%), Resolve (last 1-2 bars)
    b_groove = max(2, int(round(total_bars * 0.20)))
    b_peak = max(b_groove + 2, int(round(total_bars * 0.55)))
    b_resolve = max(b_peak + 1, total_bars - 1)

    for b in range(total_bars):
        t_bar = b * bar
        if t_bar >= duration - 0.15:
            break

        if b < b_groove:
            act = 0  # Intro
        elif b < b_peak:
            act = 1  # Groove
        elif b < b_resolve:
            act = 2  # Peak
        else:
            act = 3  # Resolve (tonic resolution)

        ch_deg = prog[0] if act == 3 else prog[b % len(prog)]
        ch_midis = [degree_to_midi(root_midi + 12, scale, d) for d in ch_deg]
        bass_midi = degree_to_midi(root_midi - 12, scale, ch_deg[0])

        # --- PRESET 1: TECH-PULSE ---
        if preset == "tech-pulse":
            if act in (0, 1, 2):
                add_stereo(buf, t_bar, synth_pad_chord(ch_midis[:3], bar * 1.05), 0.14 + 0.06 * act, 0.0)
            else:
                add_stereo(buf, t_bar, synth_pad_chord(ch_midis[:3], min(bar * 1.4, duration - t_bar)), 0.24, 0.0)

            if act < 3:
                for step in range(16):
                    ts = t_bar + step * (beat / 4.0)
                    if act >= 1 and step in (0, 4, 8, 12):
                        add_stereo(buf, ts, synth_kick(0.20, 150, 46), 0.56 if act == 2 else 0.44, 0.0)
                    if act >= 1 and step in (4, 12):
                        add_stereo(buf, ts, synth_snare(rng, 0.14, tight=True), 0.26 if act == 2 else 0.18, 0.05)
                    if step % 2 == 1:
                        add_stereo(buf, ts, synth_hat(rng, 0.055), 0.12 if act == 0 else (0.18 if act == 1 else 0.24), -0.22 if step % 4 == 1 else 0.22)
                    if act >= 1 and step in (0, 3, 6, 8, 11, 14):
                        add_stereo(buf, ts, synth_bass(midi_to_hz(bass_midi), beat * 0.45, 1.3), 0.30 if act == 2 else 0.22, 0.0)
                    arp_m = ch_midis[step % len(ch_midis)] + (12 if (act == 2 and step % 4 == 3) else 0)
                    if act == 2 or step % 2 == 0:
                        pan = -0.35 + 0.7 * ((step % 4) / 3.0)
                        add_stereo(buf, ts, synth_pluck(midi_to_hz(arp_m), beat * 0.55, 0.7 + 0.35 * act), 0.15 + 0.04 * act, pan)
            else:
                add_stereo(buf, t_bar, synth_kick(0.24, 140, 44), 0.48, 0.0)
                add_stereo(buf, t_bar, synth_bass(midi_to_hz(bass_midi), min(bar, duration - t_bar), 1.0), 0.26, 0.0)

        # --- PRESET 2: MINIMAL-FELT ---
        elif preset == "minimal-felt":
            vel = 0.20 + 0.05 * min(act, 2)
            # Broken felt-piano arpeggiated chord on beat 0 & beat 2
            for idx_n, m in enumerate(ch_midis):
                add_stereo(buf, t_bar + idx_n * 0.035, synth_felt_piano(midi_to_hz(m), bar * 0.92), vel, -0.25 + 0.16 * idx_n)
            if act < 3:
                for idx_n, m in enumerate(ch_midis[1:]):
                    add_stereo(buf, t_bar + 2.0 * beat + idx_n * 0.03, synth_felt_piano(midi_to_hz(m + 12), beat * 1.9), vel * 0.62, 0.2 - 0.15 * idx_n)
                if act >= 1:
                    add_stereo(buf, t_bar, synth_pad_chord([ch_midis[0] - 12, ch_midis[2]], bar * 1.05), 0.16 if act == 1 else 0.24, 0.0)
                    for step in range(8):
                        ts = t_bar + step * (beat / 2.0)
                        if step in (0, 4):
                            add_stereo(buf, ts, synth_kick(0.22, 110, 42, punch=0.4), 0.28 if act == 2 else 0.20, 0.0)
                        add_stereo(buf, ts, synth_rim(rng, 0.045), 0.08 if step % 2 == 0 else 0.05, 0.28 if step % 2 else -0.28)
                if act == 2:
                    # Expressive high octave melody pulse
                    mel = [ch_midis[3] + 12, ch_midis[2] + 12, ch_midis[1] + 12, ch_midis[2] + 12]
                    for j, mm in enumerate(mel):
                        add_stereo(buf, t_bar + j * beat, synth_felt_piano(midi_to_hz(mm), beat * 1.4), 0.16, -0.15 if j % 2 else 0.15)
            else:
                add_stereo(buf, t_bar, synth_pad_chord([ch_midis[0] - 12, ch_midis[0], ch_midis[2]], min(bar * 1.4, duration - t_bar)), 0.26, 0.0)

        # --- PRESET 3: KINETIC-DRUMS ---
        elif preset == "kinetic-drums":
            if act < 3:
                for step in range(16):
                    ts = t_bar + step * (beat / 4.0)
                    if step in (0, 6, 10) or (act == 2 and step == 14):
                        add_stereo(buf, ts, synth_kick(0.21, 165, 48, punch=1.3), 0.62 if act >= 1 else 0.45, 0.0)
                    if step in (4, 12):
                        add_stereo(buf, ts, synth_snare(rng, 0.17, tight=(act == 0)), 0.42 if act == 2 else 0.30, 0.04)
                    if step in (2, 7, 9, 15) and act >= 1:
                        add_stereo(buf, ts, synth_rim(rng, 0.05), 0.26, -0.32 if step < 8 else 0.32)
                    if step % 2 == 0:
                        add_stereo(buf, ts, synth_hat(rng, 0.055, open_hat=(step == 14 and act == 2)), 0.20, 0.26)
                    if act >= 1 and step in (0, 6, 10):
                        add_stereo(buf, ts, synth_bass(midi_to_hz(bass_midi), beat * 0.42, 1.4), 0.30 if act == 2 else 0.22, 0.0)
                    if act == 2 and step in (0, 3, 6, 10, 12):
                        st_m = ch_midis[step % len(ch_midis)]
                        add_stereo(buf, ts, synth_pluck(midi_to_hz(st_m), beat * 0.32, 1.3), 0.18, -0.25 if step % 2 else 0.25)
            else:
                add_stereo(buf, t_bar, synth_kick(0.26, 160, 44, punch=1.4), 0.65, 0.0)
                add_stereo(buf, t_bar, synth_snare(rng, 0.22), 0.34, 0.0)
                add_stereo(buf, t_bar, synth_bass(midi_to_hz(bass_midi), min(bar, duration - t_bar), 1.2), 0.32, 0.0)

        # --- PRESET 4: PLAYFUL-MARIMBA ---
        elif preset == "playful-marimba":
            mel_pattern = [0, 2, 1, 3, 2, 0, 3, 1]
            if act < 3:
                for step in range(8):
                    ts = t_bar + step * (beat / 2.0)
                    m = ch_midis[mel_pattern[step] % len(ch_midis)] + (12 if (act == 2 and step in (3, 7)) else 0)
                    pan = -0.30 + 0.60 * (step / 7.0)
                    add_stereo(buf, ts, synth_marimba(midi_to_hz(m), beat * 0.9), 0.25 + 0.05 * act, pan)
                    if act >= 1 and step in (0, 4):
                        add_stereo(buf, ts, synth_kick(0.18, 138, 48, punch=0.8), 0.44 if act == 2 else 0.34, 0.0)
                    if act >= 1 and step in (2, 6):
                        add_stereo(buf, ts, synth_rim(rng, 0.05), 0.24, 0.12)
                    if act >= 1 and step in (0, 3, 4, 7):
                        add_stereo(buf, ts, synth_bass(midi_to_hz(bass_midi + (7 if step == 7 else 0)), beat * 0.45, 0.9), 0.26 if act == 2 else 0.20, 0.0)
                    if act == 2:
                        add_stereo(buf, ts + beat * 0.25, synth_hat(rng, 0.045), 0.14, -0.28 if step % 2 else 0.28)
                if act >= 1:
                    add_stereo(buf, t_bar, synth_pad_chord(ch_midis[:3], bar * 0.95), 0.11 if act == 1 else 0.16, 0.0)
            else:
                for idx_n, m in enumerate(ch_midis):
                    add_stereo(buf, t_bar + idx_n * 0.045, synth_marimba(midi_to_hz(m + 12), beat * 2.2), 0.28, -0.25 + 0.16 * idx_n)
                add_stereo(buf, t_bar, synth_pad_chord(ch_midis[:3], min(bar * 1.3, duration - t_bar)), 0.22, 0.0)

        # --- PRESET 5: EDITORIAL-JAZZ ---
        elif preset == "editorial-jazz":
            # Walking bass + Rhodes/felt chord comps + swung ride/rim pocket
            walk = [0, 2, 4, 3]
            if act < 3:
                for q in range(4):
                    tq = t_bar + q * beat
                    bm = degree_to_midi(root_midi - 12, scale, ch_deg[0] + walk[q])
                    add_stereo(buf, tq, synth_bass(midi_to_hz(bm), beat * 0.92, 0.85), 0.28 if act >= 1 else 0.18, -0.06)
                    if act >= 1:
                        add_stereo(buf, tq, synth_hat(rng, 0.06, open_hat=(q == 3)), 0.14, 0.28)
                        # Swing upbeat (2/3 of beat)
                        if q in (1, 3):
                            add_stereo(buf, tq + beat * 0.66, synth_hat(rng, 0.045), 0.11, 0.28)
                    if act >= 1 and q in (1, 3):
                        add_stereo(buf, tq, synth_rim(rng, 0.05), 0.18 if act == 2 else 0.13, -0.18)
                    if act == 2 and q in (0, 2):
                        add_stereo(buf, tq, synth_kick(0.20, 120, 44, punch=0.5), 0.30, 0.0)
                # Syncopated chord stabs
                for stab_t, g in [(0.0, 0.22), (1.66 * beat, 0.16), (3.0 * beat, 0.14 if act >= 1 else 0.0)]:
                    if g > 0:
                        for idx_n, m in enumerate(ch_midis):
                            add_stereo(buf, t_bar + stab_t + idx_n * 0.012, synth_felt_piano(midi_to_hz(m), beat * 1.4), g, -0.22 + 0.14 * idx_n)
                if act == 2:
                    add_stereo(buf, t_bar + beat * 0.5, synth_marimba(midi_to_hz(ch_midis[3] + 12), beat * 1.1), 0.17, 0.22)
                    add_stereo(buf, t_bar + beat * 2.5, synth_marimba(midi_to_hz(ch_midis[2] + 12), beat * 1.1), 0.17, -0.22)
            else:
                for idx_n, m in enumerate(ch_midis):
                    add_stereo(buf, t_bar + idx_n * 0.025, synth_felt_piano(midi_to_hz(m), min(bar * 1.4, duration - t_bar)), 0.24, -0.2 + 0.13 * idx_n)
                add_stereo(buf, t_bar, synth_bass(midi_to_hz(bass_midi), min(bar * 1.3, duration - t_bar), 0.8), 0.26, 0.0)

        # --- PRESET 6: TACTICAL-TENSION ---
        else:  # tactical-tension
            if act < 3:
                add_stereo(buf, t_bar, synth_pad_chord([ch_midis[0] - 12, ch_midis[1], ch_midis[2]], bar * 1.08), 0.16 + 0.06 * act, 0.0)
                for step in range(16):
                    ts = t_bar + step * (beat / 4.0)
                    # Driving 16th/8th dark ostinato bass
                    if step % 2 == 0 or (act == 2 and step % 4 == 3):
                        oct_up = 12 if (step in (6, 14) and act >= 1) else 0
                        add_stereo(buf, ts, synth_bass(midi_to_hz(bass_midi + oct_up), beat * 0.34, 1.45), 0.24 + 0.05 * act, 0.0)
                    # Clockwork telemetry tick
                    if step % 4 == 0 or (act >= 1 and step % 2 == 0):
                        add_stereo(buf, ts, synth_rim(rng, 0.038), 0.14 if step % 4 == 0 else 0.07, -0.30 if step % 4 == 0 else 0.30)
                    if act >= 1 and step in (0, 8):
                        add_stereo(buf, ts, synth_kick(0.24, 130, 40, punch=1.1), 0.56 if act == 2 else 0.42, 0.0)
                    if act == 2 and step in (4, 12):
                        add_stereo(buf, ts, synth_snare(rng, 0.16, tight=True), 0.28, 0.08)
                    if act == 2 and step in (0, 4, 8, 12):
                        hi_m = ch_midis[(step // 4) % len(ch_midis)] + 12
                        add_stereo(buf, ts, synth_pluck(midi_to_hz(hi_m), beat * 0.48, 0.9), 0.14, 0.26 if step % 8 else -0.26)
            else:
                add_stereo(buf, t_bar, synth_kick(0.30, 125, 38, punch=1.2), 0.62, 0.0)
                add_stereo(buf, t_bar, synth_pad_chord([ch_midis[0] - 12, ch_midis[0], ch_midis[2]], min(bar * 1.4, duration - t_bar)), 0.30, 0.0)

    # Spatial reverb glue
    buf = apply_simple_reverb(buf, wet=0.22 if preset in ("minimal-felt", "tactical-tension") else 0.14)

    # Clean 15ms fade-in & 0.8s tail fade-out
    fi = min(int(0.015 * SR), n_samples)
    fo = min(int(0.80 * SR), n_samples)
    buf[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    buf[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]

    # Broadcast loudness normalize (~ -17.4 dB RMS) + gentle soft-clip ceiling
    rms = float(np.sqrt(np.mean(buf ** 2) + 1e-12))
    target_rms = 10.0 ** (-17.4 / 20.0)
    buf *= target_rms / rms
    buf = 0.89 * np.tanh(buf / 0.89)
    return buf


def save_wav(path: str, buf: np.ndarray):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    pcm = np.clip(buf * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    ap = argparse.ArgumentParser(description="CodeFilm Studio zero-dependency procedural BGM synthesizer")
    ap.add_argument("--out", required=True, help="Output 48kHz stereo PCM16 WAV path")
    ap.add_argument("--style", default="", help="Optional Pack ID (e.g. 25-amber-quant-terminal) to auto-select preset/bpm/key")
    ap.add_argument("--preset", default="", choices=["", "tech-pulse", "minimal-felt", "kinetic-drums", "playful-marimba", "editorial-jazz", "tactical-tension"])
    ap.add_argument("--bpm", type=float, default=0.0)
    ap.add_argument("--key", default="")
    ap.add_argument("--duration", type=float, default=40.0)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    d_preset, d_bpm, d_key = STYLE_DEFAULTS.get(args.style, ("tech-pulse", 124.0, "Cm"))
    preset = args.preset or d_preset
    bpm = args.bpm if args.bpm > 0 else d_bpm
    key_str = args.key or d_key

    buf = generate_bgm(preset, bpm, key_str, args.duration, seed=args.seed)
    save_wav(args.out, buf)
    rms_db = 20.0 * np.log10(float(np.sqrt(np.mean(buf ** 2) + 1e-12)))
    peak_db = 20.0 * np.log10(float(np.max(np.abs(buf)) + 1e-12))
    print(f"Synthesized BGM: {args.out}")
    print(f"Preset: {preset} | BPM: {bpm:.2f} | Key: {key_str} | Duration: {args.duration:.2f}s | RMS: {rms_db:.2f} dB | Peak: {peak_db:.2f} dBFS")


if __name__ == "__main__":
    main()
