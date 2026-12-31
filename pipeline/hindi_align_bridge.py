#!/usr/bin/env python3
"""Hindi/Multilingual Exact Word-Alignment Bridge (`pipeline/hindi_align_bridge.py`).

Unifies commercially cleared word-level forced alignment for Devanagari Hindi & Hinglish:
  1. Primary (Colab T4 / Cloud): `ctc-forced-aligner` (BSD-2) backed by Apache-2.0 canonical
     `SajayR/omniasr-ctc-300m-forced-aligner` (alias `Cis-Labs/omniasr-ctc-300m-forced-aligner`).
     CRITICAL Devanagari rules:
       - NEVER pass `--romanize` on Devanagari with omniasr (causes 100s ms to multi-second drift!).
       - ALWAYS pass `--star_frequency edges` (segment mode lands ~55ms late).
       - Chunk long-form audio into 10-min windows (10,288-char vocab uses ~2 MB/s RAM).
  2. Secondary (Already installed on Termux!): `faster-whisper` (`int8` word_timestamps=True).
  3. Auxiliary (Optional CPU 2D mouth poses): `DanielSWolf/rhubarb-lip-sync` (MIT).

Never fakes availability — `--probe` reports exact installed state on the current machine.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

from v9_common import atomic_write_json

DEFAULT_OMNIASR_MODEL = "SajayR/omniasr-ctc-300m-forced-aligner"
MAX_CHUNK_SEC = 600.0  # 10-min chunks limit emission matrix memory (~1.2 GB worst case)


def build_ctc_command(
    ctc_bin: str,
    audio_path: Path,
    transcript_txt: Path,
    lang: str = "hin",
    alignment_model: str = DEFAULT_OMNIASR_MODEL,
) -> list[str]:
    """Construct verified Apache-2.0 native-Devanagari ctc-forced-aligner CLI command."""
    cmd = [
        ctc_bin,
        "--audio_path", str(audio_path),
        "--text_path", str(transcript_txt),
        "--language", lang,
        "--alignment_model", alignment_model,
        "--star_frequency", "edges",
    ]
    # Native Devanagari directly — NEVER pass --romanize with omniasr-ctc-300m!
    return cmd


def plan_audio_chunks(duration_sec: float, max_chunk_sec: float = MAX_CHUNK_SEC) -> list[tuple[float, float]]:
    """Split long-form audio into contiguous <=10-min windows to cap RAM during forced alignment."""
    dur = max(0.0, float(duration_sec))
    if dur <= max_chunk_sec:
        return [(0.0, dur)]
    windows: list[tuple[float, float]] = []
    t = 0.0
    while t < dur:
        end = min(dur, t + max_chunk_sec)
        windows.append((round(t, 3), round(end, 3)))
        t = end
    return windows


def probe_aligners() -> dict[str, Any]:
    has_ctc = bool(shutil.which("ctc-forced-aligner")) or (importlib.util.find_spec("ctc_forced_aligner") is not None)
    return {
        "ctc_forced_aligner_cli": bool(shutil.which("ctc-forced-aligner")),
        "ctc_forced_aligner_py": importlib.util.find_spec("ctc_forced_aligner") is not None,
        "default_alignment_model": DEFAULT_OMNIASR_MODEL,
        "alignment_model_license": "apache-2.0",
        "romanize_enabled": False,
        "star_frequency": "edges",
        "faster_whisper_py": importlib.util.find_spec("faster_whisper") is not None,
        "rhubarb_lip_sync_cli": bool(shutil.which("rhubarb")),
        "onnxruntime_py": importlib.util.find_spec("onnxruntime") is not None,
        "recommendedHindiBackend": (
            "ctc_forced_aligner_omniasr_hin"
            if has_ctc
            else ("faster_whisper_int8" if importlib.util.find_spec("faster_whisper") is not None else "none_available")
        ),
    }


def align_audio_words(
    audio_path: Path,
    *,
    transcript_txt: Path | None = None,
    lang: str = "hin",
    out_json: Path | None = None,
    whisper_model: str = "small",
    alignment_model: str = DEFAULT_OMNIASR_MODEL,
) -> dict[str, Any]:
    """Extract word-level timestamps using Apache-2.0 `omniasr-ctc-300m` or `faster-whisper`."""
    ctc_bin = shutil.which("ctc-forced-aligner")
    if ctc_bin and transcript_txt and transcript_txt.is_file():
        tmp_dir = out_json.parent if out_json else audio_path.parent
        cmd = build_ctc_command(ctc_bin, audio_path, transcript_txt, lang=lang, alignment_model=alignment_model)
        subprocess.run(cmd, check=True)
        raw_out = audio_path.with_suffix(".json")
        if raw_out.is_file():
            data = json.loads(raw_out.read_text(encoding="utf-8"))
            segs = data.get("segments") or []
            words = [
                {
                    "word": str(w.get("text", "")).strip(),
                    "start": round(float(w.get("start", 0.0)), 3),
                    "end": round(float(w.get("end", 0.0)), 3),
                }
                for seg in segs
                for w in (seg.get("words") or [])
            ]
            rep: dict[str, Any] = {
                "engine": "ctc_forced_aligner_omniasr",
                "alignmentModel": alignment_model,
                "license": "apache-2.0",
                "romanized": False,
                "starFrequency": "edges",
                "lang": lang,
                "words": words,
                "outHint": str(tmp_dir),
            }
            if out_json is not None:
                atomic_write_json(out_json, rep)
            return rep

    if importlib.util.find_spec("faster_whisper") is None:
        raise RuntimeError("Neither ctc-forced-aligner nor faster_whisper is installed on this host.")

    from faster_whisper import WhisperModel  # type: ignore

    model = WhisperModel(whisper_model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        str(audio_path),
        language="hi" if lang.startswith("hi") else lang[:2],
        word_timestamps=True,
    )
    words_out: list[dict[str, Any]] = []
    segs_out: list[dict[str, Any]] = []
    for seg in segments:
        segs_out.append({"start": round(seg.start, 3), "end": round(seg.end, 3), "text": seg.text.strip()})
        for w in (seg.words or []):
            words_out.append({"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)})
    rep = {
        "engine": f"faster_whisper_{whisper_model}_int8",
        "lang": info.language,
        "durationSec": round(float(info.duration), 3),
        "segments": segs_out,
        "words": words_out,
    }
    if out_json is not None:
        atomic_write_json(out_json, rep)
    return rep


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Hindi/Hinglish word forced-alignment bridge (Apache-2.0 omniasr).")
    ap.add_argument("audio", nargs="?", type=Path)
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--transcript", type=Path, default=None)
    ap.add_argument("--lang", default="hin")
    ap.add_argument("--alignment-model", default=DEFAULT_OMNIASR_MODEL)
    ap.add_argument("--model", default="small")
    ap.add_argument("--out", type=Path, default=None)
    ns = ap.parse_args(argv)
    if ns.probe or ns.audio is None:
        print(json.dumps(probe_aligners(), indent=2))
        return 0
    rep = align_audio_words(
        ns.audio,
        transcript_txt=ns.transcript,
        lang=ns.lang,
        out_json=ns.out,
        whisper_model=ns.model,
        alignment_model=ns.alignment_model,
    )
    print(json.dumps({"ok": True, "engine": rep["engine"], "words": len(rep["words"])}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
