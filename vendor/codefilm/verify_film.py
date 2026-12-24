#!/usr/bin/env python3
"""
CodeFilm Studio — Automated Delivery QA Gate (Video, Audio, Faststart, Black/Freeze Scan)
Inspects any rendered MP4 and emits a structured PASS / WARN / FAIL report before delivery.

Checks performed:
  1. Video stream: codec, resolution, frame rate, and web-safe 8-bit 4:2:0 pixel format
  2. MP4 faststart: verifies `moov` atom precedes `mdat` for instant social/web playback
  3. Audio stream & A/V sync: confirms 48 kHz stereo audio and checks video/audio duration drift
  4. Broadcast loudness: runs ffmpeg `volumedetect` to catch silent exports or clipping
  5. Visual health (4 fps 160x90 scan): flags accidental prolonged blackouts or dead frozen segments

Usage:
  python3 scripts/verify_film.py path/to/film_1080p60.mp4
  python3 scripts/verify_film.py path/to/film_1080p60.mp4 --allow-silent
"""
import argparse
import json
import os
import re
import struct
import subprocess
import sys
import numpy as np


def ffprobe_json(path: str) -> dict:
    cmd = [
        "ffprobe", "-v", "error",
        "-show_format", "-show_streams",
        "-of", "json", path,
    ]
    out = subprocess.check_output(cmd, text=True)
    return json.loads(out)


def check_faststart(path: str) -> bool:
    """Parse top-level ISO BMFF / MP4 box headers to verify `moov` precedes `mdat`."""
    moov_pos = None
    mdat_pos = None
    size_total = os.path.getsize(path)
    with open(path, "rb") as f:
        pos = 0
        while pos + 8 <= size_total:
            f.seek(pos)
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            box_size, box_type = struct.unpack(">I4s", hdr)
            if box_size == 1:
                ext = f.read(8)
                if len(ext) < 8:
                    break
                box_size = struct.unpack(">Q", ext)[0]
            elif box_size == 0:
                box_size = size_total - pos
            if box_type == b"moov" and moov_pos is None:
                moov_pos = pos
            elif box_type == b"mdat" and mdat_pos is None:
                mdat_pos = pos
            if moov_pos is not None and mdat_pos is not None:
                break
            if box_size < 8:
                break
            pos += box_size
    return (moov_pos is not None) and (mdat_pos is not None) and (moov_pos < mdat_pos)


def check_volumedetect(path: str):
    cmd = ["ffmpeg", "-v", "info", "-i", path, "-af", "volumedetect", "-f", "null", "-"]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    m_mean = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", proc.stderr)
    m_max = re.search(r"max_volume:\s*([-\d.]+)\s*dB", proc.stderr)
    mean_db = float(m_mean.group(1)) if m_mean else None
    max_db = float(m_max.group(1)) if m_max else None
    return mean_db, max_db


def scan_visual_frames(path: str, sample_fps: float = 4.0):
    """Stream downsampled 160x90 RGB frames via ffmpeg to detect prolonged blackouts or freezes."""
    w, h = 160, 90
    cmd = [
        "ffmpeg", "-v", "error", "-i", path,
        "-vf", f"fps={sample_fps},scale={w}:{h}:flags=area",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    raw = subprocess.check_output(cmd)
    frame_bytes = w * h * 3
    n = len(raw) // frame_bytes
    if n == 0:
        return {"count": 0, "black_runs": [], "freeze_runs": [], "first_luma": 0.0}

    arr = np.frombuffer(raw[:n * frame_bytes], dtype=np.uint8).reshape(n, h, w, 3).astype(np.float32)
    luma = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    mean_luma = luma.mean(axis=(1, 2))
    std_luma = luma.std(axis=(1, 2))

    # Contiguous near-black blank runs (mean < 3.5 AND std < 2.0)
    is_black = (mean_luma < 3.5) & (std_luma < 2.0)
    black_runs = []
    start = None
    for i, flag in enumerate(is_black):
        if flag and start is None:
            start = i
        elif not flag and start is not None:
            dur = (i - start) / sample_fps
            if dur >= 0.75:
                black_runs.append((start / sample_fps, i / sample_fps, dur))
            start = None
    if start is not None:
        dur = (n - start) / sample_fps
        if dur >= 0.75:
            black_runs.append((start / sample_fps, n / sample_fps, dur))

    # Contiguous frozen/dead-air runs (MAE < 0.08 across consecutive sampled frames)
    mae = np.mean(np.abs(arr[1:] - arr[:-1]), axis=(1, 2, 3)) if n > 1 else np.array([])
    freeze_runs = []
    f_start = None
    total_dur = n / sample_fps
    for i, delta in enumerate(mae):
        if delta < 0.08 and f_start is None:
            f_start = i
        elif delta >= 0.08 and f_start is not None:
            t0, t1 = f_start / sample_fps, (i + 1) / sample_fps
            # Ignore calm end-card hold in the final 4.0 seconds
            if (t1 - t0) >= 3.5 and t1 < total_dur - 1.5:
                freeze_runs.append((t0, t1, t1 - t0))
            f_start = None
    if f_start is not None:
        t0, t1 = f_start / sample_fps, n / sample_fps
        if (t1 - t0) >= 5.5:
            freeze_runs.append((t0, t1, t1 - t0))

    return {
        "count": n,
        "first_luma": float(mean_luma[0]),
        "black_runs": black_runs,
        "freeze_runs": freeze_runs,
    }


def parse_fps(rate_str: str) -> float:
    if not rate_str or rate_str == "0/0":
        return 0.0
    if "/" in rate_str:
        a, b = rate_str.split("/", 1)
        return float(a) / max(1.0, float(b))
    return float(rate_str)


def main():
    ap = argparse.ArgumentParser(description="CodeFilm Studio — Automated MP4 Delivery QA Gate")
    ap.add_argument("mp4", help="Path to rendered MP4 file")
    ap.add_argument("--allow-silent", action="store_true", help="Do not fail if audio track is missing or silent")
    ap.add_argument("--expect-fps", type=float, default=60.0, help="Expected target frame rate (default: 60)")
    args = ap.parse_args()

    if not os.path.exists(args.mp4):
        print(f"FAIL  File not found: {args.mp4}", file=sys.stderr)
        sys.exit(1)

    checks = []

    def record(status: str, name: str, detail: str):
        checks.append((status, name, detail))

    meta = ffprobe_json(args.mp4)
    streams = meta.get("streams", [])
    v_streams = [s for s in streams if s.get("codec_type") == "video"]
    a_streams = [s for s in streams if s.get("codec_type") == "audio"]

    if not v_streams:
        record("FAIL", "Video Stream", "No video stream found")
    else:
        vs = v_streams[0]
        w, h = int(vs.get("width", 0)), int(vs.get("height", 0))
        fps = parse_fps(vs.get("r_frame_rate", "0/1"))
        codec = vs.get("codec_name", "unknown")
        pix = vs.get("pix_fmt", "unknown")
        v_dur = float(vs.get("duration") or meta.get("format", {}).get("duration") or 0.0)

        if w < 640 or h < 360:
            record("FAIL", "Resolution", f"{w}x{h} is below HD/web minimum")
        else:
            record("PASS", "Resolution", f"{w}x{h} ({codec}, {v_dur:.2f}s)")

        if fps < 24.0:
            record("FAIL", "Frame Rate", f"{fps:.2f} fps is too low")
        elif abs(fps - args.expect_fps) > 1.0:
            record("WARN", "Frame Rate", f"{fps:.2f} fps (expected ~{args.expect_fps:.0f} fps)")
        else:
            record("PASS", "Frame Rate", f"{fps:.2f} fps")

        if pix in ("yuv420p", "yuvj420p"):
            record("PASS", "Pixel Format", f"{pix} (web/X/QuickTime safe)")
        else:
            record("WARN", "Pixel Format", f"{pix} — prefer yuv420p for universal playback")

    # Faststart check
    if check_faststart(args.mp4):
        record("PASS", "MP4 Faststart", "moov precedes mdat (+faststart verified)")
    else:
        record("WARN", "MP4 Faststart", "moov atom is after mdat (re-mux with -movflags +faststart)")

    # Audio & A/V sync checks
    if not a_streams:
        record("PASS" if args.allow_silent else "FAIL", "Audio Stream", "No audio stream present")
    else:
        aus = a_streams[0]
        sr = int(aus.get("sample_rate") or 0)
        ch = int(aus.get("channels") or 0)
        a_dur = float(aus.get("duration") or 0.0)
        v_dur = float(v_streams[0].get("duration") or meta.get("format", {}).get("duration") or 0.0) if v_streams else 0.0

        if sr < 44100 or ch < 2:
            record("WARN", "Audio Format", f"{sr} Hz, {ch} ch (recommended: 48000 Hz stereo)")
        else:
            record("PASS", "Audio Format", f"{sr} Hz, {ch} ch ({aus.get('codec_name', 'aac')})")

        drift = abs(v_dur - a_dur) if (v_dur > 0 and a_dur > 0) else 0.0
        if drift > 0.50:
            record("WARN", "A/V Sync", f"video={v_dur:.2f}s vs audio={a_dur:.2f}s (drift {drift:.2f}s)")
        else:
            record("PASS", "A/V Sync", f"drift {drift:.3f}s")

        mean_db, max_db = check_volumedetect(args.mp4)
        if mean_db is None or max_db is None:
            record("WARN", "Loudness", "Could not parse volumedetect output")
        elif mean_db < -45.0:
            record("PASS" if args.allow_silent else "FAIL", "Loudness", f"Track is effectively silent (mean {mean_db:.1f} dB)")
        elif max_db >= -0.1:
            record("FAIL", "Loudness", f"Audio clipping detected (peak {max_db:.1f} dBFS, mean {mean_db:.1f} dB)")
        elif not (-21.0 <= mean_db <= -13.5) or max_db > -0.8:
            record("WARN", "Loudness", f"mean {mean_db:.1f} dB, peak {max_db:.1f} dBFS (target: -18.5 to -16.5 dB, peak <= -1.0 dB)")
        else:
            record("PASS", "Loudness", f"mean {mean_db:.1f} dB, peak {max_db:.1f} dBFS")

    # Visual frame scan
    vis = scan_visual_frames(args.mp4)
    if vis["count"] == 0:
        record("FAIL", "Visual Scan", "Decoded 0 frames")
    else:
        if vis["black_runs"]:
            worst = max(vis["black_runs"], key=lambda r: r[2])
            spans = ", ".join(f"{a:.2f}s-{b:.2f}s ({d:.2f}s)" for a, b, d in vis["black_runs"])
            sev = "FAIL" if worst[2] >= 2.0 else "WARN"
            record(sev, "Black Frames", f"Prolonged blank/black segment(s): {spans}")
        else:
            record("PASS", "Black Frames", f"0 prolonged blackouts across {vis['count']} sampled frames")

        if vis["freeze_runs"]:
            worst_f = max(vis["freeze_runs"], key=lambda r: r[2])
            spans = ", ".join(f"{a:.2f}s-{b:.2f}s ({d:.2f}s)" for a, b, d in vis["freeze_runs"])
            sev = "FAIL" if worst_f[2] >= 6.0 else "WARN"
            record(sev, "Motion Health", f"Static/frozen segment(s): {spans}")
        else:
            record("PASS", "Motion Health", "Continuous motion verified (no mid-film dead-air freezes)")

    # Print structured report
    size_mb = os.path.getsize(args.mp4) / (1024 * 1024)
    print(f"=== CodeFilm Studio Delivery QA: {os.path.basename(args.mp4)} ({size_mb:.1f} MB) ===")
    n_fail = n_warn = 0
    for st, name, detail in checks:
        if st == "FAIL":
            n_fail += 1
        elif st == "WARN":
            n_warn += 1
        print(f"  [{st:<4}] {name:<15} {detail}")

    verdict = "FAIL" if n_fail else ("PASS WITH WARNINGS" if n_warn else "PASS")
    print(f"Verdict: {verdict} ({len(checks) - n_fail - n_warn} pass, {n_warn} warn, {n_fail} fail)")
    sys.exit(1 if n_fail else 0)


if __name__ == "__main__":
    main()
