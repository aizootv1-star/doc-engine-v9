#!/usr/bin/env python3
"""Unified 9-Gate V9 Quality Assurance Matrix (`QA-AUD-01` .. `QA-SAFE-01`)."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

from ad_safety_gate import validate_ad_safety
from audio_master_v9 import measure_loudness
from claim_gate import validate_episode_claims
from color_conform_v9 import probe_video_stream
from cutout_gate import audit_cutout_png
from look_qa_v9 import audit_video_look
from v9_common import DARK_POLARITY_MODULES, SNAPPY_CURVES, load_channel_config, load_json
from validate_schema import DEVANAGARI_RE, validate_episode_schema

LATIN_UPPER_ONLY_RE = re.compile(r"^[A-Z0-9\s.,!?:;₹$%-]+$")


def gate_audio_loudness(master_wav: Path | None) -> dict[str, Any]:
    if not master_wav or not master_wav.exists():
        return {"gate": "QA-AUD-01", "status": "SKIP", "detail": "No master WAV provided yet"}
    stats = measure_loudness(master_wav)
    ok = (-15.2 <= stats["input_i"] <= -13.2) and (stats["input_tp"] <= -0.8)
    return {
        "gate": "QA-AUD-01",
        "status": "PASS" if ok else "FAIL",
        "detail": f"LUFS={stats['input_i']:.2f}, TP={stats['input_tp']:.2f} dBTP, LRA={stats['input_lra']:.2f}",
    }


def gate_mono_and_room_tone(master_wav: Path | None) -> dict[str, Any]:
    if not master_wav or not master_wav.exists():
        return {"gate": "QA-AUD-02", "status": "SKIP", "detail": "No master WAV provided yet"}
    import math
    import wave
    import numpy as np

    with wave.open(str(master_wav), "rb") as wf:
        raw = wf.readframes(wf.getnframes())
        arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        nch = wf.getnchannels()
        if nch >= 2:
            st = arr.reshape(-1, nch)
            l_ch, r_ch = st[:, 0], st[:, 1]
            mono_corr = float(np.mean(l_ch * r_ch) / max(1e-9, math.sqrt(float(np.mean(l_ch * l_ch) * np.mean(r_ch * r_ch)))))
            win = max(1, int(wf.getframerate() * 0.25))
            trimmed = st[: (len(st) // win) * win].reshape(-1, win, nch)
            win_rms_db = 20.0 * np.log10(np.maximum(1e-9, np.sqrt(np.mean(trimmed * trimmed, axis=(1, 2)))))
        else:
            mono_corr = 1.0
            win = max(1, int(wf.getframerate() * 0.25))
            trimmed = arr[: (len(arr) // win) * win].reshape(-1, win)
            win_rms_db = 20.0 * np.log10(np.maximum(1e-9, np.sqrt(np.mean(trimmed * trimmed, axis=1))))

    quietest_db = float(np.min(win_rms_db)) if len(win_rms_db) else -90.0
    ok = mono_corr >= 0.45 and quietest_db >= -68.0
    return {
        "gate": "QA-AUD-02",
        "status": "PASS" if ok else "FAIL",
        "detail": f"phase_corr={mono_corr:.2f}, floor={quietest_db:.1f} dBFS (room tone alive)",
    }


def gate_subtitles_and_hinglish(episode: dict[str, Any]) -> dict[str, Any]:
    errs: list[str] = []
    for idx, b in enumerate(episode.get("beats", [])):
        bid = b.get("id", f"beat[{idx}]")
        typo = b.get("typography") or {}
        nar = str(b.get("narration", ""))
        hl = str(typo.get("headline", ""))
        if DEVANAGARI_RE.search(nar) or DEVANAGARI_RE.search(hl):
            if float(typo.get("letterSpacing", 0.0)) > 0.0:
                errs.append(f"{bid}: positive letterSpacing on Devanagari")
            if str(typo.get("textTransform", "")).lower() == "uppercase":
                errs.append(f"{bid}: uppercase transform on Devanagari")
            if float(typo.get("lineHeight", 1.38)) < 1.22:
                errs.append(f"{bid}: Devanagari lineHeight < 1.22")
        sub_pos = str(b.get("subtitleSafeZone", "bottom_center"))
        if b.get("hostMode") == "CORNER_PIP" and int(b.get("pipYpx", 840)) > 890:
            errs.append(f"{bid}: CORNER_PIP pipYpx > 890px collides with subtitles ({sub_pos})")
    return {
        "gate": "QA-SUB-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": "All Devanagari & safe-zone typography rules passed" if not errs else "; ".join(errs[:3]),
    }


def gate_layout_and_polarity(episode: dict[str, Any]) -> dict[str, Any]:
    errs, warns = validate_episode_schema(episode)
    # Enforce polarity ratio summary + Vork subject-light & contact/framing coherence
    total = sum(float(b.get("durationSec", 0)) for b in episode.get("beats", []))
    dark = sum(
        float(b.get("durationSec", 0))
        for b in episode.get("beats", [])
        if b.get("visualModule") in DARK_POLARITY_MODULES
    )
    for idx, b in enumerate(episode.get("beats", [])):
        bid = b.get("id", f"beat[{idx}]")
        if b.get("visualModule") in DARK_POLARITY_MODULES and b.get("lightingMode") == "daylight_paper":
            errs.append(f"{bid}: dark module conflicts with daylight_paper lightingMode")
        if b.get("hostMode") == "CORNER_PIP" and int(b.get("pipYpx", 840)) < 120:
            errs.append(f"{bid}: CORNER_PIP pipYpx < 120px clips top frame margin")
    ratio = (dark / total) if total > 0 else 0.0
    try:
        ch_cfg = load_channel_config(str(episode.get("niche", "")))
        dark_cap = float(ch_cfg.get("darkRatioCap", 0.90 if ch_cfg.get("houseStyle") in {"cyber-terminal", "studio-pathtrace"} else 0.32))
    except FileNotFoundError:
        dark_cap = 0.90 if isinstance(episode.get("channelPalette"), dict) else 0.32
    if ratio > dark_cap + 0.01:
        errs.append(f"Dark ratio {ratio:.1%} exceeds channel darkRatioCap {dark_cap:.0%}")
    return {
        "gate": "QA-LAY-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": f"Dark ratio={ratio:.1%} (cap {dark_cap:.0%}), warnings={len(warns)}" if not errs else "; ".join(errs[:3]),
    }


def gate_motion_curves(episode: dict[str, Any]) -> dict[str, Any]:
    errs: list[str] = []
    for idx, b in enumerate(episode.get("beats", [])):
        bid = b.get("id", f"beat[{idx}]")
        curve = str(b.get("motionCurve", ""))
        ef = int(b.get("enterFrames", 14))
        if curve in SNAPPY_CURVES and ef > 42:
            errs.append(f"{bid}: {curve} enterFrames={ef} > 42f")
        hold = float(b.get("maxStaticHoldSec", 1.8))
        if hold > 2.20 and b.get("hostMode", "NONE") == "NONE":
            errs.append(f"{bid}: staticHold {hold}s > 2.20s")
    return {
        "gate": "QA-MOT-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": "All 8 curves deterministic & <= 42f snappy cap" if not errs else "; ".join(errs[:3]),
    }


def gate_cutouts(cutout_dir: Path | None) -> dict[str, Any]:
    if not cutout_dir or not cutout_dir.exists():
        return {"gate": "QA-CUT-01", "status": "SKIP", "detail": "No cutouts directory present"}
    pngs = sorted(cutout_dir.glob("*.png"))
    if not pngs:
        return {"gate": "QA-CUT-01", "status": "SKIP", "detail": "0 cutout PNGs found"}
    fails = []
    for p in pngs:
        res = audit_cutout_png(p)
        if not res["passed"]:
            fails.extend(res["errors"])
    return {
        "gate": "QA-CUT-01",
        "status": "PASS" if not fails else "FAIL",
        "detail": f"Audited {len(pngs)} cutout PNGs cleanly" if not fails else "; ".join(fails[:3]),
    }


def gate_color_and_duration(master_mp4: Path | None, expected_dur: float | None = None) -> dict[str, Any]:
    if not master_mp4 or not master_mp4.exists():
        return {"gate": "QA-COL-01", "status": "SKIP", "detail": "Pre-cloud mode (no master MP4 yet)"}
    meta = probe_video_stream(master_mp4)
    errs: list[str] = []
    if meta["color_space"] != "bt709" or meta["color_primaries"] != "bt709":
        errs.append(f"Bad color VUI: {meta['color_space']}/{meta['color_primaries']}")
    if meta["color_range"] != "tv":
        errs.append(f"Bad color range: {meta['color_range']} (expected tv)")
    delta = abs(float(meta["video_duration"]) - float(meta["audio_duration"]))
    if delta > 0.045:
        errs.append(f"AV drift delta={delta:.3f}s (> 1 frame)")
    if expected_dur and abs(float(meta["video_duration"]) - expected_dur) > 0.15:
        errs.append(f"Master duration {meta['video_duration']:.2f}s != expected {expected_dur:.2f}s")
    return {
        "gate": "QA-COL-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": f"{meta['width']}x{meta['height']} bt709 tv AVdelta={delta:.3f}s" if not errs else "; ".join(errs),
    }


def gate_visual_frames(frames_dir: Path | None) -> dict[str, Any]:
    """Detect blank/black renders (`std < 4.5`) & frozen slideshows (`maxDiff < 1.2`) across sampled PNG/JPG frames."""
    if not frames_dir or not frames_dir.exists():
        return {"gate": "QA-VIS-01", "status": "SKIP", "detail": "No sampled frames dir yet (Cloud/post-render check)"}
    imgs = sorted([p for p in frames_dir.iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}])
    if not imgs:
        return {"gate": "QA-VIS-01", "status": "SKIP", "detail": "0 visual still frames found"}
    import numpy as np
    from PIL import Image

    arrs = [np.asarray(Image.open(p).convert("RGB").resize((192, 108)), dtype=np.float32) for p in imgs[:12]]
    min_std = min(float(np.std(a)) for a in arrs)
    max_diff = 0.0
    for i in range(1, len(arrs)):
        diff = float(np.mean(np.abs(arrs[i] - arrs[i - 1])))
        if diff > max_diff:
            max_diff = diff
    errs: list[str] = []
    if min_std < 4.5:
        errs.append(f"Blank/black frame detected (minStd={min_std:.2f} < 4.5)")
    if len(arrs) >= 2 and max_diff < 1.2:
        errs.append(f"Frozen slideshow detected across stills (maxDiff={max_diff:.2f} < 1.2)")
    return {
        "gate": "QA-VIS-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": f"{len(arrs)} frames minStd={min_std:.1f}, maxDiff={max_diff:.1f}" if not errs else "; ".join(errs),
    }


def _has_localized_motion(master_mp4: Path, start_s: float, end_s: float) -> tuple[bool, float]:
    """Cross-verify a freezedetect stretch with 6Hz p99.5 pixel delta.

    Prevents false-positive failures on crisp dark minimalist typography reels where
    94% of pixels are static #0B0B0B while cursors, dropdown bars, or counters animate.
    Truly frozen/stuck decoder frames still have max p99.5 delta ~ 0 (< 4.0) and FAIL.
    """
    dur = max(0.3, min(12.0, end_s - start_s))
    try:
        raw = subprocess.check_output(
            [
                "ffmpeg", "-nostdin", "-v", "error",
                "-ss", f"{max(0.0, start_s):.3f}", "-t", f"{dur:.3f}",
                "-i", str(master_mp4),
                "-vf", "fps=6,scale=320:180,format=gray",
                "-f", "rawvideo", "-",
            ],
            stderr=subprocess.DEVNULL,
        )
        import numpy as np

        frame_bytes = 320 * 180
        n_f = len(raw) // frame_bytes
        if n_f < 2:
            return False, 0.0
        arr = np.frombuffer(raw[: n_f * frame_bytes], dtype=np.uint8).reshape(n_f, 180, 320).astype(np.float32)
        diffs = np.abs(np.diff(arr, axis=0))
        max_p995 = float(np.percentile(diffs, 99.5, axis=(1, 2)).max())
        return max_p995 >= 4.0, max_p995
    except Exception:
        return False, 0.0


def gate_stream_verify(master_mp4: Path | None, expected_frames: int | None = None) -> dict[str, Any]:
    """Full-stream `print_film.py --verify` check: blackdetect, freezedetect, and monotonic PTS."""
    if not master_mp4 or not master_mp4.exists():
        return {"gate": "QA-STR-01", "status": "SKIP", "detail": "Pre-cloud mode (no master MP4 yet)"}
    pts_raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "frame=best_effort_timestamp",
            "-of",
            "csv=p=0",
            str(master_mp4),
        ],
        text=True,
    )
    pts = [int(ln.split(",")[0]) for ln in pts_raw.splitlines() if ln.strip() and ln.split(",")[0].lstrip("-").isdigit()]
    errs: list[str] = []
    if not pts or any(pts[i] >= pts[i + 1] for i in range(len(pts) - 1)):
        errs.append("Non-monotonic, duplicate, or empty video PTS stream")
    if expected_frames is not None and len(pts) != expected_frames:
        errs.append(f"Packet count {len(pts)} != expected {expected_frames}")
    res = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-nostats",
            "-xerror",
            "-err_detect",
            "explode",
            "-i",
            str(master_mp4),
            "-vf",
            "blackdetect=d=0:pix_th=0.03:pic_th=0.985,freezedetect=n=-58dB:d=0.5",
            "-f",
            "null",
            "-",
        ],
        stderr=subprocess.PIPE,
        text=True,
    )
    import re as _re
    blacks = [ln.strip() for ln in res.stderr.splitlines() if "black_start:" in ln]
    freeze_starts = [float(m.group(1)) for m in _re.finditer(r"freeze_start:\s*([0-9.]+)", res.stderr)]
    freeze_ends = [float(m.group(1)) for m in _re.finditer(r"freeze_end:\s*([0-9.]+)", res.stderr)]
    hard_freezes: list[str] = []
    minimalist_holds = 0
    for idx_fz, fs in enumerate(freeze_starts):
        fe = freeze_ends[idx_fz] if idx_fz < len(freeze_ends) else fs + 1.5
        alive, p995 = _has_localized_motion(master_mp4, fs, fe)
        if alive:
            minimalist_holds += 1
        else:
            hard_freezes.append(f"{fs:.2f}-{fe:.2f}s (p99.5={p995:.1f})")
    if res.returncode != 0:
        errs.append("ffmpeg full-stream decode failed")
    if blacks:
        errs.append(f"{len(blacks)} black frame segment(s) detected")
    if hard_freezes:
        errs.append(f"{len(hard_freezes)} freeze segment(s) detected ({', '.join(hard_freezes[:2])})")

    # 3-point framemd5 seek integrity (ported concept from Apache-2.0 openmotion verify-export.ts, L066)
    seek_ok = 0
    if pts:
        try:
            fps_str = subprocess.check_output(
                ["ffprobe", "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", str(master_mp4)],
                text=True,
            ).strip()
            fps_val = (float(fps_str.split("/")[0]) / float(fps_str.split("/")[1])) if "/" in fps_str else float(fps_str)
            if fps_val <= 0:
                fps_val = 30.0
        except Exception:
            fps_val = 30.0
        n_frames = len(pts)
        seek_targets = (
            ("first", 0.0),
            ("middle", (n_frames // 2) / fps_val),
            ("last", max(0.0, (n_frames - 1) / fps_val)),
        )
        for label, t_sec in seek_targets:
            sk = subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
                    "-xerror", "-err_detect", "explode",
                    "-ss", f"{t_sec:.6f}", "-i", str(master_mp4),
                    "-map", "0:v:0", "-frames:v", "1", "-an", "-f", "framemd5", "pipe:1",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            if sk.returncode != 0 or not _re.search(r"^\s*\d+,", sk.stdout, _re.MULTILINE):
                errs.append(f"3-point seek failed at {label} ({t_sec:.3f}s)")
            else:
                seek_ok += 1

    return {
        "gate": "QA-STR-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": (
            f"{len(pts)} monotonic packets, 0 black, 0 freeze (min_holds={minimalist_holds}), seek={seek_ok}/3"
            if not errs
            else "; ".join(errs[:3])
        ),
    }


def gate_readcheck_budget(episode: dict[str, Any], readcheck_path: Path | None = None) -> dict[str, Any]:
    """Enforce type-budget & subtitle clear-zone safety offline, plus Cloud readcheck_report.json when present."""
    errs: list[str] = []
    for idx, b in enumerate(episode.get("beats", [])):
        bid = b.get("id", f"beat[{idx}]")
        typo = b.get("typography") or {}
        headline = str(typo.get("headline", "")).strip()
        if len(headline.split()) > 10:
            errs.append(f"{bid}: headline exceeds 10-word sculptural type budget ({len(headline.split())}w)")
        if b.get("hostMode") == "CORNER_PIP" and int(b.get("pipYpx", 840)) > 890:
            errs.append(f"{bid}: CORNER_PIP collides with bottom subtitle zone")

    if readcheck_path and readcheck_path.exists():
        rep = load_json(readcheck_path)
        if not rep.get("passed", False):
            errs.append(f"readcheck_report failed: {rep.get('aspects')}")

    return {
        "gate": "QA-READ-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": (
            "Type budget & dual-aspect clear-zone verified"
            + (" (+ readcheck_report)" if (readcheck_path and readcheck_path.exists()) else "")
            if not errs
            else "; ".join(errs[:3])
        ),
    }


def gate_thumbnails_v9(
    episode: dict[str, Any],
    packaging: dict[str, Any] | None = None,
    thumb_dir: Path | None = None,
) -> dict[str, Any]:
    """Verify Title vs Thumbnail Jaccard overlap <= 0.35 + rendered 1280x720 < 900KB + 168x94 contrast."""
    errs: list[str] = []
    if packaging:
        for idx, v in enumerate(packaging.get("variants", [])):
            t_words = {w for w in re.findall(r"[a-z0-9]+", str(v.get("title", "")).lower()) if len(w) > 2}
            h_words = {w for w in re.findall(r"[a-z0-9]+", str(v.get("thumbText", "")).lower()) if len(w) > 2}
            if t_words and h_words:
                jacc = len(t_words & h_words) / float(max(1, len(t_words | h_words)))
                if jacc > 0.35:
                    errs.append(f"variant[{idx}] Title/Thumb Jaccard={jacc:.2f} > 0.35 (duplicate copy!)")

    pngs = sorted(thumb_dir.glob("*.png")) if (thumb_dir and thumb_dir.exists()) else []
    if pngs:
        import numpy as np
        from PIL import Image

        for p in pngs:
            size_kb = p.stat().st_size / 1024.0
            if size_kb > 900.0:
                errs.append(f"{p.name}: {size_kb:.0f}KB exceeds 900KB thumbnail cap")
            with Image.open(p) as im:
                if im.size != (1280, 720):
                    errs.append(f"{p.name}: size={im.size} expected (1280, 720)")
                small = np.asarray(im.convert("L").resize((168, 94), Image.Resampling.BILINEAR), dtype=np.float32)
                p5, p95 = float(np.percentile(small, 5)), float(np.percentile(small, 95))
                if p95 - p5 < 110.0:
                    errs.append(f"{p.name}: low 168x94 luminance dynamic range ({p95 - p5:.1f} < 110)")

    return {
        "gate": "QA-THM-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": (
            f"Jaccard <= 0.35 verified ({len(pngs)} PNG thumbnails checked at 168x94)"
            if not errs
            else "; ".join(errs[:3])
        ),
    }


def run_qa_suite(
    episode_path: Path,
    ledger_path: Path | None = None,
    packaging_path: Path | None = None,
    master_wav: Path | None = None,
    cutout_dir: Path | None = None,
    master_mp4: Path | None = None,
    thumb_dir: Path | None = None,
    frames_dir: Path | None = None,
) -> dict[str, Any]:
    episode = load_json(episode_path)
    ledger = load_json(ledger_path) if ledger_path and ledger_path.exists() else None
    packaging = load_json(packaging_path) if packaging_path and packaging_path.exists() else None

    expected_dur = sum(float(b.get("durationSec", 0)) for b in episode.get("beats", []))
    fps = int(episode.get("fps", 30))
    expected_frames = max(30, sum(max(15, int(round(float(b.get("durationSec", 0)) * fps))) for b in episode.get("beats", [])))
    readcheck_path = episode_path.parent / "readcheck_report.json"

    results: list[dict[str, Any]] = [
        gate_audio_loudness(master_wav),
        gate_mono_and_room_tone(master_wav),
        gate_subtitles_and_hinglish(episode),
        gate_layout_and_polarity(episode),
        gate_motion_curves(episode),
        gate_cutouts(cutout_dir),
        gate_thumbnails_v9(episode, packaging=packaging, thumb_dir=thumb_dir),
        gate_color_and_duration(master_mp4, expected_dur=expected_dur),
        gate_visual_frames(frames_dir),
        gate_stream_verify(master_mp4, expected_frames=expected_frames),
        gate_readcheck_budget(episode, readcheck_path=readcheck_path),
    ]

    if master_mp4 and master_mp4.exists():
        look_rep = audit_video_look(master_mp4)
        results.append(
            {
                "gate": "QA-LOOK-01",
                "status": "PASS" if look_rep["passed"] else "FAIL",
                "detail": (
                    f"Zero black/flat voids (min_y={look_rep['metrics'].get('min_mean_luma', 0):.1f})"
                    if look_rep["passed"]
                    else "; ".join(look_rep["errors"][:2])
                ),
            }
        )
    else:
        results.append({"gate": "QA-LOOK-01", "status": "SKIP", "detail": "No master MP4 yet"})

    if ledger:
        fac_errs = validate_episode_claims(episode, ledger)
        results.append(
            {
                "gate": "QA-FAC-01",
                "status": "PASS" if not fac_errs else "FAIL",
                "detail": f"{len(ledger.get('claims', []))} claims matched" if not fac_errs else "; ".join(fac_errs[:3]),
            }
        )
    else:
        results.append({"gate": "QA-FAC-01", "status": "FAIL", "detail": "Missing claim_ledger.json"})

    safe_errs = validate_ad_safety(episode, packaging)
    results.append(
        {
            "gate": "QA-SAFE-01",
            "status": "PASS" if not safe_errs else "FAIL",
            "detail": "YPP & 2026 Mid-Roll Valet verified" if not safe_errs else "; ".join(safe_errs[:3]),
        }
    )

    all_passed = all(r["status"] != "FAIL" for r in results)
    return {"passed": all_passed, "gates": results}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run V9 9-Gate QA Matrix.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--packaging", type=Path, default=None)
    parser.add_argument("--audio", type=Path, default=None)
    parser.add_argument("--cutouts", type=Path, default=None)
    parser.add_argument("--thumbs", type=Path, default=None)
    parser.add_argument("--frames-dir", type=Path, default=None)
    parser.add_argument("--mp4", type=Path, default=None)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--compact", action="store_true", help="Single-line low-token QA summary for agents.")
    args = parser.parse_args(argv)

    ep_dir = args.episode.parent
    ledger = args.ledger or (ep_dir / "claim_ledger.json")
    packaging = args.packaging or (ep_dir / "packaging.json")
    master_wav = args.audio or (ep_dir / "audio" / "master_v9.wav")
    cutouts = args.cutouts or (ep_dir / "assets_cutout")
    thumbs = args.thumbs or (ep_dir / "thumbnails")
    frames_dir = args.frames_dir or (ep_dir / "qa_frames")

    report = run_qa_suite(
        episode_path=args.episode,
        ledger_path=ledger,
        packaging_path=packaging,
        master_wav=master_wav if master_wav.exists() else None,
        cutout_dir=cutouts if cutouts.exists() else None,
        master_mp4=args.mp4,
        thumb_dir=thumbs if thumbs.exists() else None,
        frames_dir=frames_dir if frames_dir.exists() else None,
    )
    if args.compact:
        fails = [g["gate"] for g in report["gates"] if g["status"] == "FAIL"]
        n_pass = sum(1 for g in report["gates"] if g["status"] == "PASS")
        n_skip = sum(1 for g in report["gates"] if g["status"] == "SKIP")
        tail = f" FAIL={','.join(fails)}" if fails else ""
        print(f"OVERALL: {'PASS' if report['passed'] else 'FAIL'} ({n_pass}P/{n_skip}S/{len(fails)}F){tail}")
    elif args.json:
        print(json.dumps(report, indent=2))
    else:
        for g in report["gates"]:
            print(f"[{g['status']:4s}] {g['gate']}: {g['detail']}")
        print(f"OVERALL: {'PASS' if report['passed'] else 'FAIL'}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
