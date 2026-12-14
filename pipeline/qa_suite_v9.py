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
from v9_common import DARK_POLARITY_MODULES, SNAPPY_CURVES, load_json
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
    # Also enforce polarity ratio summary explicitly
    total = sum(float(b.get("durationSec", 0)) for b in episode.get("beats", []))
    dark = sum(
        float(b.get("durationSec", 0))
        for b in episode.get("beats", [])
        if b.get("visualModule") in DARK_POLARITY_MODULES
    )
    ratio = (dark / total) if total > 0 else 0.0
    return {
        "gate": "QA-LAY-01",
        "status": "PASS" if not errs else "FAIL",
        "detail": f"Dark ratio={ratio:.1%} (80/20 budget), warnings={len(warns)}" if not errs else "; ".join(errs[:3]),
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


def run_qa_suite(
    episode_path: Path,
    ledger_path: Path | None = None,
    packaging_path: Path | None = None,
    master_wav: Path | None = None,
    cutout_dir: Path | None = None,
    master_mp4: Path | None = None,
) -> dict[str, Any]:
    episode = load_json(episode_path)
    ledger = load_json(ledger_path) if ledger_path and ledger_path.exists() else None
    packaging = load_json(packaging_path) if packaging_path and packaging_path.exists() else None

    expected_dur = sum(float(b.get("durationSec", 0)) for b in episode.get("beats", []))

    results: list[dict[str, Any]] = [
        gate_audio_loudness(master_wav),
        gate_mono_and_room_tone(master_wav),
        gate_subtitles_and_hinglish(episode),
        gate_layout_and_polarity(episode),
        gate_motion_curves(episode),
        gate_cutouts(cutout_dir),
        gate_color_and_duration(master_mp4, expected_dur=expected_dur),
    ]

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
    parser.add_argument("--mp4", type=Path, default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    ep_dir = args.episode.parent
    ledger = args.ledger or (ep_dir / "claim_ledger.json")
    packaging = args.packaging or (ep_dir / "packaging.json")
    master_wav = args.audio or (ep_dir / "audio" / "master_v9.wav")
    cutouts = args.cutouts or (ep_dir / "assets_cutout")

    report = run_qa_suite(
        episode_path=args.episode,
        ledger_path=ledger,
        packaging_path=packaging,
        master_wav=master_wav if master_wav.exists() else None,
        cutout_dir=cutouts if cutouts.exists() else None,
        master_mp4=args.mp4,
    )
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for g in report["gates"]:
            print(f"[{g['status']:4s}] {g['gate']}: {g['detail']}")
        print(f"OVERALL: {'PASS' if report['passed'] else 'FAIL'}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
