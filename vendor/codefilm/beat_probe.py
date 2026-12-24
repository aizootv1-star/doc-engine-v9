#!/usr/bin/env python3
"""
CodeFilm Studio — Universal Audio Beat, Onset & Energy Curve Analyzer
Decodes any input audio (.wav/.mp3/.webm/.m4a) to 48kHz stereo PCM16 WAV,
detects exact T_START onset, refines BPM via comb filter, and prints a
bar-by-bar energy curve so every shot transition locks cleanly to the music.

Usage:
  python3 scripts/beat_probe.py <input_audio> <out_48k.wav> [--bpm 124]
"""
import argparse
import os
import subprocess
import sys
import wave
import numpy as np


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('input_audio')
    ap.add_argument('out_wav')
    ap.add_argument('--bpm', type=float, default=0.0, help='Optional known BPM hint (e.g. from Suno audio-analysis)')
    args = ap.parse_args()

    same_path = os.path.abspath(args.input_audio) == os.path.abspath(args.out_wav)
    if same_path and args.out_wav.lower().endswith('.wav'):
        pass
    else:
        subprocess.run([
            'ffmpeg', '-y', '-i', args.input_audio,
            '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', args.out_wav
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    with wave.open(args.out_wav, 'rb') as w:
        sr = w.getframerate()
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2).astype(np.float32) / 32768.0

    mono = raw.mean(axis=1)
    dur = len(mono) / sr
    idx = np.where(np.abs(mono) > 0.012)[0]
    t_start = idx[0] / sr if len(idx) else 0.0
    t_end = idx[-1] / sr if len(idx) else dur
    print(f"File: {args.out_wav}")
    print(f"Duration: {dur:.3f}s | Peak: {np.max(np.abs(raw)):.4f} | Active: {t_start:.4f}s -> {t_end:.3f}s (span={t_end - t_start:.3f}s)")

    sig = mono[int(t_start * sr):]
    if args.bpm > 0:
        bpm = args.bpm
    else:
        hop = 240  # 5ms
        n_f = len(sig) // hop
        rms = np.sqrt(np.mean(sig[:n_f * hop].reshape(n_f, hop) ** 2, axis=1) + 1e-12)
        flux = np.maximum(0.0, np.diff(rms))
        best = (-1.0, 120.0)
        for cand in np.linspace(95.0, 155.0, 601):
            period = (60.0 / cand) * (sr / hop)
            idx_c = np.arange(0, len(flux) - 1, period).astype(int)
            sc = float(np.mean(flux[idx_c]))
            if sc > best[0]:
                best = (sc, cand)
        bpm = best[1]

    beat = 60.0 / bpm
    bar = 4.0 * beat
    print(f"BPM: {bpm:.2f} | Beat: {beat:.4f}s | Bar: {bar:.4f}s")
    print("\nBar-by-bar RMS energy curve (relative to T_START):")
    for b in range(int((len(sig) / sr) / bar) + 1):
        a = int(b * bar * sr)
        c = min(len(sig), int((b + 1) * bar * sr))
        if c <= a:
            break
        seg = sig[a:c]
        db = 20.0 * np.log10(float(np.sqrt(np.mean(seg ** 2) + 1e-12)))
        bars = '#' * max(0, int((db + 42) * 1.0))
        print(f"  Bar {b:02d} ({b*bar:5.2f}s–{(b+1)*bar:5.2f}s | f{int(round(b*bar*60)):04d}): {db:5.1f} dB  {bars}")


if __name__ == '__main__':
    main()
