#!/usr/bin/env python3
"""Reference-First Forensic Audit & Side-by-Side Comparison Tool (`pipeline/ref_audit_v9.py`).

Runs strictly offline using `ffmpeg` + `ffprobe` + `PIL` + `numpy` (zero `cv2`, Termux + Cloud ready).
Prevents guessing BPM, scene cuts, typography polarity, luma, edge detail, or motion energy before build.

Usage:
  python3 pipeline/ref_audit_v9.py --ref <ref.mp4> [--our <our.mp4>] [--start 6.0 --dur 30.0] [--out <dir>] [--json]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw


def probe_media(path: Path) -> dict[str, Any]:
    raw = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration,size,bit_rate",
            "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels",
            "-of", "json", str(path),
        ],
        text=True,
    )
    return json.loads(raw)


def detect_cuts(path: Path, start_s: float = 0.0, dur_s: float | None = None, threshold: float = 0.14) -> list[float]:
    cmd = ["ffmpeg", "-nostdin", "-v", "info"]
    if start_s > 0:
        cmd += ["-ss", f"{start_s:.3f}"]
    if dur_s is not None:
        cmd += ["-t", f"{dur_s:.3f}"]
    cmd += ["-i", str(path), "-vf", f"select='gt(scene,{threshold})',showinfo", "-f", "null", "-"]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    return [round(float(m.group(1)), 3) for m in re.finditer(r"pts_time:([0-9.]+)", res.stderr)]


def estimate_bpm(path: Path, start_s: float = 0.0, dur_s: float = 40.0) -> float:
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        cmd = ["ffmpeg", "-nostdin", "-y", "-hide_banner", "-loglevel", "error"]
        if start_s > 0:
            cmd += ["-ss", f"{start_s:.3f}"]
        cmd += ["-t", f"{dur_s:.3f}", "-i", str(path), "-ac", "1", "-ar", "16000", tmp.name]
        subprocess.run(cmd, check=True)
        with wave.open(tmp.name, "rb") as wf:
            y = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    if len(y) < 1600:
        return 0.0
    hop = 160  # 10ms frames
    n = len(y) // hop
    rms = np.sqrt((y[: n * hop].reshape(n, hop) ** 2).mean(axis=1))
    env = np.maximum(0.0, np.diff(rms, prepend=rms[0]))
    env -= env.mean()
    if env.std() < 1e-6:
        return 0.0
    ac = np.correlate(env, env, mode="full")[len(env) - 1 :]
    lags = np.arange(35, min(70, len(ac)))  # ~86..171 BPM
    best_lag = int(lags[int(np.argmax(ac[lags]))])
    return round(6000.0 / max(1, best_lag), 2)


def measure_motion_energy(path: Path, start_s: float = 0.0, dur_s: float = 29.0) -> dict[str, float]:
    cmd = ["ffmpeg", "-nostdin", "-v", "error"]
    if start_s > 0:
        cmd += ["-ss", f"{start_s:.3f}"]
    cmd += ["-t", f"{dur_s:.3f}", "-i", str(path), "-vf", "fps=6,scale=160:90,format=gray", "-f", "rawvideo", "-"]
    raw = subprocess.check_output(cmd)
    n = len(raw) // (160 * 90)
    if n < 2:
        return {"mean": 0.0, "p90": 0.0, "quiet_pct": 100.0}
    arr = np.frombuffer(raw[: n * 160 * 90], dtype=np.uint8).reshape(n, 90, 160).astype(np.float32)
    diffs = np.abs(np.diff(arr, axis=0)).mean(axis=(1, 2))
    return {
        "mean": round(float(diffs.mean()), 2),
        "p90": round(float(np.percentile(diffs, 90)), 2),
        "quiet_pct": round(float((diffs < 1.0).mean() * 100.0), 1),
    }


def frame_stats(img_path: Path) -> tuple[float, float]:
    a = np.asarray(Image.open(img_path).convert("RGB").resize((640, 360)), dtype=np.float32)
    y = 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]
    detail = float(np.abs(np.diff(y, axis=1)).mean() + np.abs(np.diff(y, axis=0)).mean())
    return round(float(y.mean()), 1), round(detail, 2)


def run_ref_audit(
    ref_mp4: Path,
    our_mp4: Path | None = None,
    start_s: float = 0.0,
    dur_s: float = 30.0,
    out_dir: Path | None = None,
    sample_count: int = 8,
) -> dict[str, Any]:
    ref_probe = probe_media(ref_mp4)
    ref_cuts = detect_cuts(ref_mp4, start_s=start_s, dur_s=dur_s)
    bpm = estimate_bpm(ref_mp4, start_s=0.0, dur_s=max(30.0, start_s + dur_s))
    ref_motion = measure_motion_energy(ref_mp4, start_s=start_s, dur_s=max(1.0, dur_s - 0.5))
    report: dict[str, Any] = {
        "schemaVersion": "ref_audit.v1",
        "ref": str(ref_mp4),
        "start_s": start_s,
        "dur_s": dur_s,
        "bpm_est": bpm,
        "ref_probe": ref_probe,
        "ref_cuts_sec": ref_cuts,
        "ref_motion": ref_motion,
        "frames": [],
    }
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)
        rows = []
        our_motion = measure_motion_energy(our_mp4, start_s=0.0, dur_s=max(1.0, dur_s - 0.5)) if our_mp4 else None
        if our_motion:
            report["our"] = str(our_mp4)
            report["our_motion"] = our_motion
        tw, th = 640, 360
        for i in range(sample_count):
            local_t = (i + 0.5) * (dur_s / sample_count)
            rt = start_s + local_t
            rp = out_dir / f"s{i+1:02d}_ref.jpg"
            subprocess.run(["ffmpeg", "-nostdin", "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{rt:.2f}", "-i", str(ref_mp4), "-frames:v", "1", str(rp)], check=True)
            rl, rd = frame_stats(rp)
            entry: dict[str, Any] = {"idx": i + 1, "ref_t": round(rt, 2), "ref_luma": rl, "ref_detail": rd}
            if our_mp4:
                op = out_dir / f"s{i+1:02d}_our.jpg"
                subprocess.run(["ffmpeg", "-nostdin", "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{local_t:.2f}", "-i", str(our_mp4), "-frames:v", "1", str(op)], check=True)
                ol, od = frame_stats(op)
                ratio = round(od / max(0.1, rd), 2)
                entry.update({"our_t": round(local_t, 2), "our_luma": ol, "our_detail": od, "detail_ratio": ratio})
                row = Image.new("RGB", (tw * 2 + 6, th), (255, 90, 31))
                row.paste(Image.open(rp).convert("RGB").resize((tw, th)), (0, 0))
                row.paste(Image.open(op).convert("RGB").resize((tw, th)), (tw + 6, 0))
                dr = ImageDraw.Draw(row)
                dr.rectangle([6, 6, 180, 28], fill=(0, 0, 0))
                dr.text((12, 11), f"REF {rt:.1f}s d={rd}", fill=(120, 255, 160))
                dr.rectangle([tw + 12, 6, tw + 220, 28], fill=(0, 0, 0))
                dr.text((tw + 18, 11), f"OUR {local_t:.1f}s {ratio}x", fill=(255, 150, 80))
                rows.append(row)
            report["frames"].append(entry)
        if rows:
            board = Image.new("RGB", (tw * 2 + 6, len(rows) * th + (len(rows) - 1) * 4), (16, 16, 18))
            for idx, row in enumerate(rows):
                board.paste(row, (0, idx * (th + 4)))
            bp = out_dir / "sbs_board.jpg"
            board.save(bp, quality=92)
            report["sbs_board"] = str(bp)
        avg_luma = round(sum(f["ref_luma"] for f in report["frames"]) / max(1, len(report["frames"])), 1)
        avg_cuts_sec = round(dur_s / max(1, len(report["ref_cuts_sec"]) + 1), 2)
        report["abcBrief"] = {
            "A_light": "high-contrast dark/chroma base" if avg_luma < 85 else ("high-key bright canvas" if avg_luma > 175 else "mid-key balanced light"),
            "B_camera": f"ref_motion={report['ref_motion']} (inspect sbs_board for move direction & parallax speed)",
            "C_timing": f"bpm_est={report['bpm_est']} | avg_shot_sec={avg_cuts_sec}s across {len(report['ref_cuts_sec'])} cut(s)",
        }
        (out_dir / "ref_audit_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Offline reference-first forensic audit & side-by-side board builder.")
    ap.add_argument("--ref", type=Path, required=True)
    ap.add_argument("--our", type=Path, default=None)
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--dur", type=float, default=30.0)
    ap.add_argument("--samples", type=int, default=8)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--json", action="store_true")
    ns = ap.parse_args(argv)
    rep = run_ref_audit(ns.ref, our_mp4=ns.our, start_s=ns.start, dur_s=ns.dur, out_dir=ns.out, sample_count=ns.samples)
    if ns.json:
        print(json.dumps(rep, indent=2))
    else:
        print(f"REF AUDIT: bpm_est={rep['bpm_est']} cuts={len(rep['ref_cuts_sec'])} motion={rep['ref_motion']}")
        if rep.get("our_motion"):
            print(f"OUR MOTION: {rep['our_motion']}")
        for f in rep["frames"]:
            extra = f" | our_luma={f['our_luma']} detail_ratio={f['detail_ratio']}x" if "detail_ratio" in f else ""
            print(f"  s{f['idx']:02d} ref@{f['ref_t']:.1f}s luma={f['ref_luma']} detail={f['ref_detail']}{extra}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
